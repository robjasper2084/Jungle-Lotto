import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {patrolPilotBatches} from '../patrolPilotBatches.ts';
import {trackJetsonHands} from './jetsonPilot.ts';
import {JETSON_SCALE} from './jetsonFootprint.ts';
import {fitCorleoRider} from './corleoFit.ts';
import {corleoGaitClips} from './corleoMotion.ts';

async function load(id:string){
 const bytes=readFileSync(new URL('../../../public/belle/vehicles/'+id+'.glb',import.meta.url));
 const loader=new GLTFLoader().register(()=>({name:'NoTextures',loadTexture:async()=>new T.Texture()}));
 return loader.parseAsync(Uint8Array.from(bytes).buffer,'');
}
const point=(o:T.Object3D)=>o.getWorldPosition(new T.Vector3());

for(const pilot of ['professional','maverick'])for(const jet of [true,false]){
 test(pilot+' keeps both gloves on '+(jet?'Jetson flight controls':'CORLEO handlebars'),async()=>{
  const asset=await load(jet?'jetson-one':'corleo-'+pilot);
  const model=asset.scene,flying=jet?await load('pilot-'+pilot):asset;
  const rider=flying.scene,node=(name:string)=>model.getObjectByName(name)!;
  if(jet)node('Seat_Socket').add(rider);
  else model.rotation.y=Math.PI;
  const mixer=new T.AnimationMixer(rider);
  const actions=(jet?[flying.animations[0]]:Object.values(corleoGaitClips(asset.animations[0]))).map(c=>mixer.clipAction(c).play());
  actions.forEach((a,i)=>a.setEffectiveWeight(i===0?1:0));mixer.update(0);
  const update=jet?trackJetsonHands(model,rider):fitCorleoRider(model).update;
  if(jet)model.scale.setScalar(JETSON_SCALE);
  model.updateMatrixWorld(true);
  const controls=['L','R'].map(side=>{
   const left=side==='L',hand=node('Hand_'+side);
   const grip=node(jet?(left?'Control_Grip_L':'Joystick_Handle'):'CR_FixedGrip_'+(left?'R':'L'));
   const fingers:T.SkinnedMesh[]=[];
   rider.traverse(o=>{if(o instanceof T.SkinnedMesh&&o.name.includes('Glove_Finger_'+side))fingers.push(o);});
   assert.equal(fingers.length,4);
   return {hand,grip,elbow:node('LowerArm_'+side),fingers,contact:hand.worldToLocal(point(grip)),prev:point(hand)};
  });
  if(jet)node('CTRL_SeatBase').position.y-=.022;
  for(let i=0;i<180;i++){
   if(jet){
    const x=Math.sin(i*Math.PI/25),y=Math.cos(i*Math.PI/33);
    node('CTRL_Stick_Pitch').rotation.x=x*Math.PI/10;
    node('CTRL_Stick_Roll').rotation.z=y*Math.PI/10;
    node('CTRL_Stick_Yaw').rotation.y=y*Math.PI*25/180;
    node('CTRL_Throttle').rotation.x=-(x+1)*Math.PI*35/360;
   }else actions.forEach((a,j)=>a.setEffectiveWeight(j===Math.floor(i/60)?1:0));
   mixer.update(1/60);update();model.updateMatrixWorld(true);
   for(const {hand,grip,elbow,fingers,contact,prev} of controls){
    const p=point(hand),g=point(grip);
    assert(hand.localToWorld(contact.clone()).distanceTo(g)<.005,'contact drift');
    const forward=new T.Vector3(0,1,0).transformDirection(hand.matrixWorld);
    assert(p.clone().sub(point(elbow)).angleTo(forward)<(jet?.80:.65),'wrist folded over sleeve');
    if(i&&i%60!==0)assert(prev.distanceTo(p)<.04,'wrist jump');
    prev.copy(p);
    if(i%30)continue;
    // Check the glove surface in the real handle frame, not just bones.
    for(const finger of fingers){
     const v=new T.Vector3(),positions=finger.geometry.getAttribute('position');
     let nearest=Infinity;
     for(let j=0;j<positions.count;j++){
      finger.getVertexPosition(j,v);
      grip.worldToLocal(finger.localToWorld(v));
      nearest=Math.min(nearest,Math.hypot(v.x/(jet?.023:.035),v.z/(jet?.027:.035)));
     }
     assert(nearest>.87&&nearest<1.22,'digit misses grip '+nearest);
    }
   }
  }
 });
}

test('Jetson patrol batches both gloves with the original pilot panels and skinning',async()=>{
 const {scene:model}=await load('jetson-one'),{scene:rider}=await load('pilot-professional');
 model.getObjectByName('Seat_Socket')!.add(rider);
 trackJetsonHands(model,rider);
 model.updateMatrixWorld(true);
 const patrol=patrolPilotBatches(rider,model);
 let gloves=0;
 for(const [material,count] of [['Pilot_Armor',22],['Pilot_FlexPanels',35]] as const){
  const group=patrol.groups.find(g=>g.batch.material.name===material);
  assert(group,material+' did not batch');
  assert.equal(group.parts.length,count);
  const merged=group.batch.geometry;
  let vertices=0,indices=0;
  for(const part of group.parts){
   const source=part.geometry;
   if(part.name.startsWith('Glove_'))gloves++;
   for(const key of ['position','normal','skinIndex','skinWeight']){
    const {array,itemSize}=source.getAttribute(key),offset=vertices*itemSize;
    assert.deepEqual(merged.getAttribute(key).array.subarray(offset,offset+array.length),array);
   }
   for(const index of source.index!.array)assert.equal(merged.index!.array[indices++],vertices+index);
   vertices+=source.attributes.position.count;
  }
  assert.equal(vertices,merged.attributes.position.count);
  assert.equal(indices,merged.index!.count);
 }
 assert.equal(gloves,16);
 patrol.dispose();
});
