import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {WebGLAttributes} from 'three/src/renderers/webgl/WebGLAttributes.js';
import {FarTreeVisibility,TreeCameraVisibility,TreeInstanceVisibility,TreeShadowVisibility,copySelectedTreeSource} from './farTreeVisibility.ts';
import {referenceTree} from './referenceTrees.ts';
import {readFileSync} from 'node:fs';
import {GroundInstanceSelection,reuseNatureInstanceSelection} from './natureViewSelection.ts';
import {uploadInstancePrefix} from './instanceUpload.ts';

function view(x=0,y=4,z=0,targetZ=-100){
 const camera=new T.PerspectiveCamera(60,1.5,.1,1000);
 camera.position.set(x,y,z);camera.lookAt(x,y,targetZ);camera.updateMatrixWorld(true);return camera;
}
function pair(count:number,geometry:T.BufferGeometry[]=[new T.BoxGeometry(1,6,1).translate(0,3,0),new T.BoxGeometry(6,6,6).translate(0,8,0)]){
 const meshes=geometry.map(g=>{
  const mesh=new T.InstancedMesh(g,new T.MeshBasicMaterial({side:T.DoubleSide}),count);
  mesh.castShadow=false;mesh.frustumCulled=false;
  g.setAttribute('lodWeight',new T.InstancedBufferAttribute(new Float32Array(count),1));
  g.setAttribute('canopyDensity',new T.InstancedBufferAttribute(new Float32Array(count),1));
  g.setAttribute('sourceId',new T.InstancedBufferAttribute(new Uint32Array(count),1));
  mesh.updateMatrixWorld(true);return mesh;
 });
 // Construction precedes the original selector's first lazy instanceColor.
 const visibility=new FarTreeVisibility(meshes);
 return {meshes,visibility};
}
function fill(meshes:T.InstancedMesh[],matrices:T.Matrix4[],season=0){
 for(const mesh of meshes){
  mesh.count=matrices.length;
  matrices.forEach((matrix,i)=>{
   mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,new T.Color((i+1)/10,.25+season/100,.7));
   mesh.geometry.getAttribute('sourceId').setX(i,i);
   mesh.geometry.getAttribute('lodWeight').setX(i,(i+1)/(matrices.length+1));
   mesh.geometry.getAttribute('canopyDensity').setX(i,season===1?0:.48+i*.03);
  });
 }
}
const translation=(x:number,z:number)=>new T.Matrix4().makeTranslation(x,0,z);

test('distant tree cell rejection preserves every individual result after moving the camera, parents and sources',()=>{
 const matrices=Array.from({length:480},(_,i)=>translation((i*73%1001)-500,(i*41%947)-500));
 const a=pair(matrices.length),b=pair(matrices.length);
 const cells=new TreeInstanceVisibility(a.meshes,undefined,'far',undefined,true);
 const preparedView=new TreeCameraVisibility();
 const individual=new TreeInstanceVisibility(b.meshes,undefined,'near',undefined,true);
 const ids=(m:T.InstancedMesh)=>Array.from(m.geometry.getAttribute('sourceId').array.slice(0,m.count));
 for(let pass=0;pass<2;pass++){
  if(pass)matrices.reverse();
  fill(a.meshes,matrices);fill(b.meshes,matrices);
  cells.capture();individual.capture();
  for(const offset of [0,175,-80]){
   for(const mesh of [...a.meshes,...b.meshes]){mesh.position.x=offset;mesh.updateMatrixWorld(true);}
   for(const camera of [view(),view(30,7,-90,200),view(-300,15,60,-270)]){
    assert.equal(cells.render(camera,false,preparedView.read(camera)),individual.render(camera));
    assert.deepEqual(ids(a.meshes[0]),ids(b.meshes[0]));
    assert.equal(cells.render(camera),individual.render(camera),'stationary camera reuses the same selection');
    cells.render(camera,true);
    assert.equal(cells.render(camera),individual.render(camera),'a shadow fallback invalidates the camera selection');
   }
  }
 }
});

