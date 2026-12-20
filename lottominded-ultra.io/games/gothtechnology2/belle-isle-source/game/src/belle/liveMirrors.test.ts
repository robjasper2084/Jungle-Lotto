import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {mounts,mountGlass,carMirrorMode,type MirrorMode} from './mirrorMounts.ts';
import {VehicleMirrors,mirrorPosition} from './liveMirrors.ts';

test('each cockpit owns three separately aimed panes and releases them on exit',()=>{
 for(const mode of Object.keys(mounts) as MirrorMode[]){
  const root=new T.Group(),eye=new T.Vector3(...mounts[mode].eye);
  const m=mountGlass(root,mode);
  assert.deepEqual(m.glass.map(g=>Math.sign(g.material.uniforms.yaw.value)),[1,0,-1]);
  for(const g of m.glass){
   const n=g.getWorldDirection(new T.Vector3());
   assert.ok(n.dot(eye.clone().sub(g.position))>0,mode+' '+g.name);
  }
  m.dispose();assert.equal(root.children.length,0);
 }
 assert.equal(carMirrorMode('hydraulic-cadillac'),'cadillac');
 assert.equal(carMirrorMode('patrol'),'mach-e');
 assert.equal(carMirrorMode('chrysler-black'),'chrysler');
});

test('only the driver mirror swings when the door opens',()=>{
 const root=new T.Group(),door=new T.Group();
 door.position.set(.85,.6,.88);root.add(door);
 const set=mountGlass(root,'mach-e',door);
 const positions=()=>set.glass.map(g=>g.getWorldPosition(new T.Vector3()));
 const [a,b,c]=positions();assert.deepEqual(a.toArray(),mounts['mach-e'].side.slice(0,3));
 door.rotation.y=-.82;
 const [d,e,f]=positions();assert.ok(d.distanceTo(a)>.05);assert.ok(e.equals(b));assert.ok(f.equals(c));
 set.dispose();assert.equal(door.children.length,0);
});

test('rear camera follows vehicle heading irrespective of where the rider looks',()=>{
 const v=mirrorPosition({x:16,y:3,z:40,headingY:Math.PI/2},3,1.5,new T.Vector3());
 assert.deepEqual(v.toArray(),[13,4.5,40]);
});

test('one throttled rear pass serves all glass, with independent players and safe cleanup',()=>{
 const scene=new T.Scene(),root=new T.Group(),view=new T.PerspectiveCamera(80,1.7,.02,100);
 scene.add(root);view.position.set(...mounts.hoverbike.eye);view.lookAt(0,1.22,1);view.updateMatrixWorld();
 const mirror=new VehicleMirrors(),peer=new VehicleMirrors(),second=new T.Group();scene.add(second);
 mirror.bind(root,'hoverbike');peer.bind(second,'hoverbike');scene.updateMatrixWorld();
 const pose={x:0,y:0,z:0,headingY:0};
 let target:T.WebGLRenderTarget|null=null,frames=0,fail=false;
 const r=Object.assign(Object.create(T.WebGLRenderer.prototype),{
  xr:{isPresenting:false},autoClear:false,info:{autoReset:true},shadowMap:{autoUpdate:true,needsUpdate:true},
  getRenderTarget:()=>target,setRenderTarget:(t:T.WebGLRenderTarget|null)=>{target=t;},
  getViewport:(v:T.Vector4)=>v.set(0,0,1280,720),
  render(){assert.ok(target);frames++;if(fail)throw Error('interrupted');}
 }) as T.WebGLRenderer;
 const glass=(o:T.Object3D,name:string)=>o.getObjectByName(name+' mirror glass') as T.Mesh<T.PlaneGeometry,T.ShaderMaterial>;
 const feed=(o:T.Object3D,name='Left')=>glass(o,name).material.uniforms.feed.value;
 mirror.draw(r,scene,view,pose,false,1);mirror.draw(r,scene,view,pose,false,3);
 assert.equal(frames,1);assert.ok(feed(root));assert.equal(feed(root),feed(root,'Rearview'));assert.equal(feed(root),feed(root,'Right'));
 peer.draw(r,scene,view,pose,true,3);assert.notEqual(feed(root),feed(second));
 fail=true;assert.throws(()=>mirror.draw(r,scene,view,pose,false,108),/interrupted/);
 assert.equal(target,null);assert.equal(r.autoClear,false);assert.equal(r.info.autoReset,true);
 assert.equal(scene.matrixWorldAutoUpdate,true);assert.equal(r.shadowMap.autoUpdate,true);assert.equal(r.shadowMap.needsUpdate,true);
 assert.ok(glass(root,'Right').visible);
 mirror.bind();peer.dispose();assert.equal(root.children.length+second.children.length,0);
});
