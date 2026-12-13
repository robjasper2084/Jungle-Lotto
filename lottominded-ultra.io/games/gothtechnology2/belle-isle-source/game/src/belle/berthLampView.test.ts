import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {markBerthForCompilation,compileBerth,reserveBerthLights,installBerthLampView,registerBerthLamps,renderCoveredScreenWarmup} from './berthLampView.ts';
import {warmRideShadows} from './rideShadowWarmup.ts';

function fixture(count=4){
 const scene=new T.Scene(),group=new T.Group(),camera=new T.PerspectiveCamera(90,1,.1,800);
 scene.add(group);
 const lamps=Array.from({length:count},()=>new T.SpotLight(0xffffff,10,14));
 group.add(...lamps);group.position.set(80,0,-30);
 const enabled=(view:T.Camera=camera)=>lamps.filter(l=>l.layers.test(view.layers)).length;
 let nested:(()=>void)|undefined;
 const state={target:false,scissor:false,presenting:false};
 const renderer={
  getRenderTarget:()=>state.target?{}:null,getScissorTest:()=>state.scissor,
  xr:{get isPresenting(){return state.presenting;}},
  render(world:T.Scene,view:T.Camera){
   world.updateMatrixWorld();view.updateMatrixWorld();
   const fn=nested;nested=undefined;fn?.();
   return enabled(view);
  }
 } as unknown as T.WebGLRenderer;
 const draw=(view:T.Camera=camera)=>renderer.render(scene,view) as unknown as number;
 registerBerthLamps(scene,group);
 const dispose=installBerthLampView(renderer,scene)!;
 return {state,scene,group,lamps,camera,enabled,draw,dispose,nest(fn:()=>void){nested=fn;}};
}
test('all four offscreen lamps are omitted only from the active display camera',()=>{
 const f=fixture();assert.equal(f.enabled(),4);assert.equal(f.draw(),0);assert.equal(f.enabled(),4);
 f.camera.lookAt(80,0,-30);assert.equal(f.draw(),4);
 f.camera.lookAt(0,0,-1);assert.equal(f.draw(),0);
 f.group.position.x=52;assert.equal(f.draw(),4,'14 m reach and 2 m guard intersect the view');
 f.group.position.x=80;f.lamps[2].position.x=-45;assert.equal(f.draw(),4);
 f.lamps[2].position.x=0;assert.equal(f.draw(),0);
 f.dispose();assert.equal(f.draw(),4);
});
test('shadow, mapped, unbounded, nonstandard and incomplete lighting always stays native',()=>{
 assert.equal(fixture(3).draw(),3);
 const f=fixture(),l=f.lamps[0];
 for(const value of [0,-1,Infinity,NaN]){l.distance=value;assert.equal(f.draw(),4);}
 l.distance=14;l.castShadow=true;assert.equal(f.draw(),4);l.castShadow=false;
 l.map=new T.Texture();assert.equal(f.draw(),4);l.map=null;
 l.layers.disableAll();f.camera.lookAt(80,0,-30);assert.equal(f.draw(),3);
 f.camera.lookAt(0,0,-1);f.group.removeFromParent();assert.equal(f.draw(),3);
});
test('nested offscreen renders, overrides, scissored warmup, XR and failures keep layer ownership',()=>{
 const f=fixture();
 for(const k of ['target','scissor','presenting'] as const){f.state[k]=true;assert.equal(f.draw(),4);f.state[k]=false;}
 f.scene.overrideMaterial=new T.MeshBasicMaterial();assert.equal(f.draw(),4);f.scene.overrideMaterial=null;
 assert.equal(f.draw(new T.OrthographicCamera()),4);assert.equal(f.draw(new T.ArrayCamera()),4);
 f.nest(()=>{assert.equal(f.enabled(new T.PerspectiveCamera()),4);f.state.target=true;assert.equal(f.draw(),4);f.state.target=false;});
 assert.equal(f.draw(),0);
 f.nest(()=>{throw Error('abort draw');});assert.throws(()=>f.draw(),/abort draw/);
 assert.equal(f.enabled(),4);assert.equal(f.draw(),0);
});

