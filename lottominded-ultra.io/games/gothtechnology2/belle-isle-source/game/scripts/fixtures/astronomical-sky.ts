/** Controlled component evidence. The default view is the actual island sky;
 * deterministic point mode isolates occlusion and resource invariants. No game gates change. */
import * as T from 'three';
import {createIslandSky} from '../../src/belle/islandSky.ts';
import {CatalogStarField,starProbeTexelSolidAngle,STAR_PROBE_ZERO_MAG_ENERGY,type CatalogStarSkyUniforms} from '../../src/belle/catalogStarField.ts';
import {SkyReflections} from '../../src/belle/skyReflections.ts';
import {connectSkySettings} from '../../src/belle/skySettings.ts';
import {createSkyEnvironment} from '../../src/belle/skyEnvironment.ts';
import {detroitCivilToUtc} from '../../src/belle/starCalendar.ts';
import {STAR_EPOCH_MS} from '../../src/belle/starAstronomy.ts';
import {REAL_LOCATION_ORIGIN,REAL_LOCATION_METRES_PER_DEGREE} from '../../src/belle/realLocation.ts';
import type {CloudType} from '../../src/belle/skyModel.ts';
import catalog from '../../src/belle/data/nakedEyeStars.json' with {type:'json'};
import reference from '../../src/belle/fixtures/astronomy/usno-star-reference-cases.json' with {type:'json'};

