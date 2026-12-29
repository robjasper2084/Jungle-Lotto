import {test} from 'node:test';
import assert from 'node:assert/strict';
import {reportedSnowStrength,allocatePrecipitation} from './snowPrecipitation.ts';
const allocation=()=>({rain:0,snow:0,total:0});
test('falling snow uses reported light, moderate and heavy weather categories',()=>{
 assert.equal(reportedSnowStrength(['-SN'],'Snow'),.25);
 assert.equal(reportedSnowStrength(['SHSN'],'Snow showers'),.6);
 assert.equal(reportedSnowStrength(['+RASN'],'Rain and snow'),.9);
 assert.equal(reportedSnowStrength([],'Light snow'),.25);
 assert.equal(reportedSnowStrength([],'Heavy snowfall'),.9);
 assert.equal(reportedSnowStrength(['+RA'],'Heavy rain'),0);
});
test('blowing or drifting snow alone does not manufacture fresh snowfall',()=>{
 assert.equal(reportedSnowStrength(['BLSN'],'Blowing snow'),0);
 assert.equal(reportedSnowStrength(['DRSN'],'Drifting snow'),0);
 assert.equal(reportedSnowStrength(['BLSN','-SN'],'Blowing snow'),.25);
 assert.equal(reportedSnowStrength([],'Snow depth'),0);
});
test('rain-only retains every original particle count across both quality tiers',()=>{
 const out=allocation();for(const quality of ['smooth','automatic','high'])for(let i=0;i<=1000;i++){
  const r=i/1000,expected=Math.ceil((quality==='smooth'?180:720)*r);
  assert.equal(allocatePrecipitation(r,0,quality,true,out),out);
  assert.deepEqual(out,{rain:expected,snow:0,total:expected});
 }
});
test('mixed precipitation shares a single bounded pool and never double-counts',()=>{
 const out=allocation();for(const quality of ['smooth','high'])for(let r=0;r<=10;r++)for(let s=0;s<=10;s++){
  allocatePrecipitation(r/10,s/10,quality,true,out);
  assert.equal(out.rain+out.snow,out.total);assert.ok(out.total<=(quality==='smooth'?180:720));
  assert.ok(out.rain>=0&&out.snow>=0);
  if(r===0)assert.equal(out.rain,0);if(s===0)assert.equal(out.snow,0);
 }
});
test('shelter, pause, reduced motion and invalid data can suppress all precipitation',()=>{
 const out=allocation();allocatePrecipitation(1,1,'high',false,out);assert.deepEqual(out,allocation());
 allocatePrecipitation(NaN,Infinity,'high',true,out);assert.deepEqual(out,allocation());
 allocatePrecipitation(-1,2,'smooth',true,out);assert.deepEqual(out,{rain:0,snow:180,total:180});
});
