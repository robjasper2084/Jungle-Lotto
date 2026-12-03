import * as T from 'three';
import {SKY_CIRCUIT_ATMOSPHERE_BUDGET as B,createSkyCircuitSignPixels,skyCircuitSignRect,skyClamp,skyPointFinite} from './skyCircuitAtmosphereModel.ts';
import type {SkyCircuitPoint,SkyCircuitStart,SkyCircuitRacer,SkyCircuitAtmosphereFrame,SkyCircuitAudioFrame} from './skyCircuitAtmosphereModel.ts';
export {SKY_CIRCUIT_ATMOSPHERE_BUDGET,SKY_CIRCUIT_AD_LABELS} from './skyCircuitAtmosphereModel.ts';
export type {SkyCircuitPoint,SkyCircuitStart,SkyCircuitRacer,SkyCircuitAtmosphereFrame,SkyCircuitAudioFrame,SkyCircuitAudioPreferences} from './skyCircuitAtmosphereModel.ts';

export type SkyCircuitAtmosphereOptions={
 route?:readonly SkyCircuitStart[];
 /** A bounded cue into the host's already-unlocked, opt-in audio controller. */
 onCheer?:(gain:number)=>void;
 measureUpdates?:boolean;
};
const distance2=(a:SkyCircuitPoint,b:SkyCircuitPoint)=>(a.x-b.x)**2+(a.y-b.y)**2+(a.z-b.z)**2;
const VERTEX=`attribute vec3 aTint;varying vec2 vUv;varying vec3 vTint;
void main(){vUv=uv;vTint=aTint;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`;
const CROWD_VERTEX=`attribute vec3 aTint;attribute float aSeed;varying vec2 vUv;varying vec3 vTint;varying float vSeed;
void main(){vUv=uv;vTint=aTint;vSeed=aSeed;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`;
const CROWD_FRAGMENT=`uniform float clock;uniform float animate;varying vec2 vUv;varying vec3 vTint;varying float vSeed;
float segment(vec2 p,vec2 a,vec2 b,float width){vec2 ab=b-a;return 1.-smoothstep(width,width+.025,length(p-a-ab*clamp(dot(p-a,ab)/dot(ab,ab),0.,1.)));}
void main(){vec2 p=vUv;float sway=sin(clock*1.7+vSeed)*.065*animate;
float head=1.-smoothstep(.115,.14,length(p-vec2(.5,.84)));
float torso=(1.-smoothstep(.17,.20,abs(p.x-.5)))*smoothstep(.22,.29,p.y)*(1.-smoothstep(.69,.73,p.y));
float arms=max(segment(p,vec2(.35,.65),vec2(.1,.78+sway),.045),segment(p,vec2(.65,.65),vec2(.9,.83-sway),.045));
float legs=max(segment(p,vec2(.43,.30),vec2(.35,.04),.052),segment(p,vec2(.57,.30),vec2(.65,.04),.052));
float shape=max(max(head,torso),max(arms,legs));float scan=.78+.22*sin(p.y*105.-clock*2.*animate);
gl_FragColor=vec4(vTint*(.75+.25*scan),shape*(.36+.14*scan));}`;
const EFFECT_VERTEX=`attribute vec3 aTint;attribute float aPower;varying vec2 vUv;varying vec3 vTint;varying float vPower;
void main(){vUv=uv;vTint=aTint;vPower=aPower;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`;
const WASH_FRAGMENT=`uniform float clock;uniform float animate;varying vec2 vUv;varying vec3 vTint;varying float vPower;
void main(){float stream=.7+.3*sin(vUv.y*20.-clock*9.*animate+sin(vUv.x*25.));
float fade=smoothstep(0.,.2,vUv.y)*(1.-smoothstep(.92,1.,vUv.y));
gl_FragColor=vec4(vTint,fade*stream*vPower*.19);}`;
const RING_FRAGMENT=`uniform float clock;uniform float animate;varying vec2 vUv;varying vec3 vTint;varying float vPower;
void main(){float pulse=.88+.12*sin(clock*4.*animate);gl_FragColor=vec4(vTint,vPower*.35*pulse);}`;
const DEBRIS_FRAGMENT=`varying vec2 vUv;varying vec3 vTint;varying float vPower;
void main(){float edge=smoothstep(0.,.12,min(min(vUv.x,1.-vUv.x),min(vUv.y,1.-vUv.y)));gl_FragColor=vec4(vTint,vPower*edge*.55);}`;
const LABEL_VERTEX=`attribute vec3 aTint;attribute vec4 aRect;varying vec2 vUv;varying vec2 vAtlas;varying vec3 vTint;
void main(){vUv=uv;vAtlas=aRect.xy+uv*aRect.zw;vTint=aTint;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`;
const LABEL_FRAGMENT=`uniform sampler2D atlas;uniform float clock;uniform float animate;varying vec2 vUv;varying vec2 vAtlas;varying vec3 vTint;
void main(){float letter=texture2D(atlas,vAtlas).a;float edge=1.-smoothstep(.016,.035,min(min(vUv.x,1.-vUv.x),min(vUv.y,1.-vUv.y)));
float fill=.09+.025*sin(vUv.y*80.-clock*1.5*animate);gl_FragColor=vec4(vTint*(.35+.65*letter),max(letter*.9,max(edge*.6,fill)));}`;
const POST_FRAGMENT=`uniform float clock;uniform float animate;varying vec2 vUv;varying vec3 vTint;
void main(){float band=.65+.35*sin(vUv.y*20.-clock*2.*animate);gl_FragColor=vec4(vTint,band*.45);}`;

