import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {ElmwoodCompanion} from '../detroit/elmwood-companion.ts';
import {DogFooting} from '../detroit/dog-footing.ts';
import {DogView} from '../detroit/dog-view.ts';
import type {GLTF} from 'three/addons/loaders/GLTFLoader.js';
import {createGroundSample} from '../simulation/world.ts';
import {FlightSolids} from './flightCollision.ts';
import {CompanionSurface,drying} from './companionSurface.ts';
import {planChase} from './chasePlan.ts';
import {shorelineFooting} from './companionRocks.ts';

function shore(){
 return new CompanionSurface({
  beaches:[],rockTop:(x,z)=>Math.abs(z)<1?.7:-Infinity,
  sampleGround(x,z,out){out.height=1;out.offCourse=z>=0;return out;},
  raycast:()=>null,raycastCompanion:()=>null
 },()=>.09);
}
test('reduced motion keeps the swimmer level and wetness leaves the shared coat intact',()=>{
 const dog=new ElmwoodCompanion(shore());dog.reset({x:0,z:5,speed:1,headingY:0});
 const scene=new T.Group(),base=new T.MeshStandardMaterial({color:0x9e7146,roughness:.81});
 scene.add(new T.Mesh(new T.BoxGeometry(),base));
 const animations=['Dog_Idle','Dog_Trot','Dog_Run'].map(name=>new T.AnimationClip(name,1,[]));
 const view=new DogView({scene,animations} as GLTF);
 const water={rock:false,paddle:1,wet:1,floor:()=>dog.y,reduced:true};
 for(let i=0;i<60;i++){
  view.update(dog,1/60,water);
  assert.equal(view.root.position.y,dog.y+.018);
 }
 assert.equal(view.gait,'swim');
 const coat=(view.model.children[0] as T.Mesh).material as T.MeshStandardMaterial;
 assert.notEqual(coat,base);assert.ok(coat.roughness<base.roughness);
 view.update(dog,1/60,{...water,wet:0});
 assert.equal(coat.roughness,base.roughness);assert.ok(coat.color.equals(base.color));
});
test('companion crosses a boulder into moving water, then recalls onto shore',()=>{
 const surface=shore(),dog=new ElmwoodCompanion(surface);
 const anchor={x:0,z:-3,speed:1,headingY:0};
 dog.reset(anchor);dog.stepHeight=2.6;
 anchor.z=6;
 let rock=false;
 for(let i=0;i<30;i++){dog.update(anchor,1/15);rock||=surface.rock;}
 assert.ok(rock);assert.ok(dog.z>5);assert.ok(Math.abs(dog.y+.4)<1e-6);
 const {x,z}=dog;anchor.z=-4;
 for(const c of ['stay','down','sit'] as const){
  dog.order(c);dog.update(anchor,.04,[{id:'bird',x,z,kind:'bird',radius:.15}]);
  assert.equal(dog.x,x);assert.equal(dog.z,z);
 }
 dog.order('come');
 for(let i=0;i<180;i++)dog.update(anchor,1/60);
 assert.ok(dog.z<-3);assert.equal(dog.y,1);assert.equal(dog.recoveries,0);
 assert.equal(drying(1,0,15),.5);assert.equal(drying(.5,0,15),0);
});

test('deer and perching birds are approached from outside the gate, with recall priority',()=>{
 const dog=new ElmwoodCompanion(shore()),anchor={x:-1.35,z:-9,speed:0,headingY:0};
 dog.reset(anchor);
 const targets=planChase({dog,epoch:0,previous:[],bounds:{minX:-7,maxX:7,minZ:-3,maxZ:3},
  targets:[{kind:'bird',id:'bird',x:1,z:1,radius:.14},{kind:'deer',id:'buck',x:0,z:0,radius:.5}]});
 for(const t of targets)assert.ok(t.aim!.z<-4);
 dog.order('chase',targets);assert.match(dog.note,/deer/);
 for(let i=0;i<90;i++){dog.update(anchor,1/60,targets);assert.ok(dog.z<-3);}
 assert.ok(dog.z>-4.5);
 dog.order('come');for(let i=0;i<90;i++)dog.update(anchor,1/60,targets);
 assert.ok(dog.z<-8);
});
test('dog ray walks rocks only, and samples a tilted rock even across a cell boundary',()=>{
 const solids=new FlightSolids();
 for(const kind of ['rock','sign'] as const)solids.add({kind,x:kind==='rock'?1:3,z:0,top:2,bottom:0,radius:.2});
 const o={x:0,y:1,z:0},d={x:1,y:0,z:0};
 assert.ok(solids.ray(o,d,5,.2)!<1);assert.ok(solids.ray(o,d,5,.2,true)!>2);
 const g=new T.BoxGeometry(1,1,1);
 const f=shorelineFooting([{x:5.98,z:0,y:2,sx:1,sy:1,sz:1,yaw:.2,color:0}],g,g);
 assert.ok(f.top(6.1,0)>2.4);assert.equal(f.top(12,0),-Infinity);
 assert.ok(shore().sampleGround(0,.2,createGroundSample()).normal.y>.7);
});
test('two-link paw correction preserves bone lengths and restores the original pose',()=>{
 const root=new T.Group(),hip=new T.Bone(),knee=new T.Bone(),paw=new T.Bone();
 root.add(hip);hip.add(knee);knee.add(paw);root.position.y=.018;
 hip.position.set(0,.5,0);knee.position.set(0,-.25,-.1);paw.position.set(0,-.25,.1);
 paw.name='front_paw_L';
 const solve=new DogFooting(root),v=new T.Vector3();
 solve.update(root,0,0,0,0,()=>.12);
 assert.ok(Math.abs(paw.getWorldPosition(v).y-.138)<1e-6);
 solve.restore();assert.ok(Math.abs(paw.getWorldPosition(v).y-.018)<1e-6);
 solve.update(root,0,0,1,0,()=>0);const z=paw.getWorldPosition(v).z;
 solve.restore();solve.update(root,0,0,1,.5,()=>0);
 assert.ok(Math.abs(z-paw.getWorldPosition(v).z)>.25);
});