// Exercise the real preparation and light-selection owners together. The
// adapter records Three-style visible/layer light collection and original
// draw bindings; it makes no claim about native GPU timing or pixel equality.
function warmupFixture(mapped=false,intersects=false){
 const scene=new T.Scene(),group=new T.Group(),rider=new T.Group();
 const camera=new T.PerspectiveCamera(90,1,.1,800);
 const lamps=Array.from({length:4},()=>new T.SpotLight(0xffffff,10,14));
 group.add(...lamps);group.position.set(80,0,-30);
 const headlamp=new T.SpotLight(0xffffff,0,60);
 const sun=new T.DirectionalLight();sun.castShadow=true;sun.shadow.autoUpdate=false;
 sun.position.set(4,6,9);sun.target.position.set(3,0,5);
 const geometry=new T.BoxGeometry(),material=new T.MeshStandardMaterial(),depth=new T.MeshDepthMaterial();
 const mesh=new T.Mesh(geometry,material);geometry.setDrawRange(9,13);
 rider.add(mesh);rider.visible=false;scene.add(group,headlamp,rider);
 if(mapped)scene.add(sun,sun.target);
 if(intersects)camera.lookAt(80,0,-30);
 const originalScissor=new T.Vector4(7,8,900,600),scissor=originalScissor.clone();
 const state={target:null as T.WebGLRenderTarget|null,scissor:false,presenting:false};
 type Pass={target:T.WebGLRenderTarget|null;scissor:boolean;spots:number;camera:T.Camera;range:{start:number;count:number}};
 const passes:Pass[]=[];
 let fences=0,deletes=0,before:((camera:T.Camera)=>void)|undefined,fenceResult=()=>1;
 const enabled=(view:T.Camera=camera)=>{
  let spots=0;scene.traverseVisible(object=>{if(object instanceof T.SpotLight&&object.layers.test(view.layers))spots++;});return spots;
 };
 const draw:T.WebGLRenderer['renderBufferDirect']=function(this:T.WebGLRenderer,view,world,buffer,surface,object,drawGroup){
  assert.equal(this,renderer);assert.equal(buffer,geometry);assert.equal(object,mesh);
  assert.equal(surface,state.target?depth:material);assert.equal(drawGroup,geometry.groups[3]);
  assert.equal(world,state.target?null:scene);
  passes.push({target:state.target,scissor:state.scissor,spots:enabled(view),camera:view,range:{...buffer.drawRange}});
 };
 const renderer={
  shadowMap:{enabled:mapped,needsUpdate:false},renderBufferDirect:draw,
  xr:{get isPresenting(){return state.presenting;}},
  getRenderTarget:()=>state.target,getActiveCubeFace:()=>0,getActiveMipmapLevel:()=>0,
  setRenderTarget:(target:T.WebGLRenderTarget|null)=>{state.target=target;},
  getScissor:(value:T.Vector4)=>value.copy(scissor),getScissorTest:()=>state.scissor,
  setScissor:(value:T.Vector4|number,y:number,width:number,height:number)=>{
   if(value instanceof T.Vector4)scissor.copy(value);else scissor.set(value,y,width,height);
  },
  setScissorTest:(value:boolean)=>{state.scissor=value;},
  getContext:()=>({isContextLost:()=>false,fenceSync(){fences++;return {};},
   clientWaitSync:(_sync:unknown,flags:number,timeout:number)=>{assert.equal(flags,0);assert.equal(timeout,0);return fenceResult();},
   ALREADY_SIGNALED:1,TIMEOUT_EXPIRED:2,flush(){},deleteSync(){deletes++;}}),
  render(this:T.WebGLRenderer,world:T.Scene,view:T.Camera){
   assert.equal(world,scene);world.updateMatrixWorld(true);view.updateMatrixWorld(true);
   before?.(view);
   this.renderBufferDirect(view,state.target?null!:scene,geometry,state.target?depth:material,mesh,geometry.groups[3]);
  }
 } as unknown as T.WebGLRenderer;
 registerBerthLamps(scene,group);
 const disposeView=installBerthLampView(renderer,scene)!;
 const lightState=()=>[...lamps,headlamp].map(light=>({parent:light.parent,visible:light.visible,intensity:light.intensity,
  mask:light.layers.mask,test:light.layers.test,position:light.position.toArray(),distance:light.distance}));
 const originalLights=lightState();
 const assertRestored=()=>{
  assert.equal(state.target,null);assert.equal(state.scissor,false);assert.deepEqual(scissor,originalScissor);
  assert.equal(renderer.renderBufferDirect,draw);assert.equal(rider.visible,false);assert.equal(mesh.frustumCulled,true);
  assert.deepEqual(geometry.drawRange,{start:9,count:13});assert.deepEqual(lightState(),originalLights);
  assert.deepEqual(sun.position.toArray(),[4,6,9]);assert.deepEqual(sun.target.position.toArray(),[3,0,5]);
  assert.equal(sun.shadow.autoUpdate,false);assert.equal(enabled(),5,'no preparation camera scope survives the render');
 };
 return {scene,group,lamps,headlamp,rider,mesh,camera,renderer,state,passes,enabled,assertRestored,
  before:(value:typeof before)=>{before=value;},fenceResult:(value:()=>number)=>{fenceResult=value;},
  fences:()=>fences,deletes:()=>deletes,
  warm:(full=false,view:T.Camera=camera)=>warmRideShadows(renderer,scene,rider,483,879,view,full,true,false,true),
  dispose(){disposeView();geometry.dispose();material.dispose();depth.dispose();}
 };
}

