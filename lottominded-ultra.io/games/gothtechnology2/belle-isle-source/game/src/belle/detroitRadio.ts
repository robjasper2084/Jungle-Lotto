export type Station={name:string;call:string;frequency:string;id:string;url:string};
export type Track={name:string;url:string;station?:Station};
export const detroitDispatchPlayer='https://www.broadcastify.com/listen/feed/13671';

// Personal receiver input is session-only. A provider's public listening
// page is a navigation target, never a media URL or a stream to proxy.
export function scannerTrack(input:string):Track|null{
 try{
  const u=new URL(input);
  const local=['localhost','127.0.0.1','[::1]'].includes(u.hostname);
  if((u.protocol!=='https:'&&!(local&&u.protocol==='http:'))||u.username||u.password||
    /(^|\.)broadcastify\.com\.?$/i.test(u.hostname))return null;
  return {name:'Police scanner',url:u.href,
   station:{name:'Personal receiver',call:'SCAN',frequency:'Dispatch',id:'AUX',url:u.href}};
 }catch{return null;}
}
export const stations:Station[]=[
 {name:'Detroit Public Radio',call:'WDET',frequency:'101.9 FM',id:'4550',url:'https://ais-sa15.cdnstream1.com/4550_128.mp3'},
 {name:'Detroit hip-hop and R&B',call:'WJLB',frequency:'97.9 FM',id:'1141',url:'https://stream.revma.ihrhls.com/zc1141'},
 {name:'Newsradio',call:'WWJ',frequency:'950 AM',id:'WWJAM',url:'https://live.amperwave.net/direct/audacy-wwjamaac-imc'},
 {name:'News Talk',call:'WJR',frequency:'760 AM',id:'WJRAM',url:'https://playerservices.streamtheworld.com/api/livestream-redirect/WJRAMAAC.aac'},
 {name:'The Ticket',call:'WXYT',frequency:'97.1 FM',id:'WXYTFM',url:'https://live.amperwave.net/direct/audacy-wxytfmaac-imc'},
];
// A deployed address change applies on the next tune. Ignore invalid or
// missing entries so a bad manifest cannot interrupt an active broadcast.
export function refreshStreams(tracks:Track[],manifest:unknown){
 if(!Array.isArray(manifest))return;
 for(const track of tracks){
  if(!track.station)continue;
  const url=manifest.find(s=>s?.call===track.station!.call)?.url;
  if(typeof url!=='string')continue;
  try{
   const parsed=new URL(url);
   if(parsed.protocol!=='https:'||parsed.username||parsed.password)continue;
   track.station={...track.station,url:parsed.href};track.url=parsed.href;
  }catch{}
 }
}
export function outOfRange(source:{x:number;y:number;z:number},listener:{x:number;y:number;z:number}){
 return (source.x-listener.x)**2+(source.y-listener.y)**2+(source.z-listener.z)**2>40**2;
}
export const radioLevel=(volume:number,hazard=false)=>Number.isFinite(volume)?Math.min(1,Math.max(0,volume))*(hazard?.15:.5):0;
export type Signal='Ready'|'Tuning'|'Live'|'Playing'|'Paused'|'Signal lost'|'Press Play'|'File unavailable';
export type Broadcast={station:Station;state:Signal;identity:string};