test('stable distant sources retain their selection until placement order or GPU fade changes',()=>{
 const a={x:0},b={x:10},weight=(source:typeof a)=>source===a?1:.75;
 const first=reuseNatureInstanceSelection(undefined,[a,b],weight);
 assert.equal(reuseNatureInstanceSelection(first,[a,b],p=>weight(p)+Number.EPSILON),first);
 assert.notEqual(reuseNatureInstanceSelection(first,[b,a],weight),first);
 assert.notEqual(reuseNatureInstanceSelection(first,[a,{...b}],weight),first);
 const changed=reuseNatureInstanceSelection(first,[a,b],p=>p===a?1:.5);
 assert.notEqual(changed,first);
 assert.deepEqual(Array.from(changed.weights),[1,.5]);
});


const groundPlant=(x:number,z:number,seed:number)=>({
 id:'grass',x,y:.15,z,yaw:seed*.37,scale:.4+seed*.13,heightScale:.5+seed*.2,
 tint:seed*.13,canopyTone:.9-seed*.07
});
type GroundPlant=ReturnType<typeof groundPlant>;

test('static ground source reuse skips only exact ordered snapshots, including empty pools',()=>{
 const source=new GroundInstanceSelection<GroundPlant>(),a=groundPlant(0,-20,1),b=groundPlant(0,20,2);let writes=0;
 const update=(sources:GroundPlant[])=>source.refresh(sources,()=>{writes++;});
 assert.equal(update([]),true);assert.equal(update([]),false);assert.equal(writes,1);
 assert.equal(update([a,b]),true);assert.equal(update([a,b]),false);
 assert.equal(update([b,a]),true);assert.equal(update([b,{...a}]),true);
 const aliased=[b];assert.equal(update(aliased),true);assert.equal(update(aliased),false);
 b.tint+=.1;assert.equal(update(aliased),true);assert.equal(update(aliased),false);
 b.heightScale+=.2;assert.equal(update(aliased),true);assert.equal(update(aliased),false);
 aliased[0]=a;assert.equal(update(aliased),true);
 assert.equal(update([b]),true);assert.equal(update([]),true);
 source.invalidate();assert.equal(update([]),true);assert.equal(writes,11);
 const broken=new GroundInstanceSelection<GroundPlant>();
 assert.throws(()=>broken.refresh([a],()=>{throw Error('capture failed');}),/capture failed/);
 assert.equal(broken.refresh([a],()=>{}),true,'failed capture must not count as a saved source');
});