type View={mode:'island'|'points';azimuth:number;altitude:number;fov:number;date:string;hour:number;clouds:CloudType;seconds:number;reduced:boolean;stars:boolean;cloudMask:number;night:number};
const view:View={mode:'island',azimuth:165,altitude:45,fov:62,date:'2026-12-12',hour:0,clouds:'clear',seconds:0,reduced:matchMedia('(prefers-reduced-motion:reduce)').matches,stars:true,cloudMask:0,night:1};
const observer={latitude:42.34,longitude:-82.985};
localStorage.setItem('belle-isle-sky-v1',JSON.stringify({date:view.date,hour:view.hour,cycle:false,dayMinutes:20,clouds:view.clouds}));
localStorage.setItem('belle-sky-renderer','layered');localStorage.setItem('belle-isle-art-style-v1','authentic');
const canvas=document.querySelector<HTMLCanvasElement>('#sky')!,status=document.querySelector<HTMLElement>('#status')!;
const gl=canvas.getContext('webgl2',{alpha:false,antialias:false,preserveDrawingBuffer:true});
if(!gl)throw new Error('WebGL2 unavailable for the sky component');
const uploads={created:0,deleted:0,data:0,subData:0};
for(const [method,key] of [['createBuffer','created'],['deleteBuffer','deleted'],['bufferData','data'],['bufferSubData','subData']] as const){
 const original=(gl[method] as Function).bind(gl);
 (gl as unknown as Record<string,Function>)[method]=(...args:unknown[])=>{uploads[key]++;return original(...args);};
}
canvas.addEventListener('webglcontextlost',event=>event.preventDefault());
const renderer=new T.WebGLRenderer({canvas,context:gl,antialias:false,preserveDrawingBuffer:true});
renderer.setPixelRatio(devicePixelRatio);renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.ACESFilmicToneMapping;
const debug=gl.getExtension('WEBGL_debug_renderer_info');
const gpu=String(gl.getParameter(debug?debug.UNMASKED_RENDERER_WEBGL:gl.RENDERER));
const scene=new T.Scene(),isolated=new T.Scene();isolated.background=new T.Color(0);
const camera=new T.PerspectiveCamera(view.fov,1,.1,20000);
camera.position.set((observer.longitude-REAL_LOCATION_ORIGIN[0])*REAL_LOCATION_METRES_PER_DEGREE*Math.cos(REAL_LOCATION_ORIGIN[1]*Math.PI/180),4,-(observer.latitude-REAL_LOCATION_ORIGIN[1])*REAL_LOCATION_METRES_PER_DEGREE);
const origin=camera.position.clone(),look=new T.Vector3(),direction=new T.Vector3();
const sky=await createIslandSky(scene,renderer,message=>{status.textContent=message;});
sky.preview(false);sky.setQuality('high');
const islandPoints=scene.getObjectByName('Astronomical catalog stars') as T.Points<T.BufferGeometry,T.ShaderMaterial>;
if(!islandPoints?.isPoints)throw new Error('Actual island sky did not install catalog stars');
const refreshControls=connectSkySettings(sky);
const blank=new T.DataTexture(new Uint8Array([0,0,0,0]),1,1);blank.needsUpdate=true;
const maskPixels=new Uint8Array([0,0,0,0]),mask=new T.DataTexture(maskPixels,1,1);mask.needsUpdate=true;
const shared:CatalogStarSkyUniforms={cloudNoise:{value:blank},cloudTime:{value:0},coverage:{value:0},density:{value:0},stretch:{value:1},cloudScale:{value:1},overcast:{value:0},volumeRadiance:{value:mask},volumeReady:{value:1},night:{value:1},moonDirection:{value:new T.Vector3(0,-1,0)},islandPhoto:{value:0}};
const controlled=new CatalogStarField(isolated,renderer,shared,catalog.stars);
const box=new T.Mesh(new T.BoxGeometry(3,3,3),new T.MeshBasicMaterial({color:0x142536}));box.visible=false;isolated.add(box);
let moonStar:string|null=null,occludedStar:string|null=null;
const indices=new Map(catalog.stars.map((row,index)=>[row[0],index]));
const points=()=>view.mode==='island'?islandPoints:controlled.points;
const renderedInstant=()=>STAR_EPOCH_MS+points().material.uniforms.elapsedYears.value*(365.25*86400000);
const starWorld=(name:string)=>{
 const metadata=catalog.metadata.referenceStars[name as keyof typeof catalog.metadata.referenceStars];
 if(!metadata)throw new Error('Unknown reference star '+name);
 const at=indices.get(metadata.hygId)!,p=points(),position=p.geometry.getAttribute('position'),motion=p.geometry.getAttribute('properMotion');
 const years=p.material.uniforms.elapsedYears.value as number;
 return new T.Vector3(position.getX(at)+motion.getX(at)*years,position.getY(at)+motion.getY(at)*years,position.getZ(at)+motion.getZ(at)*years).normalize().applyMatrix3(p.material.uniforms.equatorialToWorld.value).normalize();
};
function aim(){
 const az=view.azimuth*Math.PI/180,alt=view.altitude*Math.PI/180;
 direction.set(Math.sin(az)*Math.cos(alt),Math.sin(alt),-Math.cos(az)*Math.cos(alt));
 camera.fov=view.fov;camera.updateProjectionMatrix();camera.lookAt(look.copy(camera.position).add(direction));camera.updateMatrixWorld();
}
function resize(){
 const parent=canvas.parentElement!;renderer.setSize(Math.max(1,parent.clientWidth),Math.max(1,parent.clientHeight),false);
 camera.aspect=canvas.width/canvas.height;aim();
}
function draw(stars=view.stars){
 if(view.mode==='island'){
  sky.tick(0,false,view.reduced);sky.update(camera,camera.position.x,camera.position.z);
 }else{
  shared.night.value=view.night;controlled.update(detroitCivilToUtc(view.date,view.hour),observer.latitude,observer.longitude,view.seconds,view.reduced);
  if(moonStar)shared.moonDirection.value.copy(starWorld(moonStar));else shared.moonDirection.value.set(0,-1,0);
 }
 if(occludedStar){const s=starWorld(occludedStar);box.position.copy(camera.position).addScaledVector(s,30);box.visible=true;(view.mode==='island'?scene:isolated).add(box);}else box.visible=false;
 const p=points();p.material.uniforms.starEnabled.value=stars?1:0;p.material.uniformsNeedUpdate=true;
 renderer.setRenderTarget(null);renderer.render(view.mode==='island'?scene:isolated,camera);
}
function projected(){
 const result:Record<string,{azimuthDeg:number;altitudeDeg:number;x:number;y:number;inView:boolean;deltaFromUsnoDeg:number|null}>={};
 const testCase=reference.cases.find(c=>Math.abs(Date.parse(c.isoInstant)-renderedInstant())<1);
 for(const name of Object.keys(catalog.metadata.referenceStars)){
  const d=starWorld(name),clip=new T.Vector4(d.x,d.y,d.z,0).applyMatrix4(camera.matrixWorldInverse).applyMatrix4(camera.projectionMatrix);
  const x=(clip.x/clip.w*.5+.5)*canvas.width,y=(.5-clip.y/clip.w*.5)*canvas.height;
  const known=testCase?.stars.find(s=>s.name===name);let error:number|null=null;
  if(known){const a=known.azimuthDegrees*Math.PI/180,h=known.altitudeDegrees*Math.PI/180,referenceDirection=new T.Vector3(Math.sin(a)*Math.cos(h),Math.sin(h),-Math.cos(a)*Math.cos(h));error=d.angleTo(referenceDirection)*180/Math.PI;}
  result[name]={azimuthDeg:((Math.atan2(d.x,-d.z)*180/Math.PI)%360+360)%360,altitudeDeg:Math.asin(d.y)*180/Math.PI,x,y,inView:clip.w>0&&d.y>0&&x>=0&&x<canvas.width&&y>=0&&y<canvas.height,deltaFromUsnoDeg:error};
 }
 return result;
}
function snapshot(){
 const p=points(),attributes=Object.fromEntries(Object.entries(p.geometry.attributes).map(([name,a])=>[name,{count:a.count,bytes:a.array.byteLength,version:(a as T.BufferAttribute).version}]));
 return{scope:'Actual sky component and isolated catalog shader checks; not full-island gameplay or native performance.',view:{...view},observer,utcMs:renderedInstant(),gpu,
  width:canvas.width,height:canvas.height,dpr:renderer.getPixelRatio(),drawCalls:renderer.info.render.calls,renderedPoints:renderer.info.render.points,
  programCount:renderer.info.programs?.length??0,programIds:renderer.info.programs?.map(p=>p.id)??[],memory:{...renderer.info.memory},uploads:{...uploads},
  geometry:p.geometry.uuid,material:p.material.uuid,materialVersion:p.material.version,attributes,twinkle:p.material.uniforms.twinkleEnabled.value,maxPointSize:p.material.uniforms.maxStarPointSize.value,
  projection:projected(),soloDate:sky.settings.date,soloUtcMs:sky.settings.utcMs,renderDate:sky.renderDate,inputDate:(document.querySelector('#sky-date') as HTMLInputElement).value};
}
function readPixels(){const pixels=new Uint8Array(canvas.width*canvas.height*4);gl!.readPixels(0,0,canvas.width,canvas.height,gl!.RGBA,gl!.UNSIGNED_BYTE,pixels);return pixels;}
function checksum(pixels:Uint8Array){let hash=2166136261;for(let i=0;i<pixels.length;i++){hash^=pixels[i];hash=Math.imul(hash,16777619);}return(hash>>>0).toString(16).padStart(8,'0');}
function measureStars(){
 draw(true);const on=readPixels(),projection=projected();draw(false);const off=readPixels();draw(view.stars);
 let changedPixels=0,energy=0,maxDelta=0;
 for(let i=0;i<on.length;i+=4){const delta=Math.max(0,on[i]-off[i])+Math.max(0,on[i+1]-off[i+1])+Math.max(0,on[i+2]-off[i+2]);if(delta>0)changedPixels++;energy+=delta;maxDelta=Math.max(maxDelta,delta);}
 const samples=Object.fromEntries(Object.entries(projection).map(([name,p])=>{
  let peak=0,total=0;const radius=Math.ceil(MAX_SAMPLE_RADIUS*renderer.getPixelRatio());
  if(p.inView)for(let y=Math.max(0,Math.floor(p.y)-radius);y<=Math.min(canvas.height-1,Math.ceil(p.y)+radius);y++)for(let x=Math.max(0,Math.floor(p.x)-radius);x<=Math.min(canvas.width-1,Math.ceil(p.x)+radius);x++){
   const i=((canvas.height-1-y)*canvas.width+x)*4,delta=Math.max(0,on[i]-off[i])+Math.max(0,on[i+1]-off[i+1])+Math.max(0,on[i+2]-off[i+2]);peak=Math.max(peak,delta);total+=delta;
  }
  return[name,{...p,peak,total}];
 }));
 return{changedPixels,energy,maxDelta,onHash:checksum(on),offHash:checksum(off),samples};
}
const MAX_SAMPLE_RADIUS=5;
function setView(next:Partial<View>){
 Object.assign(view,next);if(next.mode){camera.position.copy(origin);moonStar=occludedStar=null;}
 if(next.cloudMask!==undefined){maskPixels[3]=Math.round(Math.max(0,Math.min(1,view.cloudMask))*255);mask.needsUpdate=true;}
 if(view.mode==='island')sky.configure({date:view.date,hour:view.hour,clouds:view.clouds,cycle:false});
 aim();refreshControls();draw();status.textContent=`${view.date} · ${view.hour.toFixed(2)} Detroit · ${view.azimuth}° azimuth · ${view.mode==='island'?'actual sky':'isolated shader'}`;return snapshot();
}
async function restoreContext(){
 if(!gl!.getExtension('WEBGL_lose_context'))throw new Error('Context-loss extension is unavailable');
 return new Promise<ReturnType<typeof snapshot>>((resolve,reject)=>{
  const timer=setTimeout(()=>reject(new Error('Sky context restoration timed out')),10000);
  canvas.addEventListener('webglcontextrestored',()=>{clearTimeout(timer);requestAnimationFrame(()=>{resize();draw();resolve(snapshot());});},{once:true});
  canvas.addEventListener('webglcontextlost',()=>setTimeout(()=>renderer.forceContextRestore(),80),{once:true});
  renderer.forceContextLoss();
 });
}
/** Read the actual PMREM LOD0 radiance through a float copy target. The extra
 * copy/readback belongs only to this QA fixture, never the gameplay renderer. */
