import test from 'node:test';
import assert from 'node:assert/strict';
import {flightCloudLayout,flightCloudOpacity,flightCloudHeightOffset,flightCloudDistanceLimit,cloudDistanceFade,wrapFlightCloud,cloudEnvelope} from './flightCloudModel.ts';
test('world-space cloud field is repeatable, bounded, and provides three altitude bands',()=>{
 const a=flightCloudLayout();assert.deepEqual(a,flightCloudLayout());assert.equal(a.length,28);
 for(const cloud of a){
  assert(cloud.rx>0&&cloud.ry>0&&cloud.rz>0);
  if(cloud.band==='low')assert(cloud.y>200&&cloud.y<400);
  if(cloud.band==='middle')assert(cloud.y>400&&cloud.y<800);
  if(cloud.band==='upper')assert(cloud.y>800&&cloud.y<2500);
  assert.equal(cloudEnvelope(cloud,cloud.x,cloud.y,cloud.z),1);
  assert.equal(cloudEnvelope(cloud,cloud.x+cloud.rx,cloud.y,cloud.z),0);
 }
 for(const band of ['low','middle','upper'] as const)assert(a.some(c=>c.band===band));
});
test('clear preset and ground view do not add local clouds; scattered flight does',()=>{
 for(const band of ['low','middle','upper'] as const){
  assert.equal(flightCloudOpacity(band,.08,.28,.35,0,800),0);
  assert.equal(flightCloudOpacity(band,.73,.92,.35,0,36),0);
  assert(flightCloudOpacity(band,.62,.95,.35,0,800)>0);
  assert(flightCloudOpacity(band,.91,1,.92,1,800)>=flightCloudOpacity(band,.62,.95,.35,0,800));
  assert(flightCloudHeightOffset(band,1,.9)<flightCloudHeightOffset(band,0,.35));
 }
});
test('bounded distance fade, world wrapping and continuous entry envelope',()=>{
 const hi=flightCloudDistanceLimit('high'),low=flightCloudDistanceLimit('smooth');
 assert(hi>low);assert.equal(cloudDistanceFade(0,hi),1);assert.equal(cloudDistanceFade(hi,hi),0);
 assert.equal(wrapFlightCloud(7500),-6500);assert.equal(wrapFlightCloud(14000),0);
 const c=flightCloudLayout()[6];let previous=0;
 for(let i=100;i>=0;i--){const amount=cloudEnvelope(c,c.x+c.rx*i/100,c.y,c.z);assert(amount>=previous-1e-12);previous=amount;}
 assert.equal(previous,1);
});
