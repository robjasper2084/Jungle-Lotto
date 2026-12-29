import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from 'three';
import {RideCore} from '../../runtime/ride-core/src/ridecore.ts';
import {ParkTerrain,type ParkMap,segment} from './terrain.ts';
import {districtCollisionBuildings,districts} from './detroitGround.ts';
import {fitStreetBuilding,streetVariantFits} from './detroitAssets.ts';
import {JEFFERSON_BUILDING_IDS,planJeffersonBuildings,registerJeffersonBuildingSolids} from './jeffersonBuildings.ts';
import {SERENGETI_VISIT,SERENGETI_BLOCK_IDS,installSerengetiBlock,streetFurniture,streetPoint} from './serengetiBlock.ts';
import {nearSerengeti,SERENGETI_ARRIVAL as at,SERENGETI_DOOR as door} from './serengetiExterior.ts';

const map=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8')) as ParkMap;
const terrain=new ParkTerrain(map,true);
registerJeffersonBuildingSolids(terrain,planJeffersonBuildings(map,(x,z)=>terrain.height(x,z)));
const original=terrain.boxes.slice();
const block=installSerengetiBlock(new T.Scene(),terrain);

test('six unique replacements preserve original buildings, street variants and collision coverage',()=>{
 const plots=districts.buildings.filter(b=>SERENGETI_BLOCK_IDS.has(b.id));
 assert.equal(plots.length,6);assert.equal(new Set(plots.map(b=>b.id)).size,6);
 for(const p of plots){
  assert.ok(districtCollisionBuildings.includes(p)&&!JEFFERSON_BUILDING_IDS.has(p.id));
  const [x,z]=p.points[0];
  assert.ok(terrain.obstructed(x,z,.15));
 }
 assert.ok(original.every((b,i)=>b===terrain.boxes[i]));
 assert.equal(terrain.boxes.length,original.length+streetFurniture(2).length);
 const all=new Set([...JEFFERSON_BUILDING_IDS,...SERENGETI_BLOCK_IDS]);
 const fits=districts.buildings.filter(b=>!b.holes?.length).map(fitStreetBuilding).filter((b):b is NonNullable<typeof b>=>!!b);
 for(let variant=0;variant<4;variant++){
  assert.deepEqual(streetVariantFits(fits,variant,all),streetVariantFits(fits,variant,JEFFERSON_BUILDING_IDS).filter(f=>!SERENGETI_BLOCK_IDS.has(f.id)));
 }
});

test('the real Guide arrival can dismount and walk to the door and stop',()=>{
 assert.ok(terrain.land(at.x,at.z)&&!terrain.obstructed(at.x,at.z,1.2));
 const core=new RideCore(terrain,{spawn:{position:{x:at.x,y:terrain.height(at.x,at.z),z:at.z},headingY:at.yaw}});
 core.advance(1/60,{dismount:true,instantDismount:true});
 const p=core.current;
 assert.equal(p.footBlend,1);assert.equal(nearSerengeti(p.x,p.z),false);
 for(let n=0;n<270;n++)core.advance(1/60,{throttle:Math.hypot(p.x-door.x,p.z-door.z)>3?1:0});
 assert.ok(nearSerengeti(p.x,p.z)&&Math.abs(p.speed)<.8&&p.footBlend>.95);
 assert.ok(!terrain.obstructed(p.x,p.z,.45)&&terrain.roadContact.height(p.x,p.z,2)>2.05);
});

test('furniture keeps both street lanes, the entrance and courtyard path clear',()=>{
 for(const {points} of streetFurniture(2))for(const [x,z] of points!){
  assert.ok(!nearSerengeti(x,z));
  for(const street of districts.roads.filter(r=>r.name==='Meldrum'||r.name==='Jefferson')){
   for(let j=1;j<street.points.length;j++){
    assert.ok(segment(x,z,street.points[j-1],street.points[j]).d>street.width/2+.2,street.id);
   }
  }
 }
 for(let u=-25;u<76;u+=.5)assert.ok(!terrain.obstructed(...streetPoint(u,-3),.65),'shop walk '+u);
 for(let v=-3;v<46;v+=.5)assert.ok(!terrain.obstructed(...streetPoint(10.4,v),.65),'court '+v);
});

test('bounded opaque batches and emissive night cycle need no new light passes',()=>{
 let meshes=0,faces=0;
 block.traverse(m=>{
  assert.ok(!(m instanceof T.Light));if(!(m instanceof T.Mesh))return;
  meshes++;assert.ok(!m.material.transparent);
  const g=m.geometry as T.BufferGeometry;
  for(const attr of Object.values(g.attributes))assert.ok(attr.array.every(Number.isFinite));
  if(g.index)assert.ok(g.index.array.every(i=>i<g.attributes.position.count));
  faces+=(g.index?.count??g.attributes.position.count)/3;
 });
 assert.equal(meshes,10);assert.ok(faces>0&&faces<55000);
 const lamp=block.getObjectByName('East Jefferson · warm interiors and lanterns') as T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>;
 block.updateLighting(0);const day=lamp.material.emissiveIntensity;
 block.updateLighting(1);assert.ok(lamp.material.emissiveIntensity>day);
});

import {entranceMotion} from './serengetiVenue.ts';

