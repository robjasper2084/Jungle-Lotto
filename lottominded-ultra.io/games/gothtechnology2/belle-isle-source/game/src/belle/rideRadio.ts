import {syncRaceRadioDock} from './rideRadioDock.ts';
import type {CockpitRadioAction} from './cockpitRadio.ts';
import {TrunkSpeakerBus,type TrunkSpeakerFrame} from './cadillacAudio.ts';
import {stations,RadioTransport,radioLevel,refreshStreams,outOfRange,scannerTrack,detroitDispatchPlayer,type Track,type Broadcast} from './detroitRadio.ts';
import './rideMedia.css';
import {RadioFace} from './radioFace.ts';
import {RadioBass,bassDb,bassLimit} from './radioBass.ts';

export class RideRadio {
 private raceDocked=false;
 private dashboard?:()=>void;
 private menu=document.querySelector<HTMLElement>('#ride-menu nav');
 private cockpit=false;
 private libraryOpen=false;
 private details=document.createElement('details');
 private tracks:Track[]=stations.map(station=>({station,name:station.call+' · '+station.frequency,url:station.url}));
 private index=0;
 private player=new Audio();
 private context?:AudioContext;
 private output?:GainNode;
 private bass?:RadioBass;
 private bassGain=0;
 private speaker?:TrunkSpeakerBus;
 private trunkFrame:TrunkSpeakerFrame|null=null;
 private root=document.createElement('section');
 private face=new RadioFace(this.root);
 private play=document.createElement('button');
 private title=document.createElement('span');
 private list=document.createElement('select');
 private volume=document.createElement('input');
 private status=document.createElement('span');
 private scanner=document.createElement('section');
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
  summary.onclick=e=>{
   if(this.dashboard&&!details.open){e.preventDefault();this.dashboard();}
  };
  const button=(label:string,action:()=>void,title=label)=>{
   const b=document.createElement('button');b.type='button';b.textContent=label;b.setAttribute('aria-label',title);b.onclick=action;return b;
  };
  this.title.className='radio-track';
  this.play=button('Play',()=>this.toggle(),'Play or pause radio');
  const prev=button('‹',()=>this.select(this.index-1),'Previous track'),next=button('›',()=>this.select(this.index+1),'Next track');
  this.list.setAttribute('aria-label','Radio playlist');this.list.onchange=()=>this.select(Number(this.list.value));
  const bank=document.createElement('div');bank.className='detroit-presets';
  this.presets=stations.map((station,i)=>{
   const preset=button(station.call+'\n'+station.frequency+(station.call==='WXYT'?' · The Ticket':''),()=>this.tunePreset(i),'Listen to '+this.tracks[i].name+' '+station.name);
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
  const bassLabel=document.createElement('label'),bass=document.createElement('input'),readout=document.createElement('span');
  bassLabel.textContent='Bass ';bass.type='range';bass.min=String(-bassLimit);bass.max=String(bassLimit);bass.step='1';
  bass.setAttribute('aria-label','Radio bass');
  const showBass=(value:number)=>{
   this.bassGain=bassDb(value);bass.value=String(this.bassGain);
   readout.textContent=(this.bassGain>0?'+':'')+this.bassGain+' dB';
   bass.setAttribute('aria-valuetext',readout.textContent);
  };
  try{showBass(Number(localStorage.getItem('belle-radio-bass')));}catch{showBass(0);}
  bass.oninput=()=>{
   showBass(Number(bass.value));this.bass?.setGain(this.bassGain);
   try{localStorage.setItem('belle-radio-bass',bass.value);}catch{}
  };
  // Return driving keys after a drag. Keyboard adjustments keep slider focus.
  bass.onpointerup=()=>{if(this.dashboard)this.face.summary.focus({preventScroll:true});};
  bassLabel.append(readout,bass);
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
  this.scanner.className='dispatch-radio';this.scanner.hidden=true;
  const dispatch=document.createElement('a');
  dispatch.href=detroitDispatchPlayer;dispatch.target='_blank';dispatch.rel='noopener noreferrer';
  dispatch.textContent='Detroit Police Dispatch ↗';
  dispatch.setAttribute('aria-label','Detroit Police Dispatch · Open Broadcastify in a new tab');
  dispatch.onclick=()=>{this.seekRemaining=0;this.transport.pause();};
  const caption=document.createElement('strong');caption.textContent='Police scanner';
  const help=document.createElement('small');help.textContent='Opens Broadcastify in a new tab. Press Play there.';
  const form=document.createElement('div');form.hidden=true;form.id='personal-scanner';
  const url=document.createElement('input');url.type='url';url.placeholder='https://…';url.autocomplete='off';url.spellcheck=false;
  url.setAttribute('aria-label','Authorized scanner audio URL');
  const hint=document.createElement('small');hint.textContent='Use your own MP3 or AAC stream with cross-origin playback enabled. Kept in this session only.';
  const listen=button('Tune',()=>{
   const track=scannerTrack(url.value);
   if(!track){url.setCustomValidity('Enter an HTTPS audio URL or a local receiver address.');url.reportValidity();return;}
   this.seekRemaining=0;this.transport.select(track,true);
  },'Play scanner through car speakers');
  url.oninput=()=>url.setCustomValidity('');
  url.onkeydown=e=>{
   if(e.key==='Escape')return;
   e.stopPropagation();if(e.key==='Enter'){e.preventDefault();listen.click();}
  };
  const setup=button('My feed',()=>{
   form.hidden=!form.hidden;setup.setAttribute('aria-expanded',String(!form.hidden));
   if(!form.hidden)url.focus();
  },'Use my own scanner feed');
  setup.setAttribute('aria-expanded','false');setup.setAttribute('aria-controls',form.id);
  form.append(url,listen,hint);
  this.scanner.append(caption,dispatch,setup,help,form);
  details.append(summary,heading,bank,this.scanner,this.status,this.list,volumeLabel,bassLabel,label,this.remove,this.seek,stop,close);
  details.ontoggle=()=>{if(!details.open)this.libraryOpen=false;};
  this.root.onkeydown=e=>{
   if(this.dashboard)return; // The in-dash controls handle Escape and share driving keys.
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
  if(signal!=='Playing'&&signal!=='Live')this.speaker?.stopBass();
  if(this.seekRemaining&&signal==='Signal lost'&&--this.seekRemaining>0){
   queueMicrotask(()=>{if(this.seekRemaining)this.seekNext();});
   return;
  }
  if(signal!=='Ready'&&signal!=='Tuning')this.seekRemaining=0;
  this.seek.textContent=this.seekRemaining?'Cancel':'Seek';
  this.seek.setAttribute('aria-pressed',String(!!this.seekRemaining));
  this.face.sync(track,signal);
  this.broadcast=st?{station:st,state:signal,identity:identity||st.id}:null;
  const scanner=st?.call==='SCAN';
  this.list.hidden=scanner;this.list.value=scanner?'':String(this.index);this.remove.hidden=!!st;
  this.play.textContent=this.playing?'Pause':signal==='Signal lost'?'Retry':'Play';
  this.play.setAttribute('aria-pressed',String(this.playing));
  this.title.textContent=signal==='Signal lost'?signal:track.name;
  this.status.textContent=st?st.call+' · '+st.frequency+' · '+signal+'\n'+(identity||st.name)+' · '+st.id:signal+' · '+track.name;
  this.presets.forEach((b,i)=>b.setAttribute('aria-pressed',String(!scanner&&i===this.index)));
 }
 private async unlock(){
  if(!this.context){
   this.context=new AudioContext();
   const source=this.context.createMediaElementSource(this.player),compressor=this.context.createDynamicsCompressor();
   compressor.threshold.value=-18;compressor.knee.value=18;compressor.ratio.value=5;compressor.attack.value=.005;compressor.release.value=.25;
   this.output=this.context.createGain();this.output.gain.value=0;
   this.face.connect(this.context,this.output);
   this.speaker=new TrunkSpeakerBus(this.context,'HRTF');
   this.bass=new RadioBass(this.context,this.bassGain);
   source.connect(this.bass.shelf);this.bass.shelf.connect(compressor);
   compressor.connect(this.output);this.output.connect(this.speaker.input);
   this.speaker.output.connect(this.context.destination);this.speaker.setFrame(this.trunkFrame);this.level();
  }
  await this.context.resume();
 }
 private saveVolume(){try{localStorage.setItem('belle-radio-volume',this.volume.value);}catch{}this.level();}
 private level(){if(!this.volumeLevel)this.speaker?.stopBass();if(this.context&&this.output)this.output.gain.setTargetAtTime(radioLevel(Number(this.volume.value),this.hazard)*(this.submerged?.64:1),this.context.currentTime,.12);}
 private toggle(){this.transport.toggle();if(!this.root.closest('dialog'))this.canvas.focus();}
 private select(index:number,play?:boolean){
  this.seekRemaining=0;
  this.index=(index+this.tracks.length)%this.tracks.length;
  this.transport.select(this.tracks[this.index],play);
 }
 // The car head unit shares playback, scanner selection and the meter with every other receiver.
 setDashboard(open?:()=>void){
  if(this.dashboard===open)return;
  this.dashboard=open;
  this.root.classList.toggle('in-dash',!!open);
  this.face.summary.title=open?'Open dashboard controls':'Open radio presets and volume';
 }
 get libraryVisible(){return this.details.open;}
 closeLibrary(){this.details.open=false;this.libraryOpen=false;}
 get levels(){return this.face.levels;}
 get signal(){return this.transport.signal;}
 get trackName(){return this.transport.track.name;}
 get volumeLevel(){return Number(this.volume.value);}
 tunePreset(index:number){if(stations[index])this.select(index,true);}
 get playing(){return this.transport.playing;}
 receiver(vehicle:string){
  const car=vehicle==='chrysler'||vehicle==='cadillac'||vehicle==='hydraulic-cadillac'||vehicle==='car';
  if(this.scanner.hidden===car)this.scanner.hidden=!car;
  if(!car&&this.transport.track.station?.call==='SCAN')this.select(this.index,false);
  this.face.update(vehicle,this.playing);
 }
 snapshot(){return{title:this.title.textContent||'',playing:this.playing,volume:Number(this.volume.value),count:this.tracks.length};}
 command(action:CockpitRadioAction){
  if(action==='library'){
   if(!this.root.closest('#river-pilot')){this.libraryOpen=true;this.present(true);}
   this.details.open=true;
   if(this.dashboard)this.face.summary.focus();
  }
  else if(action==='toggle')this.toggle();
  else if(action==='previous'||action==='next')this.select(this.index+(action==='next'?1:-1));
  else{this.volume.value=String(Math.max(0,Math.min(1,Number(this.volume.value)+(action==='louder'?.1:-.1))));this.saveVolume();}
 }
 private present(visible:boolean){
  this.raceDocked=syncRaceRadioDock(this.root,this.menu,document.body.classList.contains('island-trial'),this.libraryOpen);
  this.root.classList.toggle('cockpit-library',(this.cockpit||!!this.dashboard)&&this.libraryOpen&&!this.raceDocked);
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
 trunkBass(active:boolean,inside:boolean,effects:number){
  const enabled=active&&this.playing&&this.volumeLevel>0&&(this.signal==='Playing'||this.signal==='Live');
  return this.speaker?.trunkBass(this.player,enabled,inside,effects)??0;
 }
 capture(){return this.speaker?.capture();}
 dispose(){
  this.face.dispose();
  this.bass?.dispose();this.bass=undefined;
  document.getElementById('belle-audio-mute')?.removeEventListener('click',this.onMute);
  document.removeEventListener('visibilitychange',this.onVisibility);window.removeEventListener('pagehide',this.onPageHide);
  this.transport.dispose();this.tracks.forEach(t=>{if(!t.station)URL.revokeObjectURL(t.url);});
  this.tracks=[];this.hints.forEach(h=>h.remove());this.root.remove();this.speaker?.dispose();void this.context?.close();
 }
}
