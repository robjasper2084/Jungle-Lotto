import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {WorldAtmosphere} from './worldAtmosphere.ts';
import {vesselModel} from './riverVessels.ts';
import {applyRealisticMaterials} from './realisticMaterials.ts';
import {createMaritimeNavigation,DRY_MARITIME_FRAME,getMaritimeDiagnostics,installBoatMaritime,installMaritimeMaterial,maritimeConditions,maritimeFlagGeometry,maritimeIdentityVariant,maritimeStayGeometry,maritimeSurfaceParameters,navigationSectorVisible,observeMaritime,type MaritimeFrame} from './maritimePresentation.ts';

const frame=(values:Partial<MaritimeFrame>={}):MaritimeFrame=>({...DRY_MARITIME_FRAME,running:true,visualTime:2,windX:7,windZ:3,...values});
const renderer={} as T.WebGLRenderer;
function compile(material:T.Material){const base=material instanceof T.MeshBasicMaterial?T.ShaderLib.basic:T.ShaderLib.standard,shader={uniforms:{},vertexShader:base.vertexShader,fragmentShader:base.fragmentShader,numPointLights:4,numPointLightShadows:0} as Parameters<T.Material['onBeforeCompile']>[0];material.onBeforeCompile(shader,renderer);return shader;}

test('navigation sectors use the actual +Z bow/+X port frame and omit the wrong-facing lights',()=>{
 assert(navigationSectorVisible('port',1,0));assert(!navigationSectorVisible('starboard',1,0));assert(navigationSectorVisible('starboard',-1,0));assert(!navigationSectorVisible('port',-1,0));
 for(const kind of ['port','starboard','masthead'] as const)assert(navigationSectorVisible(kind,0,1));assert(!navigationSectorVisible('stern',0,1));assert(navigationSectorVisible('stern',0,-1));assert(!navigationSectorVisible('masthead',0,-1));
 const rad=(degrees:number)=>degrees*Math.PI/180;for(const [kind,sign]of [['port',1],['starboard',-1]] as const){assert(navigationSectorVisible(kind,Math.sin(rad(112.49))*sign,Math.cos(rad(112.49))));assert(!navigationSectorVisible(kind,Math.sin(rad(112.51))*sign,Math.cos(rad(112.51))));}
 assert(navigationSectorVisible('masthead',Math.sin(rad(112.49)),Math.cos(rad(112.49))));assert(!navigationSectorVisible('masthead',Math.sin(rad(112.51)),Math.cos(rad(112.51))));
 for(const angle of [0,1,2,3,4,5])assert(navigationSectorVisible('anchor',Math.sin(angle),Math.cos(angle)));
});

test('restricted daytime visibility enables navigation and reduces deck glare without dimming navigation',()=>{
 assert.equal(maritimeConditions(frame()).navMode,0);assert.equal(maritimeConditions(frame({fogDensity:.001})).navMode,1);assert.equal(maritimeConditions(frame({rain:.6})).navMode,1);
 assert.equal(maritimeConditions(frame({night:1}),undefined,{anchored:true}).navMode,2);assert.equal(maritimeConditions(frame({night:1}),undefined,{moored:true}).navMode,0);
 const clear=maritimeConditions(frame({night:1})),fog=maritimeConditions(frame({night:1,fogDensity:.001}));assert.equal(clear.navMode,fog.navMode);assert(fog.deck<clear.deck);
 const nav=createMaritimeNavigation([{kind:'port',x:1,y:2,z:0},{kind:'starboard',x:-1,y:2,z:0},{kind:'anchor',x:0,y:3,z:0}]);nav.update(frame({night:1}));assert(nav.mesh.visible);nav.update(frame({night:1}),undefined,{anchored:true});assert.equal(nav.state.mode,2);nav.update(frame());assert(!nav.mesh.visible);nav.dispose();
});

test('packed marine surfaces separate paint, glazing, non-slip deck and exposed metal',()=>{
 const paint=maritimeSurfaceParameters('paint'),glass=maritimeSurfaceParameters('glass'),deck=maritimeSurfaceParameters('deck'),metal=maritimeSurfaceParameters('metal');assert.equal(paint.metalness,0);assert.equal(glass.metalness,0);assert(metal.metalness>.8);assert(deck.roughness>paint.roughness&&paint.roughness>glass.roughness);
 for(const role of ['paint','superstructure','glass','deck','metal','wood','canvas','rubber'] as const){const dry=maritimeSurfaceParameters(role),wet=maritimeSurfaceParameters(role,1);assert(wet.roughness<dry.roughness);assert.equal(dry.metalness,wet.metalness);assert(wet.roughness>=.08);}
});