test('unchanged static ground pools preserve compacted float32 sources, picking and uploads across views',()=>{
 type Plant=GroundPlant;
 const makePool=()=>{
  const mesh=new T.InstancedMesh(new T.BoxGeometry(1,.3,1),new T.MeshBasicMaterial(),8);
  mesh.frustumCulled=false;mesh.castShadow=false;mesh.receiveShadow=true;
  mesh.setColorAt(0,new T.Color(0xffffff));mesh.updateMatrixWorld(true);
  return {mesh,visibility:new TreeInstanceVisibility([mesh],undefined,'near'),selection:new GroundInstanceSelection<Plant>(),writes:0};
 };
 const original=makePool(),optimized=makePool();
 const a=groundPlant(0,-20,1),b=groundPlant(0,20,2),c=groundPlant(0,-45,3),d=groundPlant(35,-30,4),e=groundPlant(0,-12,5);
 let originalRefreshes=0;
 function refresh(pool:ReturnType<typeof makePool>,sources:readonly Plant[]){
  const {mesh,visibility}=pool;pool.writes++;
  mesh.count=sources.length;
  sources.forEach((p,i)=>{
   mesh.setMatrixAt(i,new T.Matrix4().compose(new T.Vector3(p.x,p.y,p.z),new T.Quaternion().setFromAxisAngle(new T.Vector3(0,1,0),p.yaw),new T.Vector3(p.scale,1,p.heightScale)));
   mesh.setColorAt(i,new T.Color(p.tint,.1+p.tint*.11,p.canopyTone));
  });
  uploadInstancePrefix(mesh.instanceMatrix,mesh.count);uploadInstancePrefix(mesh.instanceColor,mesh.count);
  visibility.capture();
 }
 const attrs=(mesh:T.InstancedMesh)=>[mesh.instanceMatrix,mesh.instanceColor!];
 const front=view(0,2,0,-40),back=view(0,2,0,40),side=view(35,2,0,-40);
 const ray=new T.Raycaster(new T.Vector3(0,.15,0),new T.Vector3(0,0,-1));
 const arrayView=new T.ArrayCamera([front,back]);
 const compare=(sources:readonly Plant[],camera:T.Camera,force=false)=>{
  if(force)optimized.selection.invalidate();
  refresh(original,sources);originalRefreshes++;
  optimized.selection.refresh(sources,()=>refresh(optimized,sources));
  assert.deepEqual(copySelectedTreeSource(optimized.mesh),copySelectedTreeSource(original.mesh));
  assert.deepEqual(optimized.mesh.boundingSphere,original.mesh.boundingSphere);
  assert.equal(optimized.visibility.render(camera,false),original.visibility.render(camera,false));
  assert.equal(optimized.mesh.count,original.mesh.count);
  for(let i=0;i<2;i++){
   const left=attrs(optimized.mesh)[i],right=attrs(original.mesh)[i];
   assert.deepEqual(left.array.slice(0,optimized.mesh.count*left.itemSize),right.array.slice(0,original.mesh.count*right.itemSize));
  }
  assert.deepEqual(ray.intersectObject(optimized.mesh).map(h=>[h.instanceId,h.distance]),ray.intersectObject(original.mesh).map(h=>[h.instanceId,h.distance]));
 };
 compare([a,b,c,d],front);
 const versions=attrs(optimized.mesh).map(a=>a.version);
 const pending=attrs(optimized.mesh).map(a=>a.updateRanges.map(range=>({...range})));
 compare([a,b,c,d],front);
 assert.deepEqual(attrs(optimized.mesh).map(a=>a.version),versions,'unchanged source and view must not mark matrix or color for upload');
 assert.deepEqual(attrs(optimized.mesh).map(a=>a.updateRanges),pending,'pending upload ranges remain intact');
 for(const camera of [back,side,arrayView,front])compare([a,b,c,d],camera);
 compare([a,e,d],front);compare([e,a,d],front);compare([e,a,d],back);
 compare([e,a,d],front,true);compare([],back);compare([],front);
 compare([b,c],front);compare([b,c],back);
 b.tint+=.1;compare([b,c],back);compare([b,c],front);
 c.heightScale+=.2;compare([b,c],front);compare([b,c],back);
 assert.equal(original.writes,originalRefreshes);assert.equal(original.writes,18);
 assert.equal(optimized.writes,8,'skip ten complete source recaptures without changing anything visible');
});

test('two pools share camera planes and both respond to changes within one frame',t=>{
 const first=pair(2),second=pair(2),camera=view(0,0);
 for(const pool of [first,second]){
  fill(pool.meshes,[translation(0,-30),translation(0,30)]);
  pool.visibility.capture();
 }
 const planes=t.mock.method(T.Frustum.prototype,'setFromProjectionMatrix');
 function check(expected:number[],builds:number){
  for(const pool of [first,second]){
   pool.visibility.render(camera);
   assert.deepEqual(ids(pool.meshes[0]),expected);
  }
  assert.equal(planes.mock.callCount(),builds);
 }
 check([0],1);
 camera.lookAt(0,0,100);camera.updateMatrixWorld(true);check([1],2);
 camera.far=10;camera.updateProjectionMatrix();check([],3);
 camera.matrixWorld.elements[15]=0;check([0,1],3);
 camera.updateMatrixWorld(true);check([],4);
});

test('near trees keep every shadow caster and pickable instance when the beauty pass is compacted',()=>{
 const {meshes}=pair(3);
 meshes.forEach(mesh=>mesh.castShadow=true);
 const near=new TreeInstanceVisibility(meshes,undefined,'near'),camera=view();
 fill(meshes,[translation(0,40),translation(0,-40),translation(300,-40)]);
 near.capture();
 const ray=new T.Raycaster(new T.Vector3(0,3,0),new T.Vector3(0,0,1));
 const originalHits=ray.intersectObject(meshes[0]).map(h=>[h.instanceId,h.distance]);
 assert(originalHits.length);
 assert.equal(near.render(camera),1);
 assert.deepEqual(ids(meshes[0]),[1]);
 assert.deepEqual(ray.intersectObject(meshes[0]).map(h=>[h.instanceId,h.distance]),originalHits);
 assert.deepEqual(ids(meshes[0]),[1]);
 assert.equal(near.render(camera,true),3);
 assert.deepEqual(ids(meshes[0]),[0,1,2]);
 assert.equal(near.render(camera),1);
 const away=view(0,4,0,100);
 assert.equal(near.render(away),1);
 assert.deepEqual(ids(meshes[0]),[0]);
});

