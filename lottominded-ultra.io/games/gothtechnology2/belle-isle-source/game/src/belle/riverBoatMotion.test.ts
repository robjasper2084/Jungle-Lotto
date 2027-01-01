import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from 'three';
import {RiverBoatMotion,RiverFoamGrid} from './riverBoatMotion.ts';
import {WaterWakeGrid} from './waterContactGeometry.ts';
import {WATER_CELL} from './displayedWater.ts';
import {DisplayedWaterSurface,displayedRiverVertex,newWaterPose} from './displayedWater.ts';
import {createRiverTraffic} from './riverTraffic.ts';
import {makeRiverTraffic,vesselPose} from './riverTrafficPlan.ts';
import type {ParkMap} from './terrain.ts';

const map=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8')) as ParkMap;
const fleet=makeRiverTraffic(map);

test('four classes use speed-dependent wash and bounded attitude relative to the displayed river',()=>{
 const contact={...newWaterPose(),height:.032,pitch:-.011,roll:.01};
 const kinds=new Set<string>();
 for(const vessel of fleet){
  const motion=new RiverBoatMotion(vessel);
  const slow=new RiverBoatMotion({...vessel,speed:vessel.speed*.5});
  if(vessel.anchored)assert.equal(motion.power,0);
  else{assert(motion.power>slow.power&&motion.power<1);kinds.add(vessel.kind);}
  for(let i=0;i<90;i++){
   motion.update(contact,i/6,false);
   assert(Math.abs(motion.pitch-contact.pitch)*vessel.length*.5<.083);
   assert(Math.abs(motion.roll-contact.roll)*vessel.width*.5<.025);
  }
  motion.update(contact,3,true);
  assert.equal(motion.pitch,contact.pitch);assert.equal(motion.roll,contact.roll);
 }
 assert.equal(kinds.size,4);
});

test('bow and stern share one bounded draw and both follow the exact wave triangles at all headings',()=>{
 const v=fleet[0],motion=new RiverBoatMotion(v),surface=new DisplayedWaterSurface(map);
 surface.adaptive=true;
 const grid=new RiverFoamGrid(motion,240,143,true),g=grid.geometry;
 const p=g.attributes.position,tag=g.attributes.forePatch,index=g.index!;
 try{
  for(const heading of [0,.85,1.59,2.8,4.5]){
   const frame=surface.prepare(1,0,0,5,true,false,0);
   const dx=Math.sin(heading),dz=Math.cos(heading);
   grid.update(-93*dx,-93*dz,97*dx,97*dz,heading,surface);
   assert(g.drawRange.count>12&&g.drawRange.count<=index.count);
   assert.equal(g.index,index);assert.equal(g.attributes.position,p);
   const patches=new Set<number>();
   for(let i=0;i<g.drawRange.count;i+=3){
    const tag0=tag.getX(index.getX(i));patches.add(tag0);
    let x=0,y=0,z=0;
    for(let k=0;k<3;k++){
     const j=index.getX(i+k);assert.equal(tag.getX(j),tag0);
     x+=p.getX(j)/3;z+=p.getZ(j)/3;
     y+=(p.getY(j)+displayedRiverVertex(p.getX(j),p.getZ(j),frame))/3;
    }
    assert(Math.abs(y-surface.height(x,z)-.012)<1e-6);
   }
   assert.equal(patches.size,2);
  }
  surface.setQuality('smooth');
  grid.update(0,0,0,190,0,surface);
  assert.equal(g.drawRange.count,12);
 }finally{grid.dispose();}
});

test('wake patches retain their triangle layout across whole-cell translations',()=>{
 const surface=new DisplayedWaterSurface(map),grid=new WaterWakeGrid(90,28,true);
 const g=grid.geometry,index=g.index!,position=g.getAttribute('position') as T.BufferAttribute;
 try{
  const frame=surface.prepare(1,0,0,5,true,false,0);
  const step=WATER_CELL*(frame.scale??1);
  const update=(x:number,heading=0)=>grid.update(x,20.25,heading,90,28,surface);
  update(.25);
  const version=index.version,count=g.drawRange.count,x=position.getX(0),first=position.version;
  assert(count>6);
  const original=index.array.slice(0,count);
  update(.25+step);
  assert(Math.abs(position.getX(0)-x-step)<1e-5);
  assert(position.version>first);
  assert.equal(index.version,version);
  assert.deepEqual(index.array.slice(0,count),original);
  update(.25,.83);
  assert(index.version>version);
  update(900);
  const flat=index.version;
  assert.deepEqual(Array.from(index.array.slice(0,g.drawRange.count)),[0,2,1,1,2,3]);
  update(901);
  assert.equal(index.version,flat);
  update(.25);
  assert(index.version>flat);
  assert.deepEqual(index.array.slice(0,g.drawRange.count),original);
 }finally{g.dispose();}
});

