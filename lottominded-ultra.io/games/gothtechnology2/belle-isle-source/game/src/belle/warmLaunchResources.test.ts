import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {WebGLAttributes} from 'three/src/renderers/webgl/WebGLAttributes.js';
import {WebGLGeometries} from 'three/src/renderers/webgl/WebGLGeometries.js';
import {WebGLInfo} from 'three/src/renderers/webgl/WebGLInfo.js';
import {WebGLObjects} from 'three/src/renderers/webgl/WebGLObjects.js';
import type {WebGLBindingStates} from 'three/src/renderers/webgl/WebGLBindingStates.js';
import {matchesLaunchSourceLayers,warmLaunchResources} from './warmLaunchResources.ts';
import {batchStaticArchitecture} from './staticArchitectureBatch.ts';
import {batchWheelDisplay} from './wheelDisplay.ts';
import {StartupContextError} from './startupWork.ts';

const flushMicrotasks=async()=>{for(let i=0;i<16;i++)await Promise.resolve();};
function geometry(){
 const result=new T.BufferGeometry();
 result.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,0,1,0],3));
 result.setAttribute('normal',new T.Float32BufferAttribute([0,0,1,0,0,1,0,0,1],3));
 result.setIndex(new T.Uint16BufferAttribute([0,1,2],1));return result;
}

/** The native r185 collection order with actual Three bounds, LODs and geometry
 * upload modules. GL calls are receipts only: these tests make no GPU timing,
 * pixel equivalence or native driver-readiness claim. */
