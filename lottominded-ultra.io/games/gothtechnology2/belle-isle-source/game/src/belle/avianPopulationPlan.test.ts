import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {BoxGeometry,Group,Mesh,MeshStandardMaterial,PerspectiveCamera,Vector4,Scene,Texture,TextureLoader,type WebGLRenderer} from 'three';
import {applyRealisticMaterials,loadRealisticMaterials} from './realisticMaterials.ts';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {addBirds} from './birds.ts';
import {bridgeMetalPrelude} from './bridgeGameplayWarmupPlan.ts';
import {warmRideShadows} from './rideShadowWarmup.ts';
import {addGulls} from './gulls.ts';
import {inside,segment,type ParkMap,type ParkTerrain} from './terrain.ts';
import {LAKE_SWANS,SHORE_BIRDS,AVIAN_FLIGHT_SECONDS,avianFlightHeight,shoreBirdWander} from './avianPopulationPlan.ts';
import {NATIVE_DIVING_DUCKS,divingDepth,waterfowlPose} from './waterfowlPlan.ts';
const map=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8')) as ParkMap;
test('park pigeons keep their rigs for the next visit and only traverse visible birds and a warmup representative',async t=>{
 const rig=new Group();rig.name='Test pigeon rig';
 const feathers=new MeshStandardMaterial();feathers.name='Pigeon ash feathers';
 const body=new Mesh(new BoxGeometry(),feathers);body.name='Test feathers';rig.add(body);
 t.mock.method(TextureLoader.prototype,'loadAsync',async()=>new Texture());
 await loadRealisticMaterials({capabilities:{getMaxAnisotropy:()=>1}} as WebGLRenderer);
 t.mock.method(GLTFLoader.prototype,'loadAsync',async()=>({scene:rig,animations:[]}));
 const park={...map,roads:[],buildings:[],facilities:undefined,aquarium:undefined,
  landmarks:map.landmarks.filter(site=>site.id==='368854132')};
 const terrain={land:()=>true,obstructed:()=>false,height:()=>2} as unknown as ParkTerrain;
 const scene=new Scene(),flock=await addBirds(scene,park,terrain);
 assert.equal(flock.stats.instances,3);
 const warm=scene.children[0],site=park.landmarks[0];
 assert.equal(warm.userData.warmIslandShaders,true);
 assert.deepEqual(scene.children,[warm]);
 // World dressing sees only the startup representative. A later arrival must
 // draw the same prepared feather material on both resting and flying rigs.
 applyRealisticMaterials(scene);
 const materialOf=(bird:typeof warm)=>(bird.getObjectByName('Test feathers') as Mesh).material as MeshStandardMaterial;
 const prepared=materialOf(warm);assert.equal(prepared.userData.realisticSurface,'feather');
 flock.update(0,site.x,site.z);
 const resting=scene.children.find(bird=>bird!==warm&&bird.name.includes('resting'))!;
 const flight=scene.children.find(bird=>bird.name.includes('flight'))!,rigAtStart=flight.children[0];
 assert.ok(resting.visible&&flight.visible);
 assert.equal(materialOf(resting),prepared);assert.equal(materialOf(flight),prepared);
 // First dry anchor is eleven metres north. Only the flying pigeon is in range here.
 flock.update(1,site.x+75,site.z+11);
 assert.equal(resting.parent,null);
 assert.equal(flight.parent,scene);
 const position=flight.position.clone();
 flock.update(2,site.x+300,site.z);
 assert.deepEqual(scene.children,[warm]);
 assert.equal(warm.visible,false);
 flock.update(100,site.x,site.z);
 assert.equal(flight.parent,scene);
 assert.equal(resting.parent,scene);
 assert.equal(flight.children[0],rigAtStart);
 assert.notDeepEqual(flight.position.toArray(),position.toArray());
});
test('gulls switch between their original meshes and distant billboards as the rider passes',t=>{
 const previousDocument=Object.getOwnPropertyDescriptor(globalThis,'document');
 const paint=new Proxy({},{get:()=>()=>{}});
 Object.defineProperty(globalThis,'document',{configurable:true,value:{createElement:()=>({getContext:()=>paint})}});
 t.after(()=>{if(previousDocument)Object.defineProperty(globalThis,'document',previousDocument);else Reflect.deleteProperty(globalThis,'document');});
 const scene=new Scene(),gulls=addGulls(scene);
 const rigs=()=>scene.children.filter(b=>b.name==='Seagull · circling water');
 const [warm]=rigs();
 gulls.update(0,199,1310);
 const mate=rigs().find(bird=>bird!==warm)!;
 assert.ok(mate.visible);
 assert.equal(gulls.stats.visible,2);
 gulls.update(1,199,1500);
 assert.deepEqual(rigs(),[warm]);
 assert.equal(gulls.stats.visible,0);
 assert.equal(gulls.stats.billboards,2);
 gulls.update(2,199,1310);
 assert.equal(mate.parent,scene);
 assert.equal(gulls.stats.visible,2);
 // Follow the MacArthur pair through a full lap from the bridge midpoint.
 for(let sample=0;sample<=140;sample++){
  gulls.update(3+sample*.5,264,475);
  const riverGulls=rigs().filter(bird=>bird.visible);
  assert.equal(riverGulls.length,2);
  for(const {position:{x,z}} of riverGulls){
   assert(segment(x,z,map.bridge.a,map.bridge.b).d>map.bridge.width/2+2);
   assert(!inside(x,z,map.island)&&!inside(x,z,map.mainland));
  }
 }
});
const waterAt=(x:number,z:number)=>map.water.some(w=>inside(x,z,w.points)&&!w.holes.some(h=>inside(x,z,h)));
const roadClear=(x:number,z:number,margin:number)=>map.roads.every(r=>r.points.slice(1).every((v,i)=>segment(x,z,r.points[i],v).d>r.width/2+margin));
const lakeNames:Record<string,string>={'Lake Tacoma':'420953','Lake Muskoday':'51476983','Lake Okonoka':'420959','Blue Heron Lagoon':'32613819','West Lagoon':'32613549'};
test('twenty individual swan routes across five lakes stay in mapped water and away from roads',()=>{
 assert.equal(LAKE_SWANS.length,20);
 assert.equal(new Set(LAKE_SWANS.map(s=>s.x+':'+s.z)).size,20);
 for(const [name,id]of Object.entries(lakeNames)){
  const lake=map.waterSources!.find(w=>w.id===id)!;
  const residents=LAKE_SWANS.filter(s=>s.habitat===name);
  assert.equal(residents.length,4,name);
  for(const route of residents)for(let sample=0;sample<120;sample++){
   const p=waterfowlPose(route,sample*route.period/120);
   assert(inside(p.x,p.z,lake.points)&&!lake.holes.some(h=>inside(p.x,p.z,h)),name+' water polygon');
   assert(waterAt(p.x,p.z),name+' connected water');
   assert(roadClear(p.x,p.z,1.5),name+' road clearance');
  }
 }
});
test('native diving flocks swim on the mapped river and lake surfaces and return after foraging',()=>{
 assert.deepEqual(new Set(NATIVE_DIVING_DUCKS.map(r=>r.plumage)),new Set(['canvasback','redhead','bufflehead']));
 assert.equal(NATIVE_DIVING_DUCKS.length,38);
 for(const route of NATIVE_DIVING_DUCKS){
  const isLake=route.surfaceY===1.05;
  for(let i=0;i<24;i++){
   const p=waterfowlPose(route,i*route.period/24);
   if(isLake)assert(waterAt(p.x,p.z),route.habitat);
   else assert(!inside(p.x,p.z,map.island)&&!inside(p.x,p.z,map.mainland),route.habitat);
   assert(Math.abs(p.y-route.surfaceY!)<.02);
   assert(roadClear(p.x,p.z,1));
  }
  const depths=Array.from({length:70},(_,i)=>divingDepth(i*.5,route.phase));
  assert(Math.max(...depths)>.9&&Math.min(...depths)===0);
 }
});
test('northern and southern geese occupy safe coast, not the road or race lanes',()=>{
 const geese=SHORE_BIRDS.filter(b=>b.kind==='goose');
 assert.equal(geese.length,32);
 assert.equal(geese.filter(b=>b.sector==='north').length,16);
 assert.equal(geese.filter(b=>b.sector==='south').length,16);
 assert.equal(new Set(geese.map(b=>b.habitat)).size,8);
 for(const b of geese)for(let i=0;i<16;i++){
  const w=shoreBirdWander(b.phase,i*2),x=b.x+w.along,z=b.z+w.across;
  assert(inside(x,z,map.island)&&!waterAt(x,z),b.habitat+' dry land');
  assert(roadClear(x,z,2.7),b.habitat+' drive corridors');
 }
});
test('shoreline waders are restricted to the mapped beach margins',()=>{
 const birds=SHORE_BIRDS.filter(b=>b.kind==='wader');
 assert(birds.length>=12);
 for(const b of birds){
  const beach=map.areas.find(a=>a.kind==='beach'&&a.name===b.habitat)!;
  assert(inside(b.x,b.z,beach.points),b.habitat+' sand');
  assert(roadClear(b.x,b.z,1.7));
  assert(!waterAt(b.x,b.z));
 }
});
test('proximity takeoff and landing remain bounded, finite and nonblocking',()=>{
 for(const kind of ['swan','goose','wader'] as const){
  assert.equal(avianFlightHeight(-1,kind),0);
  assert.equal(avianFlightHeight(0,kind),0);
  assert.equal(avianFlightHeight(AVIAN_FLIGHT_SECONDS,kind),0);
  assert.equal(avianFlightHeight(Number.NaN,kind),0);
  const ys=Array.from({length:80},(_,i)=>avianFlightHeight(i*AVIAN_FLIGHT_SECONDS/80,kind));
  assert(ys.every(y=>Number.isFinite(y)&&y>=0&&y<=5));
  assert(Math.max(...ys)>1.9);
 }
 const idle=shoreBirdWander(3.5,12);
 assert(Math.abs(idle.along)<.28&&Math.abs(idle.across)<.16);
 assert.deepEqual(idle,shoreBirdWander(3.5,12),'animation deterministic; no per-frame random walk');
});

