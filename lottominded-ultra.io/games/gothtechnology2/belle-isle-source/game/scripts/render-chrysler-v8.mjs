// Offline, deterministic Chrysler 300 V8 exhaust. Run with Node and FFmpeg.
// No reference-video audio is included. Use the game's ElevenLabs sport
// recording as quiet mechanical texture underneath the synthesized pulses.
import {execFileSync} from 'node:child_process';
import {mkdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';

const audio=fileURLToPath(new URL('../src/belle/audio/',import.meta.url));
const dest=join(audio,'motors');
mkdirSync(dest,{recursive:true});
const rate=48000,tau=2*Math.PI;
const ff=(args,input)=>execFileSync('ffmpeg',['-nostdin','-v','error',...args],{input,maxBuffer:4*1024*1024});
const data=ff(['-i',join(audio,'sport.mp3'),'-ar',String(rate),'-ac','1','-f','f32le','-']);
const sport=new Float32Array(data.buffer,data.byteOffset,data.length/4);
let seed=30057;
function noise(){
 seed=(Math.imul(seed,1664525)+1013904223)>>>0;
 return seed/2147483648-1;
}
const clamp=x=>Math.max(0,Math.min(1,x));
function low(signal,hz){
 const alpha=1-Math.exp(-tau*hz/rate);
 let y=0;
 for(let i=signal.length-8192;i<signal.length;i++)y+=alpha*(signal[i]-y);
 return signal.map(v=>y+=alpha*(v-y));
}
function band(x,lo,hi,rms){
 const bass=low(x,lo);
 const y=low(x.map((v,i)=>v-bass[i]),hi);
 const scale=rms/Math.sqrt(y.reduce((s,v)=>s+v*v,0)/y.length);
 return y.map(v=>v*scale);
}
function render(loaded){
 const n=rate*(loaded?2:3.2);
 const raw=new Float64Array(n),left=new Float64Array(n),right=new Float64Array(n);
 // Close the cycle on complete pairs of revolutions. Cross-plane firing
 // puts uneven gaps between pulses within each separate exhaust bank.
 const fires=loaded?360:144;
 const order=[1,8,4,3,6,5,7,2];
 for(let beat=0;beat<fires;beat++){
  const bank=order[beat%8]%2?left:right;
  const jitter=(.56*Math.sin(beat*tau*3/fires)+.14*Math.sin(beat*tau*11/fires)+.035*noise())*(loaded ? .37:1);
  const start=Math.round(n*(beat+jitter)/fires)+(bank===left?0:loaded?88:155);
  const strength=(bank===left?1:.81)*(1+.16*noise());
  const pitch=(loaded?1.33:1)*(.97+.047*noise());
  for(let j=0;j<5200;j++){
   const t=j/rate,p=tau*t*pitch;
   const boom=Math.sin(81*p)*Math.exp(-75*t)+.48*Math.sin(137*p)*Math.exp(-100*t);
   const crack=Math.sin(308*p)*Math.exp(-245*t)+.47*Math.sin(675*p)*Math.exp(-340*t);
   bank[(start+j+n)%n]+=strength*(boom+(loaded ? .73:.235)*crack);
  }
 }
 for(let i=0;i<n;i++){
  const a=(i+n-286)%n,b=(i+n-474)%n;
  raw[i]=left[i]+right[i]-.39*left[a]-.35*right[b]+.2*(left[b]+right[a]);
 }
 const pressure=band(raw,33,loaded?1150:520,.18);
 const air=band(raw.map(noise),loaded?150:50,loaded?1250:260,loaded ? .046:.021);
 const grit=band(raw.map(noise),880,loaded?4800:2600,loaded ? .022:.006);
 const body=band(raw.map((_,i)=>{
  const fade=clamp(i/9600)*Math.PI/2;
  return sport[i]*Math.sin(fade)+(i<9600?sport[i+n]*Math.cos(fade):0);
 }),59,840,.023);
 const wave=new Float32Array(n);
 for(let i=0;i<n;i++){
  const t=tau*i/n;
  const fire=fires*t+(loaded ? .37:1)*(.56*Math.sin(t*3)+.14*Math.sin(t*11))*-tau;
  const resonance=.079*Math.sin(fire)+.05*Math.sin(fire*.5+.2)+.063*Math.sin(fire*1.5+.2);
  const hiss=(air[i]+grit[i])*(.51+Math.abs(pressure[i])*3.4);
  wave[i]=.84*Math.tanh((pressure[i]+resonance+body[i]+hiss)*(loaded?1.47:1.08));
 }
 return wave;
}
function ignite(idle){
 // Integrate backwards from the loop boundary so the startup flare
 // settles into the same phase as the first idle revolution.
 const intro=rate*1.6,pcm=new Float32Array(intro+idle.length);
 pcm.set(idle,intro);
 const grain=band(new Float64Array(intro).map(noise),200,3150,1);
 let pos=idle.length,phase=0;
 for(let i=intro-1;i>=0;i--){
  const t=i/rate,flare=Math.exp(-(((t-.53)/.31)**2));
  pos-=1+1.21*flare-.68*clamp((.5-t)/.12);
  const k=Math.floor(pos),f=pos-k;
  const engine=(idle[k]*(1-f)+idle[(k+1)%idle.length]*f)*clamp((t-.317)/.12);
  phase-=tau*(243+169*clamp((t-.06)/.27)+40*Math.sin(71*t))/rate;
  const key=t<.038?0:Math.exp(-94*(t-.038))*(.24*grain[i]+.24*Math.sin(t*1190));
  const starter=clamp((t-.06)/.025)*clamp((.435-t)/.056)*(.76+.24*Math.sin(71*t));
  const motor=.077*Math.sin(phase)+.067*Math.sin(phase*.41)+.066*grain[i];
  pcm[i]=key+starter*motor+engine*(1+.28*flare);
 }
 return pcm;
}
function save(name,pcm){
 if(!pcm.every(Number.isFinite))throw Error('Invalid samples in '+name);
 ff(['-y','-f','f32le','-ar',String(rate),'-ac','1','-i','-','-codec:a','libmp3lame','-b:a','80k','-map_metadata','-1',join(dest,name+'.mp3')],pcm);
}
save('chrysler-idle',ignite(render(false)));
save('chrysler-pull',render(true));