/** Local cosmetic race atmosphere. It never writes a racer, camera, collision, or score. */
export class SkyCircuitAtmosphere {
 readonly root=new T.Group();
 private readonly options:SkyCircuitAtmosphereOptions;
 private readonly start:SkyCircuitStart={x:0,y:0,z:0,heading:0,radius:9};
 private readonly dummy=new T.Object3D();
 private readonly axisY=new T.Vector3(0,1,0);private readonly axisZ=new T.Vector3(0,0,1);private readonly forward=new T.Vector3();
 private readonly geometries:T.BufferGeometry[]=[];private readonly materials:T.Material[]=[];
 private readonly meshes:T.InstancedMesh[]=[];
 private readonly uniforms:{clock:{value:number};animate:{value:number}}[]=[];
 private readonly crowd:T.InstancedMesh;private readonly platforms:T.InstancedMesh;
 private readonly wash:T.InstancedMesh;private readonly rings:T.InstancedMesh;private readonly debris:T.InstancedMesh;
 private readonly posts:T.InstancedMesh;private readonly labels:T.InstancedMesh;private readonly ads:T.InstancedMesh;
 private readonly atlas:T.DataTexture;
 private readonly route=new Float64Array(B.routeGates*5);private routeCount=0;
 private readonly nearest=new Int16Array(B.beacons);private readonly nearestDistance=new Float64Array(B.beacons);
 private readonly shownMarkers=new Int16Array(B.beacons).fill(-1);
 private readonly adPlacements=new Float64Array(B.advertisements*4);private adCount=0;
 private readonly particlePosition=new Float64Array(B.debris*3);private readonly particleVelocity=new Float64Array(B.debris*3);
 private readonly particleAge=new Float64Array(B.debris).fill(Infinity);private readonly particleLife=new Float64Array(B.debris);
 private readonly particleSize=new Float64Array(B.debris);private readonly particleAngle=new Float64Array(B.debris);private readonly particleSpin=new Float64Array(B.debris);
 private readonly previousIds:(string|undefined)[]=Array(B.racers);private readonly previousAlong=new Float64Array(B.racers);
 private readonly currentIds:(string|undefined)[]=Array(B.racers);private readonly currentAlong=new Float64Array(B.racers);
 private readonly audioFrame:SkyCircuitAudioFrame={engineWash:0,enginePan:0,cheer:0};
 private lastClock:number|undefined;private animationClock=0;private emissionClock=0;private cheerCooldown=0;
 private particleCursor=0;private seed=2084;private disposed=false;private paused=false;private reduced=false;
 private lastUpdateMs:number|null=null;