test('field variations are deterministic, latched to vessel identity and preserve player paint',()=>{
 const a=maritimeIdentityVariant('harbor-one',30,70);assert.deepEqual(a,maritimeIdentityVariant('harbor-one',30,70));assert.notEqual(a.seed,maritimeIdentityVariant('harbor-two',30,70).seed);assert.notEqual(a.exposure,maritimeIdentityVariant('harbor-one',130,770).exposure);assert(a.patina>=0&&a.patina<=1);
 const first=vesselModel('fishing',6.5,2.5,true),second=vesselModel('fishing',6.5,2.5,true),scene=new T.Scene(),fleet=new T.Group();scene.add(fleet);fleet.add(first.group,second.group);first.group.name='harbor-one';second.group.name='harbor-two';first.group.position.set(30,0,70);second.group.position.set(50,0,70);
 const unobserve=observeMaritime(fleet,'fleet-contact',()=>({}));first.updatePresentation(frame({wetness:.6}));second.updatePresentation(frame({wetness:.6}));const original=first.presentationSnapshot().surface!.variation;assert.notDeepEqual(original,second.presentationSnapshot().surface!.variation);first.group.position.set(1500,0,2000);first.updatePresentation(frame({wetness:1}));assert.deepEqual(first.presentationSnapshot().surface!.variation,original);assert.equal(first.presentationSnapshot().surface!.wetness,1);assert.equal(first.group.children.length,2);
 const material=new T.MeshStandardMaterial({name:'Boat painted hull',color:0xfa3c25}),color=material.color.clone(),binding=installMaritimeMaterial(material,{role:'paint'}),shader=compile(material);assert.equal(binding.snapshot.variation.paintTint,false);assert.deepEqual(material.color,color);assert.equal((shader.uniforms.maritimeVariation.value as T.Vector4).w,0);assert(!shader.fragmentShader.includes('float marineRust='));binding.dispose();material.dispose();unobserve();first.dispose();second.dispose();
});

test('pennants keep the pole edge fixed, finite and correctly wound on both sides',()=>{
 const g=maritimeFlagGeometry(2.1,.85),p=g.getAttribute('position'),normal=g.getAttribute('normal'),flex=g.getAttribute('marineFlex'),indices=g.index!;
 for(let i=0;i<p.count;i++){assert(Number.isFinite(p.getX(i)+p.getY(i)+p.getZ(i)));if(p.getX(i)===0)assert.equal(flex.getX(i)+flex.getY(i),0);assert(Math.hypot(flex.getX(i),flex.getY(i))<.24);}
 const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3();for(let i=0;i<indices.count;i+=3){const n=indices.getX(i);a.fromBufferAttribute(p,n);b.fromBufferAttribute(p,indices.getX(i+1)).sub(a);c.fromBufferAttribute(p,indices.getX(i+2)).sub(a);assert(b.cross(c).z*normal.getZ(n)>0);}
 g.dispose();
});

test('segmented rigging stays attach both ends and bound every interior displacement',()=>{
 const a=new T.Vector3(-2,1,-3),b=new T.Vector3(0,12,0),g=maritimeStayGeometry(a,b),p=g.getAttribute('position'),flex=g.getAttribute('marineFlex'),axis=b.clone().sub(a),length=axis.length();axis.normalize();let anchored=0,moving=0;
 for(let i=0;i<p.count;i++){const point=new T.Vector3().fromBufferAttribute(p,i),t=point.sub(a).dot(axis)/length;if(t<1e-5||t>1-1e-5){assert.equal(flex.getX(i),0);anchored++;}else if(flex.getX(i)>0)moving++;assert(Math.hypot(flex.getX(i),flex.getY(i))<.03);}
 assert(anchored>0&&moving>0);g.dispose();
});

