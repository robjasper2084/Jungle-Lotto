import {syncRaceRadioDock} from './rideRadioDock.ts';
import type {CockpitRadioAction} from './cockpitRadio.ts';
import {TrunkSpeakerBus,type TrunkSpeakerFrame} from './cadillacAudio.ts';
import {stations,RadioTransport,radioLevel,refreshStreams,outOfRange,type Track,type Broadcast} from './detroitRadio.ts';
import './rideMedia.css';
import {RadioFace} from './radioFace.ts';

export class RideRadio {
 private raceDocked=false;
 private menu=document.querySelector<HTMLElement>('#ride-menu nav');
 private cockpit=false;
 private libraryOpen=false;
 private details=document.createElement('details');
 private tracks:Track[]=stations.map(station=>({station,name:station.call+' · '+station.frequency,url:station.url}));
 private index=0;
 private player=new Audio();
 private context?:AudioContext;
 private output?:GainNode;
 private speaker?:TrunkSpeakerBus;
 private trunkFrame:TrunkSpeakerFrame|null=null;
 private root=document.createElement('section');
 private face=new RadioFace(this.root);
 private play=document.createElement('button');
 private title=document.createElement('span');
 private list=document.createElement('select');
 private volume=document.createElement('input');
 private status=document.createElement('span');
 private remove=document.createElement('button');
 private presets:HTMLButtonElement[]=[];
 private seek=document.createElement('button');
 private seekRemaining=0;
 private transport:RadioTransport;
 private hazard=false;
 private mounted=false;
 private distant=false;
 private submerged=false;
 private sleeping=true;
 private warmed=false;
 private hints:HTMLLinkElement[]=[];
 private canvas:HTMLCanvasElement;
 broadcast:Broadcast|null=null;
 private onMute=()=>this.transport.pause();
 private onVisibility=()=>{if(document.hidden)this.transport.suspend(true);};
 private onPageHide=()=>this.dispose();
 constructor(canvas:HTMLCanvasElement){
  this.canvas=canvas;
  this.transport=new RadioTransport(this.player,this.tracks[0],()=>this.unlock(),()=>this.sync());
  this.transport.ended=()=>this.select(this.index+1<this.tracks.length?this.index+1:stations.length,true);
  this.root.id='ride-radio';this.root.hidden=true;this.root.setAttribute('aria-label','Ride radio');
  const details=this.details,summary=this.face.summary;
  const button=(label:string,action:()=>void,title=label)=>{
   const b=document.createElement('button');b.type='button';b.textContent=label;b.setAttribute('aria-label',title);b.onclick=action;return b;
  };
  this.title.className='radio-track';
  this.play=button('Play',()=>this.toggle(),'Play or pause radio');
  const prev=button('‹',()=>this.select(this.index-1),'Previous track'),next=button('›',()=>this.select(this.index+1),'Next track');
  this.list.setAttribute('aria-label','Radio playlist');this.list.onchange=()=>this.select(Number(this.list.value));
  const bank=document.createElement('div');bank.className='detroit-presets';
  this.presets=stations.map((station,i)=>{
   const preset=button(station.call+'\n'+station.frequency+(station.call==='WXYT'?' · The Ticket':''),()=>this.select(i,true),'Listen to '+this.tracks[i].name+' '+station.name);
   bank.append(preset);return preset;
  });
  const label=document.createElement('label');label.textContent='Add local music';
  const files=document.createElement('input');files.type='file';files.accept='.mp3,.wav,audio/mpeg,audio/wav,audio/x-wav';files.multiple=true;
  files.setAttribute('aria-label','Import MP3 or WAV music');label.append(files);
  files.onchange=()=>{
   const previous=this.tracks.length;
   for(const file of Array.from(files.files||[])){
    if(!/\.(mp3|wav)$/i.test(file.name)||file.size>100*1024*1024){this.status.textContent='Use MP3/WAV files up to 100 MB each.';continue;}
    if(this.tracks.length>=40+stations.length){this.status.textContent='Playlist limit: 40 tracks.';break;}
    this.tracks.push({name:file.name.replace(/\.[^.]+$/,''),url:URL.createObjectURL(file)});
   }
   if(previous<this.tracks.length){
    this.syncList();
    if(previous===stations.length&&!this.playing)this.select(previous,false);
   }
   files.value='';
  };
  this.remove=button('Remove track',()=>{
   const old=this.tracks[this.index];if(old.station)return;
   this.tracks.splice(this.index,1);this.syncList();
   this.select(Math.min(this.index,this.tracks.length-1),false);URL.revokeObjectURL(old.url);
  });
  const volumeLabel=document.createElement('label');volumeLabel.textContent='Volume';
  this.volume.type='range';this.volume.min='0';this.volume.max='1';this.volume.step='.02';this.volume.value='.45';
  try{this.volume.value=localStorage.getItem('belle-radio-volume')||'.45';}catch{}
  this.volume.setAttribute('aria-label','Radio volume');this.volume.oninput=()=>this.saveVolume();volumeLabel.append(this.volume);
  this.status.setAttribute('role','status');this.status.className='station-status';
  const stop=button('Stop',()=>this.transport.pause());
  this.seek=button('Seek',()=>{
   if(this.seekRemaining){this.transport.pause();return;}
   if(!this.mounted||this.sleeping)return;
   this.seekRemaining=stations.length;
   this.seekNext();
  },'Seek next available station');
  const close=button('Close',()=>{details.open=false;this.canvas.focus();},'Back to cockpit');
  const heading=document.createElement('strong');heading.textContent='Detroit radio';
  details.append(summary,heading,bank,this.status,this.list,volumeLabel,label,this.remove,this.seek,stop,close);
  details.ontoggle=()=>{if(!details.open)this.libraryOpen=false;};
  this.root.onkeydown=e=>{
   if(e.key==='Escape'){e.preventDefault();details.open=false;this.canvas.focus();}
   if(!['KeyW','KeyA','KeyS','KeyD'].includes(e.code))e.stopPropagation();
  };
  this.root.append(details,prev,this.play,next);document.body.append(this.root);
  this.root.addEventListener('pointerdown',e=>e.stopPropagation());
  this.root.addEventListener('click',e=>e.stopPropagation());
  document.getElementById('belle-audio-mute')?.addEventListener('click',this.onMute);
  document.addEventListener('visibilitychange',this.onVisibility);
  window.addEventListener('pagehide',this.onPageHide);
  this.syncList();this.sync();
 }
 private syncList(){this.list.replaceChildren(...this.tracks.map((t,i)=>new Option(t.name,String(i))));}
 private seekNext(){
  this.index=this.index>=stations.length?0:(this.index+1)%stations.length;
  this.transport.select(this.tracks[this.index],true);
 }
 private sync(){
  const {signal,identity,track}=this.transport,st=track.station;
  if(this.seekRemaining&&signal==='Signal lost'&&--this.seekRemaining>0){
   queueMicrotask(()=>{if(this.seekRemaining)this.seekNext();});
   return;
  }
  if(signal!=='Ready'&&signal!=='Tuning')this.seekRemaining=0;
  this.seek.textContent=this.seekRemaining?'Cancel':'Seek';
  this.seek.setAttribute('aria-pressed',String(!!this.seekRemaining));
  this.face.sync(track,signal);
  this.broadcast=st?{station:st,state:signal,identity:identity||st.id}:null;
  this.list.value=String(this.index);this.remove.hidden=!!st;
  this.play.textContent=this.playing?'Pause':signal==='Signal lost'?'Retry':'Play';
  this.play.setAttribute('aria-pressed',String(this.playing));
  this.title.textContent=signal==='Signal lost'?signal:track.name;
  this.status.textContent=st?st.call+' · '+st.frequency+' · '+signal+'\n'+(identity||st.name)+' · '+st.id:signal+' · '+track.name;
  this.presets.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===this.index)));
 }
 private async unlock(){
  if(!this.context){
   this.context=new AudioContext();
   const source=this.context.createMediaElementSource(this.player),compressor=this.context.createDynamicsCompressor();
   compressor.threshold.value=-18;compressor.knee.value=18;compressor.ratio.value=5;compressor.attack.value=.005;compressor.release.value=.25;
   this.output=this.context.createGain();this.output.gain.value=0;
   this.face.connect(this.context,this.output);
   this.speaker=new TrunkSpeakerBus(this.context,'HRTF');
   source.connect(compressor);compressor.connect(this.output);this.output.connect(this.speaker.input);
   this.speaker.output.connect(this.context.destination);this.speaker.setFrame(this.trunkFrame);this.level();
  }
  await this.context.resume();
 }
 private saveVolume(){try{localStorage.setItem('belle-radio-volume',this.volume.value);}catch{}this.level();}
 private level(){if(this.context&&this.output)this.output.gain.setTargetAtTime(radioLevel(Number(this.volume.value),this.hazard)*(this.submerged?.64:1),this.context.currentTime,.12);}
 private toggle(){this.transport.toggle();if(!this.root.closest('dialog'))this.canvas.focus();}
 private select(index:number,play?:boolean){
  this.seekRemaining=0;
  this.index=(index+this.tracks.length)%this.tracks.length;
  this.transport.select(this.tracks[this.index],play);
 }
 get playing(){return this.transport.playing;}
 receiver(vehicle:string){this.face.update(vehicle,this.playing);}
 snapshot(){return{title:this.title.textContent||'',playing:this.playing,volume:Number(this.volume.value),count:this.tracks.length};}
 command(action:CockpitRadioAction){
  if(action==='library'){
   if(!this.root.closest('#river-pilot')){this.libraryOpen=true;this.present(true);}
   this.details.open=true;
  }
  else if(action==='toggle')this.toggle();
  else if(action==='previous'||action==='next')this.select(this.index+(action==='next'?1:-1));
  else{this.volume.value=String(Math.max(0,Math.min(1,Number(this.volume.value)+(action==='louder'?.1:-.1))));this.saveVolume();}
 }
 private present(visible:boolean){
  this.raceDocked=syncRaceRadioDock(this.root,this.menu,document.body.classList.contains('island-trial'),this.libraryOpen);
  this.root.classList.toggle('cockpit-library',this.cockpit&&this.libraryOpen&&!this.raceDocked);
  this.root.classList.toggle('cockpit-tuner',this.cockpit&&!this.libraryOpen&&!this.raceDocked);
  const hide=!visible;
  if(this.root.hidden!==hide)this.root.hidden=hide;
 }
 private warm(){
  if(this.warmed)return;this.warmed=true;
  const prepare=()=>{
   if(!this.root.isConnected||!this.mounted||this.sleeping){this.warmed=false;return;}
   void fetch('./belle/detroit-stations.json',{cache:'no-cache'}).then(r=>r.ok?r.json():null)
    .then(data=>refreshStreams(this.tracks,data)).catch(()=>{});
   for(const station of stations){
    const hint=document.createElement('link');hint.rel='preconnect';hint.crossOrigin='anonymous';
    hint.href=new URL(station.url).origin;document.head.append(hint);this.hints.push(hint);
   }
  };
  if(typeof requestIdleCallback==='function')requestIdleCallback(prepare);else setTimeout(prepare,500);
 }
 update(visible:boolean,paused:boolean,hazard=false,cockpit=false,mounted=true,sub?:HTMLElement){
  this.cockpit=cockpit;this.mounted=mounted;
  if(sub){
   this.receiver(sub.dataset.craft??'silver');
   (sub as HTMLDialogElement & {vehicleRadio:RideRadio}).vehicleRadio=this;
   if(this.root.parentElement!==sub){
    sub.append(this.root);this.libraryOpen=false;this.details.open=false;
    this.root.classList.remove('cockpit-tuner','cockpit-library','race-menu-radio');
   }
   if(this.root.hidden===visible)this.root.hidden=!visible;
  }else this.present(visible);
  const submerged=sub?.dataset.waterMode==='submerged';
  this.sleeping=!visible||paused||document.hidden;
  if(mounted&&!this.sleeping&&!this.warmed)this.warm();
  this.transport.suspend(this.sleeping||((!mounted||this.distant)&&!!this.transport.track.station));
  if(hazard!==this.hazard||submerged!==this.submerged){this.hazard=hazard;this.submerged=submerged;this.level();}
 }
 setTrunkSpeaker(frame:TrunkSpeakerFrame|null){
  this.distant=!!frame&&outOfRange(frame.source,frame.listener);
  this.trunkFrame=frame;this.speaker?.setFrame(frame);
 }
 capture(){return this.speaker?.capture();}
 dispose(){
  this.face.dispose();
  document.getElementById('belle-audio-mute')?.removeEventListener('click',this.onMute);
  document.removeEventListener('visibilitychange',this.onVisibility);window.removeEventListener('pagehide',this.onPageHide);
  this.transport.dispose();this.tracks.forEach(t=>{if(!t.station)URL.revokeObjectURL(t.url);});
  this.tracks=[];this.hints.forEach(h=>h.remove());this.root.remove();this.speaker?.dispose();void this.context?.close();
 }
}