function fixture(count=0){
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(60,1,.1,100),canvas=new EventTarget();
 camera.position.set(0,0,12);camera.lookAt(0,0,0);camera.updateMatrixWorld();
 const meshes:T.Mesh[]=[];
 const add=(mesh=new T.Mesh(geometry(),new T.MeshStandardMaterial()))=>{mesh.name='mesh-'+meshes.length;scene.add(mesh);meshes.push(mesh);return mesh;};
 for(let i=0;i<count;i++)add();
 let lost=false,generation=0,serial=0,ready=true;
 const buffers:{array:ArrayBufferView;frame:number}[]=[],frames:{projected:T.Object3D[];drawn:T.Object3D[];lights:T.Object3D[]}[]=[];
 const fences:number[]=[],deleted:number[]=[],polls:number[]=[];
 let onFence=()=>{},onDraw=(_object:T.Object3D)=>{};
 const gl={ARRAY_BUFFER:1,ELEMENT_ARRAY_BUFFER:2,FLOAT:3,UNSIGNED_SHORT:4,UNSIGNED_INT:5,INT:6,UNSIGNED_BYTE:7,
  SYNC_GPU_COMMANDS_COMPLETE:8,ALREADY_SIGNALED:9,CONDITION_SATISFIED:10,TIMEOUT_EXPIRED:11,
  createBuffer:()=>({}),bindBuffer(){},bufferData(_target:number,array:ArrayBufferView){buffers.push({array,frame:frames.length-1});},bufferSubData(){},deleteBuffer(){},
  isContextLost:()=>lost,fenceSync(){const fence={id:++serial,generation};fences.push(fence.id);onFence();return fence;},flush(){},
  clientWaitSync(fence:{id:number;generation:number}){assert.equal(fence.generation,generation);assert.equal(lost,false);polls.push(fence.id);return ready?9:11;},
  deleteSync(fence:{id:number;generation:number}){assert.equal(fence.generation,generation);assert.equal(lost,false);deleted.push(fence.id);}
 };
 const context=gl as unknown as WebGL2RenderingContext,info=new WebGLInfo(context),attributes=new WebGLAttributes(context);
 const bindings={releaseStatesOfGeometry(){},releaseStatesOfObject(){}} as unknown as WebGLBindingStates;
 const geometries=Reflect.construct(WebGLGeometries,[context,attributes,info,bindings]) as WebGLGeometries;
 const objects=new WebGLObjects(context,geometries,attributes,bindings,info);info.programs=[];
 const renderer={domElement:canvas,info,xr:{isPresenting:false},extensions:{has:()=>true},shadowMap:{enabled:true,autoUpdate:true,needsUpdate:true},
  getContext:()=>context,getRenderTarget:()=>null,
  renderBufferDirect(_camera:T.Camera,_scene:T.Scene,buffer:T.BufferGeometry,_material:T.Material,object:T.Object3D){
   if(buffer.index)attributes.update(buffer.index,gl.ELEMENT_ARRAY_BUFFER);
   frames.at(-1)!.drawn.push(object);onDraw(object);
  },
  render(root:T.Scene,view:T.Camera){
   const frame={projected:[] as T.Object3D[],drawn:[] as T.Object3D[],lights:[] as T.Object3D[]};frames.push(frame);
   root.updateMatrixWorld();if(view.parent===null)view.updateMatrixWorld();
   Reflect.apply(root.onBeforeRender,root,[renderer,root,view,null]);
   const frustum=new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(view.projectionMatrix,view.matrixWorldInverse),T.WebGLCoordinateSystem,view.reversedDepth);
   const items:{object:T.Mesh;geometry:T.BufferGeometry;material:T.Material;group:T.Group|undefined}[]=[];
   const visit=(object:T.Object3D)=>{
    if(!object.visible)return;
    if(object.layers.test(view.layers)){
     if(object instanceof T.LOD&&object.autoUpdate)object.update(view);
     if((object as T.Light).isLight)frame.lights.push(object);
     if(object instanceof T.Mesh&&(!object.frustumCulled||frustum.intersectsObject(object))){
      frame.projected.push(object);const buffer=objects.update(object);
      if(Array.isArray(object.material)){
       for(const group of buffer.groups){const material=object.material[group.materialIndex??0];if(material?.visible)items.push({object,geometry:buffer,material,group:group as unknown as T.Group});}
      }else if(object.material.visible)items.push({object,geometry:buffer,material:object.material,group:undefined});
     }
    }
    for(const child of object.children)visit(child);
   };
   visit(root);info.render.frame++;
   for(const {object,geometry:buffer,material,group} of items){
    Reflect.apply(object.onBeforeRender,object,[renderer,root,view,buffer,material,group??null]);
    Reflect.apply(material.onBeforeRender,material,[renderer,root,view,buffer,object,group??null]);
    Reflect.apply(renderer.renderBufferDirect,renderer,[view,root,buffer,material,object,group??null]);
    Reflect.apply(object.onAfterRender,object,[renderer,root,view,buffer,material,group??null]);
   }
   Reflect.apply(root.onAfterRender,root,[renderer,root,view]);
  }};
 const typed=renderer as unknown as T.WebGLRenderer;
 return {scene,camera,canvas,meshes,add,renderer:typed,attributes,buffers,frames,fences,deleted,polls,
  draw:()=>typed.render(scene,camera),onFence:(callback:()=>void)=>{onFence=callback;},onDraw:(callback:(object:T.Object3D)=>void)=>{onDraw=callback;},
  ready:(value:boolean)=>{ready=value;},lose(){lost=true;canvas.dispatchEvent(new Event('webglcontextlost'));},
  restore(){lost=false;generation++;canvas.dispatchEvent(new Event('webglcontextrestored'));}};
}

function wheelFixture(count:number,remote=true){
 const f=fixture(),actor=new T.Group(),vehicle=new T.Group(),pivot=new T.Group(),material=new T.MeshStandardMaterial();
 vehicle.name='EUC_ROOT';pivot.name='Body_Suspension';f.scene.add(actor);actor.add(vehicle);vehicle.add(pivot);
 if(remote)pivot.position.x=1000;
 const originals=Array.from({length:count},(_,i)=>{
  const part=new T.Mesh(new T.BoxGeometry(.2,.2,.2),material);part.name='bolt-'+i;part.position.x=i*.01;part.castShadow=true;
  pivot.add(part);return part;
 });
 batchWheelDisplay(vehicle,actor,[]);
 const batch=pivot.children.find(object=>object.userData.presentationOnly) as T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>;
 assert(batch);assert.equal(batch instanceof T.BatchedMesh,false);
 // Remote launch preparation unculls the visible merged presentation mesh;
 // the authored hidden-material originals retain their native frustum policy.
 batch.frustumCulled=false;
 const drawCount=()=>Math.min(batch.geometry.drawRange.count,batch.geometry.index!.count-batch.geometry.drawRange.start);
 const dispose=()=>{actor.removeFromParent();for(const part of originals)part.geometry.dispose();material.dispose();};
 return {...f,actor,pivot,originals,batch,drawCount,dispose};
}

