import {skin} from './zSkins.mjs';
import {fishGeometry,fishMaterial,onFishApproach} from './freshwaterFish.ts';
import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import type {ParkTerrain} from './terrain.ts';

export type JeffersonFaunaSpecies='heron'|'blackbird'|'bass'|'perch';
export type JeffersonFaunaSite={
 id:string;species:JeffersonFaunaSpecies;x:number;z:number;
 yaw?:number;radius?:number;waterY?:number;perchHeight?:number;
};
type FaunaTerrain=Pick<ParkTerrain,'land'|'height'|'obstructed'|'bridge'>;
type Site=JeffersonFaunaSite&{yaw:number;radius:number;waterY:number;perchHeight:number;phase:number;y:number};
export const JEFFERSON_FAUNA_LIMITS={
 smooth:{heron:1,blackbird:4,bass:3,perch:6,birdRange:85,fishRange:32},
 automatic:{heron:2,blackbird:6,bass:5,perch:10,birdRange:100,fishRange:38},
 high:{heron:4,blackbird:12,bass:8,perch:24,birdRange:120,fishRange:45}
} as const;
const kinds=['heron','blackbird','bass','perch'] as const;
const names={heron:'Great blue herons',blackbird:'Red-winged blackbirds',bass:'Largemouth bass',perch:'Yellow perch'};
const aquatic=(species:JeffersonFaunaSpecies)=>species==='bass'||species==='perch';
const clamp=(n:number,a:number,b:number)=>Math.min(b,Math.max(a,n));
function phase(id:string){let h=2166136261;for(const c of id)h=Math.imul(h^c.charCodeAt(0),16777619);return(h>>>0)/4294967296*Math.PI*2;}

/** Accept already habitat-selected anchors. Individual locations are authored
 * scenery, not a wildlife census. This layer never registers collision solids.
 * The caller verifies full water disks against source polygons; the extra
 * samples and per-pose tests here also reject dry ground and bridge decks. */
export function validateJeffersonFaunaSites(terrain:FaunaTerrain,input:readonly JeffersonFaunaSite[]){
 if(input.length>96)throw Error('Jefferson fauna source limit exceeded');
 const accepted:Site[]=[],rejected:{id:string;reason:string}[]=[],ids=new Set<string>();
 for(const item of input){
  if(!item.id||ids.has(item.id)||!kinds.includes(item.species))throw Error('Invalid or duplicate Jefferson fauna identity');
  ids.add(item.id);
  const fish=aquatic(item.species),radius=item.radius??(fish?.6:0),waterY=item.waterY??0,perchHeight=item.perchHeight??0,yaw=item.yaw??0;
  if(![item.x,item.z,radius,waterY,perchHeight,yaw].every(Number.isFinite)||radius<0||radius>(fish?2.2:.5)||perchHeight<0||perchHeight>2)throw Error('Invalid Jefferson fauna site '+item.id);
  let reason='';
  const reach=radius+(fish?.55:item.species==='heron'?.75:.18);
  for(let i=-1;i<24;i++){
   const a=i/24*Math.PI*2,x=item.x+(i<0?0:Math.cos(a)*reach),z=item.z+(i<0?0:Math.sin(a)*reach);
   if(terrain.bridge(x,z).active||terrain.obstructed(x,z,.1)){reason='bridge or solid obstruction';break;}
   if(terrain.land(x,z,waterY-1)===fish){reason=fish?'swimming envelope touches dry ground':'bird support touches water';break;}
  }
  if(reason){rejected.push({id:item.id,reason});continue;}
  accepted.push({...item,yaw,radius,waterY,perchHeight,phase:phase(item.id),y:fish?waterY-.72:terrain.height(item.x,item.z)+perchHeight});
 }
 return {accepted,rejected};
}

export function jeffersonFaunaPose(site:Site,time:number){
 const t=Number.isFinite(time)?Math.max(0,time):0;
 if(aquatic(site.species)){
  const a=t*(site.species==='bass'?.21:.32)+site.phase,r=site.radius;
  return {x:site.x+Math.cos(a)*r,z:site.z+Math.sin(a)*r*.65,y:site.y+Math.sin(a*1.7)*.055,yaw:Math.atan2(-Math.sin(a),Math.cos(a)*.65)};
 }
 return {x:site.x,z:site.z,y:site.y,yaw:site.yaw+Math.sin(t*.36+site.phase)*(site.species==='heron'?.035:.12)};
}

