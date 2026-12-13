import {shots,shuffle,read,write,zoneKey} from './loadingDirector.ts';
import './loadingFilm.css';
const base=import.meta.env.VITE_REEL_BASE;
const assets={
 harbor:new URL(base+'harbor.mp4',document.baseURI).href,
 grove:new URL(base+'grove.mp4',document.baseURI).href,
 sprint:new URL(base+'sprint.mp4',document.baseURI).href,
 city:new URL(base+'city.mp4',document.baseURI).href
};
// Native iPad playback emits ended once per shot. Only overlap the island
// assembly, and keep the full handoff as the fallback for Skip or no motion.
export async function waitForIslandAssembly(video:HTMLVideoElement|null,handoff:Promise<void>){
 if(!video)return handoff;
 let next!:()=>void;
 const chapter=new Promise<void>(resolve=>{next=()=>resolve();});
 video.addEventListener('ended',next);
 try{await Promise.race([chapter,handoff]);}
 finally{video.removeEventListener('ended',next);}
}
export function loadingFilm(screen:HTMLElement){
 const prefs=navigator as Navigator&{connection?:{saveData:boolean}};
 const query=new URLSearchParams(location.search);
 const meadow=query.get('loading')==='preserve';
 const order=shuffle(meadow?'preserve':read(zoneKey),meadow?'':read('belle-last-shot'));
 let recovering=false;
 try{recovering=Date.now()-Number(sessionStorage.getItem('belle-gpu-retry'))<15000}catch{}
 const count=query.get('reel')==='short'?1:order.length;
 let worker:Worker|undefined,video:HTMLVideoElement|undefined,title:HTMLElement|undefined;
 let skip:HTMLButtonElement|undefined;
 let ended=false,paused=false,index=0,native=false,done=false,started=false,waiting=false;
 const ipad=navigator.maxTouchPoints>1&&(/iPad/i.test(navigator.userAgent)||navigator.platform==='MacIntel');
 let nextFetch:AbortController|undefined,nextClip:Blob|undefined,currentUrl:string|undefined;
 function clearChapter(){
  nextFetch?.abort();nextFetch=undefined;nextClip=undefined;
  if(currentUrl){URL.revokeObjectURL(currentUrl);currentUrl=undefined;}
 }
 // Use a single native decoder. Fetch only the next compressed chapter once
 // playback starts. A slow or failed prefetch falls back to its original URL.
 function bufferNext(){
  if(done||!video||paused||document.hidden||nextFetch||index+1>=count)return;
  const job=nextFetch=new AbortController();
  void fetch(assets[order[index+1]],{signal:job.signal,priority:'low'}).then(async response=>{
   if(!response.ok)return;
   const clip=await response.blob();
   if(job===nextFetch&&clip.size)nextClip=clip.slice(0,clip.size,'video/mp4');
  }).catch(()=>{/* Optional prefetch. The native player can request the file. */});
 }
 let watchdog=0,resolve!:()=>void;
 const complete=new Promise<void>(r=>{resolve=r});
 function label(i:number){
  if(!title||!order[i])return;
  index=i;
  title.textContent=shots[order[i]];
  screen.dataset.shot=order[i];
 }
 function play(){
  if(!video||done)return;
  if(paused||document.hidden)video.pause();
  else if(started)void video.play().catch(()=>handoff());
 }
 function release(){
  worker?.terminate();worker=undefined;
  if(video){
   video.onerror=null;video.onended=null;video.onplaying=null;
   video.pause();video.removeAttribute('src');video.srcObject=null;video.load();video.remove();video=undefined;
  }
  clearChapter();
  title?.remove();title=undefined;screen.classList.remove('film-visible');
  delete screen.dataset.shot;document.removeEventListener('visibilitychange',play);
 }
 function handoff(){
  if(done)return;
  done=true;clearTimeout(watchdog);skip?.remove();
  if(video){
   video.pause();
   // Read before releasing the decoder. These are browser counters, not an FPS estimate.
   const q=video.getVideoPlaybackQuality?.();
   if(q)screen.dataset.filmFrames=q.totalVideoFrames+'/'+q.droppedVideoFrames;
  }
  screen.classList.add('bridge-cover');
  release();resolve();
 }
 function fallback(){
  if(!video||done)return;
  if(currentUrl){
   clearChapter();started=false;video.src=assets[order[index]];return;
  }
  if(native){handoff();return;}
  native=true;worker?.terminate();worker=undefined;
  if(video.srcObject)video.srcObject=null;
  if(ipad)video.onplaying=bufferNext;
  const next=(i:number)=>{
   if(!video||done)return;
   if(i>=count){handoff();return}
   const clip=nextClip;clearChapter();
   started=false;label(i);
   if(clip)currentUrl=URL.createObjectURL(clip);
   video.src=currentUrl??assets[order[i]];
  };
  video.onended=()=>next(index+1);
  next(index);
 }
 function begin(){
  if(recovering||ended||done||video||paused||prefs.connection?.saveData)return;
  video=document.createElement('video');video.className='loading-film';
  video.crossOrigin='anonymous';video.muted=true;video.playsInline=true;video.preload='auto';video.disablePictureInPicture=true;
  video.setAttribute('aria-hidden','true');
  title=document.createElement('div');title.className='loading-take';title.setAttribute('aria-hidden','true');
  screen.prepend(video,title);label(0);
  skip=document.createElement('button');skip.type='button';skip.textContent='Skip scenes';
  skip.id='skip-scenes';skip.onclick=handoff;
  screen.querySelector('#startup-motion')?.before(skip);
  video.oncanplay=()=>{
   if(!video||done||started)return;
   // Establish a visible composited video layer before starting the media clock.
   screen.classList.add('film-visible');started=true;write('belle-last-shot',order[0]);
   // Let the decoder prime at frame zero, then start late in a display
   // interval. Starting at the paint boundary can skip frame one in Chrome.
   // Keep the encoded timestamps and playback rate untouched.
   const source=video,chapter=index;
   setTimeout(()=>requestAnimationFrame(a=>requestAnimationFrame(b=>{
    const interval=b>a?Math.min(1000/60,b-a):1000/60;
    setTimeout(()=>{
     if(video===source&&index===chapter)play();
    },Math.round(interval*2/3));
   })),180);
  };
  video.ontimeupdate=()=>{
   if(!video||done||native)return;
   const next=Math.min(count-1,Math.floor(video.currentTime/7));
   if(index!==next)label(next);
  };
  video.onended=handoff;video.onerror=fallback;
  document.addEventListener('visibilitychange',play);
  // No decoder, background suspension or stalled transfer may hold play hostage.
  watchdog=window.setTimeout(handoff,count*7000+16000);
  // iPad Safari can advertise worker MSE but leave the replacement MP4
  // stuck at HAVE_NOTHING. Start with the original file on a fresh element.
  if(ipad){fallback();return;}
  try{
   if(!('MediaSource' in window)||!Reflect.get(MediaSource,'canConstructInDedicatedWorker')||
      !MediaSource.isTypeSupported('video/mp4; codecs="avc1.64002a"')){fallback();return}
   worker=new Worker(new URL('./loadingWorker.js',import.meta.url),{type:'module'});
   worker.onerror=fallback;
   worker.onmessage=({data})=>{
    if(!video||done||native)return;
    if(data.failed){fallback();return;}
    try{video.srcObject=data.handle}catch{fallback()}
   };
   worker.postMessage(order.slice(0,count).map(k=>assets[k]));
  }catch{fallback()}
 }
 return {
  // Choosing a ride during the splash uses the same decoder cleanup as Skip.
  // Full island shader preparation still waits for the cover paint.
  skip:handoff,
  async prepareGraphics(){
   waiting=true;
   if(!video||paused||document.hidden)handoff();
   await complete;
   // Give the bridge plate a paint before the full island warmup.
   if(!document.hidden)await new Promise<void>(r=>setTimeout(r,80));
  },
  motion(off:boolean){
   paused=off;if(ended||done)return;
   if(!video&&!paused)begin();else play();
   if(waiting&&paused)setTimeout(()=>{if(paused)handoff()},850);
  },
  finish(fade=true){
   ended=true;handoff();
   if(fade&&!paused)setTimeout(()=>screen.classList.remove('bridge-cover'),1600);
   else screen.classList.remove('bridge-cover');
  }
 };
}

// Snapshot only when leaving the title, synchronously after the WebGL draw.
// The player never waits for decoding, a scene boundary, or a second renderer.
export function entryDissolve(){
 let frame:HTMLCanvasElement|undefined;
 function remove(){
  frame?.remove();frame=undefined;document.body.classList.remove('entry-dissolve');
 }
 return {remove,draw(canvas:HTMLCanvasElement,title:boolean){
  if(!title){
   if(frame&&!frame.classList.contains('entry-out')){
    const old=frame;frame.classList.add('entry-out');setTimeout(()=>{if(frame===old)remove()},520);
   }
   return;
  }
  if(frame||!canvas.width||!canvas.height)return;
  frame=document.createElement('canvas');frame.className='entry-frame';frame.setAttribute('aria-hidden','true');
  const scale=Math.min(1,1536/Math.max(canvas.width,canvas.height));
  frame.width=Math.round(canvas.width*scale);frame.height=Math.round(canvas.height*scale);
  const ctx=frame.getContext('2d');if(!ctx){remove();return;}
  ctx.drawImage(canvas,0,0,frame.width,frame.height);
  document.body.append(frame);document.body.classList.add('entry-dissolve');
  const old=frame;setTimeout(()=>{if(frame===old)remove()},2100);
 }};
}
