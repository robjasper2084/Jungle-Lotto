import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {guardGraphics} from './graphicsGuard.ts';
import {retireIsland} from './retireIsland.ts';

test('retiring an iPad world releases shared maps, hidden meshes, instances and shadows exactly once before the context',()=>{
 const scene=new T.Scene(),map=new T.Texture(),detail=new T.Texture();
 scene.environment=map;
 const geom=new T.BoxGeometry(),mat=new T.MeshStandardMaterial({map});
 const shader=new T.ShaderMaterial({uniforms:{detail:{value:detail},layers:{value:[detail,map]}}});
 const mesh=new T.InstancedMesh(geom,mat,2);
 mesh.visible=false;
 const sun=new T.DirectionalLight();
 sun.shadow.map=new T.WebGLRenderTarget(64,64);
 scene.add(mesh,new T.Mesh(geom,[mat,shader]),sun);
 const calls:string[]=[];
 for(const [key,r] of Object.entries({geom,mat,shader,map,detail,mesh,shadow:sun.shadow.map})){
  const dispose=r.dispose.bind(r);
  r.dispose=()=>{calls.push(key);dispose();};
 }
 const guard=guardGraphics(new EventTarget() as HTMLCanvasElement,()=>{});
 const renderer={setAnimationLoop(){calls.push('stop');},dispose(){calls.push('renderer');},forceContextLoss(){calls.push('loss');}};
 const leave=()=>guard.pageHidden(renderer,{isContextLost:()=>false},()=>retireIsland(scene));
 assert.deepEqual(calls,[]);leave();leave();
 assert.deepEqual(calls.slice(1,-2).sort(),['detail','geom','map','mat','mesh','shader','shadow']);
 assert.equal(calls[0],'stop');assert.deepEqual(calls.slice(-2),['renderer','loss']);
});

test('already lost tablet contexts skip scene deletion and do not try to lose the context again',()=>{
 const calls:string[]=[];
 guardGraphics(new EventTarget() as HTMLCanvasElement,()=>{}).pageHidden({
  setAnimationLoop(){},dispose(){calls.push('disposed');},forceContextLoss(){calls.push('loss');}
 },{isContextLost:()=>true},()=>calls.push('scene'));
 assert.deepEqual(calls,['disposed']);
});