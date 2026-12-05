import test from 'node:test';
import assert from 'node:assert/strict';
import {WEATHER_CELLS,WeatherState,weatherCellWeight,sampleWeather} from './weatherState.ts';

// Exact original scalar arithmetic: retain the original hypot for all four
// cells as a negative performance control, including their clamped edges.
const unit=n=>Math.max(0,Math.min(1,Number.isFinite(n)?n:0));
function referenceWeight(x,z){
 if(!Number.isFinite(x)||!Number.isFinite(z))return 0;
 let amount=0;
 for(const cell of WEATHER_CELLS){const t=unit(1-Math.hypot(x-cell.x,z-cell.z)/cell.radius);amount=Math.max(amount,t*t*(3-2*t));}
 return .2+.8*amount;
}
function referenceSample(frame,x,y,z){
 const shear=unit((y-10)/290),angle=shear*.28,c=Math.cos(angle),s=Math.sin(angle),speed=1+shear*.6;
 return {rain:frame.rain*referenceWeight(x,z),exposure:1,wetness:frame.wetness,windX:(frame.windX*c-frame.windZ*s)*speed,windZ:(frame.windX*s+frame.windZ*c)*speed,fogDensity:frame.fogDensity,night:frame.night};
}
function fixtures(){
 let seed=2084;const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
 const points=[];
 for(let i=0;i<160000;i++)points.push([-1800+6800*rand(),-1800+4600*rand()]);
 for(const {x,z,radius:r} of WEATHER_CELLS){
  for(let i=0;i<4096;i++){
   const a=i*Math.PI/2048;
   for(const d of [-1.000001,-1,-1e-10,0,1e-10,.999999,1,1.000001])points.push([x+(r+d)*Math.cos(a),z+(r+d)*Math.sin(a)]);
  }
  for(const a of [-1,1])for(const d of [-1e-10,0,1e-10,1,1+1e-10])points.push([x+a*(r+d),z],[x,z+a*(r+d)]);
 }
 for(const x of [NaN,Infinity,-Infinity,Number.MAX_VALUE,-Number.MAX_VALUE,Number.MIN_VALUE,-0,0])for(const z of [NaN,Infinity,-Infinity,Number.MAX_VALUE,-Number.MAX_VALUE,Number.MIN_VALUE,-0,0])points.push([x,z]);
 return {points,rand};
}
test('exact weather field including every cell edge, padding, overlaps and nonfinite inputs',()=>{
 const {points}=fixtures();assert.equal(points.length,291216);
 for(const [x,z] of points)assert(Object.is(weatherCellWeight(x,z),referenceWeight(x,z)),JSON.stringify({x,z}));
});
test('full sample preserves all weather outputs across modes, altitudes, pause and reduced motion',()=>{
 const {points,rand}=fixtures();let checked=0;
 for(const mode of ['clear','rain','storm','fog']){
  const state=new WeatherState({mode});
  for(let j=0;j<100;j++){
   const frame=state.update(.1,{running:j%13!==0,reducedMotion:j%11===0,quality:['high','automatic','smooth'][j%3],night:rand()});
   for(let k=0;k<64;k++){
    const [x,z]=points[Math.floor(rand()*points.length)],y=[-15,0,10,11,35,100,300,800][k%8];
    assert.deepEqual(sampleWeather(frame,x,y,z),referenceSample(frame,x,y,z));checked++;
   }
  }
 }
 assert.equal(checked,25600);
});
test('proven zero-contribution cells omit hypot, active cells retain native distance',()=>{
 const original=Math.hypot;let calls=0;
 Math.hypot=(...args)=>{calls++;return original(...args);};
 try{
  assert.equal(weatherCellWeight(1e6,-1e6),.2);assert.equal(calls,0);
  const {x,z}=WEATHER_CELLS[0];assert.equal(weatherCellWeight(x,z),1);assert.equal(calls,1);
  calls=0;weatherCellWeight(x+WEATHER_CELLS[0].radius,z);assert(calls>0,'keep exact edge arithmetic');
 }finally{Math.hypot=original;}
});