test('bounded projection reaches the actual Three upload path only for admitted drawables and restores exact ownership before fences',async()=>{
 const f=fixture(29),layers=f.meshes.map(mesh=>mesh.layers),before=f.scene.onBeforeRender,after=f.scene.onAfterRender,render=f.renderer.render;
 const stageNames:string[]=[];
 f.onFence(()=>{
  assert.equal(f.renderer.render,render);assert.equal(f.scene.onBeforeRender,before);assert.equal(f.scene.onAfterRender,after);
  assert.equal(f.renderer.shadowMap.autoUpdate,true);assert.equal(f.renderer.shadowMap.needsUpdate,true);
  f.meshes.forEach((mesh,i)=>assert.equal(mesh.layers,layers[i]));
 });
 const receipt=await warmLaunchResources(f.renderer,f.scene,f.camera,f.draw,{prepareStage:(stage,run)=>{stageNames.push(stage);return run();}});
 assert.equal(receipt.selected,29);assert.deepEqual(receipt.batches.map(batch=>batch.selected),[24,5,0]);
 assert.deepEqual(f.frames.map(frame=>frame.projected.length),[24,5,0]);
 assert.equal(f.buffers.length,29*3);assert.equal(f.fences.length,3);assert.equal(f.deleted.length,3);
 assert(f.buffers.every(row=>row.frame<2));
 for(const mesh of f.meshes){assert(f.attributes.get(mesh.geometry.attributes.position));assert(f.attributes.get(mesh.geometry.index!));}
 assert(stageNames.filter(stage=>stage.includes('-retire ')).every(stage=>stage.length<120&&/ n\d+ b\d+ over[01] /.test(stage)));
});

test('byte budget includes source indices and instance arrays and isolates an oversized object without altering it',async()=>{
 const f=fixture(3),large=f.meshes[1];
 large.geometry.setAttribute('unused',new T.Float32BufferAttribute(new Float32Array(300),1));
 const range={...large.geometry.drawRange};
 const instanced=new T.InstancedMesh(geometry(),new T.MeshStandardMaterial(),3);instanced.frustumCulled=false;
 f.add(instanced);
 const receipt=await warmLaunchResources(f.renderer,f.scene,f.camera,f.draw,{maxBytes:160});
 assert.deepEqual(receipt.batches.map(batch=>[batch.selected,batch.estimatedBytes,batch.oversized]),[[2,156,false],[1,1278,true],[1,270,true],[0,0,false]]);
 assert.deepEqual(large.geometry.drawRange,range);assert.equal(instanced.count,3);
});

test('shared Layers references, drawable parents, hidden ancestors, camera layers and all visible lights retain their native meaning',async()=>{
 const f=fixture(2),parent=f.meshes[0],child=f.meshes[1];parent.add(child);
 const shared=new T.Layers(),light=new T.SpotLight();parent.layers=child.layers=light.layers=shared;f.scene.add(light);
 const hidden=new T.Group();hidden.visible=false;const hiddenMesh=f.add();hidden.add(hiddenMesh);hidden.add(new T.PointLight());f.scene.add(hidden);
 const other=f.add();other.layers.set(2);const otherLight=new T.PointLight();otherLight.layers.set(2);f.scene.add(otherLight);
 const far=f.add();far.position.set(10000,0,0);
 const before=f.scene.onBeforeRender;f.scene.onBeforeRender=function(...args){assert.equal(parent.layers,shared);assert.equal(child.layers,shared);before.apply(this,args);};
 const receipt=await warmLaunchResources(f.renderer,f.scene,f.camera,f.draw,{maxDrawables:1});
 assert.equal(receipt.selected,2);assert.deepEqual(f.frames.map(frame=>frame.projected),[[parent],[child],[]]);
 for(const frame of f.frames)assert.deepEqual(frame.lights,[light]);
 assert.equal(parent.layers,shared);assert.equal(child.layers,shared);assert.equal(light.layers,shared);
 assert.equal(hidden.visible,false);assert.equal(other.layers.mask,4);assert.equal(f.attributes.get(hiddenMesh.geometry.attributes.position),undefined);
});