 constructor(scene:T.Object3D,start:SkyCircuitStart,options:SkyCircuitAtmosphereOptions={}){
  if(!skyPointFinite(start)||!Number.isFinite(start.heading))throw new RangeError('Sky Circuit start must be finite');
  this.options=options;this.root.name='Sky Circuit atmosphere';this.root.visible=false;this.root.matrixAutoUpdate=false;
  const shader=(vertexShader:string,fragmentShader:string,extra:Record<string,T.IUniform>={})=>{
   const uniforms={clock:{value:0},animate:{value:1},...extra};this.uniforms.push(uniforms);
   const material=new T.ShaderMaterial({vertexShader,fragmentShader,uniforms,transparent:true,depthWrite:false,side:T.DoubleSide,toneMapped:false});
   this.materials.push(material);return material;
  };
  const mesh=(name:string,geometry:T.BufferGeometry,material:T.Material,count:number,dynamic=false)=>{
   this.geometries.push(geometry);const instance=new T.InstancedMesh(geometry,material,count);instance.name=name;
   instance.castShadow=instance.receiveShadow=false;instance.matrixAutoUpdate=false;instance.frustumCulled=false;
   if(dynamic)instance.instanceMatrix.setUsage(T.DynamicDrawUsage);
   const tint=new Float32Array(count*3);for(let i=0;i<count;i++)tint.set(i%3===0?[.52,1,.96]:i%3===1?[.73,.58,1]:[1,.8,.4],i*3);
   geometry.setAttribute('aTint',new T.InstancedBufferAttribute(tint,3));this.meshes.push(instance);this.root.add(instance);return instance;
  };
  this.crowd=mesh('Holographic grandstand crowd',new T.PlaneGeometry(1,1),shader(CROWD_VERTEX,CROWD_FRAGMENT),B.spectators);
  const seeds=new Float32Array(B.spectators);for(let i=0;i<seeds.length;i++)seeds[i]=i*2.39996;
  this.crowd.geometry.setAttribute('aSeed',new T.InstancedBufferAttribute(seeds,1));
  const platformMaterial=new T.MeshBasicMaterial({color:0x3c8fa0,transparent:true,opacity:.19,depthWrite:false,toneMapped:false});this.materials.push(platformMaterial);
  this.platforms=mesh('Floating grandstand tiers',new T.BoxGeometry(1,1,1),platformMaterial,B.platforms);
  this.wash=mesh('Twin hover engine wash',new T.CylinderGeometry(.05,.6,1,8,1,true),shader(EFFECT_VERTEX,WASH_FRAGMENT),B.engineInstances,true);
  this.rings=mesh('Hover turbine glow',new T.RingGeometry(.42,.56,12),shader(EFFECT_VERTEX,RING_FRAGMENT),B.engineInstances,true);
  this.debris=mesh('Lead pack wake debris',new T.PlaneGeometry(1,1),shader(EFFECT_VERTEX,DEBRIS_FRAGMENT),B.debris,true);
  for(const effect of [this.wash,this.rings,this.debris])effect.geometry.setAttribute('aPower',new T.InstancedBufferAttribute(new Float32Array(effect.count),1).setUsage(T.DynamicDrawUsage));
  this.posts=mesh('Numbered course beacons',new T.BoxGeometry(.22,3.4,.22),shader(VERTEX,POST_FRAGMENT),B.beacons,true);
  const pixels=createSkyCircuitSignPixels();this.atlas=new T.DataTexture(pixels.data,pixels.width,pixels.height,T.RGBAFormat);
  this.atlas.name='Original Sky Circuit sign atlas';this.atlas.minFilter=this.atlas.magFilter=T.NearestFilter;this.atlas.generateMipmaps=false;this.atlas.needsUpdate=true;
  const labelMaterial=shader(LABEL_VERTEX,LABEL_FRAGMENT,{atlas:{value:this.atlas}});
  this.labels=mesh('Unique beacon labels',new T.PlaneGeometry(1,1),labelMaterial,B.beacons,true);
  this.ads=mesh('Digital Static holographic panels',new T.PlaneGeometry(1,1),labelMaterial,B.advertisements,true);
  this.labels.geometry.setAttribute('aRect',new T.InstancedBufferAttribute(new Float32Array(B.beacons*4),4).setUsage(T.DynamicDrawUsage));
  this.ads.geometry.setAttribute('aRect',new T.InstancedBufferAttribute(new Float32Array(B.advertisements*4),4).setUsage(T.DynamicDrawUsage));
  this.setStart(start,options.route);scene.add(this.root);
 }

