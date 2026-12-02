import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {registerSharedGeometryShader} from './sharedGeometryBuffers.ts';
import {inheritAtmosphereProgram} from './atmosphereProgramIdentity.ts';
import type {WeatherSample,WeatherSnapshot} from './weatherState.ts';

export type MaritimeFrame=Pick<WeatherSnapshot,'visualTime'|'running'|'reducedMotion'|'night'|'rain'|'wetness'|'windX'|'windZ'|'fogDensity'>;
export type MaritimeSample=Pick<WeatherSample,'rain'|'exposure'|'wetness'|'windX'|'windZ'|'fogDensity'|'night'>;
export type MaritimeOperatingState={anchored?:boolean;moored?:boolean;night?:number};
export const DRY_MARITIME_FRAME:Readonly<MaritimeFrame>=Object.freeze({visualTime:0,running:false,reducedMotion:false,night:0,rain:0,wetness:0,windX:0,windZ:0,fogDensity:0});
const finite=(n:number|undefined,fallback=0)=>Number.isFinite(n)?n!:fallback;
const unit=(n:number|undefined)=>T.MathUtils.clamp(finite(n),0,1);
type MaritimeObservation={kind:string;read:()=>Record<string,unknown>};
const observedMaritime=new WeakMap<T.Object3D,MaritimeObservation>();
const materialOwners=new WeakMap<T.Material,{root:T.Object3D;kind:string}>();
export function observeMaritime(root:T.Object3D,kind:string,read:()=>Record<string,unknown>){
 observedMaritime.set(root,{kind,read});
 if(kind==='response'||kind.startsWith('river-')||kind.startsWith('player-'))root.traverse(object=>{if(object instanceof T.Mesh)for(const material of Array.isArray(object.material)?object.material:[object.material])if(material.userData.maritimeSurface)materialOwners.set(material,{root,kind});});
 return()=>observedMaritime.delete(root);
}
/** Capture-only consumers receive fresh data, never mutable scene handles. */
export function getMaritimeDiagnostics(scene:T.Scene){
 const models:Record<string,unknown>[]=[];
 scene.traverse(root=>{const item=observedMaritime.get(root);if(!item)return;let visible=true;for(let p:T.Object3D|null=root;p;p=p.parent)visible&&=p.visible;models.push({id:root.name,kind:item.kind,visible,...item.read()});});
 return {models,counts:{river:models.filter(m=>String(m.kind).startsWith('river-')).length,player:models.filter(m=>String(m.kind).startsWith('player-')).length,response:models.filter(m=>m.kind==='response').length,marina:models.filter(m=>m.kind==='marina').reduce((n,m)=>n+Number(m.boats??0),0)}};
}

/** +Y up / +Z bow: port is +X, matching both authored drivable GLBs.
 * USCG Navigation Rules 20/21/23/30: https://www.navcen.uscg.gov/navigation-rules-amalgamated
 * These are game visibility sectors, not certified navigation equipment. */
export const NAVIGATION_SECTORS=Object.freeze({port:{axis:Math.PI*5/16,half:Math.PI*5/16},starboard:{axis:-Math.PI*5/16,half:Math.PI*5/16},masthead:{axis:0,half:Math.PI*5/8},stern:{axis:Math.PI,half:Math.PI*3/8},anchor:{axis:0,half:Math.PI}});
export type NavigationKind=keyof typeof NAVIGATION_SECTORS|'deck';
export function navigationSectorVisible(kind:NavigationKind,x:number,z:number){
 if(kind==='anchor'||kind==='deck')return true;
 const length=Math.hypot(x,z);if(length<1e-8)return true;
 const sector=NAVIGATION_SECTORS[kind];return (x*Math.sin(sector.axis)+z*Math.cos(sector.axis))/length>=Math.cos(sector.half)-1e-7;
}
export function maritimeConditions(frame:MaritimeFrame,sample?:Partial<MaritimeSample>,state:MaritimeOperatingState={}){
 const night=unit(state.night??sample?.night??frame.night),rain=unit(sample?.rain??frame.rain),fog=Math.max(0,finite(sample?.fogDensity??frame.fogDensity));
 const restrictedVisibility=fog>=.00065||rain>=.45;
 // Rain/fog can turn navigation lamps ON in daylight. Never reduce their output.
 const navigation=night>.08||restrictedVisibility;
 return {night,rain,fog,restrictedVisibility,wetness:unit(sample?.wetness??frame.wetness),exposure:unit(sample?.exposure??1),
  windX:T.MathUtils.clamp(finite(sample?.windX??frame.windX),-35,35),windZ:T.MathUtils.clamp(finite(sample?.windZ??frame.windZ),-35,35),
  navMode:!navigation||state.moored?0:state.anchored?2:1,deck:night*(restrictedVisibility?.42:1)};
}