test('native LOD selection happens before admission and invisible materials still receive the same projected attribute preparation',async()=>{
 const f=fixture(),lod=new T.LOD(),near=f.add(),far=f.add(),unpainted=f.add();
 lod.addLevel(near,0);lod.addLevel(far,100);f.scene.add(lod);near.visible=false;far.visible=true;
 (unpainted.material as T.Material).visible=false;
 const receipt=await warmLaunchResources(f.renderer,f.scene,f.camera,f.draw,{maxDrawables:1});
 assert.equal(receipt.selected,2);assert(f.frames.some(frame=>frame.projected.includes(near)));assert(!f.frames.some(frame=>frame.projected.includes(far)));
 assert(f.attributes.get(unpainted.geometry.attributes.position));assert(!f.frames.some(frame=>frame.drawn.includes(unpainted)));
 assert.equal((unpainted.material as T.Material).visible,false);assert.equal(near.visible,true);assert.equal(far.visible,false);
});

test('the real static architecture view owner chooses its batch before admission and balances original visibility afterward',async()=>{
 const f=fixture(3),palette=batchStaticArchitecture(f.scene,f.renderer,[f.scene],()=>false);
 assert(palette);const batch=palette.root.children[0] as T.BatchedMesh;
 const receipt=await warmLaunchResources(f.renderer,f.scene,f.camera,f.draw,{maxDrawables:1});
 assert.equal(receipt.selected,1);assert.deepEqual(f.frames.map(frame=>frame.projected),[[batch],[]]);
 const nativeBatch=batch as T.BatchedMesh&{_matricesTexture:T.DataTexture;_indirectTexture:T.DataTexture;_colorsTexture:T.DataTexture|null};
 const textureBytes=[nativeBatch._matricesTexture,nativeBatch._indirectTexture,nativeBatch._colorsTexture].reduce((sum,texture)=>sum+(texture?.image.data?.byteLength??0),0);
 assert(receipt.batches[0].estimatedBytes>=textureBytes+78*3);
 assert.equal(palette.root.visible,false);assert(f.meshes.every(mesh=>mesh.visible));
 assert(f.meshes.every(mesh=>f.attributes.get(mesh.geometry.attributes.position)===undefined));
 palette.dispose();
});

test('real wheel batch submits its authored indices while gated hidden originals stay outside native projection and uploads',async()=>{
 const f=wheelFixture(3),layers=f.originals.map(part=>part.layers),before=f.batch.onBeforeRender,drawCounts:number[]=[];
 try{
  f.onDraw(object=>{
   assert.equal(object,f.batch);assert.equal(f.batch.onBeforeRender,before);
   assert(f.originals.every(part=>part.layers.mask===0&&matchesLaunchSourceLayers(part,f.camera.layers)));
   drawCounts.push(f.drawCount());
  });
  f.onFence(()=>{
   f.originals.forEach((part,i)=>{
    assert.equal(part.layers,layers[i]);
    // Replacing, rather than mutating, the Layers reference detects a stale
    // source record after a completed draw, before the retirement wait.
    part.layers=new T.Layers();part.layers.set(2);
    assert.equal(matchesLaunchSourceLayers(part,f.camera.layers),false);part.layers=layers[i];
   });
  });
  const receipt=await warmLaunchResources(f.renderer,f.scene,f.camera,f.draw);
  assert.deepEqual(drawCounts,[108]);assert.deepEqual(receipt.batches.map(batch=>batch.selected),[1,0]);
  assert.deepEqual(f.frames.map(frame=>frame.projected),[[f.batch],[]]);
  assert(receipt.batches.every(batch=>batch.selected<=24&&batch.estimatedBytes<=8*1024*1024&&!batch.oversized));
  assert(f.attributes.get(f.batch.geometry.attributes.position));assert(f.attributes.get(f.batch.geometry.index!));
  for(const part of f.originals){
   assert.equal(part.material.visible,false);assert.equal(part.frustumCulled,true);
   assert.equal(f.attributes.get(part.geometry.attributes.position),undefined);assert.equal(f.attributes.get(part.geometry.index!),undefined);
  }
 }finally{f.dispose();}
});

