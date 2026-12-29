import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import * as T from 'three';
import {BoatSpray} from './boatHullSpray.ts';
import {BoatWake} from './boatWake.ts';
import {attachBreakers,indexBreakers} from './breakers.ts';
import {coastalWash} from './coastalWash.ts';
import {getDetroitRiverEnvironment,setDetroitRiverLighting,updateDetroitRiverEnvironment} from './detroitRiverEnvironment.ts';
import {registerDisplayedWater} from './displayedWater.ts';
import {createRiverTraffic} from './riverTraffic.ts';
import {createBeachShelf} from './shorelineDepth.ts';
import {addBeachWater} from './shorelineWater.ts';
import {swimShelf} from './swimShelf.ts';
import {ParkTerrain,type ParkMap} from './terrain.ts';

const map=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8')) as ParkMap;
const terrain={land:(x:number)=>x<0,beaches:[{minX:-4,maxX:0,minZ:-20,maxZ:20,waterside:[{a:[0,-20],b:[0,20]}]}]} as unknown as ParkTerrain;

function compileFixture(material:T.Material,source:'lambert'|'physical'){
 const shader={...T.ShaderLib[source],uniforms:{}} as T.WebGLProgramParametersWithUniforms;
 material.onBeforeCompile(shader,{} as T.WebGLRenderer);
 return shader;
}