/** Local elapsed time prevents a tab/guide pause from advancing actors by the
 * entire wall-clock gap. Reduced motion freezes the current pose, not frame 0. */
export class JeffersonFaunaClock{
 time=0;private previous:number|undefined;private allowed=false;
 tick(time:number,animate:boolean){
  if(!Number.isFinite(time))return false;
  const dt=this.previous===undefined?0:time-this.previous;this.previous=time;
  const changed=animate&&this.allowed&&dt>0&&dt<=.5;
  if(changed)this.time+=dt;
  this.allowed=animate;return changed;
 }
}

function painted(g:T.BufferGeometry,color:number,flex:[number,number,number]=[0,0,0]){
 const source=g.index?g.toNonIndexed():g;if(source!==g)g.dispose();
 source.deleteAttribute('uv');const n=source.getAttribute('position').count,c=new T.Color(color),colors=new Float32Array(n*3),motion=new Float32Array(n*3);
 for(let i=0;i<n;i++){c.toArray(colors,i*3);motion.set(flex,i*3);}
 source.setAttribute('color',new T.BufferAttribute(colors,3));source.setAttribute('faunaFlex',new T.BufferAttribute(motion,3));return source;
}

/** Distinct native-scale silhouettes, vertex pigments and articulation weights.
 * Authored meshes reuse one draw per species; no per-animal materials/textures. */
