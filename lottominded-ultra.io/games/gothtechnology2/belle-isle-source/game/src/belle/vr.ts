import * as T from 'three';
import type {RidePose,RideActions} from '../../runtime/ride-core/src/controller.ts';
import {vrHeading,vrOrigin} from '../../runtime/ride-core/src/xrInput.ts';
import {XRHands} from '../../runtime/ride-core/src/xrHands.ts';
import {BelleVRInput,comfortThrottle,normalizeXRControlPreferences} from './vrInput.ts';
import type {XRControlPreferences} from './vrInput.ts';
import type {ParkTerrain} from './terrain.ts';
import {getXRExperienceCapabilities,requestXRExperienceRefreshRate,resolveXRExperiencePreset} from './xrExperiencePolicy.ts';
import type {XRExperiencePresetId} from './xrExperiencePolicy.ts';

type Place={label:string;go:()=>void};
type XRReference='seated'|'standing';
type Hooks={ready:()=>boolean;pose:()=>RidePose;enter:()=>void;exit:()=>void;clear:()=>void;places:()=>Place[];
 experimental?:{preset:()=>XRExperiencePresetId;reference:()=>XRReference;enteredPreset?:(id:XRExperiencePresetId)=>void;
  prepare?:(id:XRExperiencePresetId,signal:AbortSignal)=>Promise<()=>void>;controls?:()=>XRControlPreferences;eyeHeight?:()=>number;frameStats?:()=>string}};
type Choice={label:string;run:()=>void;allowWhenUnsafe?:boolean};
type FlatView={parent:T.Object3D|null;index:number;camera:T.PerspectiveCamera;shadows:boolean;autoUpdate:boolean;pixelRatio:number;size:T.Vector2;windowSize:T.Vector2};
type SessionState={session:XRSession;contextRevision:number;abort:AbortController;detach:()=>void;view?:FlatView;ending?:Promise<void>;ended:boolean;exitRequested?:boolean;exitFailed?:boolean;preparing?:boolean;rollback?:()=>void};
type GuideTarget=number|'previous'|'next';
const GUIDE_ROWS=8;
const GUIDE_WIDTH=1.35,GUIDE_HEIGHT=1.0125;
const SEATED_EYE_HEIGHT=1.2;

/** One renderer / one RideCore. Head pose stays tracked; only the floor origin
 * moves. DOM controls are mirrored by a controller-operated in-headset guide. */
