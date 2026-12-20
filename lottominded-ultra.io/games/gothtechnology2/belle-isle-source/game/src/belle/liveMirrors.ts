import {mountGlass,mirrorMaterial,span as mountedSpan,aspect,mounts,type MirrorMode} from './mirrorMounts.ts';
import * as T from 'three';
import type {PlayerManifest} from './coop/coop.ts';

export type MirrorPose={x:number;y:number;z:number;headingY:number};
const sets=new WeakMap<T.WebGLRenderer,Map<number,MirrorSet>>();
let enabled=true,hudSides=false;
let hudToggle:HTMLInputElement|undefined;
const glass=new Set<T.Mesh<T.BufferGeometry,T.ShaderMaterial>>();
export function mountCarGlass(cabin:T.Object3D,road:boolean,driver?:T.Object3D,passenger?:T.Object3D){
 const parts:T.Mesh<T.BufferGeometry,T.ShaderMaterial>[]=[];
 const mount=(sign:number,holder?:T.Object3D)=>{
  const side=sign!==0;
  const mat=new T.ShaderMaterial({
   uniforms:{feed:{value:null},yaw:{value:sign*.747},side:{value:side?(road?1:.5):0}},
   vertexShader:`varying vec2 at;
   void main(){at=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
   fragmentShader:`varying vec2 at;uniform float yaw,side;uniform sampler2D feed;
   void main(){
    vec2 q=abs(at);
    float edge=side>.75?length(at):max(q.x,q.y);
    if(edge>1.) discard;
    float x=-at.x*mix(.46,.406,side),z=cos(yaw)-x*sin(yaw);
    vec2 st=vec2((sin(yaw)+x*cos(yaw))/2.55,at.y*mix(.116,.205,side)/.6375)/z*.5+.5;
    vec3 c=texture2D(feed,st).rgb*vec3(.89,.96,1.)+.018;
    gl_FragColor=vec4(mix(c,vec3(.016),smoothstep(.89,.96,edge)),1.);
    #include <colorspace_fragment>
   }`
  });
  const width=side?(road?.166:.126):road?.238:.232,height=side?(road?.095:.073):road?.062:.067;
  const screen=new T.Mesh(new T.PlaneGeometry(width,height),mat);
  screen.name=side?(sign>0?'Left mirror glass':'Right mirror glass'):'Rearview mirror glass';
  if(road){
   screen.position.set(sign*.891,side?1.144:1.306,side?.605:.379);
   screen.rotation.y=Math.PI+sign*.127;
  }else if(side){
   screen.position.set(sign>0?.928:-.932,1.029,sign>0?.642:.649);
   screen.rotation.y=Math.PI+sign*.15;
  }else{
   // Both Fleetwoods share silver cabin coordinates. The inner glass at
   // y=1.34 is only 615 mm forward. Aim the mirror back at the driver.
   screen.position.set(.235,1.296,.561);
   screen.rotation.set(.12,Math.PI-.085,0,'YXZ');
  }
  const parent=holder??cabin;
  if(parent!==cabin)screen.position.sub(parent.position);
  parent.add(screen);screen.visible=false;parts.push(screen);glass.add(screen);
 };
 mount(0);mount(1,driver);mount(-1,passenger);
 const fixtures:T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>[]=[];
 if(!road){
  const fixture=(name:string,w:number,h:number,d:number)=>{
   const mesh=new T.Mesh(new T.BoxGeometry(w,h,d),new T.MeshStandardMaterial({color:0x11151d,roughness:.36}));
   mesh.name=name;cabin.add(mesh);fixtures.push(mesh);return mesh;
  };
  const face=parts[0],shell=fixture('Rearview mirror housing',.252,.077,.024);
  shell.position.copy(face.position);
  shell.quaternion.copy(face.quaternion);
  shell.translateZ(-.014);
  // Scribe the stem against the inside windshield slope. Its lower end
  // enters the housing, behind the screen, without piercing the roof.
  const stem=fixture('Rearview mirror stem',.022,.040,.014);
  stem.position.set(face.position.x,1.345,.576);
  const positions=stem.geometry.getAttribute('position');
  for(let i=0;i<positions.count;i++){
   if(positions.getY(i)>0)positions.setY(i,.020-positions.getZ(i)/1.15);
  }
  stem.geometry.computeVertexNormals();
 }
 return ()=>{for(const mesh of fixtures){mesh.removeFromParent();mesh.geometry.dispose();mesh.material.dispose();}for(const mesh of parts){glass.delete(mesh);mesh.removeFromParent();mesh.geometry.dispose();mesh.material.dispose();}};
}

let toggle:HTMLInputElement|undefined;
function selectMirrors(on:boolean){
 enabled=on;
 if(toggle)toggle.checked=on;
 if(hudToggle)hudToggle.disabled=!on;
 try{localStorage.setItem('belle-live-mirrors',on?'on':'off');}catch{}
}
export function installMirrorSetting(host:HTMLElement){
 if(host.querySelector('#live-mirrors'))return;
 const label=document.createElement('label');
 toggle=document.createElement('input');toggle.type='checkbox';toggle.id='live-mirrors';toggle.checked=enabled;
 toggle.addEventListener('change',()=>selectMirrors(toggle!.checked));
 label.append('Live rear and side mirrors · M ',toggle);
 const preset=host.querySelector('#camera-preset')?.closest('label');
 const sides=document.createElement('label');
 hudToggle=document.createElement('input');hudToggle.type='checkbox';hudToggle.id='hud-side-mirrors';hudToggle.checked=hudSides;hudToggle.disabled=!enabled;
 hudToggle.addEventListener('change',()=>{hudSides=hudToggle!.checked;try{localStorage.setItem('belle-hud-side-mirrors',hudSides?'on':'off');}catch{}});
 sides.append('Show side mirrors on HUD ',hudToggle);
 if(preset)preset.after(label,sides);else host.append(label,sides);
}
if(typeof window!=='undefined'&&window.addEventListener){
 try{enabled=localStorage.getItem('belle-live-mirrors')!=='off';hudSides=localStorage.getItem('belle-hud-side-mirrors')==='on';}catch{}
 window.addEventListener('keydown',e=>{
  if(e.code!=='KeyM'||e.repeat||e.altKey||e.metaKey||e.ctrlKey||e.shiftKey||
     (e.target instanceof HTMLElement&&e.target.closest('input,textarea,select,[contenteditable=true]')))return;
  if(!document.querySelector('canvas[data-live-mirrors]'))return;
  selectMirrors(!enabled);
 });
}
const span=2.55;
export function mirrorPosition(p:MirrorPose,rear:number,height:number,out:T.Vector3){
 return out.set(p.x-rear*Math.sin(p.headingY),p.y+height,p.z-rear*Math.cos(p.headingY));
}
// A single wide-angle capture feeds three independently rectified cones.
// +Z is forward. With heading zero, a driver's left is world +X.
// The main camera warms physically based programs for its visible lights.
// A rear capture must not recompile them every time a street light enters
// range. Reuse geometry, maps, skinning and sky, with stable diffuse lighting.
class RearLighting{
 private readonly paints=new Map<T.Material,T.MeshLambertMaterial>();
 private readonly objects:T.Mesh[]=[];
 private readonly originals:T.Material[]=[];
 private readonly lamps:T.Light[]=[];
 private readonly capture=(object:T.Object3D)=>{
  if(object instanceof T.Light){
   if(!(object instanceof T.DirectionalLight||object instanceof T.HemisphereLight||object instanceof T.AmbientLight)){
    this.lamps.push(object);object.visible=false;
   }
   return;
  }
  if(!(object instanceof T.Mesh))return;
  const original=object.material;
  if(!(original instanceof T.MeshStandardMaterial||original instanceof T.MeshPhongMaterial||original instanceof T.MeshLambertMaterial))return;
  let paint=this.paints.get(original);
  if(!paint){
   paint=new T.MeshLambertMaterial({
    map:original.map,vertexColors:original.vertexColors,alphaMap:original.alphaMap,alphaTest:original.alphaTest,
    transparent:original.transparent,side:original.side,depthWrite:original.depthWrite,depthTest:original.depthTest,
    fog:original.fog,emissiveMap:original.emissiveMap,polygonOffset:original.polygonOffset,
    polygonOffsetFactor:original.polygonOffsetFactor,polygonOffsetUnits:original.polygonOffsetUnits
   });
   this.paints.set(original,paint);
   original.addEventListener('dispose',this.release);
  }
  paint.visible=original.visible;
  paint.color.copy(original.color);paint.emissive.copy(original.emissive);
  paint.emissiveIntensity=original.emissiveIntensity;paint.opacity=original.opacity;
  if(paint.map!==original.map){paint.map=original.map;paint.needsUpdate=true;}
  this.objects.push(object);this.originals.push(original);object.material=paint;
 };
 private readonly release=({target}:{target:T.Material})=>{
  target.removeEventListener('dispose',this.release);
  this.paints.get(target)?.dispose();this.paints.delete(target);
 };
 draw(renderer:T.WebGLRenderer,scene:T.Scene,camera:T.Camera){
  const shadows=renderer.shadowMap.enabled;
  try{
   renderer.shadowMap.enabled=false;
   scene.traverseVisible(this.capture);
   renderer.render(scene,camera);
  }finally{
   renderer.shadowMap.enabled=shadows;
   for(let i=0;i<this.objects.length;i++)this.objects[i].material=this.originals[i];
   for(const light of this.lamps)light.visible=true;
   this.objects.length=this.originals.length=this.lamps.length=0;
  }
 }
 dispose(){for(const target of this.paints.keys())this.release({target});}
}
class MirrorSet{
 rear=new RearLighting();
 target=new T.WebGLRenderTarget(896,224,{depthBuffer:true,stencilBuffer:false});
 camera=new T.PerspectiveCamera(T.MathUtils.radToDeg(2*Math.atan(span/4)),4,.16,920);
 hud=new T.Scene();screen=new T.OrthographicCamera(-1,1,1,-1,0,2);
 next=0;frames=0;lastMode='';lastHeading=Infinity;
 size=new T.Vector4();
 material=new T.ShaderMaterial({
  uniforms:{feed:{value:this.target.texture},ratio:{value:1},inset:{value:0},flank:{value:0}},
  depthWrite:false,depthTest:false,transparent:false,toneMapped:false,
  vertexShader:`
   attribute float pane;
   varying vec2 at;
   varying float yaw;
   varying float aspect;
   uniform float ratio,inset,flank;
   void main(){
    at=uv*2.-1.;
    float side=abs(pane);
    float w=min(.265,.52/ratio);
    float h=min(.109,w*ratio/3.25);
    float width=w*mix(1.,.66,side);
    float height=h*mix(1.,.905,side);
    aspect=width*ratio/height;
    yaw=-pane*.747;
    float cx=pane*(.963-width);
    float cy=mix(1.-inset-h,flank,side);
    gl_Position=vec4(cx+at.x*width,cy+height*at.y,0.,1.);
   }`,
  fragmentShader:`
   uniform sampler2D feed;
   varying vec2 at;
   varying float yaw;
   varying float aspect;
   void main(){
    vec2 shape=vec2(aspect,1.);
    vec2 q=abs(at)*shape-shape+.28;
    float d=length(max(q,0.))+min(max(q.x,q.y),0.)-.28;
    if(d>0.)discard;
    float x=-at.x*(abs(yaw)>.1?.406:.46);
    float y=at.y*(abs(yaw)>.1?.406:.46)/aspect;
    float z=cos(yaw)-x*sin(yaw);
    vec2 coord=vec2((sin(yaw)+x*cos(yaw))/2.55,y/.6375)/z*.5+.5;
    vec3 c=texture2D(feed,coord).rgb;
    c=c*vec3(.95,1.,1.035)+vec3(.005,.009,.012);
    c=mix(c,vec3(.006,.012,.018),smoothstep(-.092,-.055,d));
    c=mix(c,vec3(.27,.335,.35),smoothstep(-.046,-.024,d));
    gl_FragColor=vec4(c,1.);
    #include <colorspace_fragment>
   }`
 });
 geometry=new T.BufferGeometry();
 constructor(){
  const pos:number[]=[],pane:number[]=[],tex:number[]=[];
  for(const k of [-1,0,1])for(const [u,v] of [[0,0],[1,0],[1,1],[0,0],[1,1],[0,1]]){
   pos.push(u,v,0);tex.push(u,v);pane.push(k);
  }
  this.geometry.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  this.geometry.setAttribute('uv',new T.Float32BufferAttribute(tex,2));
  this.geometry.setAttribute('pane',new T.Float32BufferAttribute(pane,1));
  const mesh=new T.Mesh(this.geometry,this.material);mesh.frustumCulled=false;this.hud.add(mesh);
  this.target.texture.name='Rear panorama';
 }
 dispose(){this.rear.dispose();this.geometry.dispose();this.target.dispose();this.material.dispose();}
}
// A split screen shares one canvas. Clear the shortcut only when no seat
// has mirrors, without changing the player's preference for other vehicles.
export function clearMirrorStatus(canvas:HTMLCanvasElement){
 if(canvas.dataset.liveMirrors!==undefined){
  delete canvas.dataset.liveMirrors;
  delete canvas.dataset.mirrorFrame;
 }
}
export function crewMirrorsEnabled(controller:PlayerManifest['controller'],footBlend:number,hasModel:boolean){
 return controller!=='RideCore'&&(footBlend<.5||hasModel);
}
export function drawMirrors(renderer:T.WebGLRenderer,scene:T.Scene,p:MirrorPose,mode:string,rear:number,height:number,seat=0,split=false){
 if(!(renderer instanceof T.WebGLRenderer)||renderer.xr?.isPresenting||renderer.getRenderTarget()||!Number.isFinite(p.x+p.y+p.z+p.headingY))return;
 const canvas=renderer.domElement;
 if(!enabled){for(const mesh of glass)mesh.visible=false;if(canvas.dataset.liveMirrors!=='off')canvas.dataset.liveMirrors='off';return;}
 let all=sets.get(renderer);
 if(!all){all=new Map();sets.set(renderer,all);}
 let rig=all.get(seat);
 if(!rig){rig=new MirrorSet();all.set(seat,rig);}
 const now=performance.now(),auto=renderer.autoClear,shadows=renderer.shadowMap.autoUpdate,update=renderer.shadowMap.needsUpdate;
 const matrices=scene.matrixWorldAutoUpdate,reset=renderer.info.autoReset;
 renderer.getViewport(rig.size);
 if(!rig.size.w||!rig.size.z)return;
 const stats=renderer.info.render,calls=stats.calls,triangles=stats.triangles,lines=stats.lines,points=stats.points;
 try{
  renderer.info.autoReset=false;
  if(now>=rig.next||mode!==rig.lastMode||canvas.dataset.liveMirrors!==mode||Math.abs(rig.lastHeading-p.headingY)>.18){
   const cam=rig.camera;
   mirrorPosition(p,rear,height,cam.position);
   cam.rotation.set(-.072,p.headingY,0,'YXZ');cam.updateMatrixWorld();
   renderer.shadowMap.autoUpdate=false;renderer.shadowMap.needsUpdate=false;
   scene.matrixWorldAutoUpdate=false;
   for(const mesh of glass)mesh.visible=false;
   renderer.setRenderTarget(rig.target);renderer.autoClear=true;
   rig.rear.draw(renderer,scene,cam);
   renderer.setRenderTarget(null);
   rig.next=now+(split?155:rig.size.z<720?105:72);
   rig.lastMode=mode;rig.lastHeading=p.headingY;
   if(canvas.dataset.liveMirrors!==mode)canvas.dataset.liveMirrors=mode;
   canvas.dataset.mirrorFrame=String(++rig.frames);
  }
  rig.material.uniforms.ratio.value=rig.size.z/rig.size.w;
  if(mode==='car'||mode==='cadillac')for(const mesh of glass){mesh.visible=true;mesh.material.uniforms.feed.value=rig.target.texture;}
  // The Fleetwood's glass already displays all three views. Never draw a
  // second, screen-space mirror above the roof or over the windshield.
  if(mode==='cadillac')return;
  const narrow=rig.size.z<930;
  const padding=mode==='car'&&!narrow?14:narrow?86:72;
  rig.material.uniforms.inset.value=split?.062:Math.min(.41,2*padding/rig.size.w);
  rig.material.uniforms.flank.value=split?.48:mode==='car'?.073:Math.min(.54,Math.max(.17,1-412/rig.size.w));
  renderer.autoClear=false;renderer.render(rig.hud,rig.screen);
 }finally{
  if(renderer.getRenderTarget())renderer.setRenderTarget(null);
  renderer.autoClear=auto;renderer.shadowMap.autoUpdate=shadows;renderer.shadowMap.needsUpdate=update;
  scene.matrixWorldAutoUpdate=matrices;renderer.info.autoReset=reset;
  // Keep the main view's counters separate from the auxiliary passes.
  Object.assign(stats,{calls,triangles,lines,points});
 }
}
export function disposeMirrors(renderer:T.WebGLRenderer){
 for(const rig of sets.get(renderer)?.values()??[])rig.dispose();
 sets.delete(renderer);
}

// Each player owns one panorama. All three pieces of glass and the optional
// HUD pair sample that player's texture. No render targets for parked cars.
class Panorama{
 readonly target=new T.WebGLRenderTarget(896,256,{depthBuffer:true,stencilBuffer:false});
 readonly camera=new T.PerspectiveCamera(T.MathUtils.radToDeg(2*Math.atan(mountedSpan/aspect)),aspect,.12,920);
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
  if(r.domElement?.dataset)r.domElement.dataset.liveMirrors=enabled?fit.mode:'off';
  if(!enabled||r.xr.isPresenting){
   if(this.rear){
    for(const g of fit.glass){g.material.uniforms.ready.value=false;g.material.uniforms.feed.value=null;}
    this.rear.dispose();this.rear=undefined;
   }
   return;
  }
  if(r.getRenderTarget()||!Number.isFinite(p.x+p.y+p.z+p.headingY)||(!hudSides&&!this.visible(view)))return;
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
   if(hudSides)rear.showHUD(r,split);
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