test('near tree shadow updates keep both view-visible trees and offscreen casters without submitting either outside set',()=>{
 const {meshes}=pair(3);
 meshes.forEach(mesh=>mesh.castShadow=true);
 const near=new TreeInstanceVisibility(meshes,undefined,'near');
 fill(meshes,[translation(0,40),translation(0,-40),translation(300,-40)]);
 near.capture();
 const scene=new T.Scene(),directional=new T.DirectionalLight(0xffffff,1);
 directional.castShadow=true;
 directional.position.set(0,80,40);directional.target.position.set(0,0,40);
 directional.shadow.camera.far=120;directional.shadow.camera.updateProjectionMatrix();
 scene.add(directional,directional.target);
 scene.updateMatrixWorld(true);
 const viewCamera=view(),shadowSelector=new TreeShadowVisibility();
 const renderer={shadowMap:{enabled:true,autoUpdate:false,needsUpdate:true,type:T.PCFShadowMap},xr:{isPresenting:false},capabilities:{reversedDepthBuffer:false}};
 const realCamera=directional.shadow.camera.matrixWorld.clone();
 const shadowView=shadowSelector.forRender(scene,renderer as unknown as T.WebGLRenderer,viewCamera);
 assert.equal(near.render(viewCamera,shadowView),2);
 assert.deepEqual(ids(meshes[0]),[1,0]);
 assert(directional.shadow.camera.matrixWorld.equals(realCamera),'visibility leaves the renderer shadow camera untouched');
 const mesh=meshes[0],args=[renderer as unknown as T.WebGLRenderer,scene,viewCamera,mesh.geometry,mesh.material as T.Material,null!] as const;
 const ray=new T.Raycaster(new T.Vector3(0,3,0),new T.Vector3(0,0,1));
 mesh.onBeforeRender(...args);assert.deepEqual(ids(mesh),[1]);
 mesh.onAfterRender(...args);assert.deepEqual(ids(mesh),[1,0]);
 const uploaded=mesh.instanceMatrix.version;
 near.render(viewCamera,false);assert.deepEqual(ids(mesh),[1]);
 near.render(viewCamera,shadowView);assert.deepEqual(ids(mesh),[1,0]);
 assert.equal(mesh.instanceMatrix.version,uploaded,'the previous shadow suffix is still resident');
 // All sources are retained, but reordered. Picking still reports the
 // author's instance ID on either side of the camera.
 fill(meshes,[translation(0,40),translation(0,-40)]);
 near.capture();near.render(viewCamera,shadowView);
 assert.deepEqual(ids(mesh),[1,0]);assert(ray.intersectObject(mesh).some(hit=>hit.instanceId===0));
 ray.ray.direction.z=-1;assert(ray.intersectObject(mesh).some(hit=>hit.instanceId===1));
 ray.ray.direction.z=1;
 // Put the offscreen caster last. The shadow and raycaster keep both
 // sources, but the ordinary color draw can stop at the first instance.
 fill(meshes,[translation(0,-40),translation(0,40),translation(300,-40)]);
 near.capture();assert.equal(near.render(viewCamera,shadowView),2);
 mesh.onBeforeRender(...args);assert.deepEqual(ids(mesh),[0]);
 assert(ray.intersectObject(mesh).some(hit=>hit.instanceId===1));
 mesh.onAfterRender(...args);assert.deepEqual(ids(mesh),[0,1]);
 near.render(viewCamera,true);mesh.onBeforeRender(...args);
 assert.deepEqual(ids(mesh),[0,1,2]);mesh.onAfterRender(...args);
 const extra=new T.PointLight();extra.castShadow=true;scene.add(extra);
 assert.equal(shadowSelector.forRender(scene,renderer as unknown as T.WebGLRenderer,viewCamera),true);
 assert.equal(near.render(viewCamera,true),3);
 renderer.shadowMap.needsUpdate=false;
 assert.equal(shadowSelector.forRender(scene,renderer as unknown as T.WebGLRenderer,viewCamera),false);
});
const ids=(mesh:T.InstancedMesh)=>Array.from({length:mesh.count},(_,i)=>mesh.geometry.getAttribute('sourceId').getX(i));
const streams=(mesh:T.InstancedMesh)=>[mesh.instanceMatrix,mesh.instanceColor!,...['lodWeight','canopyDensity','sourceId'].map(name=>mesh.geometry.getAttribute(name) as T.BufferAttribute)];

