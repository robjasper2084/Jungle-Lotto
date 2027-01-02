import assert from 'node:assert/strict';
import {test} from 'node:test';
import * as T from 'three';
import {registerAtmosphereProgram} from './atmosphereProgramIdentity.ts';
import {shoreStoneGeometry,shoreStoneBound} from './shoreStone.ts';
import {installDeckRocks,prepareDeckRocks,restoreDeckRocks,riprapCone} from './macArthurRiprap.ts';

const axis={a:[0,0],b:[0,700]};
const skin='higgsfield-shore-limestone-v3-shore-distance-settle-v1|belle-pbr-v1|belle-height-fog-clouds-v2|belle-local-weather-v1';
const grade=(s:number)=>6+4*Math.sin(Math.PI*s/700);
const camera=new T.PerspectiveCamera(60,1.6,.08,22000);
camera.position.set(-4.6,grade(640)+2.65,640);
camera.lookAt(-4.6,grade(645)+1,645);
camera.updateMatrixWorld(true);

test('the conservative sight cone only rejects complete deformed stones behind the deck',()=>{
 const cone=riprapCone(axis),g=shoreStoneGeometry('near'),radius=shoreStoneBound(g).radius;
 const m=new T.Matrix4(),start=new T.Vector3(),end=new T.Vector3();
 const e=new T.Euler(),q=new T.Quaternion(),p=g.attributes.position;
 let hidden=0,visible=0;
 // At 525 m, half a metre covers both meshes' worst subpixel error
 // with the existing 4-bit min, highp and 900 px vertical viewport.
 assert.ok(Math.hypot(475,180,17)+12<525);
 assert.ok(525*Math.SQRT2/(16*900*Math.sqrt(3)/2)+.01<.5);
 assert.ok(.08*(2**24-1)*(.08/.92)/525>200);
 for(const s of [320,470,610,640,689,698])for(const w of [-5.99,-4.6,0,5.99]){
  start.set(w,grade(s)+2.55,s);
  assert.ok(cone.view(start.x,start.y,start.z));
  for(let i=0;i<40;i++){
   const a=662+1.3*i,b=56*Math.sin(i*3.39);
   m.compose(new T.Vector3(b,Math.cos(i),a),q.setFromEuler(e.set(.3*Math.cos(a),b,.2*Math.sin(a))),
    new T.Vector3(.15+i*.04,.28+i*.013,.51+i*.02));
   const data=Float32Array.from(m.elements);m.fromArray(data);
   if(!cone.hidden(data,0,radius)){visible++;continue;}
   hidden++;
   for(let j=0;j<p.count;j+=7)for(const lean of [-.24,.24])for(const scale of [0,.68,1]){
    end.set(p.getX(j)*scale+lean*p.getY(j),p.getY(j)*scale*(lean>0?1.2:.8),p.getZ(j)*scale).applyMatrix4(m);
    let low=0,high=1;
    for(let n=0;n<12;n++){
     const t=(low+high)*.5;
     if(start.y+(end.y-start.y)*t>grade(start.z+(end.z-start.z)*t))low=t;else high=t;
    }
    assert.ok(high<.93);
    assert.ok(Math.abs(start.x+(end.x-start.x)*high)<12.8);
    const z=start.z+(end.z-start.z)*high;
    assert.ok(z>.3&&z<699.7);
   }
  }
 }
 assert.ok(hidden>0&&visible>0);
});

function fixture(lifetime?:AbortSignal){
 const owner={info:{render:{frame:0}}} as T.WebGLRenderer;
 const concrete=new T.MeshStandardMaterial(),finish=new T.MeshStandardMaterial({name:'Weathered shoreline limestone'});
 finish.userData.shoreRockSkins=true;
 finish.customProgramCacheKey=()=>skin;
 const scene=new T.Scene();
 for(const m of [concrete,finish]){
  m.onBeforeCompile=function(){};
  registerAtmosphereProgram(m,scene,false,T.Material.prototype.onBeforeCompile);
 }
 const mesh=new T.InstancedMesh(shoreStoneGeometry('near'),finish,256),matrix=new T.Matrix4();
 for(let i=0;i<256;i++){
  mesh.setMatrixAt(i,matrix.makeTranslation(i%2?55:0,.5,669+i*.03));
  mesh.setColorAt(i,new T.Color(i/256,.2,.1));
 }
 const crop=installDeckRocks(owner,axis,concrete,lifetime);
 function prepare(){
  prepareDeckRocks(owner,camera,mesh);owner.info.render.frame++;
 }
 function upload(){
  for(const name of ['deckRockTransforms','deckRockColors'])(mesh.geometry.attributes[name] as T.BufferAttribute).onUploadCallback();
 }
 return {owner,mesh,prepare,upload,draw:(render=()=>{},cam=camera)=>crop(cam,mesh,finish,mesh.geometry,render)};
}

