import {GyroIntegrator,readGyroSettings} from './precisionCamera.ts';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,Number.isFinite(v)?v:0));
// Explicit per-session sensor permission. Reuse #401's tuning storage and
// calibration, with raw sensor rates only for opted-in acrobatic piloting.
export function installAquaticGyro(panel,blocked,acro){
 const wrapper=document.createElement('fieldset');wrapper.style.cssText='margin:8px 0;border:1px solid #63969f;border-radius:8px;padding:8px';
 wrapper.innerHTML='<legend>Precision gyroscope</legend><label>Motion use <select name="gyro-use"><option value="camera">Camera look</option><option value="pilot">Acrobatic pilot</option></select></label><label>X sensitivity <input name="gyro-x" type="range" min="25" max="400" step="5"><output></output></label><label>Y sensitivity <input name="gyro-y" type="range" min="25" max="400" step="5"><output></output></label><label>Stabilization <select name="gyro-level"><option value="off">Off</option><option value="standard">Standard</option><option value="high">High</option><option value="extra-high">Extra High</option></select></label><button type="button" aria-pressed="false">Enable motion</button><p role="status">Motion off; keyboard and touch remain available.</p>';
 panel.querySelector('p').before(wrapper);
 const get=n=>wrapper.querySelector('[name="'+n+'"]'),x=get('gyro-x'),y=get('gyro-y'),level=get('gyro-level'),use=get('gyro-use'),toggle=wrapper.querySelector('button'),status=wrapper.querySelector('p');
 const integrator=new GyroIntegrator();let settings=readGyroSettings(null),enabled=false,disposed=false,pending=false,observed=false;
 let prior=null,stamp=-Infinity,yaw=0,pitch=0,dy=0,dp=0;
 try{settings=readGyroSettings(JSON.parse(localStorage.getItem('belle-gyro-v1')||'null'));}catch{}
 const reset=()=>{integrator.reset();prior=null;stamp=-Infinity;yaw=pitch=dy=dp=0;};
 const draw=()=>{x.value=String(settings.x);y.value=String(settings.y);level.value=settings.stabilization;x.nextElementSibling.textContent=x.value+'%';y.nextElementSibling.textContent=y.value+'%';};draw();
 const change=()=>{settings=readGyroSettings({...settings,x:Number(x.value),y:Number(y.value),stabilization:level.value});draw();reset();try{localStorage.setItem('belle-gyro-v1',JSON.stringify(settings));}catch{}};
 x.oninput=y.oninput=change;level.onchange=change;use.onchange=reset;
 const angle=()=>window.screen.orientation?.angle??window.orientation??0;
 function motion(e){
  if(!enabled||blocked()||document.hidden){reset();return;}
  const r=e.rotationRate,dt=prior===null?0:(e.timeStamp-prior)/1000;prior=e.timeStamp;
  if(!r||!Number.isFinite(r.beta)||!Number.isFinite(r.gamma)){reset();return;}
  const raw=acro()&&use.value==='pilot';
  const delta=integrator.sample({beta:r.beta,gamma:r.gamma,timestamp:e.timeStamp,screenAngle:angle()},raw?{...settings,stabilization:'off'}:settings);
  if(!observed){observed=true;status.textContent='Motion sensor detected.';}
  if(dt<=0||dt>.15){yaw=pitch=0;return;}
  stamp=performance.now();
  if(use.value==='pilot'&&acro()){yaw=clamp(delta.yaw/dt/2.5,-1,1);pitch=clamp(delta.pitch/dt/2.8,-1,1);}
  else if(use.value==='camera'){dy=clamp(dy+delta.yaw,-.6,.6);dp=clamp(dp+delta.pitch,-.6,.6);}
 }
 const disable=()=>{enabled=false;observed=false;window.removeEventListener('devicemotion',motion);reset();toggle.textContent='Enable motion';toggle.setAttribute('aria-pressed','false');status.textContent='Motion off.';};
 toggle.onclick=async()=>{
  if(disposed||pending)return;if(enabled){disable();return;}
  if(!window.isSecureContext||typeof window.DeviceMotionEvent==='undefined'){status.textContent='Motion sensors unavailable in this browser.';return;}
  pending=true;toggle.disabled=true;
  try{
   if(typeof DeviceMotionEvent.requestPermission==='function'&&await DeviceMotionEvent.requestPermission()!=='granted'){status.textContent='Motion permission denied.';return;}
   if(disposed)return;enabled=true;observed=false;reset();window.addEventListener('devicemotion',motion,{passive:true});toggle.textContent='Disable motion';toggle.setAttribute('aria-pressed','true');status.textContent='Enabled. Close Controls and move the device.';
  }catch{status.textContent='Motion permission unavailable.';}finally{pending=false;toggle.disabled=false;}
 };
 window.addEventListener('orientationchange',reset);window.addEventListener('blur',reset);
 return {reset,read(){
  if(!enabled||blocked()){reset();return {yaw:0,pitch:0,lookYaw:0,lookPitch:0};}
  const fresh=performance.now()-stamp<120,lookYaw=fresh?dy:0,lookPitch=fresh?dp:0;dy=dp=0;
  return {yaw:fresh&&acro()&&use.value==='pilot'?yaw:0,pitch:fresh&&acro()&&use.value==='pilot'?pitch:0,lookYaw,lookPitch};
 },dispose(){disposed=true;disable();window.removeEventListener('orientationchange',reset);window.removeEventListener('blur',reset);}};
}
