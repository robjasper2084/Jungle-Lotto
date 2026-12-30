import {chapterSeconds,changesLocation,loadingStory,type Shot} from './loadingDirector.ts';
import {reelAudio} from './reelAudio.ts';
import {raceDayOpening} from './raceDayOpening.ts';
import './loadingFilm.css';
const base=import.meta.env.VITE_REEL_BASE;
const assets:Record<Shot,string>={
 'pier-call':new URL(base+'pier-call.mp4',document.baseURI).href,
 'starting-line':new URL(base+'starting-line.mp4',document.baseURI).href,
 'tower-run':new URL(base+'tower-run.mp4',document.baseURI).href,
 'skyward':new URL(base+'skyward.mp4',document.baseURI).href,
 'golden-hour':new URL(base+'golden-hour.mp4',document.baseURI).href,
 'rendezvous':new URL(base+'rendezvous.mp4',document.baseURI).href,
 'night-crossing':new URL(base+'night-crossing.mp4',document.baseURI).href,
 'bridge-lights':new URL(base+'bridge-lights.mp4',document.baseURI).href,
 'shutter-rush':new URL(base+'shutter-rush.mp4',document.baseURI).href,
 'river-life':new URL(base+'river-life.mp4',document.baseURI).href,
 'first-frame':new URL(base+'first-frame.mp4',document.baseURI).href,
 'motorcade':new URL(base+'motorcade.mp4',document.baseURI).href,
 'bridge-convoy':new URL(base+'bridge-convoy.mp4',document.baseURI).href,
 'deer-camera':new URL(base+'deer-camera.mp4',document.baseURI).href,
 'cast-off':new URL(base+'cast-off.mp4',document.baseURI).href,
 'wake-pack':new URL(base+'wake-pack.mp4',document.baseURI).href,
 'river-escort':new URL(base+'river-escort.mp4',document.baseURI).href,
 'twin-dive':new URL(base+'twin-dive.mp4',document.baseURI).href,
 'river-depths':new URL(base+'river-depths.mp4',document.baseURI).href,
 'surfacing':new URL(base+'surfacing.mp4',document.baseURI).href,
 'race-camera':new URL(base+'race-camera.mp4',document.baseURI).href,
 'photo-finish':new URL(base+'photo-finish.mp4',document.baseURI).href,
 'caddy-camera':new URL(base+'caddy-camera.mp4',document.baseURI).href,
 'hydraulics':new URL(base+'hydraulics.mp4',document.baseURI).href,
 'fountain-turn':new URL(base+'fountain-turn.mp4',document.baseURI).href,
 'island-bank':new URL(base+'island-bank.mp4',document.baseURI).href,
 'homebound':new URL(base+'homebound.mp4',document.baseURI).href,
 'last-frame':new URL(base+'last-frame.mp4',document.baseURI).href,
 'three-wheel':new URL(base+'three-wheel.mp4',document.baseURI).href,
 formation:new URL(base+'formation.mp4',document.baseURI).href,
 'bridge-chase':new URL(base+'bridge-chase.mp4',document.baseURI).href,
 'meadow-gate':new URL(base+'meadow-gate.mp4',document.baseURI).href,
 'club-docks':new URL(base+'club-docks.mp4',document.baseURI).href,
 'park-bike':new URL(base+'park-bike.mp4',document.baseURI).href,
 'fountain-jet':new URL(base+'fountain-jet.mp4',document.baseURI).href,
 'bridge-flight':new URL(base+'bridge-flight.mp4',document.baseURI).href,
 'fountain-flight':new URL(base+'fountain-flight.mp4',document.baseURI).href,
 'glasshouse':new URL(base+'glasshouse.mp4',document.baseURI).href,
 'last-light':new URL(base+'last-light.mp4',document.baseURI).href,
 'lift-off':new URL(base+'lift-off.mp4',document.baseURI).href,
 'jet-ski':new URL(base+'jet-ski.mp4',document.baseURI).href,
 'one-wheel':new URL(base+'one-wheel.mp4',document.baseURI).href,
 'speedboat':new URL(base+'speedboat.mp4',document.baseURI).href,
 'jetson':new URL(base+'jetson.mp4',document.baseURI).href,
 'launch-dive':new URL(base+'launch-dive.mp4',document.baseURI).href,
 'surface-run':new URL(base+'surface-run.mp4',document.baseURI).href,
 'bridge-approach':new URL(base+'bridge-approach.mp4',document.baseURI).href,
 onboard:new URL(base+'onboard.mp4',document.baseURI).href,
 harbor:new URL(base+'harbor.mp4',document.baseURI).href,
 grove:new URL(base+'grove.mp4',document.baseURI).href,
 sprint:new URL(base+'sprint.mp4',document.baseURI).href,
 city:new URL(base+'city.mp4',document.baseURI).href
};
export function automaticOpening(query:URLSearchParams){
 return !query.has('story')&&!query.has('reel')&&query.get('loading')!=='preserve';
}
// Only overlap island assembly. Native iPad playback can also wait one
// chapter. Skip and reduced motion retain the cover-paint handoff.
export async function waitForIslandAssembly(video:HTMLVideoElement|null,handoff:Promise<void>,automatic=false){
 if(!video)return handoff;
 // The visible coastline already covers assembly. The decoder still hands
 // off at a chapter boundary before the main warmup.
 if(automatic&&!document.hidden)return;
 let next!:()=>void;
 const chapter=new Promise<void>(resolve=>{next=()=>resolve();});
 video.addEventListener('ended',next);
 try{await Promise.race([chapter,handoff]);}
 finally{video.removeEventListener('ended',next);}
}
export function loadingFilm(screen:HTMLElement){
 const prefs=navigator as Navigator&{connection?:{saveData:boolean}};
 const query=new URLSearchParams(location.search);
 // The complete master includes the map, scene titles and Jasper's final mix.
 // Keep the separate clips for requested alternate stories and short previews.
 const raceDay=screen.dataset.opening==='race-day'&&query.get('loading')!=='preserve'&&
  (!query.has('story')||query.get('story')==='race-day')&&(!query.has('reel')||query.get('reel')==='full');
 const historyKey='belle-opening-story';
 let previous='';
 try{previous=localStorage.getItem(historyKey)??''}
 catch{try{previous=sessionStorage.getItem(historyKey)??''}catch{/* Private browsing. */}}
 const {id,titles,order,rotate}=loadingStory(raceDay?new URLSearchParams('story=race-day'):query,previous);
 // MediaSource concatenates the clips. Native playback restarts the clock
 // for each file. Build cue points from this cut, including preview links.
 const starts=[0];
 for(let i=1;i<order.length;i++)starts.push(starts[i-1]+chapterSeconds(order[i-1]));
 let recovering=false;
 try{recovering=Date.now()-Number(sessionStorage.getItem('belle-gpu-retry'))<15000}catch{}
 const count=order.length;
 let worker:Worker|undefined,video:HTMLVideoElement|undefined,title:HTMLElement|undefined;
 let skip:HTMLButtonElement|undefined,movieSound:HTMLButtonElement|undefined;
 let ended=false,paused=false,index=0,native=false,done=false,started=false,waiting=false;
 const ipad=navigator.maxTouchPoints>1&&(/iPad/i.test(navigator.userAgent)||navigator.platform==='MacIntel');
 // The default muted tablet intro can finish its opening verse while
 // the island is still assembling. Keep explicit cuts and sound-on playback.
 const tabletIntro=ipad&&raceDay&&automaticOpening(query);
 let finishChapter=tabletIntro;
 let nextFetch:AbortController|undefined,nextClip:Blob|undefined,currentUrl:string|undefined;
 let releaseOpening:(()=>void)|undefined;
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
 // Three five-second sweeps of the original SVG coastline. Buffer the bridge
 // concurrently, counting only time spent in the visible, running opening.
 let traceRemaining=15000,traceTimer=0,traceStart=0,firstPaint=0;
 let sound:ReturnType<typeof reelAudio>|undefined,veil:HTMLElement|undefined,frame=0;
 function position(){
  if(traceRemaining)return {shot:'map' as const,seconds:(15000-traceRemaining+(traceTimer?performance.now()-traceStart:0))/1000,
   next:order[0],playing:!paused&&!document.hidden};
  return {shot:order[index],seconds:(video?.currentTime??0)-(native?0:starts[index]),next:order[index+1],
   playing:!!video&&started&&!video.paused&&!paused&&!document.hidden&&video.readyState>=3};
 }
 // Dip at changes of location. Keep action cuts continuous with one decoder.
 function frameCue(_now:number,meta:VideoFrameCallbackMetadata){
  if(!video||!veil)return;
  let i=index;
  if(!native)while(i+1<count&&meta.mediaTime>=starts[i+1])i++;
  const elapsed=meta.mediaTime-(native?0:starts[i]),remaining=chapterSeconds(order[i])-elapsed;
  const fadeIn=i>0&&changesLocation(order[i])?1-elapsed/.32:0;
  const fadeOut=i+1<count&&changesLocation(order[i+1])?1-remaining/.31:0;
  const opacity=String(Math.max(0,Math.min(.93,Math.max(fadeIn,fadeOut))));
  if(veil.style.opacity!==opacity)veil.style.opacity=opacity;
  frame=video.requestVideoFrameCallback(frameCue);
 }
 function updateTrace(){
  if(traceTimer){
   clearTimeout(traceTimer);traceTimer=0;
   traceRemaining=Math.max(0,traceRemaining-(performance.now()-traceStart));
  }
  if(!video||done||paused||document.hidden)return;
  if(!traceRemaining){showChapter();return;}
  traceStart=performance.now();
  traceTimer=window.setTimeout(()=>{
   traceTimer=0;traceRemaining=0;
   watchProgress();showChapter();
  },traceRemaining);
 }
 function watchProgress(){
  clearTimeout(watchdog);
  if(video&&!done&&!paused&&!document.hidden&&!traceRemaining)watchdog=window.setTimeout(handoff,16000);
 }
 function label(i:number){
  if(!title||!order[i])return;
  index=i;
  const card=titles[order[i]];
  title.classList.remove('on-screen');
  title.dataset.place=card?.[0]??'';
  title.textContent=card?.[1]??'';
  screen.dataset.shot=order[i];
 }
 function play(){
  if(!video||done)return;
  if(traceRemaining)updateTrace();
  watchProgress();
  if(paused||document.hidden){video.pause();sound?.stop();}
  else{
   if(raceDay&&!started&&video.readyState>=3){screen.classList.add('film-visible');started=true;}
   if(started)void video.play().catch(error=>{if(error.name!=='AbortError')handoff();});
   else sound?.sync();
  }
 }
 function release(){
  releaseOpening?.();releaseOpening=undefined;
  if(movieSound){movieSound.onclick=null;movieSound.remove();movieSound=undefined;}
  if(firstPaint)cancelAnimationFrame(firstPaint);
  clearTimeout(traceTimer);
  worker?.terminate();worker=undefined;
  if(sound&&video)video.removeEventListener('playing',sound.sync);
  sound?.dispose();sound=undefined;veil?.remove();veil=undefined;
  if(video){
   if(frame)video.cancelVideoFrameCallback(frame);
   video.onwaiting=null;video.onpause=null;video.oncanplay=null;video.ontimeupdate=null;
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
  video.onended=()=>finishChapter?handoff():next(index+1);
  next(index);
 }
 function showChapter(){
  if(!video||done||started||traceRemaining||video.readyState<3)return;
  // Establish a visible composited video layer before starting the media clock.
  screen.classList.add('film-visible');started=true;label(index);
  // Let the decoder prime at frame zero, then start late in a display interval.
  const source=video,chapter=index;
  setTimeout(()=>requestAnimationFrame(a=>requestAnimationFrame(b=>{
   const interval=b>a?Math.min(1000/60,b-a):1000/60;
   setTimeout(()=>{
    if(video===source&&index===chapter)play();
   },Math.round(interval*2/3));
  })),180);
 }
 function startMaster(movie:HTMLVideoElement,button:HTMLButtonElement){
  movieSound=button;
  movie.classList.add('race-day-master');
  screen.dataset.shot='map';
  traceRemaining=0;
  function playMaster(){
   if(done||video!==movie)return;
   const resume=movie.currentTime;
   // A decoder failure mid-intro should not start a second range stream
   // while the iPad is assembling geometry. Keep the native fallback for
   // unsupported streaming, initial load failures and intentional playback.
   if(tabletIntro&&movie.muted&&started&&resume>0){handoff();return;}
   releaseOpening?.();releaseOpening=undefined;
   started=false;
   movie.onerror=handoff;
   movie.src='https://github.com/robjasper2084/Jungle-Lotto/releases/download/belle-isle-race-day-20261215/Race-Day.mp4';
   if(resume>0)movie.currentTime=resume;
   watchProgress();
  }
  function updateSound(){
   button.setAttribute('aria-label','Reel sound');
   button.setAttribute('aria-pressed',String(!movie.muted));
   button.title=movie.muted?'Play Race Day with sound':'Mute reel';
  }
  updateSound();
  button.onclick=()=>{
   movie.muted=!movie.muted;
   updateSound();
   if(!paused&&!document.hidden)play();
  };
  movie.oncanplay=()=>{if(!started)play();};
  movie.ontimeupdate=()=>{
   watchProgress();
   // Cue points in the master follow its own 15-second map. Let the
   // opening verse finish. Sound on or an explicit cut keeps the full film.
   const elapsed=movie.currentTime-15;
   if(elapsed<0)return;
   while(index+1<count&&elapsed>=starts[index+1]){
    index++;
    if(finishChapter&&movie.muted&&index>=2){handoff();return;}
   }
   screen.dataset.shot=order[index];
  };
  movie.onended=handoff;
  document.addEventListener('visibilitychange',play);
  watchProgress();
  try{releaseOpening=raceDayOpening(movie,()=>finishChapter&&movie.muted,playMaster);}
  catch{/* Keep the original native player if MediaSource cannot be created. */}
  if(releaseOpening)movie.onerror=playMaster;
  else playMaster();
 }
 function begin(){
  if(recovering||ended||done||video||paused||prefs.connection?.saveData)return;
  // Advance once per launch, never on resume, decoder fallback or preview.
  screen.dataset.story=id;
  if(rotate){
   try{localStorage.setItem(historyKey,id)}
   catch{try{sessionStorage.setItem(historyKey,id)}catch{/* Storage is optional. */}}
  }
  video=document.createElement('video');video.className='loading-film';
  if(!raceDay)video.crossOrigin='anonymous';
  video.muted=true;video.playsInline=true;video.preload='auto';video.disablePictureInPicture=true;
  video.setAttribute('aria-hidden','true');
  screen.prepend(video);
  skip=document.createElement('button');skip.type='button';skip.textContent='Skip scenes';
  skip.id='skip-scenes';skip.onclick=handoff;
  screen.querySelector('#startup-motion')?.before(skip);
  if(raceDay||('AudioContext' in window&&'Worker' in window)){
   const button=document.createElement('button');button.type='button';button.id='reel-sound';
   button.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M3 9h4l5-4v14l-5-4H3z"/><path class="mute" d="m16 9 6 6m0-6-6 6"/><path class="waves" d="M16 8q4 4 0 8m3-11q7 7 0 14"/></svg>';
   skip.before(button);
   if(raceDay){startMaster(video,button);return;}
   sound=reelAudio(button,position);
   video.onwaiting=sound.stop;video.onpause=sound.stop;
   video.addEventListener('playing',sound.sync);
  }
  title=document.createElement('div');title.className='loading-take';title.setAttribute('aria-hidden','true');
  video.after(title);label(0);
  if(typeof video.requestVideoFrameCallback==='function'){
   veil=document.createElement('div');veil.className='reel-dip';veil.setAttribute('aria-hidden','true');
   video.after(veil);frame=video.requestVideoFrameCallback(frameCue);
  }
  video.oncanplay=showChapter;
  video.ontimeupdate=()=>{
   if(!video||done)return;
   watchProgress();
   if(!native){
    let next=index;
    while(next+1<count&&video.currentTime>=starts[next+1])next++;
    while(next>0&&video.currentTime<starts[next])next--;
    // A MediaSource reel has only one ended event for the entire cut.
    if(finishChapter&&next>index){handoff();return;}
    if(index!==next){
     label(next);
     worker?.postMessage({chapter:next,time:video.currentTime});
    }
   }
   // Use playback time for both the continuous stream and native iPad clips.
   // The closing title holds through the aerial shot into the menu.
   sound?.sync();
   const seconds=video.currentTime-(native?0:starts[index]);
   title?.classList.toggle('on-screen',!!titles[order[index]]&&seconds>=.5&&
    (seconds<Math.min(4.8,chapterSeconds(order[index])-.55)||order[index]==='bridge-lights'));
  };
  video.onended=handoff;video.onerror=fallback;
  document.addEventListener('visibilitychange',play);
  // Start counting on the map's first paint. Synchronous menu setup can
  // otherwise consume part of the first sweep on a cold launch.
  firstPaint=requestAnimationFrame(()=>{firstPaint=0;updateTrace()});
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
  // Finish the current shot, keeping explicitly requested cuts intact.
  islandAssembled(){
   if(automaticOpening(query))finishChapter=true;
  },
  async prepareGraphics(){
   waiting=true;
   if(!video||(paused&&!raceDay)||document.hidden)handoff();
   await complete;
   // Give the bridge plate a paint before the full island warmup.
   if(!document.hidden)await new Promise<void>(r=>setTimeout(r,80));
  },
  motion(off:boolean){
   paused=off;if(ended||done)return;
   if(!video&&!paused)begin();else play();
   if(waiting&&paused&&!raceDay)setTimeout(()=>{if(paused)handoff()},850);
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
  try{
   const ctx=frame.getContext('2d');if(!ctx){remove();return;}
   ctx.drawImage(canvas,0,0,frame.width,frame.height);
  }catch{remove();return;} // A lost source canvas can still use the CSS fade.
  document.body.append(frame);document.body.classList.add('entry-dissolve');
  const old=frame;setTimeout(()=>{if(frame===old)remove()},2100);
 }};
}
