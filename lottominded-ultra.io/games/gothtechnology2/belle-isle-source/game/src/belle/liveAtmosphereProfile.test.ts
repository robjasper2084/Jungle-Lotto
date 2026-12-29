import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sampleLiveAtmosphere,type LiveAtmosphereProfile} from './liveAtmosphereProfile.ts';
import {detroitSkyAt} from './detroitLiveEarth.ts';
const state=():LiveAtmosphereProfile=>({daylight:0,night:0,solarIntensity:0,lunarIntensity:0,hazeDensity:0});
const profile=(sun:number,moon=.5,cloud=0)=>sampleLiveAtmosphere(sun,moon,cloud,state());
const direct=(p:LiveAtmosphereProfile)=>p.solarIntensity+p.lunarIntensity;
test('one directional light hands off at zero intensity without a horizon flash',()=>{
 for(const cloud of [0,.5,1]){
  assert.equal(direct(profile(0,.5,cloud)),0);
  for(const y of [-1e-6,1e-6])assert.ok(direct(profile(y,.5,cloud))<1e-7);
  assert.equal(profile(.5,.5,cloud).lunarIntensity,0);
  assert.equal(profile(-.5,.5,cloud).solarIntensity,0);
  assert.equal(profile(-.5,-.1,cloud).lunarIntensity,0);
 }
});
test('fog retains near-road clarity and the existing 3.5 km skyline envelope',()=>{
 const amount=(density:number,metres:number)=>1-Math.exp(-((density*metres)**2));
 for(let y=-1;y<=1;y+=.005)for(const cloud of [0,.25,.5,.75,1]){
  const fog=profile(y,.5,cloud).hazeDensity;
  assert.ok(amount(fog,150)<.002);
  assert.ok(amount(fog,3500)>.3&&amount(fog,3500)<.55);
  assert.ok(amount(fog,6500)>amount(fog,3500));
 }
});
test('daylight, artificial night lighting and haze evolve continuously through both solstices',()=>{
 for(const date of ['2026-06-21','2026-12-21']){
  const start=Date.parse(date+'T00:00:00Z');
  for(const cloud of [0,.5,1]){
   let last=profile(detroitSkyAt(start).direction[1],.5,cloud);
   for(let minute=1;minute<=1440;minute++){
    const next=profile(detroitSkyAt(start+minute*60000).direction[1],.5,cloud);
    assert.ok(Math.abs(next.daylight-last.daylight)<.04);
    assert.ok(Math.abs(next.night-last.night)<.04);
    assert.ok(Math.abs(direct(next)-direct(last))<.12);
    assert.ok(Math.abs(next.hazeDensity-last.hazeDensity)<.000002);
    last=next;
   }
  }
 }
});
test('profile reuses caller-owned state and bounds invalid inputs',()=>{
 const out=state();assert.equal(sampleLiveAtmosphere(.4,.4,.2,out),out);
 for(const value of Object.values(sampleLiveAtmosphere(NaN,Infinity,-5,out)))assert.ok(Number.isFinite(value));
 assert.deepEqual(profile(.6,.6,9),profile(.6,.6,1));
 assert.ok(profile(.6,.5,1).solarIntensity<profile(.6,.5,0).solarIntensity);
});