 /** Reuse every allocation when the user selects or restarts a different route. */
 setStart(start:SkyCircuitStart,route:readonly SkyCircuitStart[]=[]){
  if(this.disposed)return;
  if(!skyPointFinite(start)||!Number.isFinite(start.heading))throw new RangeError('Sky Circuit start must be finite');
  this.clear();Object.assign(this.start,start,{radius:Number.isFinite(start.radius)?skyClamp(start.radius!,3,30):9});
  const s=Math.sin(start.heading),c=Math.cos(start.heading);let seat=0,tier=0;
  const place=(x:number,y:number,z:number,yaw:number,sx:number,sy:number,sz:number)=>{
   this.dummy.position.set(start.x+c*x+s*z,start.y+y,start.z-s*x+c*z);this.dummy.rotation.set(0,yaw,0);this.dummy.scale.set(sx,sy,sz);this.dummy.updateMatrix();
  };
  for(const side of [-1,1])for(let row=0;row<3;row++){
   const lateral=side*(this.start.radius!+7+row*1.4),height=-1.5+row*.7;
   place(lateral,height,0,start.heading,1.5,.18,17.8);this.platforms.setMatrixAt(tier++,this.dummy.matrix);
   for(let col=0;col<16;col++){place(lateral,height+.95,(col-7.5)*1.05,start.heading-side*Math.PI/2,.64,1.65,1);this.crowd.setMatrixAt(seat++,this.dummy.matrix);}
  }
  this.crowd.instanceMatrix.needsUpdate=true;this.platforms.instanceMatrix.needsUpdate=true;
  this.routeCount=0;
  for(let i=0;i<route.length&&this.routeCount<B.routeGates;i++){
   const gate=route[i];if(!skyPointFinite(gate)||!Number.isFinite(gate.heading))continue;
   const at=this.routeCount++*5;this.route[at]=gate.x;this.route[at+1]=gate.y;this.route[at+2]=gate.z;this.route[at+3]=gate.heading;this.route[at+4]=Number.isFinite(gate.radius)?skyClamp(gate.radius!,3,30):9;
  }
  this.adCount=this.routeCount===1?2:B.advertisements;
  for(let i=0;i<this.adCount;i++){
   const gate=this.routeCount?Math.floor(i*this.routeCount/this.adCount)*5:-1;
   const x=gate<0?start.x:this.route[gate],y=gate<0?start.y:this.route[gate+1],z=gate<0?start.z:this.route[gate+2],h=gate<0?start.heading:this.route[gate+3];
   const side=i%2?1:-1,offset=(gate<0?this.start.radius!:this.route[gate+4])+14,along=gate<0?(i-1.5)*15:0;
   const at=i*4;this.adPlacements[at]=x+Math.cos(h)*offset*side+Math.sin(h)*along;this.adPlacements[at+1]=y+2.8;this.adPlacements[at+2]=z-Math.sin(h)*offset*side+Math.cos(h)*along;this.adPlacements[at+3]=h;
  }
 }

