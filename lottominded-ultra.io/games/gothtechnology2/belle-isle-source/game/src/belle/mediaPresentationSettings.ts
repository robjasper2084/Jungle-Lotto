import {SPEAKER_CHANNELS,outputMode,CameraMotion,cameraFov,type OutputMode,type CameraMode} from './mediaPresentationPolicy.ts';
import {negotiateDestination,lockedOutput,createSpeakerCheckBuffer,type OutputStatus} from './spatialSpeakerOutput.ts';
function read(key:string){try{return localStorage.getItem(key);}catch{return null;}}
function save(key:string,value:string){try{localStorage.setItem(key,value);}catch{}}
function host(){return document.querySelector('#settings .settings-body')??document.getElementById('settings');}
/** Explicit user-initiated, quiet per-channel tones. Separate short-lived context. */
class SpeakerCheck{
 private context?:AudioContext;private source?:AudioBufferSourceNode;private serial=0;
 stop(){this.serial++;const source=this.source,c=this.context;this.source=undefined;this.context=undefined;if(source){source.onended=null;try{source.stop();}catch{}source.disconnect();}if(c&&c.state!=='closed')void c.close().catch(()=>{});}
 async play(mode:OutputMode,status:(text:string)=>void,detected:(channels:number,maximum:number)=>void){
  this.stop();const serial=this.serial;
  try{
   const C=window.AudioContext||(window as unknown as {webkitAudioContext?:typeof AudioContext}).webkitAudioContext;
   if(!C)throw Error('Audio unavailable');
   const c=this.context=new C(),channels=negotiateDestination(c.destination,mode);
   const resume=c.resume();await resume;
   if(serial!==this.serial)return;
   if(c.state!=='running')throw Error('Audio still locked');
   detected(channels,c.destination.maxChannelCount);
   const node=this.source=c.createBufferSource();node.buffer=createSpeakerCheckBuffer(c,channels);node.connect(c.destination);
   status((channels===8?'8-channel check: '+SPEAKER_CHANNELS.join(' → '):channels===1?'Mono check: one pulse':'Stereo check: Left → Right')+(mode==='surround'&&channels!==8?' (7.1 unavailable)':'')+'. Listen for each pulse.');
   node.onended=()=>{if(serial!==this.serial)return;this.stop();status('Check complete. Confirm the sound came from the speakers in the stated order.');};
   node.start();
  }catch{if(serial===this.serial){this.stop();status('Speaker Check could not start. Confirm the browser output and tap again.');}}
 }
}
export function installAudioOutputSettings(audio:{configureSpatialOutput(mode:OutputMode,report:(s:OutputStatus)=>void):void;refreshSpatialOutput():void}){
 const parent=host();if(!parent)return ()=>{};
 const panel=document.createElement('fieldset');panel.className='belle-audio';panel.innerHTML='<legend>Audio Output</legend><label>Spatial nature output <select aria-label="Audio Output"><option value="stereo">Binaural HRTF Stereo</option><option value="surround">Discrete 7.1 Surround (preview)</option></select></label><p class="output-status" role="status" aria-live="polite"></p><button type="button">Speaker Check</button><p class="speaker-status" role="status" aria-live="polite"></p><p>Existing music, vehicle and weather beds retain their original routing. The speaker test verifies the device, not the entire game mix.</p>';
 const select=panel.querySelector('select')!,button=panel.querySelector('button')!,output=panel.querySelector('.output-status')!,check=panel.querySelector('.speaker-status')!,speaker=new SpeakerCheck();
 let mode=outputMode(read('belle-spatial-output-v1'));select.value=mode;parent.append(panel);
 let current=lockedOutput(mode),detection:{channels:number;maximum:number}|undefined;
 const renderStatus=()=>{
  const suffix=detection&&current.effective==='locked'?' Speaker Check detected '+detection.maximum+' available channels; '+(detection.channels===8?'eight-channel check enabled.':detection.channels===1?'mono fallback.':'stereo fallback.'):'';
  const message=current.message+suffix;if(output.textContent!==message)output.textContent=message;
 };
 const report=(s:OutputStatus)=>{current=s;renderStatus();};
 const configure=()=>{speaker.stop();mode=outputMode(select.value);detection=undefined;save('belle-spatial-output-v1',mode);audio.configureSpatialOutput(mode,report);check.textContent='';};
 report(lockedOutput(mode));audio.configureSpatialOutput(mode,report);
 select.addEventListener('change',configure);
 button.onclick=e=>{if(e.isTrusted)void speaker.play(mode,t=>check.textContent=t,(channels,maximum)=>{detection={channels,maximum};renderStatus();});};
 const deviceChanged=()=>{speaker.stop();detection=undefined;audio.refreshSpatialOutput();renderStatus();};
 navigator.mediaDevices?.addEventListener('devicechange',deviceChanged);
 const stop=()=>{speaker.stop();check.textContent='';};
 const dialog=document.getElementById('settings');dialog?.addEventListener('close',stop);
 window.addEventListener('blur',stop);document.addEventListener('visibilitychange',stop);window.addEventListener('pagehide',stop);
 return ()=>{stop();navigator.mediaDevices?.removeEventListener('devicechange',deviceChanged);dialog?.removeEventListener('close',stop);window.removeEventListener('blur',stop);document.removeEventListener('visibilitychange',stop);window.removeEventListener('pagehide',stop);panel.remove();};
}
export function installCameraOptions(first:boolean,choose:(value:boolean)=>void){
 const panel=document.createElement('fieldset');panel.className='belle-audio';
 panel.innerHTML='<legend>Camera &amp; Lens</legend><label>Camera view <select aria-label="Camera view"><option value="follow">Follow / chase</option><option value="driver">Interior / driver</option><option value="orbit">Cinematic orbit</option></select></label><label><input type="checkbox" class="custom-fov"> Custom FOV</label><label>Exterior FOV <input type="range" class="chase" min="45" max="100" step="1"><output></output></label><label>Driver FOV <input type="range" class="driver" min="45" max="100" step="1"><output></output></label><div class="belle-audio-actions"><button type="button" class="wide">Wide / cinematic</button><button type="button" class="tight">Tight / focused</button><button type="button" class="stock">Original lenses</button></div><label><input type="checkbox" class="scenic"> Automatic scenic tracking shots</label><label><input type="checkbox" class="landing"> Automatic low-speed wheel landing shots</label><p>Automatic shots are optional, disabled in protected activities and reduced-motion mode. Driver view retains the existing cockpit anchors.</p>';
 const select=panel.querySelector('select')!,custom=panel.querySelector<HTMLInputElement>('.custom-fov')!,chase=panel.querySelector<HTMLInputElement>('.chase')!,driver=panel.querySelector<HTMLInputElement>('.driver')!,scenic=panel.querySelector<HTMLInputElement>('.scenic')!,landing=panel.querySelector<HTMLInputElement>('.landing')!;
 let mode:CameraMode=first?'driver':'follow';const motion=new CameraMotion();let selecting=false;
 custom.checked=read('belle-custom-fov-v1')==='true';chase.value=String(cameraFov(Number(read('belle-chase-fov-v1')??60)));driver.value=String(cameraFov(Number(read('belle-driver-fov-v1')??72)));scenic.checked=read('belle-scenic-camera-v1')==='true';landing.checked=read('belle-landing-camera-v1')==='true';
 const render=()=>{select.value=mode;for(const slider of [chase,driver]){slider.disabled=!custom.checked;slider.parentElement!.querySelector('output')!.textContent=slider.value+'°';}};
 const persist=()=>{save('belle-custom-fov-v1',String(custom.checked));save('belle-chase-fov-v1',chase.value);save('belle-driver-fov-v1',driver.value);save('belle-scenic-camera-v1',String(scenic.checked));save('belle-landing-camera-v1',String(landing.checked));render();};
 select.onchange=()=>{const wanted=select.value as CameraMode;selecting=true;try{choose(wanted==='driver');mode=wanted;motion.reset();}finally{selecting=false;}render();};
 for(const input of [custom,chase,driver,scenic,landing])input.oninput=persist;
 const preset=(a:number,b:number)=>{custom.checked=true;chase.value=String(a);driver.value=String(b);persist();};
 panel.querySelector<HTMLButtonElement>('.wide')!.onclick=()=>preset(85,90);panel.querySelector<HTMLButtonElement>('.tight')!.onclick=()=>preset(50,55);panel.querySelector<HTMLButtonElement>('.stock')!.onclick=()=>{custom.checked=false;persist();};
 host()?.append(panel);render();
 return {manualView(value:boolean){if(selecting)return;mode=value?'driver':'follow';motion.reset();render();},
  get mode(){return mode;},restoreOrbit(){mode='orbit';motion.reset();render();},sample(frame:Omit<Parameters<CameraMotion['sample']>[0],'mode'|'auto'|'terrainShots'>){
   const movement=motion.sample({...frame,mode,auto:scenic.checked,terrainShots:landing.checked});
   return {...movement,fov:frame.allowed&&custom.checked?cameraFov(Number((frame.first?driver:chase).value)):undefined};
  },dispose(){panel.remove();}};
}