test('tight tree bounds skip side-of-view geometry and preserve it for the light and next view',()=>{
 const {meshes,visibility:original}=pair(3,[
  new T.BoxGeometry(.3,20,.3).translate(0,10,0),
  new T.BoxGeometry(1,2,1).translate(0,18,0),
 ]);
 meshes.forEach(mesh=>mesh.userData.seasonalLeaf=true);
 const tighter=new TreeInstanceVisibility(meshes,undefined,'far',undefined,true);
 const source=[translation(0,-10),translation(12,-10),translation(-12,-10)];
 const start=view(0,4,0,-10);
 fill(meshes,source);original.capture();
 assert.equal(original.render(start),3);
 fill(meshes,source);tighter.capture();
 assert.equal(tighter.render(start),1);
 assert.deepEqual(ids(meshes[0]),[0]);
 const light=new T.OrthographicCamera(-2,2,30,-30,.1,90);
 light.position.set(12,4,0);light.lookAt(12,4,-10);light.updateMatrixWorld(true);
 const matrix=new T.Matrix4().multiplyMatrices(light.projectionMatrix,light.matrixWorldInverse);
 const shadow={frustum:new T.Frustum().setFromProjectionMatrix(matrix),margin:.02};
 assert.equal(tighter.render(start,shadow),2);
 assert.deepEqual(ids(meshes[0]),[0,1]);
 assert.deepEqual(ids(meshes[1]),[0,1]);
 assert.equal(tighter.render(view(-12,4,0,-10)),1);
 assert.deepEqual(ids(meshes[0]),[2]);
 assert.equal(tighter.render(start,true),3);
 assert.deepEqual(ids(meshes[0]),[0,1,2]);
});

test('far trees compact matrix, colour, seasonal density and fade from immutable sources across views',()=>{
 const {meshes,visibility}=pair(4),matrices=[translation(0,-40),translation(0,40),translation(300,-40),translation(0,-70)];
 fill(meshes,matrices);const original=meshes.map(mesh=>streams(mesh).map(attribute=>attribute.array.slice()));
 const geometry=meshes.map(mesh=>({object:mesh.geometry,positions:mesh.geometry.attributes.position.array.slice()}));
 visibility.capture();assert.equal(visibility.sourceCount,4);
 assert.equal(visibility.render(view()),2);assert.deepEqual(ids(meshes[0]),[0,3]);
 for(const [part,mesh] of meshes.entries())for(const [s,attribute]of streams(mesh).entries())for(const [out,id]of ids(mesh).entries()){
  assert.deepEqual(Array.from(attribute.array.slice(out*attribute.itemSize,(out+1)*attribute.itemSize)),Array.from(original[part][s].slice(id*attribute.itemSize,(id+1)*attribute.itemSize)));
 }
 const versions=meshes.flatMap(mesh=>streams(mesh).map(attribute=>attribute.version));
 visibility.render(view());assert.deepEqual(meshes.flatMap(mesh=>streams(mesh).map(attribute=>attribute.version)),versions,'unchanged membership performs no upload');
 assert.equal(visibility.render(view(0,4,0,100)),1);assert.deepEqual(ids(meshes[0]),[1],'rotation without translation selects the new side');
 assert.equal(visibility.render(view()),2);assert.deepEqual(ids(meshes[0]),[0,3],'secondary views cannot consume the saved source set');
 for(const [i,mesh]of meshes.entries()){
  assert.equal(mesh.geometry,geometry[i].object);assert.deepEqual(mesh.geometry.attributes.position.array,geometry[i].positions);assert.equal(mesh.castShadow,false);
 }
 // Original selection may replace membership and season while both cameras
 // remain at the same position. The new source attributes must take effect.
 fill(meshes,[translation(0,-20),translation(0,-50)],1);visibility.capture();visibility.render(view());
 assert.equal(visibility.sourceCount,2);assert.deepEqual(ids(meshes[0]),[0,1]);assert.deepEqual(Array.from(meshes[0].geometry.getAttribute('canopyDensity').array).slice(0,2),[0,0]);
});

