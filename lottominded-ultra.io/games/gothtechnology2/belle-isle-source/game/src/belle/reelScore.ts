import {chapterSeconds,type Shot} from './loadingDirector.ts';

// Generate just one cue at a time after the audience opts in. The source
// frame numbers are relative to the 24 fps in-game camera recordings.
type Cue=Shot|'map';
const shutters:Partial<Record<Cue,number>>={'first-frame':120,'deer-camera':117,'caddy-camera':115,'last-frame':119};
const rate=24000;
const tau=Math.PI*2;
const wave=Float32Array.from({length:4096},(_,i)=>Math.sin(tau*i/4096));
const sine=(cycles:number)=>wave[Math.floor(cycles*4096)&4095];
const clamp=(v:number)=>Math.min(1,Math.max(0,v));

// Jasper (ElevenLabs voice from audio/elevenlabs.json), signed 16-bit LE.
// In/out points of the three lines in the 24 kHz mono recording, followed
// by their start time in the picture. The last shutter lands before "That's the shot."
export const narration:Partial<Record<Cue,[number,number,number]>>={
 'shutter-rush':[0,6.69,.32],'river-life':[6.69,12.04,2.8],'last-frame':[12.04,16.4,1.64]
};
export function reelSound(shot:Cue,voice?:Int16Array){
 const duration=shot==='map'?15:chapterSeconds(shot);
 const size=Math.round((duration+.24)*rate);
 const left=new Float32Array(size),right=new Float32Array(size);
 let seed=197;
 for(const c of shot)seed=Math.imul(seed^c.charCodeAt(0),16777619);
 const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
 function layer(start:number,length:number,attack:number,release:number,pan:number,drift:number,
  signal:(t:number,fraction:number)=>number){
  const begin=Math.round(start*rate),n=Math.ceil(length*rate);
  for(let j=0;j<n&&begin+j<size;j++){
   const t=j/rate,u=t/length,p=pan+drift*u;
   const envelope=clamp(t/attack)*clamp((length-t)/release);
   const sample=signal(t,u)*envelope;
   left[begin+j]+=sample*(1-p);right[begin+j]+=sample*(1+p);
  }
 }
 function air(start:number,len:number,gain:number,bass:number,treble:number,pan=0,drift=0,attack=.1){
  // The difference of two low passes makes a moving band of air or spray.
  let a=0,b=0;
  layer(start,len,Math.min(attack,len*.25),len*.48,pan,drift,(t)=>{
   const w=random()*2-1;a+=(w-a)*treble;b+=(w-b)*bass;
   return gain*(a-b)*(.82+.18*sine(1.16*t));
  });
 }
 function note(start:number,len:number,hz:number,end:number,gain:number,pan=0,attack=.008){
  layer(start,len,attack,len*.86,pan,0,(t,u)=>gain*sine(t*(hz+(end-hz)*u*.5)));
 }
 function shutter(at:number){
  for(const offset of [0,.092]){
   const t=at+offset;
   air(t,.047,.33,.16,.97,.03,0,.001);
   note(t,.074,588,133,.18);note(t,.061,1670,990,.05);
   air(t+.014,.06,.18,.06,.73,0,0,.001);
  }
  note(at+.12,.116,211,94,.086);
 }
 function hydraulics(at:number){
  note(at,.24,132,45,.176);air(at,.36,.29,.036,.6,0,0,.016);
  note(at+.014,.35,480,773,.038);
  note(at+.88,.24,106,42,.24);air(at+.9,.12,.22,.02,.81);
 }
 function engine(base:number,gain:number,pan:number,drift:number,passing=false){
  let phase=0,rumble=0;
  layer(0,duration+.2,.39,.61,pan,drift,(t,u)=>{
   const d=u-.56,near=1/(1+18*d*d);
   const rev=passing?1-.18*Math.tanh(d*12):.81+.45*u-.18*Math.tanh((u-.61)*45);
   phase+=base*rev*(1+.015*sine(5.6*t)+.035*sine(.72*t))/rate;
   rumble+=(random()-.5-rumble)*.095;
   return gain*(.37+.63*near)*(.62*sine(phase)+.36*sine(phase*2)+
    .23*sine(phase*3.006)+.13*sine(phase*5)+rumble*(1+.58*sine(phase*2)));
  });
 }
 function rotors(lift=false){
  let blade=0,wind=0;
  layer(0,duration+.2,lift?1.4:.28,.68,-.35,.7,(t,u)=>{
   const f=lift?66+94*clamp(u*1.6):131-22*Math.tanh(10*(u-.57));
   blade+=f*(1+.025*sine(1.64*t))/rate;
   wind+=(random()-.5-wind)*.36;
   const pulse=.57+.43*sine(blade*.25);
   return (.45+.55*sine(u*.5))*pulse*(.061*sine(blade)+.046*sine(blade*1.036)+
    .026*sine(blade*3)+.014*sine(blade*6.04)+.18*wind);
  });
  air(.25,duration-.18,.12,.008,.32,-.35,.7,1);
 }
 function river(){
  for(let j=0;j<4;j++)air(j*duration/4,duration*.28,.087,.026,.49,.27-j*.18,.15,.47);
 }
 function birds(){
  for(const t of [.55,2.42,3.16,5.33]){
   const pitch=2050+random()*770,pan=random()-.5;
   note(t,.19,pitch,pitch+780,.029,pan,.018);note(t+.21,.27,pitch+550,pitch-230,.024,pan);
  }
 }
 function submerged(){
  air(0,duration+.22,.4,.002,.029,0,0,.23);
  note(0,duration+.22,53,47,.047,0,.42);
  for(let i=0;i<40;i++){
   const t=random()*duration,hz=260+random()*1000;
   note(t,.04+random()*.11,hz,hz*1.6,.016+random()*.018,random()-.5);
  }
  if(shot!=='surface-run')for(let i=0;i<3;i++)note(.91+i*.33,1.2,754,742,.058/(1+i*2),i%2?.35:-.28);
 }
 const length=duration+.24;
 air(0,length,.084,.008,.105,.18,-.36,.3);
 switch(shot){
  case 'shutter-rush':
   // Accents fall on the cut frames of the nine-second opening montage.
   air(0,.9,.19,.009,.42,-.5,1,.63);shutter(.91);hydraulics(1.01);
   note(1.74,.99,85,258,.096);air(2.2,.8,.22,.012,.53,-.42,.84);
   air(2.7,.82,.28,.02,.58);note(3.35,.88,756,594,.049);note(3.28,1.13,76,39,.106);
   air(4.06,.74,.24,.03,.66);air(4.72,1.43,.24,.008,.36,-.75,1.5,.44);
   note(4.65,1.56,115,208,.067);note(5.48,1.28,223,122,.046);
   air(6.25,2.32,.22,.02,.47,.52,-1,.65);note(6.76,1.9,167,78,.1);
   for(const frame of [0,24,42,54,66,84,102,114,132,150,162,192]){
    note(frame/24,.36,106,31,.186,0,.004);air(frame/24,.076,.114,.14,.77);
   }
   shutter(8.59);break;
  case 'map':case 'bridge-lights':case 'last-light':case 'city':case 'bridge-approach':
   river();
   for(const [i,hz] of [73.42,110,146.83,220,329.63].entries()){
    note(.06+i*.22,length-.24*i,hz,hz*1.003,.047-i*.006,(i-2)*.15,.86);
   }
   if(shot==='map')for(const t of [0,5,10]){air(t,4.9,.14,.009,.23,-.48,.96,1.43);note(t,1.64,587,587,.027);}
   if(shot==='bridge-approach')engine(82,.067,-.4,.8,true);
   break;
  case 'meadow-gate':case 'deer-camera':case 'grove':case 'park-bike':
   birds();air(.15,duration,.065,.027,.57,-.2,.4,.86);break;
  case 'one-wheel':
   birds();note(.13,duration,221,440,.023);air(.18,duration,.14,.008,.33);break;
  case 'chrysler':case 'motorcade':case 'night-crossing':case 'bridge-convoy':case 'first-frame':
  case 'fountain-turn':case 'homebound':
   engine(72,.125,-.47,.86,shot!=='chrysler');engine(95,.07,.25,-.54);
   if(shot!=='chrysler')rotors();
   break;
  case 'caddy-camera':case 'hydraulics':case 'three-wheel':
   engine(49,.084,0,.14);river();
   if(shot==='hydraulics'){hydraulics(8/24);hydraulics(46/24)}
   else if(shot==='caddy-camera'){hydraulics(57/24);hydraulics(103/24)}
   else hydraulics(.82);
   break;
  case 'pier-call':case 'club-docks':case 'harbor':river();birds();break;
  case 'launch-dive':case 'surfacing':
   river();submerged();air(shot==='surfacing'?1.46:2.19,2.18,.26,.004,.45,-.18,.36,.21);
   if(shot==='surfacing')rotors();break;
  case 'river-life':
   submerged();
   for(const [i,hz] of [146.83,220,293.66,329.63,440].entries()){
    note(i*2,5,hz,hz+.54,.021,i%2?.33:-.33,.75);
    air(i*2.5,3.2,.091,.005,.067,-.6,1.2,.6);
   }
   break;
  case 'twin-dive':case 'perch-patrol':case 'river-depths':case 'surface-run':submerged();break;
  case 'starting-line':case 'tower-run':case 'golden-hour':case 'rendezvous':
  case 'cast-off':case 'wake-pack':case 'speedboat':case 'race-camera':case 'sprint':
  case 'jet-ski':case 'onboard':case 'photo-finish':case 'river-escort':
   river();engine(shot==='jet-ski'?155:108,.126,-.38,.76,shot==='race-camera'||shot==='photo-finish');
   air(.08,duration,.19,.015,.62,-.29,.58,1.1);
   if(['river-escort','wake-pack','photo-finish','tower-run','golden-hour','rendezvous','starting-line'].includes(shot))rotors();
   if(shot==='race-camera')note(3.22,.12,1230,1230,.045);
   if(shot==='sprint'){note(.15,.91,262,259,.09);note(.15,.85,330,327,.045)}
   break;
  case 'skyward':case 'lift-off':case 'bridge-flight':case 'fountain-flight':case 'fountain-jet':
  case 'formation':case 'bridge-chase':case 'jetson':case 'glasshouse':case 'island-bank':case 'last-frame':
   rotors(shot==='lift-off');
   if(shot==='bridge-chase'||shot==='last-frame'){river();engine(101,.083,.45,-.87,true)}
   break;
 }
 const frame=shutters[shot];
 if(frame!==undefined){
  note(frame/24-.45,.093,1410,1410,.044);shutter(frame/24);
 }
 const line=narration[shot];
 if(voice&&line){
  const [from,to,at]=line;
  const start=Math.round(at*rate),offset=Math.round(from*rate);
  const n=Math.min(size-start,voice.length-offset,Math.round((to-from)*rate));
  for(let i=0;i<n;i++){
   const fades=clamp(Math.min(i,n-i)/(.072*rate));
   const dialogue=voice[offset+i]/32768*1.26*fades,bed=1-.61*fades;
   left[start+i]=bed*left[start+i]+dialogue;
   right[start+i]=bed*right[start+i]+dialogue;
  }
 }
 for(let i=0;i<size;i++){
  left[i]=Math.tanh(left[i]*1.38);right[i]=Math.tanh(right[i]*1.38);
 }
 return {left,right,rate};
}
