import test from 'node:test';
import assert from 'node:assert/strict';
import type {Camera,Object3D,Scene,WebGLRenderer} from 'three';
import {createMaritimeProgramWarmup,registerMaritimeRoot} from './maritimeWarmup.ts';

function fixture(){
 const node=(properties:Record<string,unknown>={})=>({visible:true,parent:null as any,children:[] as any[],layers:{test:()=>true},
  traverseVisible(callback:(object:any)=>void){if(!this.visible)return;callback(this);for(const child of this.children)child.traverseVisible(callback);},
  traverse(callback:(object:any)=>void){callback(this);for(const child of this.children)child.traverse(callback);},...properties});
 const scene=node(),camera=node(),boat=node(),hidden=node({visible:false}),light=node({isLight:true,type:'SpotLight',castShadow:false});
 const material={name:'Actual hull glass'},mesh=node({material}),hiddenMesh=node({material:{name:'Hidden interior'}});
 function add(parent:any,child:any){parent.children.push(child);child.parent=parent;}
 add(scene,boat);add(boat,mesh);add(boat,hidden);add(hidden,hiddenMesh);add(boat,light);
 const calls={compile:0,status:0,uniform:0,attribute:0,flush:0};
 let linked=true,lost=false,cancelled=false;
 const first={program:{},getUniforms(){calls.uniform++;},getAttributes(){calls.attribute++;}};
 const entries=new Map([['first',first]]);
 const gl={LINK_STATUS:2,getExtension:()=>null,isContextLost:()=>lost,flush(){calls.flush++;},getProgramParameter(){calls.status++;return linked;}};
 const renderer={getContext:()=>gl,shadowMap:{enabled:true},properties:{get:()=>({programs:entries})},compile(batch:any,view:any,target:any){
  calls.compile++;assert.equal(view,camera);assert.equal(target,scene);assert.equal(batch.parent,null);assert.equal(batch.children.length,0);
  const seen:any[]=[];batch.traverse((o:any)=>seen.push(o));assert.deepEqual(seen,[mesh]);return new Set([material]);
 }};
 registerMaritimeRoot(scene as unknown as Scene,boat as unknown as Object3D,'hydroplane');
 registerMaritimeRoot(scene as unknown as Scene,boat as unknown as Object3D,'hydroplane');
 const prepare=createMaritimeProgramWarmup(renderer as unknown as WebGLRenderer,scene as unknown as Scene,()=>node() as unknown as Object3D,()=>{if(cancelled)throw Error('cancelled');});
 return {scene,camera,boat,hidden,mesh,light,calls,first,entries,prepare:()=>prepare(camera as unknown as Camera),
  setLinked(value:boolean){linked=value;},setLost(value:boolean){lost=value;},setCancelled(value:boolean){cancelled=value;}};
}
test('target actual visible meshes and live lights without reparenting or duplicate validation',async()=>{
 const f=fixture(),receipt=await f.prepare();
 assert.deepEqual(receipt.roots,{hydroplane:1});assert.equal(receipt.drawables,1);assert.deepEqual(receipt.lights,{SpotLight:1});
 assert.equal(receipt.verified,1);assert.equal(receipt.reused,0);assert.equal(receipt.mappedShadows,true);
 assert.equal(f.mesh.parent,f.boat);assert.equal(f.boat.parent,f.scene);assert.equal(f.hidden.visible,false);
 const next=await f.prepare();assert.equal(next.verified,0);assert.equal(next.reused,1);
 assert.deepEqual(f.calls,{compile:2,status:1,uniform:1,attribute:1,flush:1});
 f.entries.set('other-light-key',{program:{},getUniforms(){f.calls.uniform++;},getAttributes(){f.calls.attribute++;}});
 const changed=await f.prepare();assert.equal(changed.verified,1);assert.equal(changed.reused,1);assert.equal(changed.programs,2);
 assert.equal(f.calls.status,2);
});
test('a failed link is not cached and a cancelled or lost context cannot publish readiness',async()=>{
 const f=fixture();f.setLinked(false);await assert.rejects(f.prepare(),/failed to link/);assert.equal(f.calls.uniform,0);
 f.setLinked(true);assert.equal((await f.prepare()).verified,1);
 f.setCancelled(true);await assert.rejects(f.prepare(),/cancelled/);f.setCancelled(false);f.setLost(true);
 await assert.rejects(f.prepare(),/context changed/);
 assert.equal(f.calls.compile,2);
});