test('layer-only camera overlay leaves world instances and upload versions untouched',()=>{
 const {meshes,visibility}=pair(2);fill(meshes,[translation(0,-40),translation(0,40)]);visibility.capture();const camera=view();visibility.render(camera);
 const versions=meshes.flatMap(mesh=>streams(mesh).map(attribute=>attribute.version));const overlay=view();overlay.layers.set(30);overlay.far=10;overlay.updateProjectionMatrix();
 visibility.render(overlay);visibility.render(camera);
 assert.deepEqual(ids(meshes[0]),[0]);assert.deepEqual(meshes.flatMap(mesh=>streams(mesh).map(attribute=>attribute.version)),versions);
});

test('XR, invalid cameras and invalid instance/world transforms retain source geometry',()=>{
 const {meshes,visibility}=pair(3);fill(meshes,[translation(0,-40),translation(0,40),translation(300,-40)]);visibility.capture();const camera=view();visibility.render(camera);
 visibility.render(new T.ArrayCamera([camera,view(0,4,0,100)]));assert.deepEqual(ids(meshes[0]),[0,1,2]);
 visibility.render(camera);const invalid=view();invalid.projectionMatrix.elements[0]=NaN;visibility.render(invalid);assert.equal(meshes[0].count,3);
 visibility.render(camera);invalid.projectionMatrix.makeScale(0,0,0);visibility.render(invalid);assert.equal(meshes[0].count,3);
 const rounded=view();rounded.matrixWorldInverse.elements[15]=1+Number.EPSILON;
 visibility.render(rounded);assert.deepEqual(ids(meshes[0]),[0],'ordinary inverse-matrix roundoff keeps useful culling');
 const malformed=translation(300,-40);malformed.elements[12]=NaN;fill(meshes,[translation(0,-40),translation(0,40),malformed]);visibility.capture();visibility.render(camera);assert.deepEqual(ids(meshes[0]),[0,2]);
 meshes[0].matrixWorld.elements[12]=NaN;visibility.render(camera);assert.equal(meshes[0].count,3);
});

test('source-wide local raycast bounds survive opposite views, full restoration and source replacement',()=>{
 const {meshes,visibility}=pair(2);fill(meshes,[translation(0,-40),translation(0,40)]);visibility.capture();
 visibility.render(view(0,4,0,100));visibility.render(view());
 const ray=new T.Raycaster(new T.Vector3(0,3,0),new T.Vector3(0,0,-1));
 assert(ray.intersectObject(meshes[0],false).length>0,'the front tree remains a photo occluder after a rear view');
 assert(meshes[0].boundingSphere!.containsPoint(new T.Vector3(0,3,40)),'broad phase also retains the full source region');
 fill(meshes,[translation(0,-400),translation(0,400)]);visibility.capture();visibility.render(view());
 assert(ray.intersectObject(meshes[0],false).length>0,'a changed source range refreshes the photo broad phase');
 assert(meshes[0].boundingSphere!.containsPoint(new T.Vector3(0,3,400)));
});