test('real wheel source eligibility survives the 24-drawable boundary without admitting other source geometry',async()=>{
 const f=wheelFixture(26,false),drawCounts:number[]=[];
 try{
  f.onDraw(object=>{assert.equal(object,f.batch);drawCounts.push(f.drawCount());});
  const receipt=await warmLaunchResources(f.renderer,f.scene,f.camera,f.draw);
  assert.deepEqual(receipt.batches.map(batch=>batch.selected),[24,3,0]);
  assert.deepEqual(f.frames.map(frame=>frame.projected),[f.originals.slice(0,24),[...f.originals.slice(24),f.batch],[]]);
  assert.deepEqual(drawCounts,[26*36]);assert(receipt.batches.every(batch=>batch.estimatedBytes<=8*1024*1024&&!batch.oversized));
  const secondUploads=f.buffers.filter(row=>row.frame===1).map(row=>row.array);
  for(const part of f.originals.slice(0,24))assert(!secondUploads.includes(part.geometry.attributes.position.array));
  assert(secondUploads.includes(f.batch.geometry.attributes.position.array));assert(secondUploads.includes(f.batch.geometry.index!.array));
 }finally{f.dispose();}
});

test('wheel source layer, visibility and parent checks retain their ordinary meaning after preparation',async()=>{
 const f=wheelFixture(4),counts:number[]=[],moved=new T.Group();f.actor.add(moved);
 try{
  f.originals[1].layers.set(2);f.originals[2].visible=false;moved.add(f.originals[3]);
  f.onDraw(object=>{assert.equal(object,f.batch);counts.push(f.drawCount());});
  await warmLaunchResources(f.renderer,f.scene,f.camera,f.draw);
  assert.deepEqual(counts,[36]);
  f.originals[0].layers.set(3);f.originals[1].layers.set(0);f.originals[2].visible=true;f.pivot.add(f.originals[3]);
  f.draw();assert.deepEqual(counts,[36,108]);
  f.originals[2].castShadow=false;
  Reflect.apply(f.batch.onBeforeShadow,f.batch,[f.renderer,f.batch,f.camera,f.camera,f.batch.geometry,f.batch.material,null]);
  assert.equal(f.drawCount(),72);
  f.draw();assert.deepEqual(counts,[36,108,108]);
 }finally{f.dispose();}
});

test('all source-layer records clear when layer restoration throws, while the primary failure and remaining cleanup survive',async()=>{
 for(const mode of ['restore','primary','undefined'] as const){
  const f=fixture(3),layers=f.meshes.map(mesh=>mesh.layers),descriptor=Object.getOwnPropertyDescriptor(f.meshes[1],'layers')!;
  const restoreFailure=mode==='undefined'?undefined:Error('layer restoration failed'),primary=Error('native draw failed');
  const before=f.scene.onBeforeRender,after=f.scene.onAfterRender,render=f.renderer.render;let balanced=0;
  f.scene.onAfterRender=function(...args){balanced++;after.apply(this,args);};const ownedAfter=f.scene.onAfterRender;
  f.onDraw(()=>{
   const gate=f.meshes[1].layers;assert.equal(gate.mask,0);assert(matchesLaunchSourceLayers(f.meshes[1],f.camera.layers));
   Object.defineProperty(f.meshes[1],'layers',{configurable:true,get:()=>gate,set:()=>{throw restoreFailure;}});
   if(mode==='primary')throw primary;
  });
  try{
   await assert.rejects(warmLaunchResources(f.renderer,f.scene,f.camera,f.draw,{maxDrawables:1}),error=>error===(mode==='primary'?primary:restoreFailure));
   assert.equal(f.fences.length,0);assert.equal(balanced,1);assert.equal(f.scene.onBeforeRender,before);assert.equal(f.scene.onAfterRender,ownedAfter);assert.equal(f.renderer.render,render);
   assert.equal(f.meshes[0].layers,layers[0]);assert.equal(f.meshes[2].layers,layers[2]);
   assert.equal(f.meshes[1].layers.mask,0);assert.equal(matchesLaunchSourceLayers(f.meshes[1],f.camera.layers),false);
   f.meshes[2].layers=new T.Layers();f.meshes[2].layers.set(2);
   assert.equal(matchesLaunchSourceLayers(f.meshes[2],f.camera.layers),false);
   assert.equal(f.renderer.shadowMap.autoUpdate,true);assert.equal(f.renderer.shadowMap.needsUpdate,true);
  }finally{Object.defineProperty(f.meshes[1],'layers',descriptor);f.meshes[2].layers=layers[2];}
 }
});