 private resetAudio(){this.audioFrame.engineWash=this.audioFrame.enginePan=this.audioFrame.cheer=0;}
 private clearParticles(){this.particleAge.fill(Infinity);this.debris.count=0;this.debris.visible=false;this.emissionClock=0;}
 clear(){
  this.root.visible=false;this.wash.count=this.rings.count=this.posts.count=this.labels.count=this.ads.count=0;this.clearParticles();this.resetAudio();
  this.previousIds.fill(undefined);this.currentIds.fill(undefined);this.shownMarkers.fill(-1);
  this.lastClock=undefined;this.animationClock=0;this.cheerCooldown=0;this.paused=false;
 }
 private random(){this.seed=(Math.imul(this.seed,1664525)+1013904223)>>>0;return this.seed/4294967296;}
 private emit(racer:SkyCircuitRacer){
  const i=this.particleCursor++%B.debris,k=i*3,s=Math.sin(racer.heading),c=Math.cos(racer.heading),side=(this.random()-.5)*2;
  this.particlePosition[k]=racer.x-s*2+c*side;this.particlePosition[k+1]=racer.y-.2;this.particlePosition[k+2]=racer.z-c*2-s*side;
  this.particleVelocity[k]=s*racer.speed*.12+c*side*2.3;this.particleVelocity[k+1]=.6+this.random();this.particleVelocity[k+2]=c*racer.speed*.12-s*side*2.3;
  this.particleAge[i]=0;this.particleLife[i]=.9+this.random()*.45;this.particleSize[i]=.06+this.random()*.10;this.particleAngle[i]=this.random()*Math.PI;this.particleSpin[i]=(this.random()-.5)*4;
 }
 private updateDebris(dt:number,camera:SkyCircuitPoint){
  let count=0;const power=this.debris.geometry.getAttribute('aPower') as T.InstancedBufferAttribute;
  for(let i=0;i<B.debris;i++){
   if(this.particleAge[i]>=this.particleLife[i])continue;
   this.particleAge[i]+=dt;if(this.particleAge[i]>=this.particleLife[i])continue;
   const k=i*3;this.particleVelocity[k+1]-=1.8*dt;
   this.particlePosition[k]+=this.particleVelocity[k]*dt;this.particlePosition[k+1]+=this.particleVelocity[k+1]*dt;this.particlePosition[k+2]+=this.particleVelocity[k+2]*dt;
   if((this.particlePosition[k]-camera.x)**2+(this.particlePosition[k+1]-camera.y)**2+(this.particlePosition[k+2]-camera.z)**2>B.debrisDistance**2){this.particleAge[i]=Infinity;continue;}
   this.particleAngle[i]+=this.particleSpin[i]*dt;
   this.dummy.position.fromArray(this.particlePosition,k);this.dummy.rotation.set(.35,this.particleAngle[i],this.particleAngle[i]*.7);this.dummy.scale.setScalar(this.particleSize[i]);this.dummy.updateMatrix();
   this.debris.setMatrixAt(count,this.dummy.matrix);power.setX(count,(1-this.particleAge[i]/this.particleLife[i])**2);count++;
  }
  this.debris.count=count;this.debris.visible=count>0;if(count){this.debris.instanceMatrix.needsUpdate=true;power.needsUpdate=true;}
 }
 private updateRoute(camera:SkyCircuitPoint){
  this.nearest.fill(-1);this.nearestDistance.fill(Infinity);let count=0;
  for(let i=0;i<this.routeCount;i++){
   const at=i*5,d=(this.route[at]-camera.x)**2+(this.route[at+1]-camera.y)**2+(this.route[at+2]-camera.z)**2;
   if(d>B.beaconDistance**2)continue;let slot=Math.min(count,B.beacons-1);if(d>=this.nearestDistance[slot])continue;
   while(slot>0&&d<this.nearestDistance[slot-1]){if(slot<B.beacons){this.nearest[slot]=this.nearest[slot-1];this.nearestDistance[slot]=this.nearestDistance[slot-1];}slot--;}
   this.nearest[slot]=i;this.nearestDistance[slot]=d;count=Math.min(B.beacons,count+1);
  }
  let changed=this.posts.count!==count;const rect=this.labels.geometry.getAttribute('aRect') as T.InstancedBufferAttribute;
  for(let i=0;i<count;i++){
   const gate=this.nearest[i];if(this.shownMarkers[i]===gate)continue;changed=true;this.shownMarkers[i]=gate;
   const at=gate*5,h=this.route[at+3],offset=this.route[at+4]+3.5;
   this.dummy.position.set(this.route[at]+Math.cos(h)*offset,this.route[at+1]+3,this.route[at+2]-Math.sin(h)*offset);this.dummy.rotation.set(0,h,0);this.dummy.scale.set(1,1,1);this.dummy.updateMatrix();this.posts.setMatrixAt(i,this.dummy.matrix);
   this.dummy.position.y+=2.05;this.dummy.scale.set(2.3,1.15,1);this.dummy.updateMatrix();this.labels.setMatrixAt(i,this.dummy.matrix);skyCircuitSignRect(gate,rect.array as Float32Array,i*4);
  }
  this.posts.count=this.labels.count=count;this.posts.visible=this.labels.visible=count>0;
  if(changed){this.posts.instanceMatrix.needsUpdate=true;this.labels.instanceMatrix.needsUpdate=true;rect.needsUpdate=true;}
  let adCount=0;const adRect=this.ads.geometry.getAttribute('aRect') as T.InstancedBufferAttribute;
  for(let i=0;i<this.adCount;i++){
   const at=i*4,x=this.adPlacements[at],y=this.adPlacements[at+1],z=this.adPlacements[at+2];
   if((x-camera.x)**2+(y-camera.y)**2+(z-camera.z)**2>B.advertisementDistance**2)continue;
   this.dummy.position.set(x,y,z);this.dummy.rotation.set(0,this.adPlacements[at+3],0);this.dummy.scale.set(12,2,1);this.dummy.updateMatrix();this.ads.setMatrixAt(adCount,this.dummy.matrix);skyCircuitSignRect(128+i%3,adRect.array as Float32Array,adCount*4);adCount++;
  }
  this.ads.count=adCount;this.ads.visible=adCount>0;if(adCount){this.ads.instanceMatrix.needsUpdate=true;adRect.needsUpdate=true;}
 }
 private finish(started:number|null){if(started!==null)this.lastUpdateMs=performance.now()-started;return this.audioFrame;}

