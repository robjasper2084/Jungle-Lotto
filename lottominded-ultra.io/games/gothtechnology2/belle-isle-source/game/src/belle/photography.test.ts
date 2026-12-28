import test from 'node:test';import assert from 'node:assert/strict';import {captureRect,lensFov,LENSES} from './photoMath.ts';import {companionAnchor} from './companionSafety.ts';
test('3:2 viewfinder stays inside desktop and phone viewports',()=>{for(const [w,h]of[[1920,1080],[1280,720],[390,844],[844,390]]){const f=captureRect(w,h);assert.ok(f.x>=0&&f.y>=0&&f.x+f.w<=w&&f.y+f.h<=h);assert.ok(Math.abs(f.w/f.h-1.5)<1e-8);}});
test('interchangeable lenses change actual optical field of view',()=>{const angles=LENSES.map(l=>lensFov(l.mm));for(let i=1;i<angles.length;i++)assert.ok(angles[i]<angles[i-1]);assert.ok(Math.abs(lensFov(50)-26.9915)<.001);assert.ok(lensFov(35,2)<lensFov(35));});
test('viewfinder crop preserves focal length',()=>{const base=Math.tan(lensFov(85)*Math.PI/360),crop=Math.tan(lensFov(85,1,900,450)*Math.PI/360);assert.ok(Math.abs(crop*.5-base)<1e-10);});
test('dog waits on dry ground while rider flies or crosses water',()=>{const previous={x:2,z:3,headingY:1,speed:1},rider={x:20,z:30,y:40,headingY:2,speed:15};assert.deepEqual(companionAnchor(previous,rider,false,2),{...previous,speed:0});assert.deepEqual(companionAnchor(previous,rider,true,2),{...previous,speed:0});assert.deepEqual(companionAnchor(previous,{...rider,y:2.4},true,2),{x:20,z:30,headingY:2,speed:15});});

import {boundedZoom,exposureScale,shutterDelay} from './photoMath.ts';
import {cockpitTelemetry} from './cockpitTelemetry.ts';
test('zoom and exposure stay bounded and cannot accumulate between frames',()=>{assert.equal(boundedZoom(NaN),1);assert.equal(boundedZoom(-3),1);assert.equal(boundedZoom(12),4);assert.equal(exposureScale(0),1);assert.equal(exposureScale(1),2);assert.equal(exposureScale(-1),.5);assert.equal(exposureScale(99),4);assert.equal(shutterDelay(3),3000);assert.equal(shutterDelay(10),10000);assert.equal(shutterDelay(-1),0);});
test('cockpit reports real speed, compass, landing and obstacle state',()=>{const p={speed:10,height:1.5,heading:Math.PI/2,landed:false,landing:false,boost:false,collision:false,lights:true};assert.deepEqual(cockpitTelemetry(p),{gear:'AUTO',driveState:'DRIVE',throttle:0,speed:22,height:'1.5',bearing:90,compass:'E',mode:'IN FLIGHT',warning:'',lights:true});assert.equal(cockpitTelemetry({...p,heading:0}).compass,'S');assert.equal(cockpitTelemetry({...p,heading:Math.PI}).compass,'N');assert.equal(cockpitTelemetry({...p,speed:-2}).warning,'REVERSE');assert.equal(cockpitTelemetry({...p,collision:true}).warning,'OBSTACLE');assert.equal(cockpitTelemetry({...p,landed:true,height:-.1}).mode,'LANDED');assert.equal(cockpitTelemetry({...p,landed:true,height:-.1}).height,'0.0');});

import {cameraBail,makePhotoGrip} from './photoGrip.ts';

test('camera hands clear both LCD depths, support the focus ring and isolate shutter travel',()=>{
 for(const armored of [true,false]){
  const grip=makePhotoGrip(armored),g=grip.geometry,p=g.attributes.position,press=g.morphAttributes.position![0];
  assert.equal(press.count,p.count);
  let reach=0,support=0,travel=0;
  for(let i=0;i<p.count;i++){
   const x=p.getX(i),y=p.getY(i),z=p.getZ(i),dz=press.getZ(i);
   assert(Number.isFinite(x+y+z+dz));
   if(z>.125)assert(Math.abs(x)>.093||y<-.002,'keep the live monitor clear');
   if(x<0&&z<-.238&&z>-.32&&Math.abs(Math.hypot(x,y)-.071)<.005)support++;
   if(dz>0){
    assert(x>.1&&y>-.07&&y<-.035&&z<-.109,'only the shutter and the index move');
    travel=Math.max(travel,dz);reach++;
   }
  }
  assert(reach>30&&support>30);
  assert(Math.abs(travel-.0045)<.00001);
  g.dispose();grip.material.dispose();
 }
});
test('carrying handles clear the oversized studio reels and keep their grip centred',()=>{
 for(const studio of [false,true]){
  const handle=cameraBail(studio);
  const p=handle.geometry.attributes.position;
  let closest=1;
  assert(-handle.position.y>(studio?.334:.198)+.038);
  for(let i=0;i<p.count;i++)if(Math.abs(p.getZ(i))<.034){
   closest=Math.min(closest,Math.hypot(p.getX(i)+handle.position.x,p.getY(i)+handle.position.y));
  }
  assert(closest>.009&&closest<.016);handle.geometry.dispose();handle.material.dispose();
 }
});
