import {defaultGyroSettings,GyroIntegrator,readGyroSettings,type GyroSettings,type GyroDelta} from './precisionCamera.ts';
const storageKey='belle-gyro-v1';
type PermissionConstructor=typeof DeviceMotionEvent&{requestPermission?:()=>Promise<string>};
export function createGyroControls(blocked:()=>boolean,apply:(delta:Readonly<GyroDelta>)=>void){
 const get=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T;
 const toggle=get<HTMLButtonElement>('gyro-toggle'),status=get<HTMLElement>('gyro-status');
 const x=get<HTMLInputElement>('gyro-x'),y=get<HTMLInputElement>('gyro-y'),level=get<HTMLSelectElement>('gyro-level'),ix=get<HTMLInputElement>('gyro-invert-x'),iy=get<HTMLInputElement>('gyro-invert-y');
 const integrator=new GyroIntegrator();
 let settings:GyroSettings={...defaultGyroSettings},enabled=false,disposed=false,observed=false,pending=false;
 try{settings=readGyroSettings(JSON.parse(localStorage.getItem(storageKey)||'null'));}catch{/* Optional storage. */}
 const draw=()=>{x.value=String(settings.x);y.value=String(settings.y);level.value=settings.stabilization;ix.checked=settings.invertX;iy.checked=settings.invertY;get('gyro-x-value').textContent=x.value+'%';get('gyro-y-value').textContent=y.value+'%';};
 const save=()=>{try{localStorage.setItem(storageKey,JSON.stringify(settings));}catch{/* Optional storage. */}};
 const change=()=>{settings=readGyroSettings({x:Number(x.value),y:Number(y.value),stabilization:level.value,invertX:ix.checked,invertY:iy.checked});integrator.reset();draw();save();};
 x.oninput=y.oninput=change;level.onchange=ix.onchange=iy.onchange=change;
 const angle=()=>window.screen.orientation?.angle??(window as Window&{orientation?:number}).orientation??0;
 const onMotion=(e:DeviceMotionEvent)=>{
  const r=e.rotationRate;
  if(!enabled||blocked()||document.hidden){integrator.reset();return;}
  if(!r||typeof r.beta!=='number'||typeof r.gamma!=='number'){integrator.reset();return;}
  if(!observed){observed=true;status.textContent='Gyroscope active · tilt to look, drag to adjust.';}
  const delta=integrator.sample({beta:r.beta,gamma:r.gamma,timestamp:e.timeStamp,screenAngle:angle()},settings);
  if(delta.yaw!==0||delta.pitch!==0)apply(delta);
 };
 const reset=()=>integrator.reset();
 // Aquatic controls share these preferences while this controller stays mounted.
 // Reload at mode exit; sensor samples and ordinary resets never read storage.
 const refreshSettings=()=>{
  if(disposed)return;
  try{settings=readGyroSettings(JSON.parse(localStorage.getItem(storageKey)||'null'));}catch{/* Keep valid session settings if optional storage is unavailable. */}
  reset();draw();
 };
 const disable=()=>{enabled=false;observed=false;window.removeEventListener('devicemotion',onMotion);reset();toggle.textContent='Enable gyroscope';toggle.setAttribute('aria-pressed','false');status.textContent='Gyroscope off. Touch and keyboard still work.';};
 toggle.onclick=async()=>{
  if(pending||disposed)return;
  if(enabled){disable();return;}
  if(!window.isSecureContext||typeof window.DeviceMotionEvent==='undefined'){status.textContent='Motion sensors are unavailable in this browser or context. Touch and keyboard remain available.';return;}
  pending=true;toggle.disabled=true;
  try{
   const permission=(window.DeviceMotionEvent as PermissionConstructor).requestPermission;
   if(permission&&await permission.call(window.DeviceMotionEvent)!=='granted'){status.textContent='Motion permission denied. Touch and keyboard remain available.';return;}
   if(disposed)return;
   enabled=true;observed=false;reset();window.addEventListener('devicemotion',onMotion,{passive:true});
   toggle.textContent='Disable gyroscope';toggle.setAttribute('aria-pressed','true');status.textContent='Enabled · close Settings and move the device to detect a sensor.';
  }catch{status.textContent='Motion permission unavailable. Touch and keyboard remain available.';}
  finally{pending=false;toggle.disabled=false;}
 };
 get<HTMLButtonElement>('gyro-reset').onclick=()=>{settings={...defaultGyroSettings};reset();draw();save();};
 draw();
 window.addEventListener('orientationchange',reset);window.addEventListener('blur',reset);document.addEventListener('visibilitychange',reset);
 return {reset,refreshSettings,dispose(){disposed=true;disable();window.removeEventListener('orientationchange',reset);window.removeEventListener('blur',reset);document.removeEventListener('visibilitychange',reset);}};
}