export function createJeffersonFaunaGeometry(kind:JeffersonFaunaSpecies){
 const parts:T.BufferGeometry[]=[];
 const ell=(color:number,x:number,y:number,z:number,sx:number,sy:number,sz:number,flex:[number,number,number]=[0,0,0],segments=14)=>{
  const g=new T.SphereGeometry(1,segments,10);g.scale(sx,sy,sz);g.translate(x,y,z);parts.push(painted(g,color,flex));
 };
 const rod=(color:number,a:[number,number,number],b:[number,number,number],r:number,r2=r*.85)=>{
  const v=new T.Vector3(...a),w=new T.Vector3(...b),d=w.clone().sub(v),g=new T.CylinderGeometry(r2,r,d.length(),7,1);
  g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),d.normalize()));g.translate(...v.add(w).multiplyScalar(.5).toArray() as [number,number,number]);parts.push(painted(g,color));
 };
 const fin=(color:number,points:number[],flex:[number,number,number]=[0,0,1])=>{
  const g=new T.BufferGeometry(),p=new T.Float32BufferAttribute(points,3),idx:number[]=[];
  for(let i=1;i<p.count-1;i++)idx.push(0,i,i+1);g.setAttribute('position',p);g.setIndex(idx);g.computeVertexNormals();parts.push(painted(g,color,flex));
 };
 if(kind==='heron'){
  ell(0x81909a,0,.76,0,.16,.23,.31);ell(0xa6adb0,0,.84,.05,.145,.16,.25);
  for(const side of [-1,1]){
   rod(0x606456,[side*.07,.65,-.02],[side*.075,.28,.04],.014);
   rod(0x646450,[side*.075,.28,.04],[side*.08,.02,.025],.011);
   for(const dx of [-1,0,1])rod(0x68644d,[side*.08,.02,.025],[side*.08+dx*.035,.012,.15],.006);
   ell(0x586b7b,side*.137,.79,-.035,.047,.19,.27,[0,side*.18,0]);
   for(let i=0;i<5;i++)ell(0x627583,side*(.13+i*.004),.82-i*.036,-.08-i*.025,.033,.10,.19,[0,side*.18,0],10);
  }
  const neck=new T.CatmullRomCurve3([[0,.85,.16],[0,1.03,.25],[0,1.16,.17],[0,1.30,.24],[0,1.40,.36]].map(p=>new T.Vector3(...p as [number,number,number])));
  parts.push(painted(new T.TubeGeometry(neck,24,.035,8,false),0xb2b3a7,[1,0,0]));
  ell(0xc7c9bd,0,1.40,.37,.049,.055,.09,[1,0,0]);
  ell(0x263f4e,0,1.44,.34,.045,.018,.085,[1,0,0]);
  for(const side of [-1,1]){
   ell(0xdfd9a0,side*.046,1.414,.41,.009,.010,.012,[1,0,0],8);
   ell(0x101c20,side*.053,1.415,.415,.0045,.006,.006,[1,0,0],8);
  }
  fin(0xc8a250,[0,1.397,.445,-.012,1.405,.46,0,1.39,.70,.012,1.405,.46],[1,0,0]);
  fin(0x324b5c,[0,1.447,.30,0,1.445,.18,0,1.455,.32],[1,0,0]);
  for(let i=0;i<4;i++)rod(0xb7b6a4,[(i-1.5)*.018,.91,.22],[(i-1.5)*.025,.66-i*.012,.28],.006);
 }else if(kind==='blackbird'){
  ell(0x172625,0,.115,0,.048,.057,.085);ell(0x111e20,0,.188,.054,.035,.038,.042,[1,0,0]);
  fin(0x202d2a,[0,.185,.085,-.011,.183,.097,0,.178,.129,.011,.183,.097],[1,0,0]);
  ell(0x202c2b,0,.107,-.103,.028,.010,.072,[0,0,.4]);
  for(const side of [-1,1]){
   rod(0x44463b,[side*.017,.07,.014],[side*.024,.006,.015],.0035);
   rod(0x44463b,[side*.024,.006,.015],[side*.024,.003,.04],.003);
   ell(0x1b2928,side*.041,.127,-.022,.017,.038,.065,[0,side,0]);
   ell(0xcf3d24,side*.051,.150,.020,.008,.019,.028,[0,side,0]);
   ell(0xe7bd51,side*.052,.133,.012,.008,.009,.028,[0,side,0]);
   ell(0x080e0c,side*.032,.197,.070,.005,.006,.006,[1,0,0],8);
  }
 }else{
  const bass=kind==='bass',body=new T.SphereGeometry(1,28,16);body.scale(bass?.095:.062,bass?.13:.09,bass?.32:.23);
  const flat=painted(body,0xffffff),p=flat.getAttribute('position'),c=flat.getAttribute('color'),motion=flat.getAttribute('faunaFlex'),color=new T.Color(),dark=new T.Color(bass?0x32483b:0x324a33),side=new T.Color(bass?0x82936b:0xb2a951),belly=new T.Color(0xd0c6a0);
  for(let i=0;i<p.count;i++){
   const x=p.getX(i),y=p.getY(i),z=p.getZ(i),top=clamp((y/(bass?.13:.09)+1)*.5,0,1);
   color.copy(belly).lerp(side,clamp(top*2,0,1));if(top>.5)color.lerp(dark,(top-.5)*1.55);
   const flank=clamp(Math.abs(x)/(bass?.075:.05),0,1);
   const marks=bass?Math.exp(-(((y+.006)/.028)**2))*(.68+.12*Math.sin(z*43)):Math.pow(Math.max(0,Math.cos(z*82)),8)*.78;
   color.lerp(dark,marks*flank);c.setXYZ(i,color.r,color.g,color.b);motion.setXYZ(i,0,0,clamp((-z-.06)/.23,0,1));
  }
  parts.push(flat);
  const length=bass?.32:.23,finColor=bass?0x7f8863:0xc78642;
  fin(finColor,[0,0,-length*.87,0,.12,-length-.14,0,.05,-length-.10,0,0,-length-.055,0,-.08,-length-.14],[0,0,1]);
  fin(finColor,[0,.09,length*.25,0,.19,-length*.1,0,.15,-length*.40,0,.08,-length*.73],[0,0,.25]);
  for(const s of [-1,1]){
   fin(finColor,[s*.055,-.02,length*.35,s*.17,-.07,-length*.1,s*.07,-.07,-length*.35],[0,s*.2,.15]);
   ell(0xc3b76d,s*(bass?.066:.044),.035,length*.73,.015,.017,.019,[0,0,0],10);
   ell(0x0a1511,s*(bass?.076:.054),.036,length*.74,.006,.009,.010,[0,0,0],10);
  }
  if(bass){
   ell(0xa0a47b,0,-.026,.263,.065,.042,.082);ell(0x21392d,0,.001,.317,.048,.019,.011);
   ell(0xb6b899,0,-.031,.319,.045,.012,.016);
  }
 }
 const result=mergeGeometries(parts)!;for(const p of parts)p.dispose();
 // Approximately 1.34 m standing heron, .21 m blackbird body length, .52 m
 // bass and .24 m perch. Size is art-directed within regional adult ranges.
 const scale=kind==='heron'?.92:kind==='blackbird'?.70:kind==='bass'?.65:.40;
 result.scale(scale,scale,scale);
 const flex=result.getAttribute('faunaFlex');for(let i=0;i<flex.count;i++)flex.setXYZ(i,flex.getX(i)*scale,flex.getY(i)*scale,flex.getZ(i)*scale);
 result.computeBoundingBox();result.computeBoundingSphere();result.userData.jeffersonSpecies=kind;
 return result;
}