test('river-bed materials reuse the authored shelf geometry, depth field, and visibility',()=>{
 const setup=(enabled:boolean)=>{
  const scene=new T.Scene(),river=new T.MeshPhysicalMaterial();
  const original=river.onBeforeCompile;
  const step=swimShelf(scene,terrain,river,()=>0,enabled);
  step(new T.Vector3(8,2,0),1,true);
  const shelf=scene.getObjectByName('Beach sand shelf') as T.Mesh;
  const shelfShader=compileFixture(river,'physical');
  const bedShader=compileFixture(shelf.material as T.Material,'lambert');
  assert(shelf.visible&&river.transparent);
  step(new T.Vector3(1000,2,0),2,true);
  assert.equal(river.onBeforeCompile,original);
  assert(!shelf.visible&&!river.transparent);
  return {scene,shelf,shelfShader,bedShader};
 };
 const original=setup(false),realistic=setup(true);
 assert.deepEqual(realistic.shelf.geometry.getAttribute('position').array,original.shelf.geometry.getAttribute('position').array);
 assert.deepEqual(realistic.shelf.geometry.getIndex()!.array,original.shelf.geometry.getIndex()!.array);
 assert.deepEqual(realistic.shelfShader.uniforms.shelfMap.value.image,original.shelfShader.uniforms.shelfMap.value.image);
 assert.match(original.shelfShader.fragmentShader,/vec3\(\.085,\.45,\.40\)/);
 assert.match(realistic.shelfShader.fragmentShader,/detroitBedTransmission\(\(5\.5\*d\)\/rayCos\)/);
 assert.match(realistic.shelfShader.fragmentShader,/if\(all\(greaterThanEqual\(shelfUv,vec2\(0\.\)\)\)&&all\(lessThanEqual\(shelfUv,vec2\(1\.\)\)\)\)\{\s+float d=texture2D\(shelfMap,shelfUv\)/);
 assert.match(realistic.shelfShader.fragmentShader,/float shallow=1\.-smoothstep\(\.02,\.83,d\);/);
 assert.match(realistic.shelfShader.fragmentShader,/float shelfBlend=shallow\*smoothstep\(0\.,3\.,min\(shelfEdge.x,shelfEdge.y\)\);/);
 assert.match(realistic.shelfShader.fragmentShader,/mix\(gl_FragColor\.rgb,detroitBedScatterColor,shelfBlend\*/);
 assert.match(realistic.shelfShader.fragmentShader,/gl_FragColor\.a=1\.-shelfBlend\*/);
 assert.match(realistic.shelfShader.fragmentShader,/else\{\s+gl_FragColor\.a=1\.-shallow\*\(\.34\+\.42\*facing\);/);
 assert.match(realistic.bedShader.vertexShader,/detroitBedPosition=\(modelMatrix\*vec4\(position,1\.\)\)/);
 assert.match(realistic.bedShader.fragmentShader,/max\(\.78\*exposed,\.94\*gravel\)/);
 assert.match(realistic.bedShader.fragmentShader,/caustic\*clarity\*detroitBedSunlight/);
 const {profile,sunDirection}=getDetroitRiverEnvironment(realistic.scene);
 const {uniforms}=realistic.bedShader;
 assert.equal(uniforms.detroitBedAbsorption.value,profile.absorption);
 assert.equal(realistic.shelfShader.uniforms.detroitBedScattering.value,profile.scattering);
 assert.equal(uniforms.detroitBedSun.value,sunDirection);
 setDetroitRiverLighting(realistic.scene,1,new T.Vector3(0,1,0),1);
 updateDetroitRiverEnvironment(realistic.scene);
 const clearSun=uniforms.detroitBedSunlight.value;
 const clearTurbidity=uniforms.detroitBedTurbidity.value;
 updateDetroitRiverEnvironment(realistic.scene,{rain:.9,wetness:1});
 assert(uniforms.detroitBedSunlight.value<clearSun);
 assert(uniforms.detroitBedTurbidity.value>clearTurbidity);
 updateDetroitRiverEnvironment(realistic.scene,{night:1});
 assert.equal(uniforms.detroitBedSunlight.value,0);
});

test('real shoreline, riprap, fleet, and player foam share live sediment tint with the same masks',()=>{
 function setup(enabled:boolean){
  const scene=new T.Scene();
  const field={texture:new T.Texture(),gridScale:{value:1}};
  const clock={value:0},centre={value:new T.Vector2()},day={value:1};
  coastalWash(scene,map,field,clock,centre,day,enabled);
  const rock=new T.BoxGeometry();
  indexBreakers(scene,[],rock);
  attachBreakers(scene,field.texture,field.gridScale,clock,centre,day,enabled);
  const traffic=createRiverTraffic(scene,map,enabled),wake=new BoatWake(scene,enabled),spray=new BoatSpray(scene,enabled);
  const foam=new Map<string,T.Mesh|T.Points>();
  scene.traverse(object=>{
   if((object instanceof T.Mesh||object instanceof T.Points)&&object.material instanceof T.ShaderMaterial)foam.set(object.name,object);
  });
  return {scene,foam,dispose(){traffic.dispose();wake.dispose();spray.dispose();rock.dispose();field.texture.dispose();}};
 }
 const original=setup(false),realistic=setup(true);
 const {profile}=getDetroitRiverEnvironment(realistic.scene);
 assert.deepEqual([...original.foam.keys()],[...realistic.foam.keys()]);
 for(const name of ['Island shoreline wash','Riprap wave impacts','Persistent hull wake','Hull contact foam and rooster tail'])assert(realistic.foam.has(name));
 assert([...realistic.foam.keys()].some(name=>name.endsWith(' ripple wake')));
 const gradient={
  'Island shoreline wash':'energy*(.22*lace+.78*edge)',
  'Riprap wave impacts':'drop>.5 ? .87+.13*strength',
  'Persistent hull wake':'smoothstep(.1,.64,vAlpha)',
  'Hull contact foam and rooster tail':'smoothstep(.2,.82,vAlpha)*bubbles',
 };
 for(const [name,object] of realistic.foam){
  const material=object.material as T.ShaderMaterial;
  const old=original.foam.get(name)!;
  const oldMaterial=old.material as T.ShaderMaterial;
  assert(!oldMaterial.fragmentShader.includes('detroitFoamColor'),name);
  assert(material.fragmentShader.includes('detroitFoamColor('+(gradient[name as keyof typeof gradient]??'max(churn,.42*arms)')),name);
  assert.equal(material.vertexShader,oldMaterial.vertexShader,name);
  assert.equal(material.depthWrite,oldMaterial.depthWrite,name);
  assert.equal(material.side,oldMaterial.side,name);
  assert.equal(object.geometry.getAttribute('position').count,old.geometry.getAttribute('position').count,name);
  assert.equal(object.geometry.getIndex()?.count,old.geometry.getIndex()?.count,name);
  assert.equal(material.uniforms.detroitFoamTint.value,profile.foamColor,name);
  const dryTint=[...profile.foamColor];
  updateDetroitRiverEnvironment(realistic.scene,{rain:1,wetness:1});
  assert(material.uniforms.detroitFoamTurbidity.value>.7,name);
  assert(material.uniforms.detroitFoamTint.value[2]<dryTint[2],name);
  updateDetroitRiverEnvironment(realistic.scene);
 }
 original.dispose();realistic.dispose();
});

test('preview beach optics preserve the registered shore mask, geometry, and displayed contact',()=>{
 function setup(enabled:boolean){
  const scene=new T.Scene(),surface=registerDisplayedWater(scene,map,new ParkTerrain(map));
  const shelf=createBeachShelf(map,(x,z)=>surface.datum(x,z)===0&&surface.isWater(x,z));
  const beach=addBeachWater(scene,shelf,()=>new T.MeshPhysicalMaterial(),enabled);
  const opaque=new T.MeshPhysicalMaterial(),camera=new T.PerspectiveCamera();
  beach.patchMaterial(opaque);
  camera.position.set(1901,2,184);surface.prepare(1,1901,184,17);beach.update(camera);
  const contact=surface.sample(1901,184);
  const water=scene.children.find(object=>object.name.startsWith('Translucent beach shelf')) as T.Mesh;
  const bed=scene.children.find(object=>object.name.startsWith('Authored submerged beach')) as T.Mesh;
  return {scene,beach,water,bed,contact,opaqueShader:compileFixture(opaque,'physical'),
   waterShader:compileFixture(water.material as T.Material,'physical'),
   bedShader:compileFixture(bed.material as T.Material,'physical'),
   dispose(){beach.dispose();opaque.dispose();}};
 }
 const original=setup(false),realistic=setup(true);
 try{
  assert.deepEqual(realistic.beach.stats,original.beach.stats);
  assert.deepEqual(realistic.contact,original.contact);
  assert.equal(realistic.opaqueShader.fragmentShader,original.opaqueShader.fragmentShader);
  for(const key of ['water','bed'] as const){
   assert.deepEqual(realistic[key].geometry.getAttribute('position').array,original[key].geometry.getAttribute('position').array);
   assert.deepEqual(realistic[key].geometry.getIndex()!.array,original[key].geometry.getIndex()!.array);
  }
  const {waterShader,bedShader}=realistic;
  assert.equal(bedShader.vertexShader,original.bedShader.vertexShader);
  assert.equal(waterShader.vertexShader,original.waterShader.vertexShader);
  for(const shader of [bedShader,waterShader]){
   assert.match(shader.fragmentShader,/if\(beachDepth.y< .5\)discard/);
   assert.deepEqual(shader.uniforms.beachMap0.value.image,original.waterShader.uniforms.beachMap0.value.image);
  }
  assert.match(waterShader.fragmentShader,/detroitBedTransmission\(beachDepth.x\/detroitBedRefractedCosine\(viewCos\)\)/);
  assert.match(waterShader.fragmentShader,/float shoreBlend=1\.-smoothstep\(26\.,36\.,beachDepth.z\)/);
  assert.match(waterShader.fragmentShader,/if\(cameraPosition.y>=riverWorld.y\)/);
  assert.match(waterShader.fragmentShader,/float viewCos=clamp\(abs\(normalize\(cameraPosition-riverWorld\).y\),0\.,1\.\)/);
  assert.match(waterShader.fragmentShader,/float submergedCos=max\(\.15,viewCos\)/);
  assert.equal(waterShader.uniforms.detroitBedScattering.value,getDetroitRiverEnvironment(realistic.scene).profile.scattering);
  assert.match(bedShader.fragmentShader,/vec2 bedXZ=beachBedWorld.xz;/);
  assert.doesNotMatch(bedShader.fragmentShader,/vec3\(\.19,\.085,\.035\)/);
  assert.equal(bedShader.uniforms.detroitBedClock.value,17);
 }finally{original.dispose();realistic.dispose();}
});
