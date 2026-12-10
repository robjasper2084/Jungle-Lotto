import assert from 'node:assert/strict';
import test from 'node:test';
import type {Camera,Scene,Object3D} from 'three';
import {capturePreparationSpotlights,spotlightProgramTopology,withPreparationVisibility} from './spotlightPreparation.ts';

type Node={id:number;uuid:string;name:string;type:string;visible:boolean;layers:{mask:number;test(other:{mask:number}):boolean};parent:Node|null;children:Node[];traverse(callback:(object:Node)=>void):void;traverseVisible(callback:(object:Node)=>void):void};
let next=0;
function node(name:string,parent:Node|null=null,visible=true,mask=1):Node{
 const id=++next;
 const value:Node={id,uuid:'node-'+id,name,type:'Group',visible,layers:{mask,test(other){return (this.mask&other.mask)!==0;}},parent,children:[],
  traverse(callback){callback(this);for(const child of this.children)child.traverse(callback);},
  traverseVisible(callback){if(!this.visible)return;callback(this);for(const child of this.children)child.traverseVisible(callback);}};
 parent?.children.push(value);return value;
}
function light(name:string,parent:Node,visible=true,mask=1,intensity=0){
 return Object.assign(node(name,parent,visible,mask),{type:'SpotLight',isSpotLight:true,intensity,color:{getHex:()=>0xaff6ff},distance:13,angle:.36,penumbra:.7,decay:2,castShadow:false,target:node('target')});
}
const capture=(scene:Node,camera:Node)=>capturePreparationSpotlights(scene as unknown as Scene,camera as unknown as Camera);

test('zero intensity is still active; hidden ancestors and camera layers are recorded separately',()=>{
 const scene=node('Island'),camera=node('Launch camera');
 const berth=node('Boat Club berth',scene,false),red=node('Red craft',berth);
 const shared=light('Shared vehicle headlamp',scene,true,1,0),left=light('',red,true,1,18),right=light('',red,true,1,18);
 const filtered=light('Other camera',scene,true,2,5),disabled=light('Hidden light',scene,false,1,5);
 const before=capture(scene,camera);assert.equal(before.registered,5);assert.equal(before.active,1);
 assert.deepEqual(before.lights.filter(row=>row.active).map(row=>row.id),[shared.id]);
 assert.equal(before.lights.find(row=>row.id===filtered.id)?.cameraLayerMatch,false);
 assert.equal(before.lights.find(row=>row.id===disabled.id)?.visible,false);
 const row=before.lights.find(row=>row.id===left.id)!;
 assert.equal(row.visible,true);assert.equal(row.hierarchyVisible,false);assert.deepEqual(row.parents.map(p=>p.name),['Island','Boat Club berth','Red craft']);
 berth.visible=true;const after=capture(scene,camera);assert.equal(after.active,3);
 assert.deepEqual(after.lights.filter(row=>row.active).map(row=>row.id),[left.id,right.id,shared.id]);
 assert.notEqual(left.uuid,right.uuid);assert.equal(before.lights.find(row=>row.id===left.id)?.hierarchyVisible,false);
 assert.equal(left.intensity,18);assert.equal(left.parent,red);assert.equal(shared.intensity,0);
});

test('ancestor layer mismatch does not prune a visible child light and all light identities survive',()=>{
 const scene=node('Island'),camera=node('Launch camera'),parent=node('Parent',scene,true,2);
 const lamps=Array.from({length:140},()=>light('',parent));
 const snapshot=capture(scene,camera);assert.equal(snapshot.registered,140);assert.equal(snapshot.active,140);
 assert.deepEqual(snapshot.lights.map(row=>row.uuid),lamps.map(lamp=>lamp.uuid));
 assert(snapshot.lights.every(row=>row.parents[1].layers===2&&row.cameraLayerMatch));
 assert.equal(parent.visible,true);assert.equal(parent.children.length,140);
});

test('spotlight program identity includes camera-visible counts, maps and shadow combinations but not intensity',()=>{
 const scene=node('Island'),camera=node('Camera'),berth=node('Berth',scene,false);
 const shared=light('Shared',scene,true,1,0);
 const lamps=Array.from({length:4},()=>Object.assign(light('',berth,true,1,18),{map:null as object|null}));
 light('Wrong layer',scene,true,2,1);
 const topology=()=>spotlightProgramTopology(scene as unknown as Scene,camera as unknown as Camera);
 assert.equal(topology(),'1/0/0/0');shared.intensity=60;assert.equal(topology(),'1/0/0/0');
 berth.visible=true;assert.equal(topology(),'5/0/0/0');
 lamps[0].map={};lamps[1].castShadow=true;assert.equal(topology(),'5/1/1/0');
 lamps[0].castShadow=true;assert.equal(topology(),'5/1/2/1');
 berth.visible=false;assert.equal(topology(),'1/0/0/0');
});

test('synchronous preparation visibility restores real groups on success and failure without changing their children',()=>{
 const scene=node('Island'),berth=node('Berth',scene,false),alreadyVisible=node('Visible',scene,true);
 const child=light('Lamp',berth,false,1,18);
 const groups=[berth,alreadyVisible,berth] as unknown as Object3D[];
 assert.equal(withPreparationVisibility(groups,()=>{assert.equal(berth.visible,true);assert.equal(child.visible,false);return 'done';}),'done');
 assert.equal(berth.visible,false);assert.equal(alreadyVisible.visible,true);
 assert.throws(()=>withPreparationVisibility(groups,()=>{assert.equal(berth.visible,true);throw Error('submission failed');}),/submission failed/);
 assert.equal(berth.visible,false);assert.equal(alreadyVisible.visible,true);assert.equal(child.visible,false);assert.equal(child.intensity,18);assert.equal(child.parent,berth);
});
