import test from 'node:test';
import assert from 'node:assert/strict';
import {WorldQuality,dynamicShadowsEnabled} from './worldQuality.ts';
import type {EnvironmentQuality} from './environmentDetail.ts';

function fixture(){
 const details:EnvironmentQuality[]=[],pixels:number[]=[];let device=2;
 const quality=new WorldQuality(value=>details.push(value),value=>pixels.push(value),()=>device);
 return{quality,details,pixels,device(value:number){device=value;}};
}
test('automatic resolution steps leave unchanged world detail pools alone',()=>{
 const f=fixture();f.quality.setQuality('automatic');
 for(const scale of [1,.9,.8,.8])f.quality.setBudget(scale);
 assert.deepEqual(f.details,['automatic']);assert.deepEqual(f.pixels,[1.25,1.125,1]);
 f.quality.setBudget(.7);assert.deepEqual(f.details,['automatic','smooth']);assert.equal(f.pixels.at(-1),.875);
 f.quality.setBudget(.65);assert.deepEqual(f.details,['automatic','smooth']);
 assert.equal(f.quality.requested,'automatic');assert.equal(f.quality.effective,'smooth');
});
test('detail hysteresis prevents repeated rebuilds during gradual recovery',()=>{
 const f=fixture();f.quality.setQuality('automatic');f.quality.setBudget(.75);
 for(const scale of [.8,.75,.84,.76,.8])f.quality.setBudget(scale);
 assert.deepEqual(f.details,['automatic','smooth']);
 f.quality.setBudget(.85);assert.deepEqual(f.details,['automatic','smooth','automatic']);
 for(const scale of [.84,.8,.76])f.quality.setBudget(scale);
 assert.equal(f.details.length,3);assert.equal(f.quality.effective,'automatic');
 f.quality.setBudget(.75);assert.equal(f.quality.effective,'smooth');assert.equal(f.details.length,4);
});
test('explicit High and Smooth retain their authored detail and pixel policies',()=>{
 const f=fixture();f.quality.setQuality('high');f.quality.setBudget(.65);
 assert.equal(f.quality.effective,'high');assert.equal(f.quality.scale,1);assert.deepEqual(f.pixels,[1.5]);
 f.quality.setQuality('smooth');f.quality.setBudget(1);f.quality.setQuality('smooth');
 assert.deepEqual(f.details,['high','smooth']);assert.deepEqual(f.pixels,[1.5,1]);
 f.quality.setQuality('automatic');assert.equal(f.quality.effective,'automatic');assert.equal(f.quality.scale,1);assert.equal(f.pixels.at(-1),1.25);
});

test('iPad flight keeps High world detail while bounding the framebuffer',()=>{
 const {quality,details,pixels}=fixture();
 quality.setQuality('high');
 quality.setTabletFlightView(true);
 quality.setTabletFlightView(true);
 assert.equal(quality.effective,'high');
 assert.equal(dynamicShadowsEnabled(quality.effective),true);
 quality.setTabletFlightView(false);
 assert.deepEqual(details,['high']);
 assert.deepEqual(pixels,[1.5,.72,1.5]);
});
test('DPR changes update resolution without invalidating a stable detail tier',()=>{
 const f=fixture();f.device(1);f.quality.setQuality('automatic');f.quality.setBudget(.9);
 f.device(2);f.quality.setBudget(.9);
 assert.deepEqual(f.details,['automatic']);assert.deepEqual(f.pixels,[1,.9,1.125]);
 for(const value of [NaN,Infinity,-Infinity])f.quality.setBudget(value);
 assert.equal(f.quality.scale,.9);assert.equal(f.pixels.length,3);
});
test('selecting Automatic again clears the previous degraded budget once',()=>{
 const f=fixture();f.quality.setQuality('automatic');f.quality.setBudget(.65);f.quality.setQuality('automatic');
 assert.equal(f.quality.scale,1);assert.equal(f.quality.effective,'automatic');
 assert.deepEqual(f.details,['automatic','smooth','automatic']);
 f.quality.setQuality('automatic');assert.equal(f.details.length,3);assert.equal(f.pixels.length,3);
});

