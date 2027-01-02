import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {WebGLRenderLists} from 'three/src/renderers/webgl/WebGLRenderLists.js';
import {WebGLProperties} from 'three/src/renderers/webgl/WebGLProperties.js';
import {STUDY_SITES} from './stagedLandmarkStudies.ts';
import {dressStudy} from './stagedLandmarkMaterials.ts';
import {lightConservatoryAtNight,tuneConservatoryMaterial} from './conservatoryVisuals.ts';
import {installOrderedPanes} from './orderedPanes.ts';

test('Conservatory LOD2 preserves the sorted two-sided pane stream or leaves every draw native',async()=>{
 const url=new URL('../../public/belle/staged-architecture/Conservatory_Architectural_Study_LOD2.glb',import.meta.url);
 const {scene:root}=await new GLTFLoader().parseAsync(Uint8Array.from(await readFile(url)).buffer,'');
 const scene=new T.Scene(),lod=new T.LOD(),camera=new T.PerspectiveCamera(60,1.6,.08,22000);
 const glass=new T.MeshStandardMaterial({name:'Conservatory clear panes'});
 tuneConservatoryMaterial(glass);
 dressStudy(root,STUDY_SITES.find(site=>site.id==='107310050')!,[new T.Mesh(new T.BufferGeometry(),glass)]);
 lightConservatoryAtNight(root,{value:0},{center:[1330.8,1174.7],yaw:.313});
 root.name='107310050_STAGED_LOD2';lod.name='107310050_STAGED_LODS';
 lod.addLevel(new T.Group(),0);lod.addLevel(new T.Group(),180,.12);lod.addLevel(root,480,.12);
 lod.position.set(1330.8,2,1174.7);lod.rotation.y=.313;scene.add(lod);scene.updateMatrixWorld();
 const panes=root.children.filter((o):o is T.Mesh=>o instanceof T.Mesh&&o.material===glass);
 assert.equal(panes.length,10);
 for(const o of panes){o.receiveShadow=true;o.geometry.computeBoundingSphere();}
 // Drive the pinned r185 transparent sort and direct-call sequence without a GL context.
 const lists=new WebGLRenderLists(new WebGLProperties()),list=lists.get(scene,0);
 const draws:{g:T.BufferGeometry;m:T.Material;o:T.Object3D;side:T.Side}[]=[];
 let enabled=true,interleave=false;
 const canvas=new EventTarget();
 const fixture={domElement:canvas,renderLists:lists,sortObjects:true,xr:{isPresenting:false},getRenderTarget:()=>null,
  renderBufferDirect(c:T.Camera,s:T.Scene,g:T.BufferGeometry,m:T.Material,o:T.Object3D,_group:null){draws.push({g,m,o,side:m.side});},
  render(s:T.Scene,c:T.Camera){
   draws.length=0;list.init();c.lookAt(lod.position);c.updateMatrixWorld();
   const pv=new T.Matrix4().multiplyMatrices(c.projectionMatrix,c.matrixWorldInverse);
   for(const o of panes)if(o.visible){
    const {x,y,z:depth}=o.geometry.boundingSphere!.center;
    const z=new T.Vector4(x,y,depth,1).applyMatrix4(o.matrixWorld).applyMatrix4(pv).z;
    list.push(o,o.geometry,glass,0,z,null);
   }
   list.finish();list.sort(null!,null!,false);
   if(interleave)list.transparent.splice(4,0,{...list.transparent[0],object:new T.Mesh()});
   for(const {object:o,geometry:g,material:m} of list.transparent){
    o.modelViewMatrix.multiplyMatrices(c.matrixWorldInverse,o.matrixWorld);o.normalMatrix.getNormalMatrix(o.modelViewMatrix);
    for(const side of [T.BackSide,T.FrontSide]){m.side=side;m.needsUpdate=true;this.renderBufferDirect(c,s,g!,m,o,null);}
    m.side=T.DoubleSide;
   }
  }};
 const renderer=fixture as unknown as T.WebGLRenderer;
 const install=()=>installOrderedPanes(renderer,scene,true,c=>enabled&&c===camera);
 const key=glass.customProgramCacheKey;assert.ok(glass.defines);
 assert.equal(installOrderedPanes(renderer,scene,false,()=>true),undefined);
 glass.customProgramCacheKey=()=>'unverified';assert.equal(install(),undefined);glass.customProgramCacheKey=key;
 glass.defines.EXTRA=1;assert.equal(install(),undefined);delete glass.defines.EXTRA;
 const handle=install();assert.ok(handle);
 const packet=scene.getObjectByName('Conservatory pane upload');assert.ok(packet instanceof T.Mesh);
 const geometry:T.BufferGeometry=packet.geometry;
 const native=(count=20)=>{renderer.render(scene,camera);assert.equal(draws.length,count);assert.ok(draws.every(d=>d.m===glass));};
 native(); // No upload receipt yet.
 for(const a of Object.values(geometry.attributes)){assert.ok(a instanceof T.BufferAttribute);a.onUploadCallback();}
 function verify(){
  enabled=false;native();const expected=draws.slice();enabled=true;
  renderer.render(scene,camera);assert.equal(draws.length,1);
  const [{g,o,m}]=draws;assert.equal(o,packet);assert.ok(m.forceSinglePass);assert.equal(m.side,T.DoubleSide);
  assert.ok(o.modelViewMatrix.equals(expected[0].o.modelViewMatrix)&&o.normalMatrix.equals(expected[0].o.normalMatrix));
  assert.ok(g.index);let cursor=0;
  for(const d of expected)for(let i=0;i<d.g.attributes.position.count;i++){
   const j:number=g.index.array[cursor++];
   assert.equal(g.attributes.paneBack.array[j],d.side===T.BackSide?1:0);
   for(const k of ['position','normal'])for(let q=0;q<3;q++)
    assert.ok(Object.is(g.attributes[k].array[3*j+q],d.g.attributes[k].array[3*i+q]));
  }
  assert.equal(cursor,5904);assert.equal(cursor,g.index.count);
  return g.index.version;
 }
 const warm=verify();assert.equal(verify(),warm);
 let releases=0;geometry.addEventListener('dispose',()=>releases++);
 canvas.dispatchEvent(new Event('webglcontextlost'));
 assert.equal(releases,1);native();
 for(const a of Object.values(geometry.attributes)){assert.ok(a instanceof T.BufferAttribute);a.onUploadCallback();}
 const version=verify();assert.ok(version>warm);
 camera.position.set(2700,5,2400);assert.ok(verify()>version);
 panes[0].visible=false;native(18);panes[0].visible=true;verify();
 interleave=true;native(22);interleave=false;
 glass.defines.EXTRA=1;native();delete glass.defines.EXTRA;
 glass.customProgramCacheKey=()=>'changed';native();glass.customProgramCacheKey=key;
 const hook=panes[0].onAfterRender;panes[0].onAfterRender=()=>{};native();panes[0].onAfterRender=hook;
 const attr=panes[0].geometry.attributes.normal;
 panes[0].geometry.setAttribute('normal',attr.clone());native();panes[0].geometry.setAttribute('normal',attr);verify();
 attr.needsUpdate=true;native();
 // A second pass can still hold both installed callbacks after rollback.
 const draw=renderer.renderBufferDirect,render=renderer.render;
 const nextDraw:T.WebGLRenderer['renderBufferDirect']=(...args)=>draw.call(renderer,...args);
 const nextRender:T.WebGLRenderer['render']=(...args)=>render.call(renderer,...args);
 renderer.renderBufferDirect=nextDraw;renderer.render=nextRender;
 handle.dispose();assert.equal(packet.parent,null);
 assert.equal(renderer.renderBufferDirect,nextDraw);assert.equal(renderer.render,nextRender);native();
 canvas.dispatchEvent(new Event('webglcontextlost'));
 assert.equal(releases,2,'uninstalled packets no longer listen for context loss');
});