function walkPoint(across:number,depth:number,footBlend=1){
 const [x,z]=streetPoint(across,-depth);
 return {x,z,footBlend};
}
test('Guide arrival walks through an open door within 20 seconds even at slow presentation rates',()=>{
 const {x,z,yaw}=SERENGETI_VISIT;
 assert.ok(terrain.land(x,z)&&!terrain.obstructed(x,z,1.2)&&!nearSerengeti(x,z));
 assert.ok(Math.abs(Math.hypot(at.x-door.x,at.z-door.z)-10)<.001);
 for(const fps of [60,30,10,5,3,2]){
  const core=new RideCore(terrain,{spawn:{position:{x,y:terrain.height(x,z),z},headingY:yaw}});
  core.advance(1/60,{dismount:true,instantDismount:true});
  const motion=entranceMotion(),dt=Math.min(1/fps,.05);
  const p=core.current;
  let prepared=false,entered=false;
  for(let i=0;i<20*fps;i++){
   core.advance(dt,{throttle:1,facingYaw:yaw});
   const r=motion.step(p,nearSerengeti(p.x,p.z),dt);
   if(r.prepare)prepared=true;
   if(!r.entry)continue;
   assert.ok(r.opening>.98&&prepared&&p.speed>1);
   assert.equal(r.entry,'left');
   entered=true;break;
  }
  assert.ok(entered,'missed entry at '+fps+' fps');
 }
});
test('Sidewalk dismount and continuous forward motion open the doors and enter without a stop or key',()=>{
 const core=new RideCore(terrain,{spawn:{position:{x:at.x,y:terrain.height(at.x,at.z),z:at.z},headingY:at.yaw}});
 core.advance(1/60,{dismount:true,instantDismount:true});
 const motion=entranceMotion(),events:string[]=[];
 let prepared=false,swung=false;
 for(let i=0;i<330;i++){
  core.advance(1/60,{throttle:1});
  const p=core.current,r=motion.step(p,nearSerengeti(p.x,p.z),1/60);
  if(r.prepare)prepared=true;
  if(r.opening>.05&&r.opening<.95)swung=true;
  if(r.entry){
   assert.ok(p.speed>1&&swung&&prepared&&r.opening>.98);events.push(r.entry);
   motion.returned();
  }
 }
 assert.deepEqual(events,['left']);
});
test('both entrances rearm after stepping away, never during an exit or lateral pass',()=>{
 for(const across of [-1.1,1.1]){
  const motion=entranceMotion(),side=across>0?'left':'right';
  const step=(depth:number)=>motion.step(walkPoint(across,depth),depth<4,.3);
  assert.equal(step(3.5).entry,undefined);
  assert.equal(step(1.8).opening,1);
  assert.equal(step(.68).entry,side);
  motion.returned();
  for(const d of [.68,.49,.61,1.8])assert.equal(step(d).entry,undefined);
  step(2.8);assert.equal(step(.6).entry,side);
  assert.equal(step(5).entry,undefined);step(6);assert.equal(step(7).opening,0);
 }
 const motion=entranceMotion();
 for(let u=-3;u<=3;u+=.08)assert.equal(motion.step(walkPoint(u,.65),true,.05).entry,undefined);
});
test('window shoppers, blocked riders, flyovers and the center pier never enter',()=>{
 for(const [u,blend,eligible] of [[2.35,1,1],[0,1,1],[1.1,0,1],[-1.1,1,0]]){
  const motion=entranceMotion();
  for(let d=4;d>.3;d-=.05)assert.equal(motion.step(walkPoint(u,d,blend),!!eligible,.02).entry,undefined);
 }
 const motion=entranceMotion();
 motion.step(walkPoint(-1.1,3),true,.05);motion.step(walkPoint(-1.1,.6),true,.05);
 assert.equal(motion.step(walkPoint(-1.1,2),true,.6).entry,undefined);
});

test('gallery document keeps the payload as bytes and distinguishes WebGL from photos',async()=>{
 const {galleryDocument}=await import('./serengetiVenue.ts');
 const lead=new Uint8Array(189016);lead.set([226,128,162],189013);
 const middle=new Uint8Array(11747672-189016-6).fill(97);
 middle.set(new TextEncoder().encode(' autofocus'),192461-189016-6);
 const ready="window.parent.postMessage('serengeti:ready','*');";
 const tail='💡</script></html>';
 const original=new Blob([lead,'<body>',middle,ready,tail]);
 for(const side of ['left','right'] as const){
  const html=await galleryDocument(original,side);
  assert.equal(html.type,'text/html;charset=utf-8');
  const tag='<body data-entry="'+side+'">';
  assert.equal(await html.slice(189013,189016+tag.length).text(),'•'+tag);
  const opening=await html.slice(189016,193000).text();
  assert.match(opening,/min-width:48px;min-height:48px/);
  assert.ok(!opening.includes(' autofocus'));
  const end=html.size-new Blob(["window.parent.postMessage(photo?'serengeti:stills':'serengeti:ready','*');",tail]).size;
  assert.equal(await html.slice(end-1).text(),"awindow.parent.postMessage(photo?'serengeti:stills':'serengeti:ready','*');"+tail);
 }
 await assert.rejects(galleryDocument(new Blob(['<head>']), 'left'),/Unexpected gallery template/);
 await assert.rejects(galleryDocument(new Blob([lead,'<body>',middle,'changed']),'right'),/Unexpected gallery template/);
});
test('static block still follows its parent in world space',()=>{
 block.updateMatrixWorld(true);
 const positions:T.Matrix4[]=[];
 block.traverse(o=>{assert.equal(o.matrixAutoUpdate,false);positions.push(o.matrixWorld.clone());});
 const before=block.parent!.position.x;
 try{
  block.parent!.position.x+=5;
  block.parent!.updateMatrixWorld(true);
  let i=0;
  block.traverse(o=>{assert.ok(Math.abs(o.matrixWorld.elements[12]-positions[i++].elements[12]-5)<.0001);});
 }finally{block.parent!.position.x=before;block.parent!.updateMatrixWorld(true);}
});
