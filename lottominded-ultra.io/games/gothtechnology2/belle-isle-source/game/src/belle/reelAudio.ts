import type {Shot} from './loadingDirector.ts';

type Cue=Shot|'map';
type Position={shot:Cue;seconds:number;next?:Shot;playing:boolean};
type Track={shot:Cue;source:AudioBufferSourceNode;level:GainNode;start:number};

export function reelAudio(button:HTMLButtonElement,position:()=>Position){
 let context:AudioContext|undefined,worker:Worker|undefined,track:Track|undefined;
 const pending=new Set<Cue>(),ready=new Map<Cue,AudioBuffer>();
 function label(on:boolean){
  button.setAttribute('aria-pressed',String(on));
  button.title=on?'Mute reel':'Play reel sound';
  button.setAttribute('aria-label','Reel sound');
 }
 function stop(){
  if(!track||!context)return;
  const {level,source}=track,now=context.currentTime;
  level.gain.cancelScheduledValues(now);level.gain.setTargetAtTime(0,now,.015);
  source.stop(now+.075);track=undefined;
 }
 function off(){
  stop();label(false);
  worker?.terminate();worker=undefined;
  pending.clear();ready.clear();
  const old=context;context=undefined;
  if(old)setTimeout(()=>{void old.close().catch(()=>{})},90);
 }
 function request(shot:Cue){
  if(ready.has(shot)||pending.has(shot))return;
  const url=new URL(import.meta.env.VITE_REEL_BASE+'jasper-reel.pcm',document.baseURI).href;
  pending.add(shot);worker?.postMessage({shot,url});
 }
 function sync(){
  if(!context||!worker)return;
  const {shot,seconds,next,playing}=position();
  for(const id of ready.keys())if(id!==shot&&id!==next)ready.delete(id);
  request(shot);if(next)request(next);
  if(!playing){stop();return;}
  const buffer=ready.get(shot),now=context.currentTime;
  if(!buffer||seconds>=buffer.duration)return;
  if(track?.shot===shot&&Math.abs(now-track.start-seconds)<.16)return;
  if(track?.shot===shot)stop();
  // The last quarter-second of a cue decays across the next cut.
  const source=context.createBufferSource(),level=context.createGain();
  source.buffer=buffer;level.gain.setValueAtTime(0,now);
  level.gain.linearRampToValueAtTime(.77,now+.025);
  source.connect(level);level.connect(context.destination);
  source.start(now,Math.max(0,seconds));
  track={shot,source,level,start:now-seconds};
 }
 button.onclick=()=>{
  if(context){off();return;}
  try{
   const audio=context=new AudioContext();
   void audio.resume().then(()=>{if(context===audio)sync()}).catch(()=>{if(context===audio)off()});
   const job=worker=new Worker(new URL('./reelSound.worker.ts',import.meta.url),{type:'module'});
   job.onerror=()=>{if(worker===job)off()};
   job.onmessage=({data:{shot,rate,left,right}})=>{
    if(worker!==job)return;
    const buffer=audio.createBuffer(2,left.length,rate);
    buffer.copyToChannel(left,0);buffer.copyToChannel(right,1);
    pending.delete(shot);ready.set(shot,buffer);sync();
   };
   label(true);sync();
  }catch{off();}
 };
 label(false);
 return {sync,stop,dispose(){off();button.onclick=null;button.remove()}};
}
