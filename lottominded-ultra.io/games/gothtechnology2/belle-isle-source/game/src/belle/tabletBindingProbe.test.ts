import test from 'node:test';
import assert from 'node:assert/strict';
import {Scene,Group,PerspectiveCamera,Mesh,BoxGeometry,MeshBasicMaterial,Vector4,type WebGLRenderer} from 'three';
import {prepareCoveredLaunchPrograms} from './softwareLaunchPrograms.ts';

test('tablet preflight samples only the current grouped binding and restores it before nested and launch draws',async()=>{
 const view=new PerspectiveCamera(),other=new PerspectiveCamera(),scene=new Scene(),actor=new Group(),mesh=new Mesh(new BoxGeometry(),new MeshBasicMaterial());
 mesh.geometry.setDrawRange(6,22);
 const draw:WebGLRenderer['renderBufferDirect']=(cam,_,g)=>{assert.deepEqual(g.drawRange,cam===view?{start:24,count:3}:{start:6,count:22});};
 const gl={isContextLost:()=>false,flush(){},fenceSync:()=>({}),deleteSync(){},ALREADY_SIGNALED:1,clientWaitSync:()=>1};
 const renderer={getContext:()=>gl,shadowMap:{autoUpdate:true,needsUpdate:true},
  getRenderTarget:()=>null,getActiveCubeFace:()=>0,getActiveMipmapLevel:()=>0,
  getScissor:(v:Vector4)=>v,getScissorTest:()=>false,setScissorTest(){},setScissor(){},setRenderTarget(){},
  renderBufferDirect:draw,render(){
   for(const cam of [view,other])this.renderBufferDirect(cam,scene,mesh.geometry,mesh.material,mesh,mesh.geometry.groups[4]);
  }};
 await prepareCoveredLaunchPrograms(renderer as unknown as WebGLRenderer,scene,actor,view,true);
 assert.deepEqual(mesh.geometry.drawRange,{start:6,count:22});
 const failure=()=>{throw Error('shader failed');};renderer.renderBufferDirect=failure;
 await assert.rejects(prepareCoveredLaunchPrograms(renderer as unknown as WebGLRenderer,scene,actor,view,true),/shader failed/);
 assert.deepEqual(mesh.geometry.drawRange,{start:6,count:22});
 assert.equal(renderer.renderBufferDirect,failure);
});
