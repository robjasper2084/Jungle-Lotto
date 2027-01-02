import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Bone,Group,Quaternion,Vector3} from 'three';
import {calibrateLimb,jointPositions,readUpdatedWorldQuaternion,solveLimb,solveAnatomicalLimb} from '../../runtime/ride-core/src/limbIK.ts';

function rig(adapter,spacer){
  const root=new Group(),upper=new Bone(),knee=new Bone(),foot=new Bone(),toe=new Bone(),extra=new Bone();
  root.add(upper);
  if(spacer){upper.add(extra);extra.position.y=-.12;extra.add(knee);}else upper.add(knee);
  knee.add(foot);foot.add(toe);
  upper.position.set(.2,1.3,.3);knee.position.set(.03,-.48,.07);foot.position.set(.02,-.44,-.09);toe.position.z=.12;
  let reads=0;
  // The delegating getters force independent world queries in the reference rig.
  if(adapter)for(const bone of [root,upper,knee,foot]){
    const read=bone.getWorldPosition,orient=bone.getWorldQuaternion;
    bone.getWorldPosition=function(v){reads++;return read.call(this,v);};
    bone.getWorldQuaternion=function(q){reads++;return orient.call(this,q);};
  }
  return {root,upper,knee,foot,toe,extra,reads:()=>reads};
}

for(const spacer of [false,true])test('world transforms match independent reads through moving parents, spacer='+spacer,()=>{
  const actual=rig(false,spacer),reference=rig(true,spacer);
  const hint=new Vector3(0,0,1),normal=new Vector3(1,0,0);
  const a=calibrateLimb(actual,normal),b=calibrateLimb(reference,normal);
  assert.deepEqual(a,b);
  for(let i=0;i<40;i++){
    const target=new Vector3(.3,.15+i*.01,Math.sin(i)*.13);
    if(i===7)target.y=NaN;
    const rot=i%3===1?undefined:new Quaternion().setFromAxisAngle(normal,i*.02);
    for(const r of [actual,reference]){
      r.root.position.x=Math.cos(i)*.1;r.root.rotation.set(.01*i,-.02*i,.04*i);
      r.root.scale.set(1+.002*i,.99,1.05);
      if(i%2)solveLimb(r,target,hint,rot);
      else solveAnatomicalLimb(r,target,hint,r===actual?a:b,rot);
    }
    for(const key of ['root','upper','extra','knee','foot','toe']){
      assert.deepEqual(actual[key].quaternion.toArray(),reference[key].quaternion.toArray());
      assert.deepEqual(actual[key].matrixWorld.elements,reference[key].matrixWorld.elements);
    }
  }
  assert.ok(reference.reads()>120);
});

test('updated world quaternion preserves authored scaling and honors custom adapters',()=>{
  const {root,foot}=rig(false,false);
  root.scale.set(-1.1,.9,1.23);root.rotation.x=.74;
  foot.updateWorldMatrix(true,false);
  assert.deepEqual(readUpdatedWorldQuaternion(foot),foot.getWorldQuaternion(new Quaternion()));
  foot.getWorldQuaternion=q=>q.set(.5,.5,.5,.5);
  assert.deepEqual(readUpdatedWorldQuaternion(foot).toArray(),[.5,.5,.5,.5]);
});

test('arm targets use one parent walk on ordinary chains and retain independent adapter reads',()=>{
  for(const adapter of [false,true])for(const spacer of [false,true]){
    const rigged=rig(adapter,spacer);
    for(let i=0;i<40;i++){
      rigged.root.rotation.set(i*.08,-i*.03,i*.025);
      rigged.root.position.set(.1*i,.2,.3);
      rigged.root.scale.set(-.9,.97+i*.002,1.01);
      const before=rigged.reads(),{a,b,c}=jointPositions(rigged);
      if(adapter)assert.equal(rigged.reads()-before,3);
      for(const [point,bone] of [[a,rigged.upper],[b,rigged.knee],[c,rigged.foot]])
        assert.deepEqual(point.toArray(),bone.getWorldPosition(new Vector3()).toArray());
    }
  }
});