// One media element uses the browser's streaming decoder and the existing speaker bus.
// Stop live transfers on exit. A return to the vehicle tunes the current live edge.
export class RadioTransport{
 private media:HTMLAudioElement;
 private unlock:()=>Promise<void>;
 private notify:()=>void;
 private generation=0;
 private timer?:ReturnType<typeof setTimeout>;
 private metadata?:AbortController;
 private refresh?:ReturnType<typeof setTimeout>;
 private suspended=false;
 private requested=false;
 private disposed=false;
 track:Track;
 signal:Signal='Ready';
 identity='';
 constructor(media:HTMLAudioElement,track:Track,unlock:()=>Promise<void>,notify:()=>void){
  this.media=media;this.track=track;this.unlock=unlock;this.notify=notify;
  media.preload='none';media.crossOrigin='anonymous';
 }
 get playing(){return this.requested&&!this.suspended&&!this.disposed;}
 private state(signal:Signal){this.signal=signal;this.notify();}
 private stopStream(reset:boolean){
  clearTimeout(this.refresh);
  ++this.generation;clearTimeout(this.timer);this.metadata?.abort();this.metadata=undefined;
  const m=this.media;m.onplaying=m.onerror=m.onwaiting=m.onended=null;
  m.pause();
  if(reset&&m.hasAttribute('src')){m.removeAttribute('src');m.load();}
 }
 private async start(){
  if(!this.playing)return;
  const token=++this.generation,m=this.media,station=this.track.station;
  const failed=(denied=false)=>{
   if(token!==this.generation)return;
   this.requested=false;this.stopStream(true);
   this.state(denied?'Press Play':station?'Signal lost':'File unavailable');
  };
  const waiting=()=>{
   if(token!==this.generation||!station)return;
   if(this.signal!=='Tuning')this.state('Tuning');
   if(!this.timer)this.timer=setTimeout(()=>failed(),15000);
  };
  this.timer=undefined;waiting();
  try{
   await this.unlock();
   if(token!==this.generation)return;
   m.onwaiting=waiting;m.onerror=()=>failed();
   m.onended=()=>{if(token!==this.generation)return;if(station)failed();else this.ended();};
   m.onplaying=()=>{
    if(token!==this.generation)return;
    clearTimeout(this.timer);this.timer=undefined;this.state(station?'Live':'Playing');
    if(station?.call==='WJLB'&&!this.metadata){
     const poll=async()=>{
      if(token!==this.generation)return;
      const req=this.metadata=new AbortController(),timeout=setTimeout(()=>req.abort(),4500);
      let title='';
      try{
       const res=await fetch('https://api.iheart.com/api/v3/live-meta/stream/1141/currentTrackMeta',{signal:req.signal,credentials:'omit',cache:'no-store'});
       if(res.ok){
        const data=await res.json();
        if(typeof data.title==='string')title=[data.artist,data.title].filter(t=>typeof t==='string').join(' · ').slice(0,100);
       }
      }catch{}finally{clearTimeout(timeout);}
      if(token!==this.generation)return;
      if(title!==this.identity){this.identity=title;this.notify();}
      this.refresh=setTimeout(poll,30000);
     };
     void poll();
    }else if(station&&!['WWJ','WXYT','SCAN'].includes(station.call)&&!this.metadata){
     const request=this.metadata=new AbortController();
     const timeout=setTimeout(()=>request.abort(),4500);
     // Relays may omit or hide ICY headers. Preserve the station's published ID.
     void fetch(station.url,{method:'HEAD',signal:request.signal,credentials:'omit',cache:'no-store'})
      .then(response=>{
       const name=response.ok&&response.headers.get('icy-name')?.trim();
       if(name&&token===this.generation){this.identity=name.slice(0,48);this.notify();}
      }).catch(()=>{}).finally(()=>clearTimeout(timeout));
    }
   };
   if(!m.hasAttribute('src'))m.src=this.track.url;
   await m.play();
  }catch(error){failed((error as Error)?.name==='NotAllowedError');}
 }
 ended:()=>void=()=>this.pause();
 select(track:Track,play=this.requested){
  this.stopStream(true);this.track=track;this.identity='';this.requested=play;
  this.state(this.suspended&&play?'Paused':'Ready');if(this.playing)void this.start();
 }
 toggle(){
  if(this.disposed)return;
  if(this.requested){this.pause();return;}
  this.requested=true;
  if(this.suspended)this.state('Paused');else void this.start();
 }
 pause(){
  this.requested=false;this.stopStream(!!this.track.station);this.state('Paused');
 }
 suspend(value:boolean){
  if(value===this.suspended||this.disposed)return;
  this.suspended=value;if(!this.requested)return;
  if(value){this.stopStream(!!this.track.station);this.state('Paused');}
  else void this.start();
 }
 dispose(){this.disposed=true;this.requested=false;this.stopStream(true);}
}