for(const mapped of [false,true])for(const intersects of [false,true])test(`real ${mapped?'mapped':'Smooth'} full and covered warmup share the ${intersects?'five':'one'}-spot display topology`,async()=>{
 const f=warmupFixture(mapped,intersects),expected=intersects?5:1;
 try{
  await f.warm(true);f.assertRestored();
  await f.warm(false);f.assertRestored();
  const color=f.passes.filter(pass=>pass.target===null),depth=f.passes.filter(pass=>pass.target!==null);
  assert.deepEqual(color.map(pass=>pass.spots),[expected,expected],'covered preparation must select the same lights as its display camera');
  assert.deepEqual(color.map(pass=>pass.scissor),[false,true]);
  assert.deepEqual(color.map(pass=>pass.range),[{start:9,count:13},{start:18,count:3}]);
  assert.equal(depth.length,mapped?2:0);assert(depth.every(pass=>pass.spots===5&&pass.range.count===3),'depth preparation retains the conservative light inventory');
  assert.equal(f.fences(),2);assert.equal(f.deletes(),2,'each original preparation fence is released');
 }finally{f.dispose();}
});

test('covered preparation restores its light scope around nested native, covered and failed renders',async()=>{
 const f=warmupFixture(),other=new T.PerspectiveCamera(90,1,.1,800),offscreen=new T.WebGLRenderTarget(8,8);
 const failure=Error('nested camera failed');
 let entered=false,failNested=false;
 f.before(view=>{
  if(failNested&&view===other)throw failure;
  if(entered||view!==f.camera||!f.state.scissor||f.state.target)return;
  entered=true;
  // An unrelated scissored camera is not admitted by the outer camera scope.
  f.renderer.render(f.scene,other);assert.equal(f.passes.at(-1)!.spots,5);
  // An explicitly nested preparation owns its own scope, then restores ours.
  renderCoveredScreenWarmup(f.renderer,f.scene,other);assert.equal(f.passes.at(-1)!.spots,1);
  f.renderer.render(f.scene,f.camera);assert.equal(f.passes.at(-1)!.spots,1);
  f.state.target=offscreen;
  try{
   f.renderer.render(f.scene,f.camera);assert.equal(f.passes.at(-1)!.spots,5);
   failNested=true;
   assert.throws(()=>renderCoveredScreenWarmup(f.renderer,f.scene,other),error=>error===failure);
  }finally{f.state.target=null;failNested=false;}
  assert.equal(f.enabled(),1,'nested failure restores the outer display light inventory');
 });
 try{
  await f.warm();assert(entered);assert.equal(f.passes.at(-1)!.spots,1);f.assertRestored();
  f.before(undefined);f.state.scissor=true;
  f.renderer.render(f.scene,f.camera);assert.equal(f.passes.at(-1)!.spots,5,'ordinary scissored rendering remains conservative after preparation');
  f.state.scissor=false;f.assertRestored();
 }finally{f.dispose();offscreen.dispose();}
});

test('a failed covered draw releases the camera scope, actor staging and renderer state',async()=>{
 const f=warmupFixture(true),failure=Error('covered color failed');
 f.before(view=>{
  if(view===f.camera&&f.state.target===null){
   assert.equal(f.mesh.frustumCulled,false);assert.equal(f.rider.visible,true);
   assert.equal(f.enabled(),1);throw failure;
  }
 });
 try{
  await assert.rejects(f.warm(),error=>error===failure);f.assertRestored();
  assert.equal(f.fences(),0);assert.equal(f.deletes(),0);
  f.before(undefined);f.state.scissor=true;
  f.renderer.render(f.scene,f.camera);assert.equal(f.passes.at(-1)!.spots,5);
  f.state.scissor=false;f.renderer.render(f.scene,f.camera);assert.equal(f.passes.at(-1)!.spots,1);
  f.assertRestored();
 }finally{f.dispose();}
});

