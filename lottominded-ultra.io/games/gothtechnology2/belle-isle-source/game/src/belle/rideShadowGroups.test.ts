import assert from 'node:assert/strict';
import test from 'node:test';
import {BoxGeometry, DirectionalLight, Group, Mesh, MeshBasicMaterial, Scene, type WebGLRenderer} from 'three';
import {warmRideShadows} from './rideShadowWarmup.ts';

function fixture(poll=()=>1) {
 const scene=new Scene(),rider=new Group(),light=new DirectionalLight();
 light.castShadow=true;scene.add(light,rider);
 const geometry=new BoxGeometry(),material=new MeshBasicMaterial(),mesh=new Mesh(geometry,material);
 geometry.setDrawRange(3,15);rider.add(mesh);
 const ranges:number[][]=[];let deleted=0;
 const gl={isContextLost:()=>false,fenceSync:()=>({}),flush(){},clientWaitSync:poll,
  ALREADY_SIGNALED:1,TIMEOUT_EXPIRED:2,deleteSync(){deleted++;}};
 const renderer={
  shadowMap:{enabled:true,needsUpdate:false},getContext:()=>gl,
  getRenderTarget:()=>null,getActiveCubeFace:()=>0,getActiveMipmapLevel:()=>0,setRenderTarget(){},
  renderBufferDirect(..._args:unknown[]){ranges.push([geometry.drawRange.start,geometry.drawRange.count]);},
  render(){for(const group of geometry.groups)this.renderBufferDirect(null,null,geometry,material,mesh,group);}
 };
 return {ranges,geometry,deleted:()=>deleted,run:()=>warmRideShadows(renderer as unknown as WebGLRenderer,scene,rider,403,728),
  dispose(){geometry.dispose();material.dispose();}};
}

test('each nonempty material group warms its own depth triangle inside the original range',async()=>{
 const f=fixture();
 try {
  await f.run();
  assert.deepEqual(f.ranges.slice(0,3),[[3,3],[6,3],[12,3]]);
  assert.ok(f.ranges.slice(3).every(([,count])=>count===0));
  assert.deepEqual(f.geometry.drawRange,{start:3,count:15});
  assert.equal(f.deleted(),1);
 } finally {f.dispose();}
});
