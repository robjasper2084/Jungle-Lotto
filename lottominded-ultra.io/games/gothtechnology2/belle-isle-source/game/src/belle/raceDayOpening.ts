// Remuxed from the 355s Race Day master without transcoding. Group the
// low-bitrate map frames, then start each request on a two-second keyframe.
const base='https://raw.githubusercontent.com/robjasper2084/Jungle-Lotto/e7017d5d72be1f082175e127730e49e61ad61af4/media/Race-Day/';
const parts=[0,2,8,...Array.from({length:171},(_,i)=>14+2*i)];
const mime='video/mp4; codecs="avc1.640020,mp4a.40.2"';
export function raceDayOpening(movie:HTMLVideoElement,ending:()=>boolean,continueMaster:()=>void){
 const Media=window.MediaSource??(window as Window&{ManagedMediaSource?:typeof MediaSource}).ManagedMediaSource;
 if(!Media?.prototype.addSourceBuffer||!Media.isTypeSupported(mime))return;
 if(!window.MediaSource)movie.disableRemotePlayback=true;
 const source=new Media();
 const url=URL.createObjectURL(source);
 let buffer:SourceBuffer|undefined,closed=false,busy=false,next=0;
 function dispose(){
  if(closed)return;
  closed=true;
  source.removeEventListener('sourceopen',open);
  movie.removeEventListener('timeupdate',fill);
  if(buffer){
   buffer.onupdateend=null;buffer.onerror=null;
   // Detach the buffered MP4 before releasing the video. A closed or
   // already-detached stream still gets normal object URL cleanup.
   if(source.readyState==='open')try{source.removeSourceBuffer(buffer);}catch{/* Already detached. */}
   buffer=undefined;
  }
  URL.revokeObjectURL(url);
 }
 function fallback(){
  if(!closed)continueMaster();
 }
 async function fill(){
  if(closed||!buffer||busy||buffer.updating||source.readyState!=='open')return;
  busy=true;
  try{
   if(next===parts.length){source.endOfStream();return;}
   // Keep a short seek margin and bound memory during sound-on playback.
   const time=movie.currentTime;
   if(buffer.buffered.length&&time-buffer.buffered.start(0)>18){
    buffer.remove(0,time-8);
    return;
   }
   if(parts[next]>time+12||(parts[next]>=32&&time<31&&ending()))return;
   const start=parts[next++];
   const file=start===0?'0.mp4':start+'.m4s';
   const url=start===0
    ?new URL((import.meta.env?.PROD?'./assets/reel/':'./src/belle/loadingShots/')+'race-day/'+file,document.baseURI).href
    :base+file;
   const response=await fetch(url,{priority:start===0?'high':'low'});
   if(!response.ok)throw Error('Missing Race Day segment');
   // Drain the single outstanding segment on Skip, but never append it or
   // schedule the next one after the player has released the decoder.
   const data=await response.arrayBuffer();
   if(!closed)buffer.appendBuffer(data);
  }catch{fallback();}
  finally{busy=false;}
 }
 function open(){
  try{
   buffer=source.addSourceBuffer(mime);
   source.duration=355;
   buffer.onupdateend=fill;
   buffer.onerror=fallback;
   movie.addEventListener('timeupdate',fill);
   void fill();
  }catch{fallback();}
 }
 source.addEventListener('sourceopen',open,{once:true});
 movie.src=url;
 return dispose;
}