function faunaMaterial(fish:boolean,clock:{value:number}){
 // The water-edge names retain authored pigment through the global surface
 // decorator. Fin backscatter is an inexpensive appearance approximation.
 const material=new T.MeshStandardMaterial({name:fish?'Jefferson underwater pigment':'Jefferson water-edge plumage',vertexColors:true,roughness:fish?.44:.83,metalness:0,side:T.DoubleSide});
 material.onBeforeCompile=shader=>{
  shader.uniforms.jeffersonFaunaTime=clock;
  shader.vertexShader='attribute vec3 faunaFlex;attribute float faunaPhase;uniform float jeffersonFaunaTime;\n'+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
   float faunaT=jeffersonFaunaTime,faunaP=faunaPhase;
   transformed.x+=faunaFlex.x*sin(faunaT*.81+faunaP)*.012;
   float wing=sin(faunaT*8.+faunaP)*smoothstep(.88,1.,sin(faunaT*.33+faunaP))*.025;
   transformed.x+=faunaFlex.y*wing;transformed.y+=abs(faunaFlex.y*wing)*.6;
   transformed.x+=faunaFlex.z*sin(faunaT*5.2+position.z*12.+faunaP)*.032;
  `);
  if(fish)shader.fragmentShader=shader.fragmentShader.replace('#include <lights_fragment_end>',`#include <lights_fragment_end>
   #if NUM_DIR_LIGHTS > 0
    vec3 faunaScatter=vec3(0.);
    for(int faunaLight=0;faunaLight<NUM_DIR_LIGHTS;faunaLight++){
     float faunaBack=pow(max(0.,dot(-normal,directionalLights[faunaLight].direction)),2.);
     faunaScatter+=directionalLights[faunaLight].color*faunaBack*.065;
    }
    reflectedLight.indirectDiffuse+=diffuseColor.rgb*faunaScatter;
   #endif
  `);
 };
 material.customProgramCacheKey=()=>fish?'jefferson-aquatic-pigment-v1':'jefferson-avian-plumage-v1';if(fish)skin(material,'Perch');return material;
}

export function addJeffersonFauna(scene:T.Scene,terrain:FaunaTerrain,sites:readonly JeffersonFaunaSite[],options:{listenToMotion?:boolean}={}){
 const plan=validateJeffersonFaunaSites(terrain,sites),clock=new JeffersonFaunaClock(),uniform={value:0},birdMaterial=faunaMaterial(false,uniform),fishMaterialBase=faunaMaterial(true,uniform),dummy=new T.Object3D();
 let quality:keyof typeof JEFFERSON_FAUNA_LIMITS='automatic',reducedOverride=false,disposed=false,lastUploadTime=-Infinity,lastX=Infinity,lastZ=Infinity,uploads=0;
 const media=options.listenToMotion!==false&&typeof matchMedia==='function'?matchMedia('(prefers-reduced-motion: reduce)'):undefined;
 const input=options.listenToMotion!==false&&typeof document!=='undefined'?document.getElementById('motion') as HTMLInputElement|null:null;
 let osReduced=media?.matches??false,userReduced=input?.checked??false;
 const mediaChange=()=>{osReduced=media?.matches??false;};const motionChange=()=>{userReduced=input?.checked??false;};
 media?.addEventListener('change',mediaChange);input?.addEventListener('change',motionChange);
 const pools=kinds.map(kind=>{
  const limit=JEFFERSON_FAUNA_LIMITS.high[kind],geometry=createJeffersonFaunaGeometry(kind),phases=new T.InstancedBufferAttribute(new Float32Array(limit),1).setUsage(T.DynamicDrawUsage);
  geometry.setAttribute('faunaPhase',phases);
  const mesh=new T.InstancedMesh(geometry,aquatic(kind)?fishMaterialBase:birdMaterial,limit);
  mesh.name='Jefferson '+names[kind];mesh.count=0;mesh.visible=false;mesh.castShadow=false;mesh.receiveShadow=true;mesh.frustumCulled=false;mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);scene.add(mesh);
  return {kind,mesh,phases,sites:plan.accepted.filter(s=>s.species===kind)};
 });
 const stats={total:plan.accepted.length,rejected:plan.rejected,visible:{heron:0,blackbird:0,bass:0,perch:0},active:0,draws:0,maxDraws:4,updateIntervalMs:100,
  species:plan.accepted.reduce((n,p)=>(n[p.species]++,n),{heron:0,blackbird:0,bass:0,perch:0}),
  trianglesPerInstance:Object.fromEntries(pools.map(p=>[p.kind,p.mesh.geometry.getAttribute('position').count/3])),
  evidence:'Authored species models and habitat anchors; no census, collision or measured mobile-performance claim.'};
 const approach=onFishApproach(art=>{
  if(disposed)return;
  const skin=fishMaterial(art,0,uniform,'faunaPhase');
  for(const p of pools)if(aquatic(p.kind)){
   const bass=p.kind==='bass';
   const geometry=fishGeometry(art,bass?'Largemouth bass':'Yellow perch','z',bass?.52:.24);
   geometry.setAttribute('faunaPhase',p.phases);
   geometry.userData.jeffersonSpecies=p.kind;
   p.mesh.geometry.dispose();p.mesh.geometry=geometry;p.mesh.material=skin;
   stats.trianglesPerInstance[p.kind]=geometry.index!.count/3;
  }
  fishMaterialBase.dispose();
 });
 let poseHash=0;
 function update(time:number,x:number,z:number,running=true){
  if(disposed||![time,x,z].every(Number.isFinite))return;
  const reduced=reducedOverride||osReduced||userReduced,hidden=typeof document!=='undefined'&&document.hidden;
  clock.tick(time,running&&!hidden&&!reduced);uniform.value=clock.time;
  const moved=Math.hypot(x-lastX,z-lastZ)>=2;
  if(!moved&&clock.time-lastUploadTime<.1)return;
  lastUploadTime=clock.time;lastX=x;lastZ=z;stats.active=0;stats.draws=0;poseHash=2166136261;
  const budget=JEFFERSON_FAUNA_LIMITS[quality];
  for(const pool of pools){
   const range=aquatic(pool.kind)?budget.fishRange:budget.birdRange;
   const selected=pool.sites.filter(s=>(s.x-x)**2+(s.z-z)**2<range*range).sort((a,b)=>(a.x-x)**2+(a.z-z)**2-(b.x-x)**2-(b.z-z)**2||a.id.localeCompare(b.id)).slice(0,budget[pool.kind]);
   let count=0;
   for(const site of selected){
    const p=jeffersonFaunaPose(site,clock.time);
    if(aquatic(pool.kind)&&(terrain.land(p.x,p.z,site.waterY-1)||terrain.bridge(p.x,p.z).active||terrain.obstructed(p.x,p.z,.45)))continue;
    dummy.position.set(p.x,p.y,p.z);dummy.rotation.set(0,p.yaw,0);dummy.scale.setScalar(1);dummy.updateMatrix();
    pool.mesh.setMatrixAt(count,dummy.matrix);pool.phases.setX(count,site.phase);count++;
    for(const v of [p.x,p.y,p.z,p.yaw])poseHash=Math.imul(poseHash^Math.round(v*100000),16777619);
   }
   pool.mesh.count=count;pool.mesh.visible=count>0;stats.visible[pool.kind]=count;stats.active+=count;
   if(count){pool.mesh.instanceMatrix.needsUpdate=true;pool.phases.needsUpdate=true;stats.draws++;}
  }
  if(stats.visible.bass||stats.visible.perch)approach();
  poseHash>>>=0;uploads++;
 }
 return {stats,update,
  setQuality(value:string){quality=value==='high'||value==='smooth'?value:'automatic';lastX=Infinity;},
  setReducedMotion(value:boolean){reducedOverride=value;},
  animationSnapshot:()=>({time:clock.time,reducedMotion:reducedOverride||osReduced||userReduced,updates:uploads,active:stats.active,draws:stats.draws,poseHash}),
  dispose(){if(disposed)return;disposed=true;media?.removeEventListener('change',mediaChange);input?.removeEventListener('change',motionChange);for(const p of pools){p.mesh.removeFromParent();p.mesh.geometry.dispose();}for(const material of new Set(pools.map(p=>p.mesh.material)))material.dispose();}
 };
}