test('first GPU upload followed by an all-visible source rewrite uploads the complete new prefix',()=>{
 type Buffer={data:Float32Array};let bound:Buffer|undefined;
 const gl={FLOAT:0x1406,ARRAY_BUFFER:0x8892,createBuffer:()=>({data:new Float32Array(0)}),bindBuffer:(_target:number,buffer:Buffer)=>{bound=buffer;},
  bufferData:(_target:number,array:Float32Array)=>{bound!.data=array.slice();},
  bufferSubData:(_target:number,offset:number,array:Float32Array,start=0,count=array.length)=>{bound!.data.set(array.subarray(start,start+count),offset/array.BYTES_PER_ELEMENT);}};
 const gpu=new WebGLAttributes(gl as unknown as WebGL2RenderingContext);
 const {meshes,visibility}=pair(2,[new T.BoxGeometry(.1,.1,.1)]),mesh=meshes[0];
 fill(meshes,[translation(0,-5),translation(0,5)]);visibility.capture();visibility.render(view(0,0));gpu.update(mesh.instanceMatrix,gl.ARRAY_BUFFER);
 assert.deepEqual(mesh.instanceMatrix.updateRanges,[{start:0,count:32}],'a count-only shrink retains the pending capture range');
 const version=mesh.instanceMatrix.version;
 fill(meshes,[]);visibility.capture();assert.equal(visibility.render(view(0,0)),0);
 assert.equal(mesh.instanceMatrix.version,version,'an empty pool must not trigger a full buffer upload');
 assert.deepEqual(mesh.instanceMatrix.updateRanges,[{start:0,count:32}],'an empty capture preserves a pending prefix');
 fill(meshes,[translation(0,-7),translation(0,-10)]);visibility.capture();assert.equal(visibility.render(view(0,0)),2);gpu.update(mesh.instanceMatrix,gl.ARRAY_BUFFER);
 const data=(gpu.get(mesh.instanceMatrix)!.buffer as unknown as Buffer).data;
 assert.equal(data[14],-7);assert.equal(data[30],-10,'the newly visible tail was uploaded, not left behind the camera');
});

test('camera compaction leaves stable GPU slots alone and uploads a newly visible tail',()=>{
 const {meshes,visibility}=pair(2,[new T.BoxGeometry(.1,.1,.1)]),mesh=meshes[0];
 fill(meshes,[translation(0,-5),translation(0,-25)]);
 visibility.capture();
 const attribute=mesh.instanceMatrix,camera=view(0,0);
 attribute.clearUpdateRanges();
 const version=attribute.version;
 camera.far=10;camera.updateProjectionMatrix();
 assert.equal(visibility.render(camera),1);
 assert.equal(attribute.version,version);
 assert.deepEqual(attribute.updateRanges,[]);
 camera.far=100;camera.updateProjectionMatrix();
 assert.equal(visibility.render(camera),2);
 assert.equal(attribute.version,version+1);
 assert.deepEqual(attribute.updateRanges,[{start:16,count:16}]);
 assert.equal(attribute.array[14],-5);
 assert.equal(attribute.array[30],-25);
});

test('float32 cancellation and a crown intersecting the view remain conservatively visible',()=>{
 const {meshes,visibility}=pair(1,[new T.BoxGeometry(.2,.2,.2)]),mesh=meshes[0];
 fill(meshes,[translation(-100000000,-2)]);mesh.matrixWorld.makeTranslation(100000003,0,0);visibility.capture();
 // Shader float32 rounding cancels these translations to zero even though the
 // CPU product places the centre outside the camera. The error budget includes
 // the intermediate magnitudes, so this potentially visible tree is retained.
 assert.equal(visibility.render(view(0,0)),1);
 const partial=pair(1,[new T.BoxGeometry(1,1,1),new T.BoxGeometry(100,3,3).translate(-50,0,0)]);
 fill(partial.meshes,[translation(70,-40)]);partial.visibility.capture();assert.equal(partial.visibility.render(view(0,0)),1,'offscreen trunk cannot remove an intersecting crown');
});