test('Smooth avoids software-heavy dynamic shadows without losing High and Automatic lighting',()=>{
 assert.equal(dynamicShadowsEnabled('smooth'),false);
 assert.equal(dynamicShadowsEnabled('high'),true);
 assert.equal(dynamicShadowsEnabled('automatic'),true);
 const f=fixture();
 f.quality.setQuality('smooth');
 assert.equal(dynamicShadowsEnabled(f.quality.effective),false);
 assert.equal(f.pixels.at(-1),1,'the source frame retains its full authored pixel ratio');
 f.quality.setQuality('high');
 assert.equal(dynamicShadowsEnabled(f.quality.effective),true);
 f.quality.setQuality('automatic');f.quality.setBudget(.7);
 assert.equal(dynamicShadowsEnabled(f.quality.effective),false,'automatic may enter Smooth under sustained load');
 f.quality.setBudget(.9);
 assert.equal(dynamicShadowsEnabled(f.quality.effective),true);
});

// SwiftShader keeps genuine High world geometry, materials and GPU proof.
test('software High retains scene detail with a bounded framebuffer; hardware High stays full',()=>{
 const details:EnvironmentQuality[]=[],pixels:number[]=[];
 const software=new WorldQuality(q=>details.push(q),n=>pixels.push(n),()=>2,true);
 software.setQuality('high');
 assert.equal(software.effective,'high');
 assert.deepEqual(details,['high']);
 assert.deepEqual(pixels,[.7]);
 software.setQuality('automatic');assert.equal(pixels.at(-1),.85);
 software.setQuality('smooth');assert.equal(pixels.at(-1),1);
 const nativePixels:number[]=[];
 const hardware=new WorldQuality(()=>{},n=>nativePixels.push(n),()=>2,false);
 hardware.setQuality('high');hardware.setQuality('automatic');
 assert.deepEqual(nativePixels,[1.5,1.25]);
});

test('adaptive shadow passes stop and resume with the prepared light layout',()=>{
 const states:{draw:boolean;mapped:boolean}[]=[];
 const quality=new WorldQuality((q,mapped)=>states.push({draw:dynamicShadowsEnabled(q),mapped}),()=>{},()=>1);
 quality.setQuality('automatic');
 quality.setBudget(.7);
 quality.setBudget(.65);
 quality.setBudget(.9);
 quality.setBudget(.7);
 quality.setQuality('smooth');
 assert.deepEqual(states,[
  {draw:true,mapped:true},{draw:false,mapped:true},{draw:true,mapped:true},
  {draw:false,mapped:true},{draw:false,mapped:false},
 ]);
});

test('Ultra is opt-in, uses High scene detail and restores exact prior preset policies',()=>{
 const detail:{q:EnvironmentQuality;ultra:boolean}[]=[],pixels:number[]=[];
 const quality=new WorldQuality((q,_mapped,ultra)=>detail.push({q,ultra}),ratio=>pixels.push(ratio),()=>2);
 quality.setQuality('high');quality.setQuality('ultra');quality.setBudget(.25);quality.setQuality('ultra');
 assert.equal(quality.requested,'ultra');assert.equal(quality.effective,'high');assert.equal(quality.ultraActive,true);
 assert.equal(quality.scale,1);assert.deepEqual(pixels,[1.5,2]);
 quality.setTabletFlightView(true);quality.setTabletFlightView(false);quality.setQuality('high');quality.setQuality('smooth');
 assert.deepEqual(pixels,[1.5,2,.72,2,1.5,1]);assert.deepEqual(detail,[{q:'high',ultra:false},{q:'high',ultra:true},{q:'high',ultra:false},{q:'smooth',ultra:false}]);
});
test('Ultra has bounded software, touch and low-DPR policies',()=>{
 const software=new WorldQuality(()=>{},()=>{},()=>2,true);software.setQuality('ultra');
 assert.equal(software.ultraActive,false);assert.equal(software.effective,'high');
 const ratios:number[]=[];const touch=new WorldQuality(()=>{},r=>ratios.push(r),()=>3,false,1.5);
 touch.setQuality('ultra');assert.deepEqual(ratios,[1.5]);
 const desktop:number[]=[];new WorldQuality(()=>{},r=>desktop.push(r),()=>1).setQuality('ultra');assert.deepEqual(desktop,[1.25]);
});