export type NavigationLamp={kind:NavigationKind;x:number;y:number;z:number;radius?:number};
const lampKinds:NavigationKind[]=['port','starboard','masthead','stern','anchor','deck'];
const lampColors=[0xff2715,0x12df68,0xfff7df,0xfff7df,0xfff7df,0xffd399];
/** Every lamp/fixture shares one opaque draw. Angular visibility is evaluated
 * against the rendered camera, so split views do not inherit another camera's mask. */
export function createMaritimeNavigation(lamps:readonly NavigationLamp[],fade={value:1}){
 const hasDeck=lamps.some(lamp=>lamp.kind==='deck');
 const pieces:T.BufferGeometry[]=[];
 for(const lamp of lamps){
  const role=lampKinds.indexOf(lamp.kind),g=new T.SphereGeometry(lamp.radius??.08,6,4).toNonIndexed();g.translate(lamp.x,lamp.y,lamp.z);
  const count=g.getAttribute('position').count,color=new T.Color(lampColors[role]),colors=new Float32Array(count*3),roles=new Float32Array(count);
  for(let i=0;i<count;i++){color.toArray(colors,i*3);roles[i]=role;}
  g.setAttribute('color',new T.BufferAttribute(colors,3));g.setAttribute('maritimeLamp',new T.BufferAttribute(roles,1));pieces.push(g);
 }
 const geometry=mergeGeometries(pieces)!;pieces.forEach(g=>g.dispose());geometry.computeBoundingSphere();
 const mode={value:0},deck={value:0};
 const material=new T.MeshBasicMaterial({name:'Maritime navigation and shielded deck fixtures',vertexColors:true,toneMapped:false});
 material.onBeforeCompile=shader=>{
  Object.assign(shader.uniforms,{maritimeNavMode:mode,maritimeDeck:deck,maritimeNavFade:fade});
  shader.vertexShader='attribute float maritimeLamp;varying float maritimeLampKind;varying vec3 maritimeForward;varying vec3 maritimePort;varying vec3 maritimeOrigin;\n'+shader.vertexShader;
  shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nmaritimeLampKind=maritimeLamp;maritimeForward=normalize(mat3(modelMatrix)*vec3(0.,0.,1.));maritimePort=normalize(mat3(modelMatrix)*vec3(1.,0.,0.));maritimeOrigin=(modelMatrix*vec4(0.,0.,0.,1.)).xyz;');
  shader.fragmentShader='uniform float maritimeNavMode,maritimeDeck,maritimeNavFade;varying float maritimeLampKind;varying vec3 maritimeForward;varying vec3 maritimePort;varying vec3 maritimeOrigin;\n'+shader.fragmentShader;
  shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
 float lamp=maritimeLampKind;bool deckLamp=lamp>4.5;
 if(deckLamp){if(maritimeDeck<.005)discard;diffuseColor.rgb*=maritimeDeck*.7;}
 else{
  if(maritimeNavMode<.5||(maritimeNavMode>1.5&&lamp<3.5)||(maritimeNavMode<1.5&&lamp>3.5))discard;
  vec3 sight=cameraPosition-maritimeOrigin;sight.y=0.;sight/=max(.00001,length(sight));
  float fore=dot(sight,maritimeForward),port=dot(sight,maritimePort);
  if(lamp<.5&&fore*.555570233+port*.831469612<.555570233)discard;
  if(lamp>.5&&lamp<1.5&&fore*.555570233-port*.831469612<.555570233)discard;
  if(lamp>1.5&&lamp<2.5&&fore<-.382683432)discard;
  if(lamp>2.5&&lamp<3.5&&-fore<.382683432)discard;
 }
 if(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)>maritimeNavFade)discard;
`);
 };
 material.customProgramCacheKey=()=>'belle-maritime-navigation-v1';
 const mesh=new T.Mesh(geometry,material);mesh.name='Maritime sector navigation lamps';mesh.visible=false;mesh.castShadow=false;let submissions=0,lastSubmittedFrame=-1;
 mesh.onAfterRender=renderer=>{submissions++;lastSubmittedFrame=renderer.info.render.frame;};
 return {mesh,update(frame:MaritimeFrame,sample?:Partial<MaritimeSample>,state?:MaritimeOperatingState){const c=maritimeConditions(frame,sample,state);mode.value=c.navMode;deck.value=hasDeck?c.deck:0;mesh.visible=fade.value>.01&&(c.navMode>0||deck.value>.005);},get state(){return {mode:mode.value,deck:deck.value,visible:mesh.visible,lamps:lamps.length,submissions,lastSubmittedFrame};},dispose(){mesh.removeFromParent();geometry.dispose();material.dispose();}};
}

/** Packed surface roles retain the one-mesh river fleet. */
export const MARITIME_SURFACES={paint:0,superstructure:1,glass:2,deck:3,metal:4,wood:5,canvas:6,rubber:7} as const;
export type MaritimeSurface=keyof typeof MARITIME_SURFACES;
/** Both faces are authored, so the otherwise opaque fleet retains FrontSide
 * culling. The pole edge has exactly zero displacement. */
export function maritimeFlagGeometry(width:number,height:number){
 const positions:number[]=[],normals:number[]=[],uv:number[]=[],flex:number[]=[],indices:number[]=[];
 for(let side=0;side<2;side++)for(let y=0;y<=2;y++)for(let x=0;x<=6;x++){
  const u=x/6,v=y/2;positions.push(u*width,-v*height,0);normals.push(0,0,side?-1:1);uv.push(u,v);flex.push(u*u*Math.min(.22,width*.11),u*u*Math.min(.055,height*.07),0);
  if(x<6&&y<2){const a=side*21+y*7+x,b=a+1,c=a+7,d=c+1;indices.push(...(side?[a,b,c,b,d,c]:[a,c,b,b,c,d]));}
 }
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(positions,3));g.setAttribute('normal',new T.Float32BufferAttribute(normals,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setAttribute('marineFlex',new T.Float32BufferAttribute(flex,3));g.setIndex(indices);return g;
}
/** Segmented stays flex between fixed deck/mast attachment rings. */
export function maritimeStayGeometry(a:T.Vector3,b:T.Vector3,radius=.018,amplitude=.028){
 const length=a.distanceTo(b),g=new T.CylinderGeometry(radius,radius,length,4,6,true),p=g.getAttribute('position'),flex=new Float32Array(p.count*3);
 for(let i=0;i<p.count;i++){const t=T.MathUtils.clamp(p.getY(i)/length+.5,0,1),weight=t<1e-6||t>1-1e-6?0:Math.sin(t*Math.PI);flex[i*3]=weight*amplitude;flex[i*3+1]=weight*amplitude*.15;}
 g.setAttribute('marineFlex',new T.Float32BufferAttribute(flex,3));g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),b.clone().sub(a).normalize()));g.translate((a.x+b.x)*.5,(a.y+b.y)*.5,(a.z+b.z)*.5);return g;
}
export function maritimeSurface(name:string):MaritimeSurface|null{
 if(/nav_|lamp|light|instrument|display|decal|windscreen|canopy.glass/i.test(name))return null;
 if(/glass|glazing/i.test(name)&&!/fiberglass/i.test(name))return 'glass';
 if(/canvas|cloth/i.test(name))return 'canvas';
 if(/rubber|fender|upholstery|cockpit.charcoal/i.test(name))return 'rubber';
 if(/wood|oak|teak|timber/i.test(name))return 'wood';
 if(/deck.metal|nonslip/i.test(name))return 'deck';
 if(/metal|steel|brass|iron|titanium|alumini?um|alloy|rail/i.test(name))return 'metal';
 if(/hull|paint|fiberglass|carbon.fiber/i.test(name))return 'paint';
 return null;
}
export function maritimeSurfaceParameters(role:MaritimeSurface,wetness=0){
 const dry={paint:[.43,0],superstructure:[.48,0],glass:[.13,0],deck:[.79,.08],metal:[.3,.82],wood:[.78,0],canvas:[.92,0],rubber:[.82,0]}[role];
 const wet={paint:.16,superstructure:.19,glass:.1,deck:.34,metal:.16,wood:.35,canvas:.64,rubber:.45}[role];
 return {roughness:dry[0]+(wet-dry[0])*unit(wetness),metalness:dry[1]};
}

/** Stable art-directed maintenance/exposure variation, not a surveyed salt field.
 * A first placement/berth is latched: moving a vessel never changes its skin. */
export function maritimeIdentityVariant(identity:string,x=0,z=0){
 x=finite(x);z=finite(z);let hash=2166136261;
 for(const character of identity+'@'+x.toFixed(1)+','+z.toFixed(1))hash=Math.imul(hash^character.charCodeAt(0),16777619)>>>0;
 const seed=(hash+.5)/4294967296,exposure=.45+.55*(.5+.5*Math.sin(x*.007+z*.011));
 return {identity,seed,exposure,patina:(.25+.75*seed)*exposure};
}
export type MaritimeVariant=ReturnType<typeof maritimeIdentityVariant>;

type Shader=Parameters<T.Material['onBeforeCompile']>[0];
/** Adds no draw, texture or target. Micrograin and salt staining are authored
 * analytic detail, not a scanned material or a physical corrosion simulation. */
export function installMaritimeMaterial(material:T.MeshStandardMaterial,options:{role?:MaritimeSurface;packed?:boolean;flex?:boolean;deckZ?:number;deckWidth?:number;variants?:readonly MaritimeVariant[]}={}){
 const oldCompile=material.onBeforeCompile,oldKey=material.customProgramCacheKey,identity=oldKey.call(material);
 const wet={value:0},rain={value:0},deck={value:0},time={value:0},wind={value:new T.Vector2()},surface={value:options.role?MARITIME_SURFACES[options.role]:0},deckSite={value:new T.Vector2(options.deckZ??0,options.deckWidth??1)};
 const oldMetalness=material.metalness;if(options.role==='glass')material.metalness=0;else if(options.role==='metal')material.metalness=Math.max(.65,material.metalness);
 const oldOwnership=material.userData.maritimeSurface;material.userData.maritimeSurface=true;let compilations=0;
 let variant=maritimeIdentityVariant(material.name),identityLatched=false;
 const variation={value:new T.Vector4(variant.seed,variant.exposure,variant.patina,options.packed?1:0)},variants={value:options.variants?.map(v=>new T.Vector4(v.seed,v.exposure,v.patina,1))};
 const rust=!!options.packed||(/\b(iron|steel)\b/i.test(material.name)&&!/stainless/i.test(material.name));
 material.onBeforeCompile=function(shader:Shader,renderer:T.WebGLRenderer){
  oldCompile.call(this,shader,renderer);if(shader.fragmentShader.includes('uniform float maritimeWetness'))return;
  compilations++;
  Object.assign(shader.uniforms,{maritimeWetness:wet,maritimeRain:rain,maritimeDeckLight:deck,maritimeTime:time,maritimeWind:wind,maritimeSurfaceRole:surface,maritimeDeckSite:deckSite,...(options.variants?{maritimeVariants:variants}:{maritimeVariation:variation})});
  shader.vertexShader=`varying vec3 maritimeLocal;varying vec3 maritimeLocalNormal;varying float maritimeRole;
 varying vec4 maritimeVariant;${options.variants?'uniform vec4 maritimeVariants[32];':'uniform vec4 maritimeVariation;'}
 ${options.packed?'attribute float marineSurface;':''}
 ${options.flex?'attribute vec3 marineFlex;uniform float maritimeTime;uniform vec2 maritimeWind;':''}
 uniform float maritimeSurfaceRole;\n`+shader.vertexShader;
  shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
 maritimeLocal=position;maritimeLocalNormal=normal;maritimeRole=${options.packed?'marineSurface':'maritimeSurfaceRole'};maritimeVariant=${options.variants?'maritimeVariants[int(marinaOwner+.5)]':'maritimeVariation'};
 ${options.flex?`float windPower=min(1.,length(maritimeWind)/12.);
 vec3 localWind=transpose(mat3(modelMatrix))*vec3(maritimeWind.x,0.,maritimeWind.y);
 float flex=(sin(maritimeTime*(1.8+windPower)+position.x*2.1+position.y*.9+marineFlex.z)*.65+clamp(localWind.z/12.,-1.,1.)*.35)*marineFlex.x*windPower;
 transformed.z+=flex;transformed.y+=sin(maritimeTime*1.3+position.x*1.6+marineFlex.z)*marineFlex.y*windPower;`:''}
 `);
  shader.fragmentShader=`uniform float maritimeWetness,maritimeRain,maritimeDeckLight;uniform vec2 maritimeDeckSite;varying vec3 maritimeLocal;varying vec3 maritimeLocalNormal;varying float maritimeRole;varying vec4 maritimeVariant;\n`+shader.fragmentShader;
  shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
 float marineRole=maritimeRole;
 float marineUp=max(0.,normalize(maritimeLocalNormal).y);
 float marineWet=maritimeWetness*(.35+.65*marineUp);
 float marineGrain=sin(maritimeLocal.x*87.+sin(maritimeLocal.z*41.)*.7)*sin(maritimeLocal.y*79.+maritimeLocal.z*83.);
 float marineAA=1.-smoothstep(.15,.7,length(fwidth(maritimeLocal))*87.);
 float marineIdentity=maritimeVariant.x;
 float marineStreak=.5+.5*sin(maritimeLocal.x*(5.8+marineIdentity*2.6)+maritimeLocal.z*6.3+sin(maritimeLocal.y*.5+marineIdentity*17.)*.7+marineIdentity*31.);
 float marineSalt=(1.-smoothstep(.1,1.6,abs(maritimeLocal.y-.18)))*(1.-marineUp)*(.07+.06*maritimeVariant.y);
 // Preserve authored player liveries and all glazing; only scene fleet paint varies.
 if(marineRole<.5&&maritimeVariant.w>.5){
  vec3 marineTint=mix(vec3(.84,.92,1.02),vec3(1.03,.96,.86),fract(marineIdentity*7.71));
  diffuseColor.rgb*=marineTint;
 }
 ${rust?`float marineRust=(1.-marineUp)*pow(marineStreak,12.)*maritimeVariant.z*.11*(1.-smoothstep(.3,5.,abs(maritimeLocal.y-.6)));
 if(marineRole<.5||(marineRole>3.5&&marineRole<4.5))diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.22,.095,.038),marineRust);`:''}
 if(marineRole<1.5){diffuseColor.rgb*=1.-marineSalt*(.5+.5*marineStreak);diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.77,.82,.84),marineWet*.34);}
 else if(marineRole>4.5){diffuseColor.rgb*=1.-marineWet*.17;}
 diffuseColor.rgb*=1.+marineGrain*marineAA*.012;
 `);
  shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
 ${options.packed?`roughnessFactor=marineRole<.5?.43:marineRole<1.5?.48:marineRole<2.5?.13:marineRole<3.5?.79:marineRole<4.5?.30:marineRole<5.5?.78:marineRole<6.5?.92:.82;`:''}
 float marineWetRough=marineRole<.5?.16:marineRole<1.5?.19:marineRole<2.5?.10:marineRole<3.5?.34:marineRole<4.5?.16:marineRole<5.5?.35:marineRole<6.5?.64:.45;
 roughnessFactor=clamp(mix(roughnessFactor,marineWetRough,marineWet)+marineGrain*marineAA*.012,.08,1.);
 `);
  if(options.packed)shader.fragmentShader=shader.fragmentShader.replace('#include <metalnessmap_fragment>','#include <metalnessmap_fragment>\nmetalnessFactor=marineRole>3.5&&marineRole<4.5?.82:marineRole>2.5&&marineRole<3.5?.08:0.;');
  shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
 // Bounded authored deck spill, shared with fixture emission; no point/shadow light.
 float marinePool=exp(-pow((maritimeLocal.z-maritimeDeckSite.x)/max(1.,maritimeDeckSite.y),2.));
 bool lowPaintedDeck=marineRole<1.5&&marineUp>.95&&maritimeLocal.y>.2&&maritimeLocal.y<1.25;
 if((marineRole>2.5&&marineRole<3.5)||lowPaintedDeck)totalEmissiveRadiance+=vec3(.22,.14,.06)*marinePool*marineUp*maritimeDeckLight;
 `);
 };
 registerSharedGeometryShader(material,oldCompile);inheritAtmosphereProgram(material,oldCompile);
 material.customProgramCacheKey=()=>identity+'|belle-maritime-surface-v2'+(options.packed?'|packed':'')+(options.flex?'|flex':'')+(options.variants?'|owners':'')+(rust?'|ferrous':'');material.needsUpdate=true;
 return {update(frame:MaritimeFrame,sample?:Partial<MaritimeSample>,state?:MaritimeOperatingState){
  if(!identityLatched&&!options.variants){const owner=materialOwners.get(material);if(owner){const position=owner.root.getWorldPosition(new T.Vector3());variant=maritimeIdentityVariant(owner.kind+':'+owner.root.name,position.x,position.z);variation.value.set(variant.seed,variant.exposure,variant.patina,options.packed?1:0);identityLatched=true;}}
  const c=maritimeConditions(frame,sample,state);wet.value=c.wetness*c.exposure;rain.value=c.rain;deck.value=c.deck;if(frame.running&&!frame.reducedMotion){time.value=Math.max(0,finite(frame.visualTime,time.value));wind.value.set(c.windX,c.windZ);}},get snapshot(){return {name:material.name,wetness:wet.value,rain:rain.value,deck:deck.value,time:time.value,windX:wind.value.x,windZ:wind.value.y,compilations,packed:!!options.packed,flex:!!options.flex,variation:options.variants?{owners:options.variants.length,paintTint:true}:{...variant,paintTint:!!options.packed},roles:(options.packed?Object.keys(MARITIME_SURFACES):[options.role??'paint']).map(role=>{const dry=maritimeSurfaceParameters(role as MaritimeSurface),target=maritimeSurfaceParameters(role as MaritimeSurface,1),dryRoughness=options.packed?dry.roughness:material.roughness;return{role,dryRoughness,wetRoughnessUp:dryRoughness+(target.roughness-dryRoughness)*wet.value,metalness:options.packed?dry.metalness:material.metalness};})};},dispose(){material.onBeforeCompile=oldCompile;material.customProgramCacheKey=oldKey;material.metalness=oldMetalness;materialOwners.delete(material);if(oldOwnership===undefined)delete material.userData.maritimeSurface;else material.userData.maritimeSurface=oldOwnership;material.needsUpdate=true;}};
}

export function installBoatMaritime(root:T.Object3D,_scene:T.Scene,options:{kind?:'offshore'|'hydroplane'|'response';moored?:boolean;exclude?:readonly T.Object3D[]}={}){
 root.updateWorldMatrix(true,true);
 const owned:{mesh:T.Mesh;original:T.Material|T.Material[]}[]=[],materials=new Map<T.Material,{clone:T.MeshStandardMaterial;binding:ReturnType<typeof installMaritimeMaterial>}>();
 root.traverse(o=>{if(!(o instanceof T.Mesh))return;for(let p:T.Object3D|null=o;p&&p!==root;p=p.parent)if(options.exclude?.includes(p))return;const original=o.material,list=Array.isArray(original)?original:[original];let changed=false;
  const next=list.map(m=>{if(!(m instanceof T.MeshStandardMaterial))return m;const role=maritimeSurface(m.name);if(!role)return m;let item=materials.get(m);if(!item){const clone=m.clone();clone.onBeforeCompile=m.onBeforeCompile;clone.customProgramCacheKey=m.customProgramCacheKey.bind(m);item={clone,binding:installMaritimeMaterial(clone,{role,flex:o.geometry.hasAttribute('marineFlex')})};materials.set(m,item);}changed=true;return item.clone;});
  if(changed){owned.push({mesh:o,original});o.material=Array.isArray(original)?next:next[0];}
 });
 const oldNavigation=root.userData.navigation as T.Group|undefined,port=root.getObjectByName('Nav_Port')??oldNavigation?.children[0],starboard=root.getObjectByName('Nav_Starboard')??oldNavigation?.children[1],hidden:{object:T.Object3D;visible:boolean}[]=[];
 const box=new T.Box3().setFromObject(root),size=box.getSize(new T.Vector3());
 const localAnchor=(object:T.Object3D|undefined,side:number)=>object?root.worldToLocal(object.getWorldPosition(new T.Vector3())):new T.Vector3(side*size.x*.35,1.6,size.z*.12);
 const p=localAnchor(port,1),s=localAnchor(starboard,-1),length=options.kind==='response'?13.7:options.kind==='hydroplane'?9.4:8;
 for(const object of [port,starboard,oldNavigation])if(object){hidden.push({object,visible:object.visible});object.visible=false;}
 // The added small-boat mast sits behind the authored glass: offshore glass
 // is at z=.42 and hydro canopy begins at z=-.30. Its foot stays on the deck.
 const mastY=options.kind==='response'?6.2:options.kind==='hydroplane'?1.72:1.65,mastZ=options.kind==='response'?-1.37:options.kind==='hydroplane'?-.55:-1.5;
 const nav=createMaritimeNavigation([{kind:'port',x:Math.abs(p.x),y:p.y,z:p.z},{kind:'starboard',x:-Math.abs(s.x),y:s.y,z:s.z},{kind:'masthead',x:0,y:mastY,z:mastZ},{kind:'stern',x:0,y:.7,z:-length*.46},{kind:'anchor',x:0,y:mastY,z:mastZ},...[-1,1].map(side=>({kind:'deck' as const,x:side*(options.kind==='response'?1:.48),y:.82,z:-.4,radius:.035}))]);root.add(nav.mesh);
 let support:T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>|undefined;
 if(options.kind!=='response'){const material=new T.MeshStandardMaterial({name:'Boat navigation mast alloy',color:0x58656a,roughness:.3,metalness:.8}),geometry=new T.CylinderGeometry(.012,.016,mastY-.72,6);geometry.translate(0,(mastY+.72)*.5,mastZ);support=new T.Mesh(geometry,material);support.name='Boat navigation mast support';root.add(support);materials.set(material,{clone:material,binding:installMaritimeMaterial(material,{role:'metal'})});}
 const unobserve=observeMaritime(root,options.kind==='response'?'response':'player-'+(options.kind??'offshore'),()=>{const surfaces=[...materials.values()].map(v=>v.binding.snapshot);return{navigation:nav.state,surfaces,riggingMaxDisplacement:surfaces.some(s=>s.flex)?.24:0};});
 return {stats:{surfaceMaterials:materials.size,navigationDraws:1,supportDraws:support?1:0,extraShadowLights:0},update(frame:MaritimeFrame,sample?:Partial<MaritimeSample>,state:MaritimeOperatingState={}){const value={moored:options.moored,...state};for(const item of materials.values())item.binding.update(frame,sample,value);nav.update(frame,sample,value);},dispose(){unobserve();nav.dispose();support?.removeFromParent();support?.geometry.dispose();for(const {object,visible}of hidden)object.visible=visible;for(const item of owned)item.mesh.material=item.original;for(const item of materials.values()){item.binding.dispose();item.clone.dispose();}}};
}
