import assert from 'node:assert/strict';
import {test} from 'node:test';
import * as T from 'three';
import {prelinkBridgeActors} from './metalIslandPrime.ts';

function fixture(){
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(),aircraft=new T.Group(),cyclist=new T.Group();
 const paint=new T.MeshStandardMaterial(),body=new T.Mesh(undefined,paint),pilot=new T.SkinnedMesh(undefined,paint),wheel=new T.Mesh();
 const hidden=new T.Group(),lamp=new T.SpotLight(),source=new T.Mesh(undefined,new T.MeshBasicMaterial()),layer=new T.Mesh(),multi=new T.Mesh(undefined,[paint]),twoPass=new T.Mesh(undefined,new T.MeshBasicMaterial());
 layer.layers.set(2);hidden.visible=false;hidden.add(new T.Mesh());source.material.visible=false;
 twoPass.material.transparent=true;twoPass.material.side=T.DoubleSide;
 aircraft.add(body,pilot,hidden,twoPass,multi,layer,lamp);cyclist.add(source,wheel);
 scene.add(aircraft,cyclist,new T.Mesh());
 const domElement=new EventTarget(),seen:T.Object3D[]=[];
 const state={extension:true,target:false,fail:false,restore:false};
 const gl={isContextLost:()=>false,getExtension:(name:string)=>state.extension&&name==='KHR_parallel_shader_compile'};
 const renderer={domElement,getContext:()=>gl,shadowMap:{enabled:true},xr:{isPresenting:false},getRenderTarget:()=>state.target?{}:null,
  compile(batch:T.Group,view:T.Camera,world:T.Scene){
   assert.equal(world,scene);assert.equal(view,camera);
   batch.traverseVisible(o=>assert(!(o instanceof T.Light)));
   batch.traverse(o=>seen.push(o));
   if(state.fail)throw Error('actor submission failed');
   if(state.restore)for(const type of ['webglcontextlost','webglcontextrestored'])domElement.dispatchEvent(new Event(type));
  }
 } as unknown as T.WebGLRenderer;
 const submit=()=>prelinkBridgeActors(renderer,scene,camera,[cyclist,aircraft]);
 return {scene,camera,aircraft,cyclist,body,pilot,wheel,twoPass,seen,submit,state,renderer};
}

test('stage only visible actor inputs and retain both uses of shared paint',()=>{
 const f=fixture(),version=f.twoPass.material.version;
 assert.equal(f.submit(),undefined);
 assert.deepEqual(f.seen,[f.body,f.pilot,f.wheel]);
 assert.equal(f.body.parent,f.aircraft);assert.equal(f.pilot.parent,f.aircraft);assert.equal(f.wheel.parent,f.cyclist);
 assert.equal(f.twoPass.material.version,version);assert.equal(f.twoPass.material.side,T.DoubleSide);
});

test('missing actors, alternate targets and unsupported rendering keep the original path',()=>{
 const f=fixture();
 f.aircraft.visible=false;f.submit();assert.deepEqual(f.seen,[f.wheel]);f.seen.length=0;
 f.cyclist.removeFromParent();f.submit();f.aircraft.visible=true;
 prelinkBridgeActors(f.renderer,f.scene,f.camera,[undefined,undefined]);
 f.state.extension=false;f.submit();f.state.extension=true;
 f.state.target=true;f.submit();f.state.target=false;
 f.renderer.shadowMap.enabled=false;f.submit();f.renderer.shadowMap.enabled=true;
 f.renderer.xr.isPresenting=true;f.submit();f.renderer.xr.isPresenting=false;
 f.scene.overrideMaterial=new T.MeshBasicMaterial();f.submit();
 assert.deepEqual(f.seen,[]);
});

test('failures propagate and a restored context cannot inherit a prior submission',()=>{
 const f=fixture();
 f.state.fail=true;assert.throws(f.submit,/actor submission failed/);f.state.fail=false;
 f.state.restore=true;assert.throws(f.submit,/context lost/);f.state.restore=false;
 f.seen.length=0;f.submit();assert.deepEqual(f.seen,[f.body,f.pilot,f.wheel]);
});

test('very narrow views keep the original actor draw path',()=>{
 const f=fixture();
 for(const aspect of [.2,0,NaN,Infinity]){
  f.camera.aspect=aspect;f.submit();
  assert.deepEqual(f.seen,[]);
 }
 f.camera.aspect=1/3;f.submit();assert.deepEqual(f.seen,[f.body,f.pilot,f.wheel]);
});