test('Native targets the device ratio without changing world detail or resetting the adaptive budget',()=>{
 const f=fixture();
 f.quality.setDisplayScale('native',3);
 assert.deepEqual(f.pixels,[],'initial display configuration must not build a temporary world tier');
 f.quality.setQuality('high');
 f.quality.setDisplayScale('native',3);
 f.quality.setDisplayScale('preset',3);
 f.quality.setDisplayScale('native',3);
 f.device(1.25);f.quality.setDisplayScale('native',3);
 f.device(2);f.quality.setDisplayScale('native',1.4);
 assert.deepEqual(f.pixels,[2,1.5,2,1.25,1.4]);assert.deepEqual(f.details,['high']);
 f.quality.setQuality('automatic');f.quality.setBudget(.7);
 assert.equal(f.quality.effective,'smooth');
 f.quality.setDisplayScale('native',3);
 assert.equal(f.quality.scale,.7);assert.equal(f.pixels.at(-1),1.4);
 f.quality.setDisplayScale('preset',3);
 assert.equal(f.pixels.at(-1),.875);assert.deepEqual(f.details,['high','automatic','smooth']);
});

test('Apple tablet Native uses the real M1 screen on fixed tiers without changing preset or adaptive budgets',()=>{
 const pixels:number[]=[],details:string[]=[];
 const q=new WorldQuality((tier,_,ultra)=>details.push(ultra?'ultra':tier),ratio=>pixels.push(ratio),()=>2,false,1.5);
 q.setQuality('high');
 q.setDisplayScale('native',3,true);
 assert.deepEqual([1194,740].map(n=>n*pixels.at(-1)!),[2388,1480]);
 q.setQuality('ultra');
 assert.equal(pixels.at(-1),2);
 q.setTabletFlightView(true);q.setTabletFlightView(false);
 q.setDisplayScale('native',1.3,true);
 q.setDisplayScale('preset',3,true);
 q.setDisplayScale('native',3,true);
 q.setQuality('automatic');q.setBudget(.75);
 assert.deepEqual(pixels,[1.5,2,.72,2,1.3,1.5,2,1.5,1.125]);
 assert.deepEqual(details,['high','ultra','automatic','smooth']);
 const software=new WorldQuality(()=>{},n=>pixels.push(n),()=>2,true,1.5);
 software.setDisplayScale('native',3,true);software.setQuality('high');
 assert.equal(pixels.at(-1),.7);
});

test('Native respects touch, flight and software limits and can restore Ultra supersampling',()=>{
 const pixels:number[]=[];
 const touch=new WorldQuality(()=>{},n=>pixels.push(n),()=>3,false,1.5);
 touch.setDisplayScale('native',2);touch.setQuality('ultra');
 touch.setTabletFlightView(true);touch.setTabletFlightView(false);
 assert.deepEqual(pixels,[1.5,.72,1.5]);
 const software=new WorldQuality(()=>{},n=>pixels.push(n),()=>3,true);
 software.setDisplayScale('native',2);software.setQuality('high');
 assert.equal(pixels.at(-1),.7);software.setQuality('automatic');assert.equal(pixels.at(-1),.85);
 const f=fixture();f.device(1);f.quality.setQuality('ultra');
 f.quality.setDisplayScale('native',2);f.quality.setDisplayScale('preset',2);
 assert.deepEqual(f.pixels,[1.25,1,1.25]);
 f.device(3);f.quality.setDisplayScale('native',3);assert.equal(f.pixels.at(-1),2);
 f.device(NaN);f.quality.setDisplayScale('native',3);assert.equal(f.pixels.at(-1),1);
});