test('a failed gate assignment retires its source record and every earlier gate before rejecting',async()=>{
 const f=fixture(3),layers=f.meshes.map(mesh=>mesh.layers),descriptor=Object.getOwnPropertyDescriptor(f.meshes[2],'layers')!,reason=Error('gate assignment failed');
 Object.defineProperty(f.meshes[2],'layers',{configurable:true,get:()=>layers[2],set:()=>{throw reason;}});
 try{
  await assert.rejects(warmLaunchResources(f.renderer,f.scene,f.camera,f.draw,{maxDrawables:1}),error=>error===reason);
  assert.equal(f.fences.length,0);assert.equal(f.meshes[1].layers,layers[1]);
  for(const mesh of f.meshes.slice(1)){
   Object.defineProperty(mesh,'layers',{...descriptor,value:new T.Layers()});mesh.layers.set(2);
   assert.equal(matchesLaunchSourceLayers(mesh,f.camera.layers),false);
  }
 }finally{f.meshes.forEach((mesh,i)=>Object.defineProperty(mesh,'layers',{...descriptor,value:layers[i]}));}
});

test('real selected object and material hooks keep their receiver, arguments, groups and draw ranges',async()=>{
 const f=fixture(1),mesh=f.meshes[0],material=mesh.material as T.Material,seen:string[]=[];
 const originalLayers=mesh.layers;
 mesh.onBeforeRender=function(renderer,scene,camera,buffer,mat,group){
  assert.equal(this,mesh);assert.equal(renderer,f.renderer);assert.equal(scene,f.scene);assert.equal(camera,f.camera);
  assert.equal(buffer,mesh.geometry);assert.equal(mat,material);assert.equal(group,null);assert.equal(this.layers,originalLayers);
  buffer.setDrawRange(0,3);seen.push('object-before');
 };
 material.onBeforeRender=function(_renderer,_scene,_camera,buffer,object){assert.equal(object,mesh);assert.equal(buffer.drawRange.count,3);seen.push('material-before');};
 mesh.onAfterRender=function(){this.geometry.setDrawRange(0,Infinity);seen.push('object-after');};
 f.onDraw(object=>{assert.equal(object,mesh);assert.equal(mesh.geometry.drawRange.count,3);seen.push('draw');});
 await warmLaunchResources(f.renderer,f.scene,f.camera,f.draw);
 assert.deepEqual(seen,['object-before','material-before','draw','object-after']);assert.equal(mesh.geometry.drawRange.count,Infinity);
});

test('animated-shadow requests are suppressed only during batches and exact entry flags return before waiting',async()=>{
 const f=fixture(2);f.renderer.shadowMap.autoUpdate=false;f.renderer.shadowMap.needsUpdate=true;
 f.scene.onBeforeRender=()=>{f.renderer.shadowMap.needsUpdate=true;};
 f.onDraw(()=>{assert.equal(f.renderer.shadowMap.autoUpdate,false);assert.equal(f.renderer.shadowMap.needsUpdate,false);});
 f.onFence(()=>{assert.equal(f.renderer.shadowMap.autoUpdate,false);assert.equal(f.renderer.shadowMap.needsUpdate,true);});
 await warmLaunchResources(f.renderer,f.scene,f.camera,f.draw,{maxDrawables:1});
 assert.equal(f.renderer.shadowMap.autoUpdate,false);assert.equal(f.renderer.shadowMap.needsUpdate,true);
});

test('unfinished native retirement blocks the next batch and context loss stops old fence access',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});const f=fixture(3);f.ready(false);
 const before=f.scene.onBeforeRender,render=f.renderer.render,layers=f.meshes.map(mesh=>mesh.layers);
 const rejected=assert.rejects(warmLaunchResources(f.renderer,f.scene,f.camera,f.draw,{maxDrawables:1}),StartupContextError);
 await flushMicrotasks();assert.equal(f.frames.length,1);assert.equal(f.fences.length,1);
 assert.equal(f.scene.onBeforeRender,before);assert.equal(f.renderer.render,render);f.meshes.forEach((mesh,i)=>assert.equal(mesh.layers,layers[i]));
 const polls=f.polls.length;f.lose();f.restore();await rejected;t.mock.timers.tick(90000);
 assert.equal(f.frames.length,1);assert.equal(f.polls.length,polls);assert.equal(f.deleted.length,0);
});