function probeEnergyCheck(){
 const oldRatio=renderer.getPixelRatio();
 setView({mode:'points',date:'2026-12-12',hour:0,night:1,cloudMask:0,reduced:true,seconds:0});
 renderer.setPixelRatio(2);resize();draw();const mainRatioBefore=controlled.uniforms.starPixelRatio.value;
 const black=new T.ShaderMaterial({side:T.BackSide,depthWrite:false,vertexShader:'void main(){vec4 p=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_Position=p.xyww;}',fragmentShader:'void main(){gl_FragColor=vec4(0.,0.,0.,1.);}'});
 const measure=(size:32|64,enabled:boolean)=>{
  controlled.uniforms.starEnabled.value=enabled?1:0;
  const receiver=new T.Scene(),owner=new SkyReflections(receiver,renderer,black,controlled.points);
  const probe=(owner as unknown as {probeStars:T.Points<T.BufferGeometry,T.ShaderMaterial>}).probeStars,faceViewports:number[][]=[];
  const beforeProbe=probe.onBeforeRender;probe.onBeforeRender=(...args)=>{beforeProbe.apply(probe,args);if(faceViewports.length<6)faceViewports.push(probe.material.uniforms.starProbeViewport.value.toArray());};
  let copyTarget:T.WebGLRenderTarget|undefined,copyGeometry:T.PlaneGeometry|undefined,copyMaterial:T.ShaderMaterial|undefined;
  try{
   owner.prepare(0,0,0,size===32?'smooth':'high');
   const target=(owner as unknown as {target:T.WebGLRenderTarget|undefined}).target;
   if(!target||owner.stats.disabled)throw new Error('Actual sky reflection capture failed');
   copyTarget=new T.WebGLRenderTarget(3*size,2*size,{type:T.FloatType,format:T.RGBAFormat,depthBuffer:false});
   copyGeometry=new T.PlaneGeometry(2,2);copyMaterial=new T.ShaderMaterial({uniforms:{source:{value:target.texture},scale:{value:new T.Vector2(3*size/target.width,2*size/target.height)}},depthTest:false,depthWrite:false,toneMapped:false,
    vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}',fragmentShader:'uniform sampler2D source;uniform vec2 scale;varying vec2 vUv;void main(){gl_FragColor=texture2D(source,vUv*scale);}'});
   const copyScene=new T.Scene();copyScene.add(new T.Mesh(copyGeometry,copyMaterial));
   renderer.setRenderTarget(copyTarget);renderer.render(copyScene,new T.Camera());
   const pixels=new Float32Array(3*size*2*size*4);renderer.readRenderTargetPixels(copyTarget,0,0,3*size,2*size,pixels);
   const error=gl!.getError();if(error!==gl!.NO_ERROR)throw new Error('PMREM float readback WebGL error '+error);
   let energy=0,peak=0,nonzero=0;
   for(let face=0;face<6;face++)for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const i=(((face>2?size:0)+y)*3*size+(face%3)*size+x)*4;
    const luminance=.2126*pixels[i]+.7152*pixels[i+1]+.0722*pixels[i+2];
    if(!Number.isFinite(luminance)||luminance<0)throw new Error('Invalid PMREM radiance sample '+JSON.stringify({size,enabled,face,x,y,index:i,rgba:Array.from(pixels.slice(i,i+4)).map(value=>Number.isFinite(value)?value:String(value)),luminance:Number.isFinite(luminance)?luminance:String(luminance),targetWidth:target.width,targetHeight:target.height,sourceType:target.texture.type,sourceColorSpace:target.texture.colorSpace,faceViewports,probeViewport:probe.material.uniforms.starProbeViewport.value.toArray(),probeEnergy:probe.material.uniforms.starProbeEnergy.value}));
    energy+=luminance*starProbeTexelSolidAngle(size,x,y);peak=Math.max(peak,luminance);if(luminance>0)nonzero++;
   }
   return{size,enabled,energy,peak,nonzero,sourcePixelRatio:controlled.uniforms.starPixelRatio.value,probeCaptures:owner.stats.captures};
  }finally{renderer.setRenderTarget(null);copyTarget?.dispose();copyGeometry?.dispose();copyMaterial?.dispose();owner.dispose();}
 };
 try{
  const dark=measure(32,false),small=measure(32,true),large=measure(64,true);
  return{dark,small,large,relativeDifference:Math.abs(small.energy-large.energy)/Math.max(small.energy,large.energy),mainRatioBefore,mainRatioAfter:controlled.uniforms.starPixelRatio.value,zeroMagnitudeAngularEnergy:STAR_PROBE_ZERO_MAG_ENERGY,
   method:'Actual SkyReflections.prepare -> PMREM LOD0 -> RGBA32F readback; luminance integrated against each cubemap texel solid angle. Black-sky disabled-stars capture is the negative control.'};
 }finally{black.dispose();controlled.uniforms.starEnabled.value=1;renderer.setPixelRatio(oldRatio);resize();draw();}
}
const api={
 setView,read:snapshot,render:()=>{draw();return snapshot();},measureStars,
 hash:()=>{draw();return checksum(readPixels());},
 occlude:(name:string|null)=>{occludedStar=name;draw();return snapshot();},moonAt:(name:string|null)=>{moonStar=name;draw();return snapshot();},
 translate:(x:number,y:number,z:number)=>{camera.position.add(new T.Vector3(x,y,z));aim();draw();return snapshot();},restoreContext,probeEnergyCheck,
 joinHost:(date:string,hour=0)=>{sky.synchronizeEnvironment(createSkyEnvironment(2084,{date,hour,cycle:false,dayMinutes:20,clouds:'clear'}));refreshControls();draw();return snapshot();},
 joinLegacyHost:(hour:number)=>{sky.synchronizeEnvironment(createSkyEnvironment(2084,{hour,cycle:false,dayMinutes:20,clouds:'clear'}));refreshControls();draw();return snapshot();},
 leaveHost:()=>{sky.synchronizeEnvironment(null);refreshControls();draw();return snapshot();},
 pausedTicks:(count=500)=>{for(let i=0;i<Math.min(1000,count);i++)sky.tick(0,false,true);refreshControls();draw();return snapshot();},
 stop:()=>{sky.dispose();controlled.dispose();box.geometry.dispose();box.material.dispose();blank.dispose();mask.dispose();renderer.dispose();}
};
Object.defineProperty(window,'astronomicalSkyFixture',{value:api});
document.querySelector('#south')!.addEventListener('click',()=>setView({mode:'island',azimuth:165,altitude:45,fov:62}));
document.querySelector('#north')!.addEventListener('click',()=>setView({mode:'island',azimuth:0,altitude:38,fov:80}));
document.querySelector('#settings')!.addEventListener('input',()=>{draw();});document.querySelector('#settings')!.addEventListener('change',()=>{view.date=sky.settings.date!;view.hour=sky.settings.hour;draw();});
new ResizeObserver(()=>{resize();draw();}).observe(canvas.parentElement!);
resize();setView({});document.body.dataset.componentReady='true';
