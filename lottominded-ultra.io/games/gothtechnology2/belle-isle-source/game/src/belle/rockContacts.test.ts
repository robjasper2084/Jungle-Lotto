import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from 'three';
import {RockContactSurface,registerRockContactSurface,getRockContactSurface,type RockContactInstance} from './rockContacts.ts';
import {addGeology} from './geology.ts';
import {ParkTerrain,type ParkMap} from './terrain.ts';
import {fitRockReviewGeometry} from './polyhavenRockReview.ts';

const identity=new T.Matrix4();
function instance(geometry:T.BufferGeometry,matrix=identity,id='rock:0'):RockContactInstance{return {id,geometry,matrix,collider:{x:matrix.elements[12],z:matrix.elements[14]}};}
function reference(geometry:T.BufferGeometry,matrix:T.Matrix4,origin:T.Vector3,direction:T.Vector3,max:number){
 const material=new T.MeshStandardMaterial({side:T.DoubleSide}),mesh=new T.Mesh(geometry,material);mesh.matrixAutoUpdate=false;mesh.matrix.copy(matrix);mesh.updateMatrixWorld(true);
 const hit=new T.Raycaster(origin,direction.clone().normalize(),0,max).intersectObject(mesh,false)[0]??null;material.dispose();
 return hit?{...hit,normal:hit.face!.normal.clone().applyNormalMatrix(new T.Matrix3().getNormalMatrix(matrix))}:null;
}
function close(a:number,b:number,tolerance=1e-7){assert(Math.abs(a-b)<=tolerance,`${a} versus ${b}`);}

test('indexed and non-indexed rock contacts equal the rendered triangles after yaw, tilt and nonuniform scale',()=>{
 for(const indexed of [true,false]){
  const original=new T.IcosahedronGeometry(1,1),geometry=indexed?new T.BoxGeometry(2,1.4,1.6):original;
  const matrix=new T.Matrix4().compose(new T.Vector3(19.2,2,-8.4),new T.Quaternion().setFromEuler(new T.Euler(.19,.73,-.27)),new T.Vector3(1.6,.82,.95));
  const surface=new RockContactSurface([instance(geometry,matrix)]);
  for(let x=17.4;x<=21.2;x+=.29)for(let z=-10;z<=-6.8;z+=.31){
   const origin=new T.Vector3(x,6,z),ray=reference(geometry,matrix,origin,new T.Vector3(0,-1,0),8),contact=surface.sample(x,z,6,8);
   assert.equal(!!contact,!!ray);
   if(contact&&ray){close(contact.y,ray.point.y);close(contact.normal.x,ray.normal.x);close(contact.normal.y,ray.normal.y);close(contact.normal.z,ray.normal.z);assert.equal(contact.traction,1.45);}
  }
  for(let y=1;y<3.2;y+=.19){
   const origin=new T.Vector3(15,y,-8.4),direction=new T.Vector3(2,0,.11),expected=reference(geometry,matrix,origin,direction,10),actual=surface.raycast(origin,direction,10);
   assert.equal(!!actual,!!expected);if(actual&&expected)close(actual.distance,expected.distance);
  }
  surface.dispose();geometry.dispose();if(indexed)original.dispose();
 }
});

test('support queries enforce origin/drop bounds, reject undersides, and retain exact sloped normals',()=>{
 const geometry=new T.BoxGeometry(2,1,2),matrix=new T.Matrix4().makeRotationZ(.4);matrix.setPosition(0,2,0);
 const surface=new RockContactSurface([instance(geometry,matrix)]),expected=reference(geometry,matrix,new T.Vector3(0,5,0),new T.Vector3(0,-1,0),5)!;
 const support=surface.sample(0,0,5,5)!;close(support.y,expected.point.y);close(support.normal.y,Math.cos(.4));assert(support.normal.x<0);
 assert.equal(surface.sample(0,0,support.y-.001,2),null,'A ray inside the rock must not authorize its bottom');
 assert.equal(surface.sample(0,0,5,5-support.y-.001),null,'No support beyond the allowed drop');
 assert.equal(surface.sample(0,0,support.y,0)?.id,'rock:0');
 assert.equal(surface.sample(NaN,0,5,10),null);assert.equal(surface.sample(0,0,5,-1),null);
 assert.equal(surface.raycast({x:0,y:5,z:0},{x:0,y:0,z:0},10),null);
 const underside=surface.raycast({x:0,y:0,z:0},{x:0,y:1,z:0},5);assert(underside&&underside.normal.y<0,'Solid underside is still an exact collision face');
 geometry.dispose();surface.dispose();
});