function originalFarTreeGeometry(){
 const glb=readFileSync(new URL('../../public/belle/nature/seasonal-trees.glb',import.meta.url));
 const jsonSize=glb.readUInt32LE(12);
 const gltf=JSON.parse(glb.toString('utf8',20,20+jsonSize));
 const parts=['birch__trunk__lod','birch__leaves__lod'].map(name=>{
  const node=gltf.nodes.find((item:{name:string})=>item.name===name);
  const accessor=gltf.accessors[gltf.meshes[node.mesh].primitives[0].attributes.POSITION],view=gltf.bufferViews[accessor.bufferView];
  assert.equal(accessor.componentType,5126);
  const offset=28+jsonSize+(view.byteOffset??0)+(accessor.byteOffset??0),positions=new Float32Array(accessor.count*3);
  for(let i=0;i<accessor.count;i++)for(let j=0;j<3;j++)positions[3*i+j]=glb.readFloatLE(offset+i*(view.byteStride??12)+4*j);
  const geometry=new T.BufferGeometry().setAttribute('position',new T.BufferAttribute(positions,3));
  return geometry.translate(node.translation?.[0]??0,node.translation?.[1]??0,node.translation?.[2]??0);
 });
 return parts;
}
const farTreeFixtures=[
 {name:'reference tree',geometry:()=>{const tree=referenceTree('maple',true,16);return [tree.trunk,tree.leaves];}},
 {name:'original seasonal GLB',geometry:originalFarTreeGeometry},
];
for(const fixture of farTreeFixtures)test(fixture.name+' vertices visible after float32 transforms survive culling under camera and parent changes',()=>{
 const {meshes}=pair(6,fixture.geometry());
 const visibility=new TreeInstanceVisibility(meshes,undefined,'far',undefined,true);
 const matrices=Array.from({length:6},(_,i)=>new T.Matrix4().compose(new T.Vector3((i%3-1)*27,0,i<3?-45:35),new T.Quaternion().setFromEuler(new T.Euler(.03,i*.47,.02)),new T.Vector3(.8+i*.09,1.2+i*.04,1.1)));
 fill(meshes,matrices);const scene=new T.Scene();meshes.forEach(mesh=>scene.add(mesh));scene.updateMatrixWorld(true);visibility.capture();
 const point=new T.Vector4(),instancePoint=new T.Vector4(),clip=new T.Vector4();
 const gpuMultiply=(out:T.Vector4,m:T.Matrix4,p:T.Vector4)=>{const e=m.elements,f=Math.fround;return out.set(f(f(f(f(e[0])*p.x)+f(f(e[4])*p.y))+f(f(f(e[8])*p.z)+f(f(e[12])*p.w))),f(f(f(f(e[1])*p.x)+f(f(e[5])*p.y))+f(f(f(e[9])*p.z)+f(f(e[13])*p.w))),f(f(f(f(e[2])*p.x)+f(f(e[6])*p.y))+f(f(f(e[10])*p.z)+f(f(e[14])*p.w))),f(f(f(f(e[3])*p.x)+f(f(e[7])*p.y))+f(f(f(e[11])*p.z)+f(f(e[15])*p.w))));};
 const sourceMatrices=meshes.map(mesh=>Array.from({length:6},(_,i)=>new T.Matrix4().fromArray(mesh.instanceMatrix.array,i*16)));
 let checked=0;
 for(const shear of [0,.3]){
  scene.matrixAutoUpdate=false;scene.matrix.set(1,shear,0,3170,0,1,.1,0,0,0,1,245,0,0,0,1);scene.updateMatrixWorld(true);
  for(let heading=0;heading<360;heading+=45){
   const camera=view(3170,9,245),angle=heading*Math.PI/180;camera.lookAt(3170+Math.sin(angle)*100,9,245+Math.cos(angle)*100);camera.fov=heading%90?100:60;camera.updateProjectionMatrix();camera.updateMatrixWorld(true);visibility.render(camera);
   for(const [part,mesh]of meshes.entries()){
    const retained=new Set(ids(mesh)),positions=mesh.geometry.getAttribute('position'),modelView=new T.Matrix4().multiplyMatrices(camera.matrixWorldInverse,mesh.matrixWorld);
    for(let id=0;id<6;id++){
     if(retained.has(id))continue;
     for(let vertex=0;vertex<positions.count;vertex++){
      point.set(positions.getX(vertex),positions.getY(vertex),positions.getZ(vertex),1);gpuMultiply(instancePoint,sourceMatrices[part][id],point);gpuMultiply(point,modelView,instancePoint);gpuMultiply(clip,camera.projectionMatrix,point);checked++;
      assert(!(clip.w>0&&Math.abs(clip.x)<=clip.w&&Math.abs(clip.y)<=clip.w&&Math.abs(clip.z)<=clip.w),`visible source ${id} vertex ${vertex} was rejected at heading ${heading}, shear ${shear}`);
     }
    }
   }
  }
 }
 assert(checked>100000,'the parity check exercised actual rejected tree geometry');
});
