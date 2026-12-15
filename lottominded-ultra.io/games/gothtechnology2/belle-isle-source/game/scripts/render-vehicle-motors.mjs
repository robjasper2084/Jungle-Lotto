// Run with Node and FFmpeg. The source recordings are listed in audio/elevenlabs.json.
// Only the rendered vehicle loops are referenced from the client.
import {execFileSync} from 'node:child_process';
import {mkdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
const audio=fileURLToPath(new URL('../src/belle/audio/',import.meta.url));
const dest=join(audio,'motors');
mkdirSync(dest,{recursive:true});
const rate=48000, seconds=5.25, size=rate*seconds, tau=2*Math.PI;
const ff=(args,input)=>execFileSync('ffmpeg',['-nostdin','-v','error',...args],{input,maxBuffer:8*1024*1024});
const wave=()=>new Float64Array(size);
function normalize(signal,rms){
 let energy=0;
 for(const x of signal)energy+=x*x;
 const scale=rms/Math.sqrt(energy/signal.length);
 return signal.map(x=>x*scale);
}
function lowpass(signal,hz){
 const k=1-Math.exp(-tau*hz/rate);
 let y=0;
 // Prime the filter using the end of the previous revolution of the loop.
 for(let i=signal.length-4096;i<signal.length;i++)y+=k*(signal[i]-y);
 return signal.map(x=>y+=k*(x-y));
}
function band(signal,lo,hi){
 const low=lowpass(signal,lo);
 return lowpass(signal.map((x,i)=>x-low[i]),hi);
}
function texture(name){
 const bytes=ff(['-i',join(audio,name+'.mp3'),'-ar',String(rate),'-ac','1','-f','f32le','-']);
 const raw=new Float32Array(bytes.buffer,bytes.byteOffset,bytes.length/4);
 // Overlap two independent sections, fading across both boundaries.
 const half=size/2,overlap=Math.min(raw.length-half,rate*.65);
 if(overlap<=0)throw Error('Rotor source is too short');
 const x=wave();
 for(let i=0;i<size;i++){
  const j=i%half,offset=i<half?0:raw.length-half-overlap;
  const blend=Math.min(1,j/overlap)*Math.PI/2;
  x[i]=raw[offset+j]*Math.sin(blend)+raw[raw.length-half-overlap-offset+half+j%overlap]*Math.cos(blend);
 }
 return x;
}
for(const name of ['hoverbike','jetson']){
 const jet=name==='jetson';
 let seed=jet?2431:1327;
 function rand(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
 const noise=()=>wave().map(()=>rand()*2-1);
 const stem=normalize(band(texture(name),jet?240:48,jet?1800:240),jet ? .014 : .037);
 // Jetson's two blades at ~1400 rpm. The bike has smaller, faster fans.
 const motors=jet?8:4,bladeHz=jet?46.6:127;
 const levels=jet?[.33,.60,1,.76,.38,.48,.20,.49,.20,.13,.15,.23,.10,.08,.06,.09]:[.72,1,.57,.34,.3,.22,.16,.17,.08,.08,.09,.04,.04];
 const pair=[wave(),wave()];
 for(let m=0;m<motors;m++){
  const pan=(m%2===0?-1:1)*(.32+.18*rand());
  const turns=Math.round(seconds*bladeHz*(1+(jet?.029:.024)*(m/(motors-1)-.5)));
  const start=tau*rand(),phase=tau*rand(),wobble=tau*rand();
  const harmonics=levels.map(v=>[v*(.75+.4*rand()),tau*rand()]);
  const wash=normalize(band(noise(),jet?115:220,jet?1350:1900),1);
  const air=normalize(band(noise(),850,5200),1);
  for(let i=0;i<size;i++){
   const t=tau*i/size;
   const p=turns*t+start+.65*Math.sin((m%3+2)*t+phase)+.16*Math.sin((m+9)*t+wobble)+.025*Math.sin((m+33)*t+phase);
   const load=1+.09*Math.sin((m+4)*t+wobble)+.05*Math.sin((m+17)*t+phase);
   let buzz=0;
   for(let h=0;h<harmonics.length;h++){
    const [level,offset]=harmonics[h];
    buzz+=level*Math.sin((h+1)*p+offset);
   }
   // The pressure pulse and motor harmonics follow the same shaft phase.
   const pulse=1+.36*Math.cos(p)+.19*Math.sin(2*p+phase);
   const motor=.105*Math.sin((jet?19:8)*p+.5*Math.cos(p))+.048*Math.sin((jet?29:13)*p);
   const x=load*(buzz+motor+pulse*(wash[i]*.49+air[i]*.13));
   pair[0][i]+=x*(1-pan);
   pair[1][i]+=x*(1+pan);
  }
 }
 const pcm=new Float32Array(size*2);
 for(let channel=0;channel<2;channel++){
  const blades=normalize(pair[channel],.146);
  const gust=normalize(lowpass(band(noise(),65,320),450),.038);
  for(let i=0;i<size;i++)pcm[2*i+channel]=.9*Math.tanh((blades[i]+gust[i]+stem[i])*1.18);
 }
 ff(['-y','-f','f32le','-ar',String(rate),'-ac','2','-i','-','-codec:a','libmp3lame','-b:a','112k','-map_metadata','-1',join(dest,name+'.mp3')],pcm);
}
// Cadillac V8. A single file has a one-shot ignition followed by the
// 4.5-second steady loop. Keep the pickup in sync with vehicleSamples.ts.
{
 const lead=1.25, length=4.5, count=Math.round(length*rate);
 const bytes=ff(['-i',join(audio,'v8.mp3'),'-ar',String(rate),'-ac','1','-f','f32le','-']);
 const idle=new Float32Array(bytes.buffer,bytes.byteOffset,bytes.length/4);
 const raw=new Float64Array(count);
 for(let i=0;i<count;i++){
  const u=i% (count/2),k=Math.min(1,u/16000)*Math.PI/2;
  const off=i<count/2?0:52000;
  raw[i]=idle[off+u]*Math.sin(k)+idle[52000-off+count/2+u%16000]*Math.cos(k);
 }
 const exhaust=normalize(lowpass(band(raw,45,690),900),.063);
 const valves=normalize(band(raw,890,3200),.016);
 let seed=1989;
 const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2147483648-1};
 const room=normalize(lowpass(band(raw.map(rand),44,170),220),.016);
 const engine=new Float64Array(count);
 // 54 crankshaft turns in the loop. A cross-plane V8 fires four times per turn.
 const accents=[1,.65,.83,.71,1,.79,.57,.86];
 for(let i=0;i<count;i++){
  const t=tau*i/count;
  const firing=216*t+.34*Math.sin(4*t)+.12*Math.sin(7*t)+.1*Math.sin(17*t)+.028*Math.cos(31*t);
  const n=Math.floor(firing/tau);
  const pulse=firing-tau*n;
  const body=.105*Math.sin(firing)+.102*Math.sin(2*firing+.41)+.06*Math.sin(3*firing+1.04)+.024*Math.sin(5*firing+1.9);
  const bank=.052*Math.sin(1.5*firing+.4)+.037*Math.sin(.5*firing)+.045*Math.sin(2.5*firing+1.2);
  const burble=accents[n%8]*Math.sin(3*pulse)*Math.exp(-.62*pulse);
  engine[i]=.87*Math.tanh(body+bank+.25*burble+exhaust[i]+valves[i]+room[i]);
 }
 const prefix=Math.round(lead*rate),pcm=new Float32Array(prefix+count);
 pcm.set(engine,prefix);
 const grit=normalize(band(raw.map(rand),620,3400),1);
 const smooth=x=>Math.max(0,Math.min(1,x));
 const rasp=normalize(lowpass(band(raw.map(rand),90,780),980),1);
 let starter=0,position=count;
 // Approach steady idle at precisely the same phase as the repeating section.
 for(let i=prefix-1;i>=0;i--){
  const t=i/rate;
  const cycle=1+.65*Math.exp(-(((t-.66)/.205)**2))-.37*smooth((.69-t)/.13);
  position-=cycle;
  const j=Math.floor(position),f=position-j;
  const run=((1-f)*engine[j]+f*engine[(j+1)%count])*smooth((t-.49)/.13);
  starter-=tau*(285+115*smooth((t-.14)/.26)+35*Math.sin(63*t)+4*rasp[i])/rate;
  const crank=smooth((t-.145)/.03)*smooth((.59-t)/.075)*(.71+.25*Math.sin(63*t));
  const click=dt=>dt<0?0:Math.exp(-dt*135)*(.4*grit[i]+.28*Math.sin(dt*3490));
  // The Bendix engages with a clunk. Compression loads the starter in pulses.
  const gear=.075*Math.sin(starter)+.043*Math.sin(starter*2)+.029*Math.sin(starter*3)+.089*Math.sin(starter*.25);
  const clunk=t<.125?0:Math.exp(-47*(t-.125))*(.21*rasp[i]+.17*Math.sin((t-.125)*610));
  const spin=crank*(gear+.045*grit[i]+.069*rasp[i]);
  const catchFlare=run*(1+.68*Math.exp(-(((t-.66)/.17)**2)));
  pcm[i]=Math.tanh(.66*click(t-.051)+.4*click(t-.078)+clunk+spin+catchFlare);
 }
 ff(['-y','-f','f32le','-ar',String(rate),'-ac','1','-i','-','-codec:a','libmp3lame','-b:a','96k','-map_metadata','-1',join(dest,'v8.mp3')],pcm);
}
