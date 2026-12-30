import test from 'node:test';
import assert from 'node:assert/strict';
import {studioPose} from './studioTour.ts';

test('Scene 02 preserves all 12 Blender cuts, lenses, and evaluated camera positions',()=>{
 const markers=[1,69,157,241,325,409,493,577,661,745,829,913];
 assert.deepEqual(Array.from({length:996},(_,i)=>i+1).filter(frame=>studioPose(frame).first===frame),markers);
 // Reference transforms from Blender's evaluated depsgraph. Include the
 // transition from the exterior to the doorway and two intermediate frames.
 for(const [frame,x,y,z,rx,rz,lens] of [
  [1,1.926017,-17.0688,3.9624,1.605094,-.281286,26],
  [67,4.979323,-7.160525,1.860645,1.656873,-.146753,26],
  [69,5.22594,-3.9624,1.64592,1.590751,-.065639,21],
  [96,5.35807,-1.952296,1.64592,1.596365,.030173,21],
  [724,9.635017,5.070403,6.341493,1.506239,3.033261,24],
  [913,8.926571,15.24,-1.49352,1.514801,-2.731899,22],
  [996,9.077982,14.993112,-1.563624,1.524265,-2.739017,22]
 ]){
  const pose=studioPose(frame);
  assert.ok(Math.hypot(pose.x-x,pose.y-y,pose.z-z)<.000002);
  assert.ok(Math.hypot(pose.rx-rx,pose.ry,pose.rz-rz)<.000002);
  assert.equal(pose.lens,lens);
 }
});

test('all hinges and windows follow the two original linear cycles',()=>{
 for(const f of [1,42,267,540,765,996])assert.equal(studioPose(f).open,0);
 for(const f of [75,230,577,725])assert.equal(studioPose(f).open,1);
 assert.equal(studioPose(53).open,1/3);
 assert.equal(studioPose(745).open,.5);
});