 /** Returns the same small audio control object; it never creates or resumes audio. */
 update(frame:SkyCircuitAtmosphereFrame):SkyCircuitAudioFrame{
  const started=this.options.measureUpdates?performance.now():null;this.resetAudio();
  if(this.disposed)return this.finish(started);
  if(!frame.active||!Number.isFinite(frame.clock)||!skyPointFinite(frame.camera)){this.clear();return this.finish(started);}
  const dt=this.lastClock===undefined?0:skyClamp(frame.clock-this.lastClock,0,.05);this.lastClock=frame.clock;
  this.root.visible=true;this.paused=frame.paused;this.reduced=frame.reducedMotion;
  this.crowd.visible=this.platforms.visible=distance2(frame.camera,this.start)<=B.crowdDistance**2;
  for(const uniform of this.uniforms)uniform.animate.value=frame.reducedMotion?0:1;
  this.updateRoute(frame.camera);
  if(frame.reducedMotion)this.clearParticles();
  if(frame.paused){this.previousIds.fill(undefined);return this.finish(started);}
  this.animationClock+=dt;this.cheerCooldown=Math.max(0,this.cheerCooldown-dt);
  for(const uniform of this.uniforms)uniform.clock.value=this.animationClock;
  const audioAllowed=frame.audio.enabled&&frame.audio.unlocked&&Number.isFinite(frame.audio.volume)&&frame.audio.volume>0;
  const volume=audioAllowed?skyClamp(frame.audio.volume,0,1):0;
  this.emissionClock+=dt;const emit=this.emissionClock>=.14&&!frame.reducedMotion;if(emit)this.emissionClock%=.14;
  const washPower=this.wash.geometry.getAttribute('aPower') as T.InstancedBufferAttribute,ringPower=this.rings.geometry.getAttribute('aPower') as T.InstancedBufferAttribute;
  this.currentIds.fill(undefined);let engines=0,participants=0,weightedPan=0,weight=0,leadEmissions=0;
  const sin=Math.sin(this.start.heading),cos=Math.cos(this.start.heading);
  for(let n=0;n<Math.min(frame.racers.length,B.racers);n++){
   const racer=frame.racers[n];if(!racer.id||!skyPointFinite(racer)||!Number.isFinite(racer.heading)||!Number.isFinite(racer.speed)||!Number.isInteger(racer.place)||racer.place<1)continue;
   if(this.currentIds.includes(racer.id))continue;
   const slot=participants++,along=(racer.x-this.start.x)*sin+(racer.z-this.start.z)*cos;
   this.currentIds[slot]=racer.id;this.currentAlong[slot]=along;
   let old=-1;for(let j=0;j<B.racers;j++)if(this.previousIds[j]===racer.id){old=j;break;}
   const across=(racer.x-this.start.x)*cos-(racer.z-this.start.z)*sin;
   if(dt>0&&volume&&this.crowd.visible&&this.cheerCooldown===0&&racer.place<=B.leadPack&&racer.speed>4&&old>=0&&this.previousAlong[old]<0&&along>=0&&Math.abs(across)<this.start.radius!+2&&Math.abs(racer.y-this.start.y)<8){
    this.audioFrame.cheer=volume*.55*(1-Math.sqrt(distance2(frame.camera,this.start))/B.crowdDistance);this.cheerCooldown=4;
    if(this.audioFrame.cheer>0)try{this.options.onCheer?.(this.audioFrame.cheer);}catch{/* Optional audio cannot interrupt the race. */}
   }
   const d2=distance2(racer,frame.camera),speed=Math.abs(racer.speed);
   if(emit&&dt>0&&racer.place<=B.leadPack&&racer.speed>5&&d2<B.debrisDistance**2&&leadEmissions<B.leadPack){this.emit(racer);leadEmissions++;}
   if(d2>B.engineDistance**2||speed<.3)continue;
   const power=skyClamp(speed/24,.08,1),s=Math.sin(racer.heading),c=Math.cos(racer.heading),length=frame.reducedMotion?2.4:2.1+power*2.7;
   this.forward.set(s,0,c);
   for(let side=-1;side<=1;side+=2){
    this.dummy.position.set(racer.x-s*(1.5+length*.5)+c*side*.48,racer.y-.05,racer.z-c*(1.5+length*.5)-s*side*.48);this.dummy.quaternion.setFromUnitVectors(this.axisY,this.forward);this.dummy.scale.set(1,length,1);this.dummy.updateMatrix();this.wash.setMatrixAt(engines,this.dummy.matrix);washPower.setX(engines,power);
    this.dummy.position.set(racer.x-s*1.6+c*side*.48,racer.y-.05,racer.z-c*1.6-s*side*.48);this.dummy.quaternion.setFromUnitVectors(this.axisZ,this.forward);this.dummy.scale.setScalar(.8);this.dummy.updateMatrix();this.rings.setMatrixAt(engines,this.dummy.matrix);ringPower.setX(engines,power);engines++;
   }
   if(volume){const near=1-Math.sqrt(d2)/B.engineDistance,w=near*near*power;weight+=w;const h=Number.isFinite(frame.camera.heading)?frame.camera.heading!:0;weightedPan+=skyClamp(((racer.x-frame.camera.x)*Math.cos(h)-(racer.z-frame.camera.z)*Math.sin(h))/25,-1,1)*w;}
  }
  for(let i=0;i<B.racers;i++){this.previousIds[i]=this.currentIds[i];this.previousAlong[i]=this.currentAlong[i];}
  this.wash.count=this.rings.count=engines;this.wash.visible=this.rings.visible=engines>0;
  if(engines){this.wash.instanceMatrix.needsUpdate=true;this.rings.instanceMatrix.needsUpdate=true;washPower.needsUpdate=true;ringPower.needsUpdate=true;}
  if(!frame.reducedMotion)this.updateDebris(dt,frame.camera);
  this.audioFrame.engineWash=skyClamp(weight*.28,0,1)*volume;this.audioFrame.enginePan=weight?weightedPan/weight:0;
  return this.finish(started);
 }

