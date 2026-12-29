import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {prepareStrikePoint,strikePoint} from './breakers.ts';
import {DisplayedWaterSurface,displayedRiverVertex} from './displayedWater.ts';
import {riverWaveHeight} from './riverWaves.ts';

import {coastPlan} from './coastalWash.ts';
import {readFileSync} from 'node:fs';

test('Every closed island edge has continuous reachable foam and fits the fixed pool',()=>{
 const map=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8'));
 const plan=coastPlan(map),near:typeof plan.rings[0]['strips']=[];
 assert.equal(plan.rings.length,map.outerIslets.length+1);
 for(const {metres,strips} of plan.rings){
  let checked=0,peak=0;
  for(let i=0;i<strips.length;i++){
   const s=strips[i],next=strips[(i+1)%strips.length];
   s.b.forEach((n,j)=>assert(Math.abs(n-next.a[j])<1e-7));
   const span=Math.hypot(s.b[0]-s.a[0],s.b[1]-s.a[1]);
   checked+=span;assert(span<=7.00001);
   plan.near(s.x+s.a[2]*9,s.z+s.a[3]*9,near);
   assert(near.includes(s));assert(near.length<=plan.max);peak=Math.max(peak,near.length);
  }
  assert(Math.abs(checked-metres)<.001);
  console.log('Coast coverage',metres,'m',strips.length,'segments, peak',peak);
 }
});

test('Spray needs exposed stone crossing the waterline and faces outwards',()=>{
 const g=new T.BoxGeometry(1,1,1);
 const stone={x:0,y:0,z:0,sx:2,sy:1,sz:1,yaw:0,color:0};
 const hit=()=>strikePoint({stone,nx:1,nz:0},g);
 assert.equal(hit()![0],1);
 stone.y=2;assert.equal(hit(),null);
 stone.y=-2;assert.equal(hit(),null);g.dispose();
});
test('Cached wake and hull heights are bit-identical through view and clock changes',()=>{
 const water=new DisplayedWaterSurface({water:[],island:[],mainland:[]});water.adaptive=true;
 for(const time of [6,33,5,0,9,3600])for(const y of [44,27,0]){
  const f=water.prepare(time,3600,555,time,true,false,y),cell=3.125*f.scale!;
  const ox=f.centreX-64*cell,oz=f.centreZ-64*cell;
  for(let n=0;n<3000;n++){
   const x=ox+((n*.342)%128)*cell,z=oz+((n*.271)%128)*cell;
   const gx=(x-ox)/cell,gz=(z-oz)/cell,bx=ox+Math.floor(gx)*cell,bz=oz+Math.floor(gz)*cell;
   const u=gx%1,v=gz%1,a=displayedRiverVertex(bx,bz,f),b=displayedRiverVertex(bx+cell,bz,f),
    c=displayedRiverVertex(bx,bz+cell,f),d=displayedRiverVertex(bx+cell,bz+cell,f);
   const expect=u+v<=1?a+(b-a)*u+(c-a)*v:d+(c-d)*(1-u)+(b-d)*(1-v);
   assert.equal(water.height(x,z),expect);
  }
 }
});

test('Altitude redistributes river triangles while preserving the shared edge and hull probes',()=>{
 const surface=new DisplayedWaterSurface({water:[],island:[],mainland:[]});
 surface.adaptive=true;
 for(const y of [1,12,32,120]){
  const f=surface.prepare(y,400,212,40,true,false,y),scale=f.scale!;
  const cell=3.125*scale;
  if(y===1)assert.equal(cell,2);
  for(let i=-64;i<64;i++){
   const x=f.centreX+i*cell,z=f.centreZ;
   assert(Math.abs(riverWaveHeight(x,z,40))<=.2);
   const expect=.5*displayedRiverVertex(x,z,f)+.25*(displayedRiverVertex(x+cell,z,f)+displayedRiverVertex(x,z+cell,f));
   assert(Math.abs(surface.height(x+.25*cell,z+.25*cell)-expect)<1e-9);
  }
  assert.equal(surface.height(f.centreX+201*scale,f.centreZ),0);
 }
});

test('prepared shoreline contacts preserve directed edge hits for indexed, split and pitched stones',()=>{
 const indexed=new T.BoxGeometry(1.3,.9,.8),split=indexed.toNonIndexed();
 const fromIndexed=prepareStrikePoint(indexed),fromSplit=prepareStrikePoint(split);
 for(const x of [0,-2.75,114.32])for(const z of [-303,2,944.6])for(const y of [-1.3,-.3,0,.25,1.4]){
  const stone={x,y,z,sx:1.4,sy:1.6,sz:1.2,yaw:(x+z)*.12,color:0};
  for(const [nx,nz] of [[1,0],[0,1],[.8,.6],[-.6,.8]]){
   const rock={stone,nx,nz};
   assert.deepEqual(fromSplit(rock),fromIndexed(rock));
   const hit=fromIndexed(rock);
   assert(hit===null||hit[2]===nx&&hit[3]===nz);
  }
 }
 indexed.dispose();split.dispose();
});