test('already-signaled fences still yield a real task before another draw, and cancellation at that boundary prevents the next batch',async()=>{
 const f=fixture(2),order:string[]=[];
 f.onFence(()=>{if(f.fences.length===1)setTimeout(()=>order.push('task'),0);});
 f.onDraw(()=>order.push('draw'));
 await warmLaunchResources(f.renderer,f.scene,f.camera,f.draw,{maxDrawables:1});assert.deepEqual(order,['draw','task','draw']);
 const g=fixture(2),cancel=new AbortController(),reason=Error('closed while yielding');
 g.onFence(()=>setTimeout(()=>cancel.abort(reason),0));
 await assert.rejects(warmLaunchResources(g.renderer,g.scene,g.camera,g.draw,{signal:cancel.signal,maxDrawables:1}),error=>error===reason);
 assert.equal(g.frames.length,1);assert.equal(g.deleted.length,1);
});

test('unexpected nested renders are rejected before delegation and restore hooks, layers and view-owner cleanup',async()=>{
 const f=fixture(2);let beforeCount=0,afterCount=0;
 f.scene.onBeforeRender=()=>{beforeCount++;};f.scene.onAfterRender=()=>{afterCount++;};
 f.meshes[0].onBeforeRender=()=>f.renderer.render(f.scene,f.camera);
 const before=f.scene.onBeforeRender,after=f.scene.onAfterRender,render=f.renderer.render,layers=f.meshes.map(mesh=>mesh.layers);
 await assert.rejects(warmLaunchResources(f.renderer,f.scene,f.camera,f.draw,{maxDrawables:1}),/Nested render is unsupported/);
 assert.equal(f.frames.length,1);assert.equal(beforeCount,1);assert.equal(afterCount,1);assert.equal(f.fences.length,0);
 assert.equal(f.scene.onBeforeRender,before);assert.equal(f.scene.onAfterRender,after);assert.equal(f.renderer.render,render);
 f.meshes.forEach((mesh,i)=>assert.equal(mesh.layers,layers[i]));assert.equal(f.renderer.shadowMap.autoUpdate,true);assert.equal(f.renderer.shadowMap.needsUpdate,true);
});

test('primary render/cancellation failures survive a throwing cleanup hook and all owned state still restores',async()=>{
 for(const abort of [false,true]){
  const f=fixture(2),cancel=new AbortController(),reason=Error(abort?'cancelled':'native draw failed'),cleanupError=Error('after hook failed');
  const layers=f.meshes.map(mesh=>mesh.layers);f.scene.onAfterRender=()=>{throw cleanupError;};
  f.onDraw(()=>{if(abort){cancel.abort(reason);throw reason;}throw reason;});
  const before=f.scene.onBeforeRender,after=f.scene.onAfterRender,render=f.renderer.render;
  await assert.rejects(warmLaunchResources(f.renderer,f.scene,f.camera,f.draw,{signal:cancel.signal,maxDrawables:1}),error=>error===reason);
  assert.equal(f.scene.onBeforeRender,before);assert.equal(f.scene.onAfterRender,after);assert.equal(f.renderer.render,render);
  f.meshes.forEach((mesh,i)=>assert.equal(mesh.layers,layers[i]));assert.equal(f.renderer.shadowMap.autoUpdate,true);assert.equal(f.renderer.shadowMap.needsUpdate,true);assert.equal(f.fences.length,0);
 }
});

test('known shader failure cannot be turned into success by signaled fences; incomplete callbacks and invalid requests also fail',async()=>{
 const f=fixture(1);f.renderer.info.programs=[{diagnostics:{runnable:false}}] as unknown as NonNullable<T.WebGLRenderer['info']['programs']>;
 await assert.rejects(warmLaunchResources(f.renderer,f.scene,f.camera,f.draw),/Shader program failed/);assert.equal(f.fences.length,0);
 const g=fixture(1);await assert.rejects(warmLaunchResources(g.renderer,g.scene,g.camera,()=>{}),/did not complete its native scene hooks/);
 for(const maxDrawables of [0,65,NaN])await assert.rejects(warmLaunchResources(g.renderer,g.scene,g.camera,g.draw,{maxDrawables}),/Invalid launch resource batch budget/);
 const cancel=new AbortController();cancel.abort();await assert.rejects(warmLaunchResources(g.renderer,g.scene,g.camera,g.draw,{signal:cancel.signal}),{name:'AbortError'});
 assert.equal(g.frames.length,0);assert.equal(g.fences.length,0);
});