export class BelleVR {
 readonly rig=new T.Group();
 readonly input=new BelleVRInput();
 private hands:XRHands;
 private current:SessionState|null=null;
 private pending=false;private supported=false;private entered=false;private contextLost=false;
 private contextRevision=0;
 private menuOpen=true;private selected=0;private choices:Choice[]=[];private choicesKey='';
 private comfort=true;private yaw=0;private heading=0;private headYaw=0;private currentHeadYaw=0;
 private center={x:0,z:0};private recenterPending=true;
 private tracking=false;private unsafe=false;private connected=false;private fadeUntil=0;
 private panelCanvas=document.createElement('canvas');private ctx:CanvasRenderingContext2D;
 private texture:T.CanvasTexture;private panel:T.Mesh<T.PlaneGeometry,T.MeshBasicMaterial>;
 private curtain=new T.Mesh(new T.SphereGeometry(.25,12,8),new T.MeshBasicMaterial({color:0x071417,side:T.BackSide,depthTest:false,depthWrite:false,toneMapped:false}));
 private lastText='';private head=new T.Vector3();private eye=new T.Vector3();private direction=new T.Vector3();
 private statsText='';private statsUpdated=-Infinity;
 private quaternion=new T.Quaternion();private euler=new T.Euler(0,0,0,'YXZ');
 private button:HTMLButtonElement;private settingsButton:HTMLButtonElement;private status:HTMLElement;
 private seated=false;private seatOffset=0;
 private guideMove=true;private hasRideControllers=false;private confirmHeld=false;
 private actionHand:XRControlPreferences['handedness']='right';
 private hovered:GuideTarget|null=null;
 private selectionStarts=new Map<XRInputSource,GuideTarget>();
 private pointers:Array<{ray:T.Object3D;beam:T.Line}>=[];
 private pointerRay=new T.Ray();private localRay=new T.Ray();
 private guideInverse=new T.Matrix4();private pointerPoint=new T.Vector3();
 private guidePlane=new T.Plane(new T.Vector3(0,0,1),0);
 constructor(private renderer:T.WebGLRenderer,private scene:T.Scene,private camera:T.PerspectiveCamera,private terrain:ParkTerrain,private hooks:Hooks){
  this.rig.name='Belle Isle VR floor origin';scene.add(this.rig);
  renderer.xr.enabled=true;renderer.xr.setReferenceSpaceType('local-floor');renderer.xr.setFramebufferScaleFactor(.8);
  this.hands=new XRHands(renderer,this.rig);
  this.panelCanvas.width=1024;this.panelCanvas.height=768;this.ctx=this.panelCanvas.getContext('2d')!;
  this.texture=new T.CanvasTexture(this.panelCanvas);this.texture.colorSpace=T.SRGBColorSpace;this.texture.generateMipmaps=false;this.texture.minFilter=T.LinearFilter;
  this.panel=new T.Mesh(new T.PlaneGeometry(GUIDE_WIDTH,GUIDE_HEIGHT),new T.MeshBasicMaterial({map:this.texture,transparent:true,depthTest:false,depthWrite:false,toneMapped:false}));
  this.panel.renderOrder=10002;this.panel.frustumCulled=false;camera.add(this.panel);this.panel.visible=false;
  this.curtain.renderOrder=10001;this.curtain.frustumCulled=false;camera.add(this.curtain);this.curtain.visible=false;
  this.button=document.getElementById('enter-vr') as HTMLButtonElement;
  this.settingsButton=document.getElementById('settings-vr') as HTMLButtonElement;
  this.status=document.getElementById('vr-status')!;
  this.button.onclick=this.settingsButton.onclick=()=>this.toggle();
  navigator.xr?.addEventListener('devicechange',()=>void this.check());
  window.addEventListener('blur',()=>{if(this.active)this.pause();});
  document.addEventListener('visibilitychange',()=>{if(this.active)this.pause();});
  if(hooks.experimental){
   const geometry=new T.BufferGeometry().setFromPoints([new T.Vector3(),new T.Vector3(0,0,-1)]);
   const material=new T.LineBasicMaterial({color:0x9cf8e2,depthTest:false,depthWrite:false,transparent:true,opacity:.82,toneMapped:false});
   for(const ray of this.hands.rays){
    const beam=new T.Line(geometry,material);beam.frustumCulled=false;beam.renderOrder=10003;beam.visible=false;
    ray.add(beam);this.pointers.push({ray,beam});
   }
  }
  renderer.domElement?.addEventListener('webglcontextlost',()=>{
   this.contextLost=true;this.contextRevision++;
   this.label('VR unavailable',true,'WebGL context lost. VR can restart once the game restores the renderer.');
   if(this.current)void this.stopSession(this.current);
  });
  renderer.domElement?.addEventListener('webglcontextrestored',()=>{
   this.contextLost=false;void this.check();
  });
  void this.check();
 }
 private get session(){return this.current?.session??null;}
 get starting(){return this.pending;}
 get active(){return this.renderer.xr.isPresenting&&(this.entered||!!this.current?.exitRequested);}
 get suspended(){return this.menuOpen||!this.tracking||!this.connected||this.unsafe||this.contextLost||!!this.current?.exitRequested||this.session?.visibilityState!=='visible';}
 private get secure(){return isSecureContext&&(!this.hooks.experimental||location.protocol==='https:');}
 private label(label:string,disabled:boolean,message?:string){for(const b of [this.button,this.settingsButton]){b.textContent=label;b.disabled=disabled;}if(message)this.status.textContent=message;}
 refresh(){
  if(!this.supported||this.current||this.pending||this.contextLost)return;
  const disabled=!this.hooks.ready();
  if(this.button.disabled!==disabled)this.label('Enter VR',disabled);
 }
 private async check(){
  if(this.current||this.pending||this.contextLost)return;
  this.supported=false;
  if(!this.secure){this.label('VR needs HTTPS',true,'Open the HTTPS game link in a WebXR-compatible browser.');return;}
  if(!navigator.xr){this.label('VR unavailable',true,'This browser does not expose WebXR. Screen mode is available.');return;}
  try{
   this.supported=await navigator.xr.isSessionSupported('immersive-vr');
   if(this.current||this.pending||this.contextLost)return;
   const setup=this.hooks.experimental?'Start solo exploration to enter VR. Choose seated or standing in settings.':'Start your ride, then enter VR. Seated or standing: use your headset floor calibration.';
   this.label(this.supported?'Enter VR':'Connect VR headset',!this.supported||!this.hooks.ready(),this.supported?setup:'No immersive VR headset detected. Normal screen controls remain available.');
  }
  catch{this.label('VR unavailable',true,'The browser could not check immersive VR support. Screen mode is available.');}
 }
 private async toggle(){
  if(this.pending)return;
  if(this.current){await this.stopSession(this.current);return;}
  if(!this.secure||!this.supported||this.contextLost||!this.hooks.ready())return;
  const contextRevision=this.contextRevision,windowSize=new T.Vector2(window.innerWidth,window.innerHeight);
  this.pending=true;this.label('Starting VR…',true);
  let state:SessionState|undefined;
  try{
   const experimental=this.hooks.experimental;
   const reference=experimental?.reference()==='seated'?'local':'local-floor';
   const requested=experimental?.preset();
   const options:XRSessionInit={requiredFeatures:[reference]};
   if(experimental)options.optionalFeatures=['hand-tracking'];
   // Keep requestSession directly in the user's click gesture.
   const session=await navigator.xr!.requestSession('immersive-vr',options);
   const opened:SessionState={session,contextRevision,abort:new AbortController(),ended:false,detach:()=>{}};
   this.current=state=opened;
   this.observeSession(opened);
   this.ensureReady(opened);
   const {xr}=this.renderer;
   const plan=requested?resolveXRExperiencePreset(requested,getXRExperienceCapabilities(session)):undefined;
   opened.view=this.captureView(windowSize);
   if(plan&&experimental?.prepare){
    opened.preparing=true;
    try{opened.rollback=await experimental.prepare(plan.preset.id,opened.abort.signal);}
    finally{opened.preparing=false;}
    this.ensureReady(opened);
   }
   this.seated=reference==='local';this.seatOffset=0;
   if(experimental){xr.setReferenceSpaceType(reference);xr.setFramebufferScaleFactor(plan!.preset.framebufferScale);}
   xr.cameraAutoUpdate=false;
   await xr.setSession(session);
   this.ensureReady(opened);
   if(!xr.isPresenting||xr.getSession()!==session||!xr.getReferenceSpace())throw Error('The XR renderer could not start.');
   const origin=xr.getReferenceSpace();
   const reset=()=>{if(this.current===opened&&this.entered){this.recenterPending=true;this.pause();}};
   origin?.addEventListener?.('reset',reset);
   const detach=opened.detach;
   opened.detach=()=>{detach();origin?.removeEventListener?.('reset',reset);};
   xr.setFoveation(plan?.preset.fixedFoveation??1);
   if(plan)experimental?.enteredPreset?.(plan.preset.id);
   this.entered=true;this.hooks.enter();
   this.renderer.shadowMap.enabled=plan?.preset.shadows??false;
   this.attachTracking();
   if(plan){
    const description=plan.preset.id===requested?plan.preset.label+' VR':plan.preset.label+' VR selected by the headset policy';
    this.label('Exit VR',false,description+' · Point and select in the island guide.');
    void requestXRExperienceRefreshRate(session,plan).then(rate=>{
     if(this.current===opened&&this.active&&!opened.exitRequested&&rate.reportedHz!==null){
      this.label('Exit VR',false,description+' · Headset refresh '+rate.reportedHz+' Hz · Point and select in the island guide.');
     }
    });
   }else this.label('Exit VR',false,'VR active · Y opens the island guide · X recovers · A walks/rides.');
  }catch(error){
   if(state){await this.stopSession(state);this.finishSession(state);}
   if(!this.contextLost&&this.current!==state)this.label('Try VR again',!this.hooks.ready(),'VR did not start. '+(error instanceof Error?error.message:String(error)));
  }finally{this.pending=false;}
 }
 private ensureReady(state:SessionState){
  if(state.ended||state.ending||this.current!==state||this.contextLost||state.contextRevision!==this.contextRevision)throw Error('The headset session ended during setup.');
  if(!this.hooks.ready())throw Error('Return to compatible solo exploration before entering VR.');
 }
 private attachTracking(){
  this.rig.add(this.camera);this.camera.position.set(0,0,0);this.camera.rotation.set(0,0,0);this.camera.scale.setScalar(1);
  this.heading=this.hooks.pose().headingY;this.yaw=0;this.recenterPending=true;this.tracking=false;this.unsafe=false;this.connected=false;
  this.menuOpen=true;this.selected=0;this.choicesKey='';this.guideMove=true;this.fadeUntil=0;this.lastText='';
  this.statsText='';this.statsUpdated=-Infinity;this.resetControls();
 }
 private captureView(windowSize:T.Vector2):FlatView{
  const parent=this.camera.parent;
  return {parent,index:parent?.children.indexOf(this.camera)??-1,camera:new T.PerspectiveCamera().copy(this.camera,false),shadows:this.renderer.shadowMap.enabled,
   autoUpdate:this.renderer.xr.cameraAutoUpdate,pixelRatio:this.renderer.getPixelRatio?.()??1,
   size:this.renderer.getSize?.(new T.Vector2())??new T.Vector2(),windowSize};
 }
 private restoreView(view:FlatView){
  const camera=this.camera,saved=view.camera;
  if(camera.parent!==view.parent){
   camera.removeFromParent();
   if(view.parent){
    view.parent.add(camera);
    const siblings=view.parent.children;
    siblings.splice(view.index,0,siblings.pop()!);
   }
  }
  camera.position.copy(saved.position);camera.rotation.order=saved.rotation.order;camera.quaternion.copy(saved.quaternion);camera.scale.copy(saved.scale);
  camera.matrix.copy(saved.matrix);camera.matrixWorld.copy(saved.matrixWorld);camera.matrixWorldInverse.copy(saved.matrixWorldInverse);
  camera.matrixAutoUpdate=saved.matrixAutoUpdate;camera.matrixWorldAutoUpdate=saved.matrixWorldAutoUpdate;camera.matrixWorldNeedsUpdate=saved.matrixWorldNeedsUpdate;
  camera.fov=saved.fov;camera.zoom=saved.zoom;camera.aspect=saved.aspect;camera.near=saved.near;camera.far=saved.far;
  camera.focus=saved.focus;camera.filmGauge=saved.filmGauge;camera.filmOffset=saved.filmOffset;camera.view=saved.view;
  camera.projectionMatrix.copy(saved.projectionMatrix);camera.projectionMatrixInverse.copy(saved.projectionMatrixInverse);
 }
 private observeSession(state:SessionState){
  const session=state.session;
  const pause=()=>{if(this.current===state&&this.entered)this.pause();};
  const visibility=()=>{if(session.visibilityState!=='visible')pause();};
  // Three restores its framebuffer during the native end event.
  const end=()=>{state.ended=true;state.abort.abort();queueMicrotask(()=>this.finishSession(state));};
  const start=(event:XRInputSourceEvent)=>{if(this.current===state)this.startSelection(event);};
  const select=(event:XRInputSourceEvent)=>{if(this.current===state)this.select(event);};
  const cancel=(event:XRInputSourceEvent)=>{if(this.current===state)this.selectionStarts.delete(event.inputSource);};
  session.addEventListener('visibilitychange',visibility);
  session.addEventListener('inputsourceschange',pause);
  session.addEventListener('end',end,{once:true});
  if(this.hooks.experimental){
   session.addEventListener('selectstart',start);session.addEventListener('select',select);session.addEventListener('selectend',cancel);
  }
  state.detach=()=>{
   session.removeEventListener('visibilitychange',visibility);session.removeEventListener('inputsourceschange',pause);
   session.removeEventListener('end',end);session.removeEventListener('selectstart',start);
   session.removeEventListener('select',select);session.removeEventListener('selectend',cancel);
  };
 }
 private stopSession(state:SessionState){
  if(state.ending)return state.ending;
  state.exitRequested=true;
  state.abort.abort();
  state.ending=this.requestSessionEnd(state).finally(()=>{state.ending=undefined;});
  return state.ending;
 }
 private ownsPresentation(state:SessionState){
  return this.renderer.xr.isPresenting&&this.renderer.xr.getSession()===state.session;
 }
 private async requestSessionEnd(state:SessionState){
  let rejected=false;
  try{if(!state.ended)await state.session.end();}
  catch{rejected=true;}
  if(!state.ended&&this.current===state&&this.ownsPresentation(state)){
   state.exitFailed=rejected;
   if(this.camera.parent!==this.rig)this.attachTracking();
   this.pause();
   if(rejected)this.label('Retry Exit VR',false,'The browser could not close the headset session. Select Exit VR again or use your headset’s system controls.');
   return;
  }
  this.finishSession(state);
 }
 private finishSession(state:SessionState){
  if(this.current!==state||state.preparing||(!state.ended&&this.ownsPresentation(state)))return;
  this.current=null;state.detach();state.abort.abort();
  const entered=this.entered;
  this.entered=false;this.pendingAction='';this.resetControls();this.hands.update(false);this.panel.visible=this.curtain.visible=false;
  for(const {beam} of this.pointers)beam.visible=false;
  this.camera.add(this.panel);
  this.rig.position.set(0,0,0);this.rig.rotation.set(0,0,0);
  const view=state.view,{xr}=this.renderer;
  if(view){this.renderer.shadowMap.enabled=view.shadows;xr.cameraAutoUpdate=view.autoUpdate;this.restoreView(view);}
  try{if(entered)this.hooks.exit();}
  finally{
   const rollback=state.rollback;state.rollback=undefined;
   try{rollback?.();}
   finally{this.restorePresentation(view);}
  }
 }
 private restorePresentation(view:FlatView|undefined){
  const {xr}=this.renderer;
  if(view&&this.hooks.experimental){
   this.restoreView(view);this.renderer.shadowMap.enabled=view.shadows;xr.cameraAutoUpdate=view.autoUpdate;
   if(!xr.isPresenting){
    xr.setReferenceSpaceType('local-floor');xr.setFramebufferScaleFactor(.8);xr.setFoveation(1);
    const windowSize=new T.Vector2(window.innerWidth,window.innerHeight);
    const resized=view.windowSize.x>0&&view.windowSize.y>0&&windowSize.x>0&&windowSize.y>0&&!windowSize.equals(view.windowSize);
    if(resized){
     this.camera.aspect=windowSize.x/windowSize.y;
     this.camera.updateProjectionMatrix();
    }
    const targetSize=resized?windowSize:view.size;
    if(targetSize.x>0&&targetSize.y>0){
     if(this.renderer.getPixelRatio()!==view.pixelRatio)this.renderer.setPixelRatio(view.pixelRatio);
     const size=this.renderer.getSize(new T.Vector2());
     if(!size.equals(targetSize))this.renderer.setSize(targetSize.x,targetSize.y,resized);
    }
   }
  }
  if(!this.contextLost)this.label('Enter VR',!this.hooks.ready(),'VR ended. Resume your screen ride or enter VR again.');
 }
 private resetControls(){
  this.input.reset();this.selectionStarts.clear();this.hovered=null;this.confirmHeld=false;
 }
 pause(){
  if(!this.menuOpen)this.guideMove=true;
  this.menuOpen=true;this.selected=0;this.pendingAction='';this.resetControls();this.hooks.clear();
 }
 relocated(){if(!this.active)return;this.heading=this.hooks.pose().headingY;this.yaw=0;this.recenterPending=true;this.guideMove=true;this.fadeUntil=performance.now()+180;this.resetControls();}
 private menu(){
  const ride=!this.hooks.experimental||this.hasRideControllers;
  const exitOnly=!!this.current?.exitRequested;
  const p=this.hooks.pose(),key=[p.footMode,this.comfort,ride,exitOnly].join(':');
  if(key===this.choicesKey)return;
  this.choicesKey=key;
  const leave=()=>{if(ride)this.menuOpen=false;this.resetControls();this.hooks.clear();};
  const exit:Choice={label:'Exit VR',allowWhenUnsafe:true,run:()=>{if(this.current)void this.stopSession(this.current);}};
  this.choices=exitOnly?[exit]:[
   ...ride?[
    {label:'Resume exploring',run:leave},
    {label:p.footMode?'Mount wheel (stand beside it)':'Get off wheel (stop first)',run:()=>{leave();this.pendingAction='mount';}},
    {label:'Recover rider',run:()=>{leave();this.pendingAction='recover';}},
   ]:[],
   {label:'Recenter view',allowWhenUnsafe:true,run:()=>{this.recenterPending=true;this.guideMove=true;this.resetControls();}},
   ...ride?[{label:'Ride speed: '+(this.comfort?'Comfort · 22 km/h':'Full speed'),run:()=>{this.comfort=!this.comfort;this.resetControls();}}]:[],
   exit,
   ...this.hooks.places().map(p=>({label:p.label,run:()=>{p.go();this.relocated();leave();}})),
  ];
  this.selected=Math.min(this.selected,this.choices.length-1);
  this.selectionStarts.clear();this.hovered=null;
 }
 private choiceAllowed(choice:Choice){return !this.unsafe||!!choice.allowWhenUnsafe;}
 private guideTarget(ray:T.Ray){
  this.localRay.copy(ray).applyMatrix4(this.guideInverse);
  if(this.localRay.direction.z>=0||!this.localRay.intersectPlane(this.guidePlane,this.pointerPoint))return null;
  const x=(this.pointerPoint.x/GUIDE_WIDTH+.5)*1024;
  const y=(.5-this.pointerPoint.y/GUIDE_HEIGHT)*768;
  if(x<26||x>998||y<122||y>675)return null;
  const page=Math.floor(this.selected/GUIDE_ROWS),row=Math.floor((y-122)/62),index=page*GUIDE_ROWS+row;
  if(row<GUIDE_ROWS&&index<this.choices.length&&(y-122)%62<55)return this.choiceAllowed(this.choices[index])?index:null;
  if(y<627||this.unsafe)return null;
  if(x<228&&page>0)return 'previous';
  if(x>796&&(page+1)*GUIDE_ROWS<this.choices.length)return 'next';
  return null;
 }
 private pickedTarget(event:XRInputSourceEvent){
  const reference=this.renderer.xr.getReferenceSpace();
  if(!reference||!this.active||this.current?.ending||this.contextLost||!this.menuOpen||!this.tracking||
   !this.panel.visible||this.panel.parent!==this.scene||this.session?.visibilityState!=='visible'||
   !Array.from(this.session.inputSources).includes(event.inputSource))return null;
  const pose=event.frame.getPose(event.inputSource.targetRaySpace,reference);
  if(!pose)return null;
  const {position,orientation}=pose.transform;
  this.pointerRay.origin.set(position.x,position.y,position.z);
  this.quaternion.set(orientation.x,orientation.y,orientation.z,orientation.w);
  this.pointerRay.direction.set(0,0,-1).applyQuaternion(this.quaternion);
  this.pointerRay.applyMatrix4(this.rig.matrixWorld);
  return this.guideTarget(this.pointerRay);
 }
 private startSelection(event:XRInputSourceEvent){
  const target=this.pickedTarget(event);
  if(target!==null)this.selectionStarts.set(event.inputSource,target);
 }
 private select(event:XRInputSourceEvent){
  this.menu();
  const previous=this.selectionStarts.get(event.inputSource);
  this.selectionStarts.delete(event.inputSource);
  if(previous===undefined||previous!==this.pickedTarget(event))return;
  if(typeof previous==='number'){this.choices[previous]?.run();return;}
  const page=Math.floor(this.selected/GUIDE_ROWS)+(previous==='next'?1:-1);
  this.selected=page*GUIDE_ROWS;
  this.hovered=null;
 }
 private updateGuidePointers(){
  this.hovered=null;
  for(const {ray,beam} of this.pointers){
   beam.visible=this.menuOpen&&this.panel.parent===this.scene&&this.tracking&&ray.visible&&this.session?.visibilityState==='visible';
   if(!beam.visible)continue;
   this.pointerRay.origin.setFromMatrixPosition(ray.matrixWorld);
   this.pointerRay.direction.set(0,0,-1).transformDirection(ray.matrixWorld);
   const target=this.guideTarget(this.pointerRay);
   beam.scale.z=target===null?1.8:Math.max(.03,this.pointerPoint.applyMatrix4(this.panel.matrixWorld).distanceTo(this.pointerRay.origin));
   this.hovered??=target;
  }
 }
 private pendingAction:''|'mount'|'recover'='';private issued=false;
 /** Sample tracking and controls before physics; never advance while focus or controllers are lost. */
 poll(frame:XRFrame|undefined,dt=0):Partial<RideActions>{
  this.issued=false;
  if(!this.active||this.contextLost||this.current?.ending)return {};
  const reference=this.renderer.xr.getReferenceSpace(),view=frame&&reference?frame.getViewerPose(reference):null;
  this.tracking=!!view;
  if(!view||this.session?.visibilityState!=='visible'){this.pause();this.pendingAction='';return {};}
  const t=view.transform;this.head.set(t.position.x,t.position.y,t.position.z);
  this.quaternion.set(t.orientation.x,t.orientation.y,t.orientation.z,t.orientation.w);this.currentHeadYaw=this.euler.setFromQuaternion(this.quaternion,'YXZ').y;
  if(this.recenterPending){
   this.center={x:t.position.x,z:t.position.z};this.headYaw=this.currentHeadYaw;
   const selectedHeight=this.hooks.experimental?.eyeHeight?.()??SEATED_EYE_HEIGHT;
   const eyeHeight=Number.isFinite(selectedHeight)?T.MathUtils.clamp(selectedHeight,.85,1.7):SEATED_EYE_HEIGHT;
   this.seatOffset=this.seated?eyeHeight-t.position.y:0;this.recenterPending=false;
  }
  const p=this.hooks.pose(),wasUnsafe=this.unsafe;
  this.checkClearance(p);
  if(this.hooks.experimental&&this.unsafe&&(!wasUnsafe||!this.menuOpen))this.pause();
  const sources=Array.from(this.session!.inputSources);
  const preferences=this.hooks.experimental?normalizeXRControlPreferences(this.hooks.experimental.controls?.()):undefined;
  const controls=this.input.sample(sources,this.menuOpen,preferences,dt);this.connected=controls.ready;
  let confirm=controls.select;
  if(preferences){
   const right=sources.find(s=>s.handedness==='right'&&s.gamepad?.mapping==='xr-standard');
   const left=sources.find(s=>s.handedness==='left'&&s.gamepad?.mapping==='xr-standard');
   this.hasRideControllers=!!left&&!!right;
   if(this.actionHand!==preferences.handedness){this.confirmHeld=false;this.actionHand=preferences.handedness;}
   if(!this.hasRideControllers&&!this.menuOpen)this.pause();
   const actionPad=this.actionHand==='left'?left:right;
   const pressed=!!actionPad?.gamepad?.buttons[4]?.pressed;
   // The action hand's face button confirms a highlight. Trigger and pinch use the native ray.
   confirm=controls.ready&&pressed&&!this.confirmHeld;this.confirmHeld=pressed;
  }
  if(controls.menu){
   if(this.menuOpen&&(this.unsafe||this.current?.exitRequested))return {};
   this.menuOpen=!this.menuOpen;this.guideMove=true;this.resetControls();this.pendingAction='';this.hooks.clear();return {};
  }
  if(controls.recenter){this.recenterPending=true;this.guideMove=true;this.pendingAction='';this.resetControls();this.hooks.clear();return {};}
  if(this.menuOpen){
   this.menu();
   if(controls.step||controls.page)this.selectionStarts.clear();
   if(controls.page&&this.hooks.experimental&&!this.unsafe){
    const pages=Math.ceil(this.choices.length/GUIDE_ROWS);
    this.selected=((Math.floor(this.selected/GUIDE_ROWS)+controls.page+pages)%pages)*GUIDE_ROWS;
   }
   const selectable=this.unsafe&&this.hooks.experimental?Math.min(GUIDE_ROWS,this.choices.length):this.choices.length;
   this.selected=((this.selected+controls.step+(this.hooks.experimental?0:controls.page*GUIDE_ROWS))%selectable+selectable)%selectable;
   const choice=this.choices[this.selected];
   if(confirm&&this.choiceAllowed(choice))choice.run();
   return {};
  }
  if(controls.snap){this.yaw-=controls.snap;this.checkClearance(p);}
  if(this.suspended){
   if(this.unsafe){
    this.pendingAction='';
    if(this.hooks.experimental)this.pause();
   }
   return {};
  }
  if(controls.mount)this.pendingAction='mount';
  if(controls.recover)this.pendingAction='recover';
  const action=this.pendingAction;
  this.issued=!!action;
  // In walking mode the left stick strafes relative to tracked gaze. On the
  // wheel it steers the same physical controller used by the desktop game.
  const facing=p.footMode===2?this.heading+this.yaw-this.headYaw+this.currentHeadYaw:undefined;
  const walkScale=p.footMode?(preferences?.walkScale??1):1;
  return {throttle:p.footMode?(controls.brake?0:controls.throttle*walkScale):comfortThrottle(controls.throttle,p.speed,controls.brake,this.comfort),steer:controls.steer*walkScale,facingYaw:facing,
   dismount:controls.mount||action==='mount',recover:controls.recover||action==='recover',reset:(controls.recover||action==='recover')&&p.crashBlend>0,
   hop:controls.hop,hopHeld:controls.hopHeld,crouch:false,trick:0,run:false};
 }
 consumed(steps:number){if(steps>0&&this.issued)this.pendingAction='';}
 private checkClearance(p:RidePose){
  const o=this.origin(p);
  this.direction.copy(this.head).applyAxisAngle(T.Object3D.DEFAULT_UP,o.yaw).add(new T.Vector3(o.x,o.y,o.z));
  this.eye.set(p.x,this.direction.y,p.z);this.direction.sub(this.eye);const d=this.direction.length();
  this.unsafe=d>1.5||(d>.03&&this.terrain.raycastObstacle(this.eye,this.direction.clone().normalize(),d,.12)!==null);
 }
 private origin(p:RidePose){
  const origin=vrOrigin(p,this.heading,this.yaw,this.headYaw,this.center,true);
  origin.y+=this.seatOffset;return origin;
 }
 update(p:RidePose,dt:number){
  if(!this.active||this.contextLost||this.current?.ending)return;
  if(!p.footMode)this.heading=vrHeading(this.heading,p,false,p.crashBlend>0,dt);
  const o=this.origin(p);
  this.rig.position.set(o.x,o.y,o.z);this.rig.rotation.set(0,o.yaw,0);this.rig.updateMatrixWorld(true);
  this.renderer.xr.updateCamera(this.camera);this.hands.update(this.tracking);
  this.checkClearance(p);
  const now=performance.now();
  this.curtain.visible=!this.tracking||this.unsafe||now<this.fadeUntil;
  const experimental=!!this.hooks.experimental;
  const warning=this.current?.exitFailed?'The headset is still presenting. Select Exit VR again.':
   this.current?.exitRequested?'Waiting for the headset to end VR.':
   !this.tracking?'Headset tracking paused':this.unsafe?'Step back toward your starting spot':
   experimental&&!this.hasRideControllers?'Connect two stick controllers to walk or ride':!this.connected?'Release both controllers’ sticks and buttons':'';
  this.panel.visible=!experimental||this.tracking;
  if(this.menuOpen){
   this.menu();
   if(experimental&&this.tracking&&this.guideMove){
    this.scene.add(this.panel);
    this.panel.quaternion.setFromAxisAngle(T.Object3D.DEFAULT_UP,this.currentHeadYaw+o.yaw);
    this.panel.position.set(0,0,-1.8).applyQuaternion(this.panel.quaternion).add(this.direction.copy(this.head).applyMatrix4(this.rig.matrix));
    this.panel.scale.setScalar(1);this.panel.updateWorldMatrix(true,false);
    this.guideInverse.copy(this.panel.matrixWorld).invert();this.guideMove=false;
   }else if(!experimental){this.panel.position.set(0,0,-1.8);this.panel.scale.setScalar(1);}
  }else{
   if(this.panel.parent!==this.camera)this.camera.add(this.panel);
   this.panel.position.set(0,-.52,-1.65);this.panel.quaternion.identity();this.panel.scale.set(.77,.77,1);
  }
  if(experimental)this.updateGuidePointers();
  const frameStats=this.hooks.experimental?.frameStats;
  if(this.menuOpen&&frameStats&&now-this.statsUpdated>=500){
   this.statsUpdated=now;this.statsText=frameStats();
  }
  const page=Math.floor(this.selected/GUIDE_ROWS),parkDistance=Math.hypot(p.x-p.parkX,p.z-p.parkZ);
  const text=JSON.stringify([this.menuOpen,page,this.selected,this.hovered,warning,this.choicesKey,this.actionHand,Math.round(Math.abs(p.speed)*3.6),p.footMode,p.crashBlend>.1,Math.ceil(parkDistance),this.comfort,this.menuOpen?this.statsText:'']);
  if(text===this.lastText)return;this.lastText=text;
  const c=this.ctx;c.clearRect(0,0,1024,768);
  if(this.menuOpen){
   c.fillStyle='rgba(6,27,33,.96)';c.fillRect(0,0,1024,768);c.fillStyle='#a2ede2';c.font='bold 36px system-ui';c.fillText('BELLE ISLE · VR ISLAND GUIDE',35,54);
   const confirmButton=this.actionHand==='left'?'X':'A',guideButton=this.actionHand==='left'?'B':'Y';
   c.fillStyle='#e5ede7';c.font='23px system-ui';c.fillText(experimental?
    (this.hasRideControllers?'Trigger or pinch selects · Sticks choose / page · '+confirmButton+' confirms':'Point and select with trigger or pinch'):'Left stick ↑↓ choose · Right stick ←→ page · A / trigger select',35,93);
   const highlight=this.hovered??this.selected;
   this.choices.slice(page*GUIDE_ROWS,(page+1)*GUIDE_ROWS).forEach((choice,i)=>{
    const y=122+i*62,selected=page*GUIDE_ROWS+i===highlight;
    c.fillStyle=selected?'#6cd6c3':'#183a42';c.fillRect(26,y,972,55);c.fillStyle=selected?'#092426':'#edf3e9';
    c.font='27px system-ui';c.fillText(choice.label,43,y+37,930);
   });
   const pages=Math.ceil(this.choices.length/GUIDE_ROWS),pageLabel='Page '+(page+1)+' / '+pages;
   c.font='23px system-ui';c.fillStyle='#c5d9da';
   if(experimental){
    c.fillText(pageLabel,450,658);
    const pageButton=(target:GuideTarget,x:number,label:string)=>{
     c.fillStyle=this.hovered===target?'#6cd6c3':'#183a42';c.fillRect(x,627,202,48);
     c.fillStyle=this.hovered===target?'#092426':'#edf3e9';c.fillText(label,x+14,658);
    };
    if(page>0)pageButton('previous',26,'← Previous');
    if(page+1<pages)pageButton('next',796,'Next →');
   }else c.fillText(pageLabel+' · Y closes guide',35,658);
   c.fillStyle='#f5de9c';c.fillText(warning||(experimental?guideButton+' closes the guide':'Left stick moves · A walk/ride · B hop · X recover'),35,708,950);
   if(this.statsText){c.fillStyle='#c5d9da';c.fillText(this.statsText,35,743,950);}
  }else{
   const [guideButton,mountButton,recoverButton]=this.actionHand==='left'?['B','X','A']:['Y','A','X'];
   c.fillStyle='rgba(6,27,33,.82)';c.fillRect(0,610,1024,158);c.fillStyle='#edf5ec';c.font='bold 32px system-ui';
   c.fillText(warning||(p.crashBlend>.1?'Fallen · '+recoverButton+' to recover':p.footMode?'On foot · Wheel '+Math.ceil(parkDistance)+' m':Math.round(Math.abs(p.speed)*3.6)+' km/h · '+(this.comfort?'Comfort ride':'Full speed')),30,657,960);
   c.font='25px system-ui';c.fillText(guideButton+' guide / pause · '+mountButton+' walk / ride · '+recoverButton+' recover · Click turn stick to recenter',30,711,960);
  }
  this.texture.needsUpdate=true;
 }
}