test('covered Metal approach binds both shared gull geometries without advancing the flock or adding a fence',async t=>{
 const prior=Object.getOwnPropertyDescriptor(globalThis,'document');
 const paint=new Proxy({},{get:()=>()=>{}});
 Object.defineProperty(globalThis,'document',{configurable:true,value:{createElement:()=>({getContext:()=>paint})}});
 t.after(()=>{if(prior)Object.defineProperty(globalThis,'document',prior);else Reflect.deleteProperty(globalThis,'document');});
 const scene=new Scene(),gulls=addGulls(scene),rider=new Group(),view=new PerspectiveCamera();
 const {a,b,width}=map.bridge,stations=bridgeMetalPrelude(a,b,[map.spawn.x,map.spawn.z],width);
 const station=stations[1];
 gulls.update(0,station.x,station.z);
 const root=scene.children.find(o=>o.userData.warmIslandShaders)!;
 const meshes:Mesh[]=[];
 root.traverse(o=>{if(o instanceof Mesh)meshes.push(o);});
 assert.equal(meshes.length,3);
 assert.equal(root.visible,false);
 assert.equal(gulls.stats.visible,0);
 const original=meshes.map(m=>m.frustumCulled);
 const stats={...gulls.stats},position=root.position.clone(),children=scene.children.slice();
 const failure=new Error('covered colour fault');
 let visible=false,fail=false,draws=0,fences=0;
 const restored=()=>{
  assert.deepEqual(meshes.map(m=>m.frustumCulled),original);
  assert.equal(root.visible,false);
  assert.ok(root.position.equals(position));
  assert.deepEqual(scene.children,children);
  assert.deepEqual(gulls.stats,stats);
 };
 const renderer={
  renderBufferDirect(){},shadowMap:{enabled:false},getRenderTarget:()=>null,getActiveCubeFace:()=>0,getActiveMipmapLevel:()=>0,
  getScissor:(v:Vector4)=>v,getScissorTest:()=>false,setScissor(){},setScissorTest(){},setRenderTarget(){},
  getContext:()=>({isContextLost:()=>false,fenceSync(){restored();fences++;return {};},clientWaitSync:()=>1,ALREADY_SIGNALED:1,flush(){},deleteSync(){}}),
  render(){
   draws++;
   assert.equal(root.visible,visible);
   if(visible)assert.ok(meshes.every(m=>!m.frustumCulled));
   if(fail)throw failure;
  }
 };
 const prepare=(point:typeof station,desktop=true,full=true)=>warmRideShadows(renderer as unknown as WebGLRenderer,scene,rider,point.x,point.z,view,full,false,false,desktop);
 await prepare(station,false);
 await prepare(station,true,false);
 for(const point of stations){visible=point===station;await prepare(point);}
 assert.equal(draws,stations.length+2);assert.equal(fences,draws);
 visible=fail=true;await assert.rejects(prepare(station),e=>e===failure);restored();
 assert.equal(fences,draws-1);
 // The live bird at the measured first-use position must use the same buffers.
 gulls.update(1,228,412);
 assert.equal(gulls.stats.visible,2);
 const active:Mesh[]=[];
 scene.traverseVisible(o=>{if(o instanceof Mesh&&o.material===meshes[0].material)active.push(o);});
 assert.equal(active.length,6);
 for(let i=0;i<active.length;i++)assert.equal(active[i].geometry,meshes[i%3].geometry);
});