test('continuous sole clearance finds an interior rock ridge missed by corner and grid rays',()=>{
 const base=[[-.08,-.08],[-.08,.08],[.08,.08],[.08,-.08]],peak=[.027,.18,.013],positions:number[]=[];
 for(let i=0;i<base.length;i++){const a=base[i],b=base[(i+1)%base.length];positions.push(a[0],0,a[1],b[0],0,b[1],...peak);}
 const geometry=new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(positions,3)),surface=new RockContactSurface([instance(geometry)]);
 const footprint=[{x:-.1,y:.15,z:-.1},{x:.1,y:.15,z:-.1},{x:.1,y:.15,z:.1},{x:-.1,y:.15,z:.1}];
 for(const x of [-.1,0,.1])for(const z of [-.1,0,.1])assert((surface.sample(x,z,1,2)?.y??0)<.15,'Even a 3×3 point grid misses the narrow ridge');
 const before=surface.snapshot(),hit=surface.footprintClearance(footprint,1,2)!;assert(hit);close(hit.lift,.03);close(hit.contact.x,peak[0]);close(hit.contact.y,peak[1]);close(hit.contact.z,peak[2]);assert(hit.contact.normal.y>0);assert.equal(hit.contact.id,'rock:0');
 const after=surface.snapshot();assert.equal(after.queries-before.queries,1);assert.equal(after.footprintQueries-before.footprintQueries,1);assert.equal(after.candidateTests-before.candidateTests,1);
 const separated=surface.footprintClearance(footprint.map(p=>({...p,y:.3})),1,2)!;close(separated.lift,-.12);
 assert.equal(surface.footprintClearance(footprint,2,1),null,'No contact is invented outside the vertical query range');
 surface.dispose();geometry.dispose();
});

test('continuous clearance clips exact triangles to a tilted sole at world scale and rejects invalid footprints',()=>{
 const local=[[-1,-1],[-1,1],[1,-1]],positions=local.flatMap(([x,z])=>[x,.2+.3*x-.1*z,z]);
 // Two large upward triangles cover the sole; their original vertices all
 // lie outside it, so the maximum must be found at a clipped intersection.
 positions.push(-1,.2+.3*(-1)-.1*1,1,1,.2+.3*1-.1*1,1,1,.2+.3*1-.1*(-1),-1);
 const geometry=new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(positions,3)),matrix=new T.Matrix4().makeTranslation(2500,2,292);
 const surface=new RockContactSurface([instance(geometry,matrix),instance(geometry,new T.Matrix4().makeTranslation(9000,2,9000),'distant')]);
 const footprint=[[-.2,-.1],[.2,-.1],[.2,.1],[-.2,.1]].map(([x,z])=>({x:2500+x,y:2.1+.1*x+.05*z,z:292+z}));
 for(const points of [footprint,[...footprint].reverse()]){
  const before=surface.snapshot(),hit=surface.footprintClearance(points,5,5)!;assert(hit);close(hit.lift,.155);close(hit.contact.x,2500.2);close(hit.contact.z,291.9);close(hit.contact.y,2.27);assert.deepEqual(hit.contact.collider,{x:2500,z:292});
  assert.equal(surface.snapshot().candidateTests-before.candidateTests,1,'The distant mesh is excluded by the shared spatial index');
 }
 assert.equal(surface.footprintClearance(footprint.map((p,i)=>i===2?{...p,y:p.y+.02}:p),5,5),null,'A nonplanar sole must be calibrated by its caller');
 assert.equal(surface.footprintClearance([footprint[0],footprint[2],footprint[1],footprint[3]],5,5),null,'A self-crossing polygon never grants extra support');
 assert.equal(surface.footprintClearance([{x:NaN,y:0,z:0},...footprint],5,5),null);
 assert.equal(surface.footprintClearance(footprint,5,-1),null);surface.dispose();assert.equal(surface.footprintClearance(footprint,5,5),null);geometry.dispose();
});

test('rock snapshots own their triangles and spatial broad phase excludes distant geometry',()=>{
 const geometry=new T.BoxGeometry(2,2,2),instances=Array.from({length:900},(_,i)=>instance(geometry,new T.Matrix4().makeTranslation((i%30)*24,1,Math.floor(i/30)*24),'rock:'+i));
 const surface=new RockContactSurface(instances),before=surface.snapshot();
 const hit=surface.sample(0,0,4,6)!;close(hit.y,2);assert.equal(hit.id,'rock:0');
 geometry.translate(0,100,0);instances[0].matrix.makeTranslation(1000,1000,1000);
 close(surface.sample(0,0,4,6)!.y,2);
 const ray=surface.raycast({x:-4,y:1,z:0},{x:1,y:0,z:0},8);assert(ray);close(ray.distance,3);
 const after=surface.snapshot();assert.equal(after.rocks,900);assert(after.candidateTests-before.candidateTests<10);assert(after.triangleTests-before.triangleTests<80);
 geometry.dispose();surface.dispose();assert.equal(surface.sample(0,0,4,6),null);
});