 get snapshot(){
  let visibleMeshes=0,triangles=0;for(const mesh of this.meshes)if(this.root.visible&&mesh.visible&&mesh.count){visibleMeshes++;triangles+=(mesh.geometry.index?.count??mesh.geometry.getAttribute('position').count)/3*mesh.count;}
  return {active:this.root.visible,paused:this.paused,reducedMotion:this.reduced,disposed:this.disposed,routeGates:this.routeCount,
   spectators:this.root.visible&&this.crowd.visible?B.spectators:0,engines:this.root.visible&&this.wash.visible?this.wash.count:0,debris:this.root.visible?this.debris.count:0,beacons:this.root.visible?this.posts.count:0,advertisements:this.root.visible?this.ads.count:0,
   visibleMeshes,visibleTriangles:triangles,geometries:this.disposed?0:this.geometries.length,materials:this.disposed?0:this.materials.length,textures:this.disposed?0:1,textureBytes:this.disposed?0:B.textureBytes,shadowCasters:0,lastUpdateCpuMs:this.lastUpdateMs,budget:B};
 }
 dispose(){
  if(this.disposed)return;this.clear();this.disposed=true;this.root.removeFromParent();
  for(const mesh of this.meshes)mesh.dispose();
  for(const geometry of this.geometries)geometry.dispose();for(const material of this.materials)material.dispose();this.atlas.dispose();
  this.root.clear();
 }
}