test('real ship meshes retain two draws, expose real bounds and compose fade/atmosphere/weather once',async()=>{
 const scene=new T.Scene(),owner=new WorldAtmosphere(scene,new T.Texture());
 try{for(const [kind,length,width]of [['freighter',190,23],['tanker',145,21],['excursion',63,14],['fishing',6.5,2.5]] as const){
  const model=vesselModel(kind,length,width,true);scene.add(model.group);await Promise.resolve();assert.equal(model.group.children.length,2);const hull=model.group.children[0] as T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>;
  const roles=new Set(Array.from(hull.geometry.getAttribute('marineSurface').array));for(const role of [0,1,2,3,4,6])assert(roles.has(role));
  const box=new T.Box3().setFromObject(model.group);assert(model.localBounds.containsBox(box));assert(model.localBounds.max.y>0);
  const shader=compile(hull.material);assert.equal((shader.fragmentShader.match(/uniform float vesselFade;/g)??[]).length,1);assert.equal((shader.fragmentShader.match(/uniform float maritimeWetness/g)??[]).length,1);assert.equal((shader.vertexShader.match(/varying vec3 belleAtmosphereWorld;/g)??[]).length,1);assert.match(shader.fragmentShader,/metalnessFactor=marineRole/);assert.match(shader.vertexShader,/marineFlex/);
  model.updatePresentation(frame({wetness:.8,night:1}));assert(model.lamps.visible);const first=model.presentationSnapshot().surface!;model.updatePresentation(frame({visualTime:200,running:false,windX:30}));assert.equal(model.presentationSnapshot().surface!.time,first.time);assert.equal(model.presentationSnapshot().surface!.windX,first.windX);
  model.updatePresentation(frame({visualTime:201,reducedMotion:true,windZ:30}));assert.equal(model.presentationSnapshot().surface!.time,first.time);model.updatePresentation(frame({visualTime:3}));assert.equal(model.presentationSnapshot().surface!.time,3);
  assert(getMaritimeDiagnostics(scene).models.some(m=>m.kind==='river-'+kind));model.dispose();
 }}finally{owner.dispose();}
 const baseline=vesselModel('fishing',6.5,2.5);assert(!((baseline.group.children[0] as T.Mesh).geometry.hasAttribute('marineFlex')));assert.equal(baseline.presentationSnapshot().surface,null);baseline.dispose();
});

test('marine material lifecycle preserves previous hooks and prevents repeat global skin decoration',()=>{
 const material=new T.MeshStandardMaterial({name:'Boat painted hull'}),old=function(shader:Parameters<T.Material['onBeforeCompile']>[0]){shader.uniforms.authored={value:17};},key=()=> 'authored';material.onBeforeCompile=old;material.customProgramCacheKey=key;
 const binding=installMaritimeMaterial(material,{role:'paint'}),mesh=new T.Mesh(new T.BoxGeometry(),material);const hook=material.onBeforeCompile;applyRealisticMaterials(mesh);assert.equal(mesh.material,material);assert.equal(material.onBeforeCompile,hook);const shader=compile(material);assert.equal(shader.uniforms.authored.value,17);assert.match(material.customProgramCacheKey(),/authored/);
 binding.update(frame({wetness:1}),{exposure:0});assert.equal(binding.snapshot.wetness,0);binding.dispose();assert.equal(material.onBeforeCompile,old);assert.equal(material.customProgramCacheKey,key);assert.equal(material.userData.maritimeSurface,undefined);mesh.geometry.dispose();material.dispose();
});

for(const kind of ['offshore','hydroplane'] as const)test(kind+' actual GLB preserves geometry/livery/anchors and excludes rider weather dressing',async()=>{
 const file=kind==='offshore'?'speedboat':'hydroplane',bytes=readFileSync(new URL('../../public/belle/vehicles/'+file+'.glb',import.meta.url)),asset=await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer,'');
 const root=asset.scene,scene=new T.Scene(),rider=new T.Group(),skin=new T.MeshStandardMaterial({name:'Rider cloth'}),body=new T.Mesh(new T.BoxGeometry(),skin);rider.add(body);root.add(rider);scene.add(root);
 const geometry=new Map<T.Mesh,T.BufferGeometry>(),materials=new Map<T.Mesh,T.Material|T.Material[]>();root.traverse(o=>{if(o instanceof T.Mesh){geometry.set(o,o.geometry);materials.set(o,o.material);}});
 const port=root.getObjectByName('Nav_Port')!,starboard=root.getObjectByName('Nav_Starboard')!;assert(port.position.x>0&&starboard.position.x<0);
 const presentation=installBoatMaritime(root,scene,{kind,exclude:[rider]});assert.equal(body.material,skin);for(const [mesh,g]of geometry)assert.equal(mesh.geometry,g);assert(root.getObjectByName('Driver_Eye'));assert(root.getObjectByName('Helm_Wheel'));assert(!port.visible&&!starboard.visible);
 presentation.update(frame({wetness:.9,night:1}),undefined,{moored:false});const diagnostic=getMaritimeDiagnostics(scene).models.find(m=>m.kind==='player-'+kind)!;assert(diagnostic);assert.equal((diagnostic.navigation as {mode:number}).mode,1);
 presentation.dispose();for(const [mesh,m]of materials)assert.equal(mesh.material,m);assert(port.visible&&starboard.visible);assert.equal(getMaritimeDiagnostics(scene).models.length,0);
});
