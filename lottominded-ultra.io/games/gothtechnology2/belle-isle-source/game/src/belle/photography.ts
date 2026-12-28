import {applyRealisticMaterials} from './realisticMaterials.ts';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {CameraCapture} from './cameraCapture.ts';
import {CameraRearLcd} from './cameraRearLcd.ts';
import type {FingerPose} from '../../runtime/ride-core/src/fingerPose.ts';
import {cameraBail,makePhotoGrip} from './photoGrip.ts';
import {LENSES,lensFov,exposureScale,lensBarrelLength,lensLookScale} from './photoMath.ts';
import {warmLandmarkPrograms} from './landmarkPrograms.ts';
import {startupResource,warmObjectTextures} from './startupWork.ts';
type Kind='static'|'heart'|'bass';
type AudioFeed={stream:MediaStream;release:()=>void};
export class Photography {
 readonly capture:CameraCapture;readonly rig=new T.Group();readonly carried=new T.Group();
 private lcd=new CameraRearLcd();private overlay=new T.PerspectiveCamera(60,1,.025,10);private models=new Map<Kind,T.Object3D>();private body?:T.Object3D;private kind:Kind='static';private mm=35;
 private lens=new T.Group();private arms!:ReturnType<typeof makePhotoGrip>;private actorId='';
 private grips=new Map<boolean,ReturnType<typeof makePhotoGrip>>();
 private shutterTime=-Infinity;
 private framingOffset=new T.Vector3();
 private carryFrameAxis=new T.Vector3(0,0,1);
 private carryAxis=new T.Vector3();
 private carryFrame=new T.Quaternion();
 private bails=new Map<boolean,ReturnType<typeof cameraBail>>();
 private bodyChoice=document.createElement('select');private lensChoice=document.createElement('select');private loadPromise:Promise<void>;
 get active(){return this.capture.active;}
 get lookScale(){return this.active?lensLookScale(this.mm,this.capture.zoom):1;}
 constructor(private scene:T.Scene,private canvas:HTMLCanvasElement,hero:T.Object3D,changed:()=>void,audio:()=>AudioFeed|undefined){
  this.capture=new CameraCapture(canvas,changed,audio);this.capture.viewfinder=false;
  this.rig.name='Hero camera and authored arms';this.rig.visible=false;this.carried.visible=false;scene.add(this.rig,this.carried);
  this.prepareArms(hero);
  const label=(name:string,select:HTMLSelectElement)=>{const l=document.createElement('label');l.textContent=name;l.append(select);this.capture.panel.prepend(l);};
  this.bodyChoice.setAttribute('aria-label','Camera body');for(const [value,text] of [['static','Static · Field'],['heart','Heart · Studio'],['bass','Bass · Cinema']])this.bodyChoice.add(new Option(text,value));label('CAMERA',this.bodyChoice);
  this.lensChoice.setAttribute('aria-label','Camera lens');for(const l of LENSES)this.lensChoice.add(new Option(l.name,String(l.mm)));this.lensChoice.value='35';label('LENS',this.lensChoice);
  this.bodyChoice.onchange=()=>{this.kind=this.bodyChoice.value as Kind;this.equip();};this.lensChoice.onchange=()=>{this.mm=Number(this.lensChoice.value);this.makeLens();};
  this.loadPromise=this.load().catch(e=>{console.warn('Camera equipment unavailable',e);this.bodyChoice.disabled=true;this.bodyChoice.title='Camera model unavailable; photo capture still works';});
 }
 async prepareCarriedCamera(renderer:T.WebGLRenderer,camera:T.Camera){
  // The carried body can be hidden for the entire Cadillac ride until the
  // first dismount. Warm its actual material variants under the start screen.
  try{
   await startupResource(this.loadPromise,15_000,'Handheld camera equipment',()=>{});
   if(!this.carried.children.length)return;
   await warmObjectTextures(renderer,this.carried);
   await warmLandmarkPrograms(renderer,this.carried,camera,this.scene);
  }catch(error){console.warn('Handheld camera could not be fully prepared.',error);}
 }
 private prepareArms(hero:T.Object3D){
  // Capture the clothing choice, never a transient riding, swimming or
  // walking skeleton. The fixed close-up follows the body on all axes.
  this.actorId=hero.uuid;
  const armored=hero.userData.sourceAsset==='DS_Mascot_Suit_01'||!!hero.getObjectByName('Armored_Rider_Surface');
  let arms=this.grips.get(armored);
  if(!arms){arms=makePhotoGrip(armored);this.grips.set(armored,arms);}
  this.arms?.removeFromParent();this.arms=arms;
  arms.position.set(.12,-.08,-.72);this.rig.add(arms);
 }
 private async load(){const loader=new GLTFLoader();await Promise.all((['static','heart','bass'] as Kind[]).map(async kind=>{const gltf=await loader.loadAsync('./belle/cameras/'+kind+'.glb');gltf.scene.traverse(o=>{if(o instanceof T.Mesh){o.castShadow=false;o.frustumCulled=false;}});applyRealisticMaterials(gltf.scene);this.models.set(kind,gltf.scene);}));this.equip();}
 private equip(){if(this.body)this.body.removeFromParent();const source=this.models.get(this.kind);if(!source)return;this.body=source.clone(true);this.body.position.set(.12,-.08,-.72);this.body.rotation.y=Math.PI;this.rig.add(this.body);this.lcd.mount(this.body,this.kind);this.makeLens();this.carried.clear();const carried=source.clone(true);
  const studio=this.kind==='heart';
  let bail=this.bails.get(studio);
  if(!bail){bail=cameraBail(studio);this.bails.set(studio,bail);}
  carried.position.copy(bail.position);this.carried.add(carried,bail);
  this.carried.scale.setScalar(.72);
 }
 private makeLens(){
  if(!this.body)return;
  // One rig owns one lens assembly. Reparent it on body changes and resize
  // the barrel in place so swapping focal lengths never abandons GPU resources.
  if(!this.lens.children.length){
   const barrel=new T.Mesh(new T.CylinderGeometry(.052,.054,1,32),new T.MeshStandardMaterial({color:0x151a1d,roughness:.48,metalness:.55}));
   barrel.name='Lens barrel graphite';
   barrel.rotation.x=Math.PI/2;
   this.lens.add(barrel);
   const ringGeometry=new T.TorusGeometry(.054,.0025,6,32);
   for(let i=0;i<4;i++){
    const ring=new T.Mesh(ringGeometry,new T.MeshStandardMaterial({color:i===0?0xc8b57c:0x242b2c,roughness:.6,metalness:.6}));
    this.lens.add(ring);
   }
   const glass=new T.Mesh(new T.CircleGeometry(.048,32),new T.MeshStandardMaterial({color:0x193f4d,metalness:.8,roughness:.12}));
   glass.name='Lens optical glass';
   this.lens.add(glass);
   applyRealisticMaterials(this.lens);
  }
  const length=lensBarrelLength(this.mm);
  this.lens.name=this.mm+' mm interchangeable lens';
  const [barrel,ring1,ring2,ring3,ring4,glass]=this.lens.children;
  barrel.scale.y=length;
  barrel.position.z=.26+length/2;
  [ring1,ring2,ring3,ring4].forEach((ring,i)=>ring.position.z=.26+i*length/4);
  glass.position.z=.262+length;
  if(this.lens.parent!==this.body)this.body.add(this.lens);
 }
 key(e:KeyboardEvent){if(e.code==='KeyO'&&!e.repeat){e.preventDefault();this.capture.toggleHero();return true;}if(e.code==='KeyP'&&!e.repeat){e.preventDefault();this.capture.setActive(!this.active);return true;}if(!this.active)return false;if(e.code==='Escape'){this.capture.setActive(false);return true;}if(['Equal','NumpadAdd','BracketRight'].includes(e.code)){e.preventDefault();this.capture.setZoom(this.capture.zoom+.1);}if(['Minus','NumpadSubtract','BracketLeft'].includes(e.code)){e.preventDefault();this.capture.setZoom(this.capture.zoom-.1);}if(e.code==='Space'&&!e.repeat){e.preventDefault();this.capture.shutter();}if(e.code==='KeyR'&&!e.repeat){e.preventDefault();this.capture.toggleRecording();}return true;}
 close(){this.capture.stop();if(this.active)this.capture.setActive(false);}
 update(camera:T.PerspectiveCamera,available:boolean,hero:T.Object3D,now:number,carry?:FingerPose|false){
  this.capture.update(available);this.rig.visible=this.active&&!this.capture.finder;this.carried.visible=carry!==false&&!this.active&&available&&hero.visible&&(()=>{let o:T.Object3D|null=hero;while(o){if(!o.visible)return false;o=o.parent;}return true;})();
  if(this.carried.visible){
   const hand=hero.getObjectByName('RightHand')??hero.getObjectByName('Hand_R');
   if(!hand||!this.carried.children.length)this.carried.visible=false;
   else{
    // The walking pose supplies the wrist every frame. Curl only the right
    // fingers, keeping the padded handle centred across the four knuckles.
    if(carry)carry.holdShaft(false);
    hand.updateWorldMatrix(true,false);
    this.carried.position.set(0,.076,.024).applyMatrix4(hand.matrixWorld);
    hero.getWorldQuaternion(this.carried.quaternion);
    this.carryAxis.set(1,0,0).transformDirection(hand.matrixWorld);
    this.carryFrame.copy(this.carried.quaternion).invert();
    this.carryAxis.applyQuaternion(this.carryFrame);
    this.carryFrame.setFromUnitVectors(this.carryFrameAxis,this.carryAxis);
    this.carried.quaternion.multiply(this.carryFrame);
   }
  }
  if(!this.active){
   // Keep the camera overlay out of the scene during ordinary riding.
   if(this.rig.parent===this.scene)this.rig.removeFromParent();
   return;
  }
  if(!this.rig.parent)this.scene.add(this.rig);
  if(hero.uuid!==this.actorId)this.prepareArms(hero);
  const frame=this.capture.frame();camera.fov=lensFov(this.mm,this.capture.zoom,this.canvas.height,this.capture.finder?frame.h:this.canvas.height);camera.updateProjectionMatrix();
  this.rig.position.copy(camera.position);this.rig.quaternion.copy(camera.quaternion);
  // Frame the entire rig in portrait without compressing the fingers or
  // changing the distance from the lens to the support hand.
  const compact=Math.min(1,Math.max(.56,camera.aspect/.9));
  this.rig.scale.setScalar(compact);
  if(compact<1)this.rig.position.add(this.framingOffset.set(-.12*compact,0,-.72*(1-compact)).applyQuaternion(camera.quaternion));
  this.overlay.position.copy(camera.position);this.overlay.quaternion.copy(camera.quaternion);this.overlay.aspect=camera.aspect;this.overlay.updateProjectionMatrix();
  this.arms.visible=!!this.body;
  if(this.capture.shutterPressed)this.shutterTime=now;
  this.arms.morphTargetInfluences![0]=1-T.MathUtils.smoothstep(now-this.shutterTime,48,170);
 }
 render(renderer:T.WebGLRenderer,camera:T.Camera,now:number,drawWorld?:()=>void){const exposure=renderer.toneMappingExposure,autoReset=renderer.info.autoReset;try{if(drawWorld&&autoReset){renderer.info.reset();renderer.info.autoReset=false;}renderer.toneMappingExposure=exposure*exposureScale(this.capture.exposure);this.lcd.render(renderer,this.scene,camera,this.rig,now,false,()=>this.capture.afterRender(now),this.overlay,drawWorld);}finally{renderer.toneMappingExposure=exposure;renderer.info.autoReset=autoReset;}}
}
/** Mix only game output tracks, never a microphone. */
export function mixGameAudio(feeds:(AudioFeed|undefined)[]):AudioFeed|undefined{const active=feeds.filter((f):f is AudioFeed=>!!f);if(!active.length)return;const context=new AudioContext(),out=context.createMediaStreamDestination(),limiter=context.createDynamicsCompressor();limiter.threshold.value=-12;limiter.knee.value=12;limiter.ratio.value=8;limiter.attack.value=.003;limiter.release.value=.2;limiter.connect(out);const sources=active.map(f=>{const s=context.createMediaStreamSource(f.stream);s.connect(limiter);return s;});void context.resume();return{stream:out.stream,release:()=>{sources.forEach(s=>s.disconnect());active.forEach(f=>f.release());out.stream.getTracks().forEach(t=>t.stop());void context.close();}};}
