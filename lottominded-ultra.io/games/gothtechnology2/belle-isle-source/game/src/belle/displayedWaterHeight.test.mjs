import test from 'node:test';
import assert from 'node:assert/strict';
import {DisplayedWaterSurface,fixedWaterPose,newWaterPose,sampleWaterPose} from './displayedWater.ts';
const map={water:[{points:[[10,10],[30,10],[30,30],[10,30]],holes:[[[18,18],[22,18],[22,22],[18,22]]]}],island:[],mainland:[]};
test('height-only queries preserve exact full samples through grid and quality changes',()=>{
 const surface=new DisplayedWaterSurface(map);surface.adaptive=true;
 let seed=2084;const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
 for(let f=0;f<120;f++){
  const x=f%7===0?20:(rand()-.5)*4000,z=f%7===0?20:(rand()-.5)*4000;
  surface.setQuality(['high','automatic','smooth'][f%3]);
  const frame=surface.prepare(f,x,z,f%17===0?0:rand()*9000,true,false,[0,5,17,40,100][f%5]);
  for(let i=0;i<128;i++){
   const px=i<9?frame.centreX+[0,3.125,165,180,194.999999,195,199.999999,200,200.000001][i]*frame.scale:frame.centreX+(rand()-.5)*450*frame.scale;
   const pz=i<9?frame.centreZ:frame.centreZ+(rand()-.5)*450*frame.scale;
   assert(Object.is(surface.height(px,pz),surface.sample(px,pz).height));
  }
 }
 for(const [x,z]of [[10,10],[15,15],[20,20],[18,18],[22,22],[30,30],[-0,0],[NaN,0],[Infinity,0]])assert(Object.is(surface.height(x,z),surface.sample(x,z).height));
});
test('fixed hulls retain exact height, tilt and inland datum',()=>{
 const surface=new DisplayedWaterSurface(map);surface.adaptive=true;
 for(const [x,z]of [[300,950],[15,15],[20,20],[18.1,18.2],[29.8,30.1]]){
  const fixed=fixedWaterPose(surface,x,z,1.3,14,4);
  for(const quality of ['high','automatic','smooth'])for(const offset of [0,168,194,400])for(const altitude of [0,17,40]){
   surface.setQuality(quality);const frame=surface.prepare(offset+7,x+offset,z,offset*.27,true,false,altitude);
   assert.deepEqual(fixed(frame,newWaterPose()),sampleWaterPose(surface,x,z,1.3,14,4));
  }
 }
});
test('height-only probes do not calculate discarded normals, full samples still do',()=>{
 const surface=new DisplayedWaterSurface(map);const frame=surface.prepare(1,300,950,12.3);
 const fixed=fixedWaterPose(surface,300,950,1.3,14,4),original=Math.hypot;let calls=0;
 Math.hypot=(...values)=>{calls++;return original(...values);};
 try{
  surface.height(300.3,950.7);fixed(frame,newWaterPose());assert.equal(calls,0);
  surface.sample(300.3,950.7);assert.equal(calls,1);
 }finally{Math.hypot=original;}
});
test('custom sample accessors and exception identity retain original dispatch',()=>{
 const surface=new DisplayedWaterSurface(map),native=surface.sample,marker={failure:'custom sample'};let reads=0,calls=0;
 Object.defineProperty(surface,'sample',{configurable:true,get(){reads++;return function(x,z,out){calls++;assert.equal(this,surface);assert(out);return {...native.call(this,x,z,out),height:37};};}});
 assert.equal(surface.height(15,15),37);assert.equal(reads,1);assert.equal(calls,1);
 Object.defineProperty(surface,'sample',{configurable:true,value(){throw marker;}});
 assert.throws(()=>surface.height(15,15),error=>error===marker);
 delete surface.sample;assert.equal(surface.height(15,15),1.05);
});