test('grid boundary, corner and negative-direction rays keep exact nearest intersections',()=>{
 const geometry=new T.BoxGeometry(2,2,2),matrix=new T.Matrix4().makeTranslation(-8,1,-8),surface=new RockContactSurface([instance(geometry,matrix)]);
 const rays=[
  [new T.Vector3(-16,1,-16),new T.Vector3(1,0,1)],
  [new T.Vector3(0,1,0),new T.Vector3(-1,0,-1)],
  [new T.Vector3(-8,1,-20),new T.Vector3(0,0,1)],
  [new T.Vector3(-20,1,-8),new T.Vector3(1,0,0)],
  [new T.Vector3(-9,1,-20),new T.Vector3(0,0,1)],
  [new T.Vector3(-8,5,-8),new T.Vector3(0,-1,0)],
 ];
 for(const [origin,direction]of rays){const expected=reference(geometry,matrix,origin,direction,40)!,actual=surface.raycast(origin,direction,40)!;assert(expected&&actual);close(actual.distance,expected.distance);}
 geometry.dispose();surface.dispose();
});

test('geology support uses the actual near-pool transforms and global artwork, independent of hidden/far pools',()=>{
 const map:ParkMap=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8'));
 const scene=new T.Scene(),terrain=new ParkTerrain(map),review=Array.from({length:3},(_,i)=>{const source=new T.BoxGeometry(1+i*.2,1.3,.9),geometry=fitRockReviewGeometry(source);source.dispose();return {geometry,material:new T.MeshStandardMaterial()};});
 const geology=addGeology(scene,map,terrain,review),surface=getRockContactSurface(terrain)!;assert.equal(surface,geology.contacts);assert.equal(surface.snapshot().rocks,geology.boulders.length);
 const rocks=[0,1,2].map(shape=>geology.boulders.find(b=>b.shape===shape)!);assert(rocks.every(Boolean));
 for(const quality of ['automatic','high','smooth','high'])for(const rock of rocks){
  geology.setQuality(quality);geology.update(rock.x,rock.z,true);
  const pool=scene.children.find(o=>o instanceof T.InstancedMesh&&o.name===`Clustered mapped mineral boulders ${rock.shape} near`) as T.InstancedMesh;
  assert(pool.visible);const matrix=new T.Matrix4();let found=false;
  for(let i=0;i<pool.count;i++){pool.getMatrixAt(i,matrix);if(Math.hypot(matrix.elements[12]-rock.x,matrix.elements[14]-rock.z)<.001){found=true;break;}}
  assert(found);
  for(const offset of [0,.18,-.28]){
   const x=rock.x+offset,z=rock.z+offset*.7,origin=new T.Vector3(x,rock.y+5,z),expected=reference(pool.geometry,matrix,origin,new T.Vector3(0,-1,0),8),actual=surface.sample(x,z,origin.y,8);
   assert(expected&&actual);close(actual.y,expected.point.y);close(actual.normal.y,expected.normal.y);assert.deepEqual(actual.collider,{x:rock.x,z:rock.z});
  }
  const before=surface.sample(rock.x,rock.z,rock.y+5,8);pool.visible=false;geology.update(1e6,1e6,true);
  assert.deepEqual(surface.sample(rock.x,rock.z,rock.y+5,8),before,'A distant pool cannot change support');
  if(quality==='high')assert.equal(surface.snapshot().profile,'review');
  assert(terrain.obstructed(rock.x,rock.z,.2),'Unchanged default callers still see conservative cylinders');
 }
 geology.setQuality('high');const rock=rocks[0];geology.update(rock.x,rock.z,false);assert.equal(surface.snapshot().profile,'fallback');
 geology.dispose();assert.equal(getRockContactSurface(terrain),null);assert.equal(scene.children.length,0);
 for(const item of review){item.geometry.dispose();item.material.dispose();}
});

test('surface registry disposal is owner-scoped and cannot remove a newer registration',()=>{
 const owner={},geometry=new T.BoxGeometry(),a=new RockContactSurface([instance(geometry)]),b=new RockContactSurface([instance(geometry)]);
 const releaseA=registerRockContactSurface(owner,a),releaseB=registerRockContactSurface(owner,b);releaseA();
 assert.equal(getRockContactSurface(owner),b);assert.equal(a.snapshot().rocks,0);releaseB();releaseB();assert.equal(getRockContactSurface(owner),null);geometry.dispose();
});