test('covered light preparation retains the original absolute three-second GPU deadline',async t=>{
 const f=warmupFixture(true);let now=0;
 t.mock.method(performance,'now',()=>now);
 f.fenceResult(()=>{now=3001;return 1;});
 try{
  await assert.rejects(f.warm(),(error:Error)=>{
   assert.equal(error.message,'Graphics warmup GPU completion timed out');
   const receipt=JSON.parse(error.stack!.split('\nGPU warmup ')[1]);
   assert.deepEqual(receipt,{x:483,z:879,fullLaunchDraw:false,launchView:true,polls:1,elapsedMs:3001});return true;
  });
  assert.equal(f.passes.at(-1)!.spots,1);assert.equal(f.fences(),1);assert.equal(f.deletes(),1);f.assertRestored();
 }finally{f.dispose();}
});

test('covered warmup retains shadowed, mapped and non-finite-reach lamp layouts',async()=>{
 const f=warmupFixture(),map=new T.Texture();
 try{
  const cases:[()=>void,()=>void][]=[
   [()=>{f.lamps[0].castShadow=true;},()=>{f.lamps[0].castShadow=false;}],
   [()=>{f.lamps[0].map=map;},()=>{f.lamps[0].map=null;}],
   ...[0,-1,Infinity,NaN].map(value=>[
    ()=>{f.lamps[0].distance=value;},()=>{f.lamps[0].distance=14;}
   ] as [()=>void,()=>void])
  ];
  for(const [configure,restore] of cases){
   configure();try{await f.warm();assert.equal(f.passes.at(-1)!.spots,5);}finally{restore();}
   f.assertRestored();
  }
 }finally{f.dispose();map.dispose();}
});

test('covered warmup preserves override, XR and unsupported-camera fallbacks',async()=>{
 const f=warmupFixture(),override=new T.MeshBasicMaterial();
 try{
  f.scene.overrideMaterial=override;
  await f.warm();assert.equal(f.passes.at(-1)!.spots,5);f.scene.overrideMaterial=null;
  f.state.presenting=true;
  await f.warm();assert.equal(f.passes.at(-1)!.spots,5);f.state.presenting=false;
  const reversed=new T.PerspectiveCamera(),webgpu=new T.PerspectiveCamera();
  Object.defineProperty(reversed,'reversedDepth',{value:true});webgpu.coordinateSystem=T.WebGPUCoordinateSystem;
  for(const camera of [new T.OrthographicCamera(),new T.ArrayCamera(),reversed,webgpu]){
   await f.warm(false,camera);assert.equal(f.passes.at(-1)!.spots,5);f.assertRestored();
  }
 }finally{f.dispose();override.dispose();}
});

test('a different renderer cannot grant a covered-light scope to the installed owner',()=>{
 const f=warmupFixture();
 // Delegation makes an accidental mutation of the installed owner's scope
 // observable: its ordinary scissored render would wrongly select one light.
 const foreign={render:(scene:T.Scene,camera:T.Camera)=>f.renderer.render(scene,camera)} as unknown as T.WebGLRenderer;
 try{
  f.state.scissor=true;renderCoveredScreenWarmup(foreign,f.scene,f.camera);
  assert.equal(f.passes.at(-1)!.spots,5);f.state.scissor=false;f.assertRestored();
 }finally{f.dispose();}
});

test('tablet car launch keeps four dark slots until the dock supplies its real lights',()=>{
 const scene=new T.Scene(),group=new T.Group(),camera=new T.PerspectiveCamera();
 const lamps=Array.from({length:4},()=>new T.SpotLight(0xffffff,10,14));
 const active=()=>{const spots:T.SpotLight[]=[];scene.traverseVisible(o=>{
  if(o instanceof T.SpotLight&&o.layers.test(camera.layers))spots.push(o);
 });return spots;};
 reserveBerthLights(scene);reserveBerthLights(scene);
 const slots=active();
 assert.equal(slots.length,4);
 assert.ok(slots.every(l=>l.intensity===0&&l.color.getHex()===0&&!l.castShadow&&!l.map));
 assert.deepEqual(compileBerth(scene,group,active),slots);
 markBerthForCompilation(group);
 assert.throws(()=>compileBerth(scene,group,()=>{assert.equal(active().length,0);throw Error('link');}),/link/);
 assert.deepEqual(active(),slots);
 group.add(...lamps);scene.add(group);registerBerthLamps(scene,group);
 assert.deepEqual(active(),lamps);
 group.visible=false;assert.deepEqual(active(),slots);
 group.visible=true;lamps[0].visible=false;assert.deepEqual(active(),lamps.slice(1));
 group.removeFromParent();assert.deepEqual(active(),slots);
 camera.layers.set(2);assert.deepEqual(active(),[]);
});
