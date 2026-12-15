import {ArrayCamera,Frustum,Layers,Matrix4,PerspectiveCamera,Sphere,SpotLight,WebGLCoordinateSystem,
 type Camera,type Object3D,type Scene,type WebGLRenderer} from 'three';

// Three collects lights by layer after it updates the scene and camera matrices.
// A finite spotlight's distance falloff is zero everywhere outside its sphere.
// Keep the entire four-lamp layout if even one sphere can touch the view.
const views=new WeakMap<Scene,{renderer:WebGLRenderer;camera:PerspectiveCamera|null;coveredCamera:Camera|null}>();
export function installBerthLampView(renderer:WebGLRenderer,scene:Scene){
 if(views.has(scene))return;
 const scope={renderer,camera:null as PerspectiveCamera|null,coveredCamera:null as Camera|null};
 const render=renderer.render;
 const wrapped:WebGLRenderer['render']=function(this:WebGLRenderer,world,camera:Camera){
  const previous=scope.camera;
  scope.camera=this===renderer&&world===scene&&camera instanceof PerspectiveCamera&&!(camera instanceof ArrayCamera)&&
   !camera.reversedDepth&&camera.coordinateSystem===WebGLCoordinateSystem&&!scene.overrideMaterial&&
   !renderer.xr.isPresenting&&renderer.getRenderTarget()===null&&
   (!renderer.getScissorTest()||scope.coveredCamera===camera)?camera:null;
  try{return render.call(this,world,camera);}finally{scope.camera=previous;}
 };
 views.set(scene,scope);
 renderer.render=wrapped;
 return ()=>{if(renderer.render===wrapped)renderer.render=render;scope.camera=null;scope.coveredCamera=null;views.delete(scene);};
}

/** The covered screen draw prepares the same camera's display shaders. A lamp
 * outside the entire frustum also cannot affect its one-pixel subset. Keep the
 * ordinary scissor fallback; opt in only for this synchronous, owned render.
 * Reflections and depth targets still use their original complete light layout.
 */
export function renderCoveredScreenWarmup(renderer:WebGLRenderer,scene:Scene,camera:Camera){
 const scope=views.get(scene);
 if(!scope||scope.renderer!==renderer)return renderer.render(scene,camera);
 const previous=scope.coveredCamera;
 scope.coveredCamera=camera;
 try{return renderer.render(scene,camera);}
 finally{scope.coveredCamera=previous;}
}

export function registerBerthLamps(scene:Scene,group:Object3D){
 const lamps:SpotLight[]=[];
 group.traverse(o=>{if(o instanceof SpotLight)lamps.push(o);});
 if(lamps.length!==4||lamps.some(l=>l.layers.test!==Layers.prototype.test))return;
 const reservation=reservations.get(scene);
 if(reservation){
  // Keep native visibility below the group, including released submarines.
  reservation.group=group;
  return;
 }
 const clip=new Matrix4(),frustum=new Frustum(),sphere=new Sphere();
 function outside(camera:PerspectiveCamera){
  clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
  frustum.setFromProjectionMatrix(clip,WebGLCoordinateSystem);
  for(const lamp of lamps){
   if(lamp.castShadow||lamp.map||!Number.isFinite(lamp.distance)||lamp.distance<=0)return false;
   sphere.center.setFromMatrixPosition(lamp.matrixWorld);
   // Extra space keeps borderline and imprecise positions on the native path.
   sphere.radius=lamp.distance+2;
   if(!Number.isFinite(sphere.center.lengthSq())||frustum.intersectsSphere(sphere))return false;
  }
  return true;
 }
 for(const lamp of lamps){
  const layers=lamp.layers,original=layers.test;
  layers.test=function(other){
   if(!original.call(this,other))return false;
   const camera=views.get(scene)?.camera;
   return !camera||camera.layers!==other||group.parent!==scene||!outside(camera);
  };
 }
}

// Changing the number of spotlights makes Three compile a second set of
// island shaders. Reserve the berth's four slots until the real group enters
// the scene. A black, zero intensity lamp has no map or shadow contribution.
const reservations=new WeakMap<Scene,{group?:Object3D;compiling?:boolean}>();
export function reserveBerthLights(scene:Scene){
 if(reservations.has(scene))return;
 const state:{group?:Object3D;compiling?:boolean}={};
 reservations.set(scene,state);
 scene.userData.tabletBerths=true;
 for(let i=0;i<4;i++){
  const slot=new SpotLight(0,0,1,.37,.72);
  slot.position.set(0,-1000,0);
  slot.name='Inactive berth light '+i;
  slot.layers.test=function(other){
   const group=state.group;
   return !state.compiling&&!(group?.parent===scene&&group.visible)&&Layers.prototype.test.call(this,other);
  };
  scene.add(slot);
 }
}

// Three combines detached root lights with the live scene in compile().
// Count the incoming berth once, including while it is still unpublished.
const incoming=new WeakSet<Object3D>();
export function markBerthForCompilation(root:Object3D){incoming.add(root);}
export function compileBerth<T>(scene:Scene,root:Object3D,compile:()=>T){
 if(!incoming.has(root))return compile();
 const state=reservations.get(scene);
 if(!state)return compile();
 const previous=state.compiling;
 state.compiling=true;
 try{return compile();}finally{state.compiling=previous;}
}