test('compaction preserves the order of all visible placements and restores full picking state after failure',()=>{
 const f=fixture(),a=f.mesh.instanceMatrix,b=f.mesh.instanceColor!;
 const matrices=a.array.slice(),colors=b.array.slice();
 f.prepare();assert.equal(f.draw(),false);
 f.upload();
 assert.equal(f.draw(()=>{
  assert.equal(f.mesh.count,128);
  for(let k=0;k<128;k++){
   const j=2*k+1;
   assert.deepEqual(f.mesh.instanceMatrix.array.slice(k*16,k*16+16),a.array.slice(j*16,j*16+16));
   assert.deepEqual(f.mesh.instanceColor!.array.slice(k*3,k*3+3),b.array.slice(j*3,j*3+3));
  }
 }),true);
 assert.throws(()=>f.draw(()=>{throw Error('interrupted')}),/interrupted/);
 assert.equal(f.mesh.count,256);
 assert.equal(f.mesh.instanceMatrix,a);assert.equal(f.mesh.instanceColor,b);
 assert.deepEqual(a.array,matrices);assert.deepEqual(b.array,colors);
 f.prepare();assert.equal(f.draw(),true,'same view reuses the published streams');
 a.setX(0,4);a.needsUpdate=true;
 f.prepare();assert.equal(f.draw(),false,'a new upload must be observed');
 f.upload();assert.equal(f.draw(),true);
});

test('camera, material, geometry, animation and render changes require a full fallback',()=>{
 for(const change of [
  ({owner}:ReturnType<typeof fixture>)=>{owner.info.render.frame++;},
  ({mesh}:ReturnType<typeof fixture>)=>{mesh.instanceMatrix.needsUpdate=true;},
  ({mesh}:ReturnType<typeof fixture>)=>{mesh.instanceColor!.needsUpdate=true;},
  ({mesh}:ReturnType<typeof fixture>)=>{mesh.count--;},
  ({mesh}:ReturnType<typeof fixture>)=>{mesh.geometry.addGroup(0,3,0);},
  ({mesh}:ReturnType<typeof fixture>)=>{mesh.geometry.setIndex([0,1,2]);},
  ({mesh}:ReturnType<typeof fixture>)=>{mesh.instanceMatrix.meshPerAttribute=2;},
  ({mesh}:ReturnType<typeof fixture>)=>{mesh.instanceColor!.normalized=true;},
  ({mesh}:ReturnType<typeof fixture>)=>{mesh.geometry.morphAttributes.position=[mesh.geometry.attributes.position];},
  ({mesh}:ReturnType<typeof fixture>)=>{mesh.castShadow=true;},
  ({mesh}:ReturnType<typeof fixture>)=>{mesh.material.onBeforeCompile=()=>{};},
  ({mesh}:ReturnType<typeof fixture>)=>{mesh.material.customProgramCacheKey=()=>skin;},
  ({mesh}:ReturnType<typeof fixture>)=>{mesh.matrixWorld.makeTranslation(0,.01,0);},
  ({mesh}:ReturnType<typeof fixture>)=>{mesh.geometry.attributes.position.needsUpdate=true;},
  ({mesh}:ReturnType<typeof fixture>)=>{mesh.geometry.dispose();},
  ({mesh}:ReturnType<typeof fixture>)=>{mesh.dispose();}
 ]){
  const f=fixture();f.prepare();f.upload();assert.ok(f.draw());
  assert.equal(f.draw(()=>{},camera.clone()),false);
  change(f);assert.equal(f.draw(),false);
 }
});

test('only profitable near draws stage private attributes and all cleanup paths restore the original geometry',()=>{
 for(const op of ['after','dispose','geometry','source','camera']){
  const f=fixture(),source=f.mesh.geometry,material=f.mesh.material;
  let releases=0;
  f.prepare();f.upload();assert.ok(f.draw());
  assert.notEqual(f.mesh.geometry,source);
  const g=f.mesh.geometry;
  g.addEventListener('dispose',()=>releases++);
  if(op==='after')restoreDeckRocks(f.mesh);
  if(op==='dispose')f.mesh.dispose();
  if(op==='geometry')g.dispose();
  if(op==='source')source.dispose();
  if(op==='camera')prepareDeckRocks(f.owner,new T.PerspectiveCamera(),f.mesh);
  assert.equal(f.mesh.geometry,source);assert.equal(f.mesh.material,material);
  assert.equal(f.draw(),false);assert.equal(f.mesh.count,256);
  f.mesh.dispose();
  assert.equal(releases,1);
 }
 for(const detail of ['standard','distant','near'] as const){
  const f=fixture();f.mesh.geometry=shoreStoneGeometry(detail);
  if(detail==='near')for(let i=0;i<256;i++)f.mesh.setMatrixAt(i,new T.Matrix4().makeTranslation(53,.1,667));
  const original=f.mesh.geometry;
  f.prepare();assert.equal(f.mesh.geometry,original);
  assert.equal(f.draw(),false);
 }
});

test('a retired deck pass releases active or idle rock buffers and never stages them after restoration',()=>{
 for(const when of ['before','during','after']){
  const controller=new AbortController(),f=fixture(controller.signal),source=f.mesh.geometry;
  let disposed=0;
  if(when!=='before'){
   f.prepare();f.upload();assert.ok(f.draw());
   f.mesh.geometry.addEventListener('dispose',()=>disposed++);
   if(when==='after')restoreDeckRocks(f.mesh);
  }
  controller.abort();
  assert.equal(f.mesh.geometry,source);
  assert.equal(f.draw(),false);
  f.owner.info.render.frame=0;
  f.prepare();
  assert.equal(f.mesh.geometry,source);
  assert.equal(f.draw(),false);
  f.mesh.dispose();
  assert.equal(disposed,when==='before'?0:1);
 }
});
