import * as T from 'three';
import {mountGlass,carMirrorMode,mirrorMaterial,span,aspect,mounts,type MirrorMode} from './mirrorMounts.ts';
import type {CadillacRide} from './cadillacRide.ts';

export type MirrorPose={x:number;y:number;z:number;headingY:number};
function preference(key:string,fallback:boolean){
 try{const value=localStorage.getItem(key);return value==='on'||value!=='off'&&fallback;}
 catch{return fallback;}
}
const prefs={
 live:preference('belle-live-mirrors',true),
 hud:preference('belle-hud-side-mirrors',false)
};

export function installMirrorSetting(host:HTMLElement){
 if(host.querySelector('#live-mirrors'))return;
 const fragment=document.createDocumentFragment();
 function toggle(id:string,name:string,flag:keyof typeof prefs){
  const label=document.createElement('label'),box=document.createElement('input');
  box.type='checkbox';box.id=id;box.checked=prefs[flag];
  box.addEventListener('change',()=>{
   prefs[flag]=box.checked;
   try{localStorage.setItem('belle-'+id,box.checked?'on':'off');}catch{}
  });
  label.append(name+' ',box);fragment.append(label);return box;
 }
 const live=toggle('live-mirrors','Live vehicle mirrors','live');
 const hud=toggle('hud-side-mirrors','Show side mirrors on HUD','hud');
 const sync=()=>{hud.disabled=!live.checked;};
 live.addEventListener('change',sync);sync();
 const preset=host.querySelector('#camera-preset')?.closest('label');
 if(preset)preset.after(fragment);else host.append(fragment);
}

export function mirrorPosition(p:MirrorPose,rear:number,height:number,out:T.Vector3){
 return out.set(p.x-rear*Math.sin(p.headingY),p.y+height,p.z-rear*Math.cos(p.headingY));
}

// Each player owns one panorama. All three pieces of glass and the optional
// HUD pair sample that player's texture. No render targets for parked cars.
class Panorama{
 readonly target=new T.WebGLRenderTarget(896,256,{depthBuffer:true,stencilBuffer:false});
 readonly camera=new T.PerspectiveCamera(T.MathUtils.radToDeg(2*Math.atan(span/aspect)),aspect,.12,920);
 readonly viewport=new T.Vector4();
 next=0;
 heading=Infinity;
 frames=0;
 private screen?:T.OrthographicCamera;
 private panels?:T.Scene;
 private boxes:T.Mesh<T.PlaneGeometry,T.ShaderMaterial>[]=[];
 constructor(){this.target.texture.name='Rear panorama';}
 showHUD(r:T.WebGLRenderer,split:boolean){
  if(!this.panels){
   this.panels=new T.Scene();
   this.screen=new T.OrthographicCamera(-1,1,1,-1,0,2);
   for(const sign of [1,-1]){
    const m=mirrorMaterial(sign,2.3,true);
    m.uniforms.feed.value=this.target.texture;m.uniforms.ready.value=true;
    const quad=new T.Mesh(new T.PlaneGeometry(2,2),m);
    quad.name=sign===1?'HUD left mirror':'HUD right mirror';
    this.boxes.push(quad);this.panels.add(quad);
   }
  }
  const {z:w,w:h}=this.viewport,width=Math.min(w*.22,h*.285,202);
  for(const [i,pane] of this.boxes.entries()){
   pane.scale.set(width/w,width/(h*2.3),1);
   pane.position.set((i?1:-1)*(.96-width/w),split?.46:.22,-1);
  }
  r.autoClear=false;r.render(this.panels,this.screen!);
 }
 dispose(){for(const p of this.boxes){p.geometry.dispose();p.material.dispose();}this.target.dispose();}
}

export class VehicleMirrors{
 private mount?:ReturnType<typeof mountGlass>;
 private rear?:Panorama;
 private readonly frustum=new T.Frustum();
 private readonly projection=new T.Matrix4();
 private readonly normal=new T.Vector3();
 private readonly sight=new T.Vector3();
 private readonly eye=new T.Vector3();
 bindCar(car:CadillacRide){
  this.bind(car.dashboardMount,carMirrorMode(car.variant),car.mirrorDoor);
 }
 bind(root?:T.Object3D,mode?:MirrorMode,driverDoor?:T.Object3D){
  if(this.mount?.root===root&&this.mount?.mode===mode)return;
  this.dispose();
  if(root&&mode)this.mount=mountGlass(root,mode,driverDoor);
 }
 private visible(view:T.Camera){
  this.frustum.setFromProjectionMatrix(this.projection.multiplyMatrices(view.projectionMatrix,view.matrixWorldInverse));
  this.eye.setFromMatrixPosition(view.matrixWorld);
  return this.mount!.glass.some(pane=>{
   this.normal.set(0,0,1).transformDirection(pane.matrixWorld);
   this.sight.setFromMatrixPosition(pane.matrixWorld).sub(this.eye);
   return this.normal.dot(this.sight)<0&&this.frustum.intersectsObject(pane);
  });
 }
 // Called after the main draw. World transforms and shadows are already
 // current, and the rear pass must never sample its own framebuffer.
 draw(r:T.WebGLRenderer,scene:T.Scene,view:T.Camera,p:MirrorPose,split=false,now=performance.now()){
  const fit=this.mount;
  if(!fit||!(r instanceof T.WebGLRenderer))return;
  if(!prefs.live||r.xr.isPresenting){
   if(this.rear){
    for(const g of fit.glass){g.material.uniforms.ready.value=false;g.material.uniforms.feed.value=null;}
    this.rear.dispose();this.rear=undefined;
   }
   return;
  }
  if(r.getRenderTarget()||!Number.isFinite(p.x+p.y+p.z+p.headingY)||(!prefs.hud&&!this.visible(view)))return;
  const rear=this.rear??=new Panorama(),auto=r.autoClear,reset=r.info.autoReset;
  r.getViewport(rear.viewport);
  if(!rear.viewport.z||!rear.viewport.w)return;
  const shadows=r.shadowMap.autoUpdate,dirty=r.shadowMap.needsUpdate,matrices=scene.matrixWorldAutoUpdate;
  try{
   r.info.autoReset=false;
   if(now>=rear.next||Math.abs(rear.heading-p.headingY)>.18){
    const layout=mounts[fit.mode],camera=rear.camera;
    mirrorPosition(p,layout.rear,layout.height,camera.position);
    camera.rotation.set(-.072,p.headingY,0,'YXZ');camera.updateMatrixWorld();
    r.shadowMap.autoUpdate=false;r.shadowMap.needsUpdate=false;
    scene.matrixWorldAutoUpdate=false;
    for(const g of fit.glass)g.visible=false;
    r.setRenderTarget(rear.target);r.autoClear=true;
    r.render(scene,camera);
    r.setRenderTarget(null);
    rear.next=now+(split?155:rear.viewport.z<720?105:80);
    rear.heading=p.headingY;
    rear.frames++;
    for(const g of fit.glass){
     g.material.uniforms.feed.value=rear.target.texture;
     g.material.uniforms.ready.value=true;
    }
   }
   if(prefs.hud)rear.showHUD(r,split);
  }finally{
   if(r.getRenderTarget())r.setRenderTarget(null);
   r.autoClear=auto;r.info.autoReset=reset;
   r.shadowMap.autoUpdate=shadows;r.shadowMap.needsUpdate=dirty;
   scene.matrixWorldAutoUpdate=matrices;
   for(const g of fit.glass)g.visible=true;
  }
 }
 dispose(){
  this.mount?.dispose();this.mount=undefined;
  this.rear?.dispose();this.rear=undefined;
 }
}