test('moving a wake reuses indices until either patch changes shape',()=>{
 const motion=new RiverBoatMotion(fleet[0]),surface=new DisplayedWaterSurface(map);
 surface.adaptive=true;
 const grid=new RiverFoamGrid(motion,90,28,true),g=grid.geometry;
 const index=g.index!,position=g.getAttribute('position') as T.BufferAttribute;
 try{
  surface.prepare(1,0,0,5,true,false,0);
  grid.update(800,800,800,900,0,surface);
  const flatVersion=index.version,positions=position.version,x=position.getX(0);
  const flat=Array.from(index.array.slice(0,g.drawRange.count));
  assert.equal(flat.length,12);
  grid.update(801,800,801,900,0,surface);
  assert.notEqual(position.getX(0),x);
  assert(position.version>positions);
  assert.equal(index.version,flatVersion);
  assert.deepEqual(Array.from(index.array.slice(0,g.drawRange.count)),flat);
  grid.update(0,0,0,100,0,surface);
  assert(index.version>flatVersion&&g.drawRange.count>12);
  const nearVersion=index.version;
  grid.update(0,0,800,900,0,surface);
  assert(index.version>nearVersion);
  grid.update(800,800,800,900,0,surface);
  assert.deepEqual(Array.from(index.array.slice(0,g.drawRange.count)),flat);
 }finally{grid.dispose();}
});

test('distant wakes upload together and preserve the live vertex stream on every near/far transition',()=>{
 const motion=new RiverBoatMotion(fleet[0]),surface=new DisplayedWaterSurface(map);
 surface.adaptive=true;
 const grid=new RiverFoamGrid(motion,240,143,true),g=grid.geometry;
 const stern=new WaterWakeGrid(240,143,true),bow=new WaterWakeGrid(motion.bowLength,motion.bowBreadth,true);
 const position=g.getAttribute('position') as T.BufferAttribute,tag=g.getAttribute('forePatch'),index=g.index!;
 // Apply only the requested ranges to separate buffers, as in WebGLAttributes.
 const gpuPosition=new Float32Array(position.array.length),gpuIndex=new Uint32Array(index.array.length);
 function upload(input:T.BufferAttribute,out:Float32Array|Uint32Array){
  for(const {start,count} of input.updateRanges)out.set(input.array.subarray(start,start+count),start);
  input.clearUpdateRanges();
 }
 try{
  surface.prepare(1,0,0,5,true,false,0);
  for(const [sx,bx,heading] of [[800,900,0],[801,901,0],[0,901,.85],[0,100,1.3],[800,12,.4],[0,70,3.7],[802,905,0]]){
   grid.update(sx,8,bx,24,heading,surface);
   stern.update(sx,8,heading,240,143,surface);
   bow.update(bx,24,heading,motion.bowLength,motion.bowBreadth,surface);
   if(g.drawRange.count===12)assert.deepEqual(position.updateRanges,[{start:0,count:24}]);
   upload(position,gpuPosition);upload(index,gpuIndex);
   let n=0;
   for(const source of [stern,bow]){
    const patch=source.geometry,original=patch.getAttribute('position').array;
    for(let j=0;j<patch.drawRange.count;j++){
     const before=patch.index!.getX(j),after=gpuIndex[n++];
     assert.equal(tag.getX(after),Number(source===bow));
     for(let k=0;k<3;k++)assert.equal(gpuPosition[after*3+k],original[before*3+k]);
    }
   }
   assert.equal(n,g.drawRange.count);
  }
  assert(index.array instanceof Uint16Array);
  const wide=new RiverFoamGrid(motion,550,230,true);
  try{assert(wide.geometry.index!.array instanceof Uint32Array);}finally{wide.dispose();}
 }finally{grid.dispose();stern.geometry.dispose();bow.geometry.dispose();}
});

test('all traffic holds attitude and foam while paused and switches navigation lamps at dusk',()=>{
 const scene=new T.Scene(),traffic=createRiverTraffic(scene,map);
 try{
  for(const v of fleet){
   const p=vesselPose(v,0,0,0,{x:0,z:0,heading:0,speed:0,fade:0,visible:false});
   traffic.update(0,p.x,p.z,0,1);
   const hull=scene.getObjectByName(v.id)!,lights=hull.getObjectByName('Maritime sector navigation lamps')!;
   const foam=scene.getObjectByName(v.id+' ripple wake') as T.Mesh<T.BufferGeometry,T.ShaderMaterial>;
   assert.equal(foam.visible,!v.anchored);assert(!lights.visible);
   const time=foam.material.uniforms.time.value,transform=hull.matrixWorld.clone();
   traffic.update(8,p.x,p.z,1,.16,false);
   assert(lights.visible);assert(hull.matrixWorld.equals(transform));assert.equal(foam.material.uniforms.time.value,time);
  }
 }finally{traffic.dispose();}
});
