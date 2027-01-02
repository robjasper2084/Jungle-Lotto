import './openingScenes.css';

export async function installOpeningScenes(screen:HTMLElement,handoff:Promise<void>){
 const query=new URLSearchParams(location.search);
 if(query.has('water-check')||query.has('scenic')||screen.querySelector('#opening-view'))return;
 const dawn=new Image(),mark=new Image();
 dawn.alt=mark.alt='';
 dawn.src=new URL('./assets/island-flight.webp',import.meta.url).href;
 mark.src=new URL('./assets/explorer-chrome.webp',import.meta.url).href;
 document.body.style.setProperty('--belle-cover','url("'+dawn.src+'")');
 await handoff;
 const next=screen.querySelector<HTMLButtonElement>('#startup-next')!;
 const locationPanel=screen.querySelector<HTMLElement>('.cinema-location')!;
 const caption=document.createElement('span');caption.className='opening-caption';
 caption.textContent='Belle Isle Park';
 const select=document.createElement('select');
 select.id='opening-view';select.setAttribute('aria-label','Opening background');
 select.add(new Option('From Above','above'));
 select.add(new Option('3D flyover','live'));
 let preferred='';
 try{preferred=localStorage.getItem('belle-opening-view')??'';}catch{}
 select.value=(query.get('opening')||preferred)==='live'?'live':'above';
 const layer=document.createElement('div');layer.className='opening-landscapes';
 layer.setAttribute('aria-hidden','true');
 const title=screen.querySelector('h1')!;
 function movie(name:string){
  const video=document.createElement('video');
  video.className=name;video.muted=true;video.playsInline=true;
  video.setAttribute('aria-hidden','true');
  video.onplaying=()=>video.classList.add('playing');
  video.onerror=()=>video.classList.remove('playing');
  return video;
 }
 const flight=movie('island-flight'),logo=movie('explorer-chrome');
 flight.loop=false;
 // The flight dissolves from sunrise to blue hour in a single stream.
 // Keep its last frame visible when playback ends, including on view changes.
 logo.onended=()=>logo.classList.remove('playing');
 layer.append(dawn,flight);screen.prepend(layer);next.before(select);locationPanel.append(caption);
 void mark.decode().then(()=>{
  title.setAttribute('aria-label','Belle Isle Explorer');
  title.replaceChildren(mark,logo);title.classList.add('chrome-title');sync();
 }).catch(()=>{}); // Keep the accessible text title if its artwork is unavailable.
 const tablet=navigator.maxTouchPoints>1&&(/iPad/i.test(navigator.userAgent)||navigator.platform==='MacIntel');
 const saveData=(navigator as Navigator&{connection?:{saveData:boolean}}).connection?.saveData;
 // The small chrome title is a complete clip. A remote media element can
 // abort and restart its range requests on every pause or menu transition.
 // Append its original fragmented MP4 as one complete stream. Even a blob
 // URL alone can trigger cancelled range reads in Chromium.
 let logoLoading=false,logoUrl:string|undefined,logoUnavailable=false;
 function attachLogo(clip:Blob){
  const mime='video/mp4; codecs="avc1.64002a"';
  // Keep the title on the same streaming path as the film on devices
  // exposing only ManagedMediaSource. This animation plays locally.
  const Media=window.MediaSource??(window as Window&{ManagedMediaSource?:typeof MediaSource}).ManagedMediaSource;
  if(!Media?.prototype.addSourceBuffer||!Media.isTypeSupported(mime)){
   logoUrl=URL.createObjectURL(clip.slice(0,clip.size,'video/mp4'));
  }else{
   if(!window.MediaSource)logo.disableRemotePlayback=true;
   const stream=new Media();
   logoUrl=URL.createObjectURL(stream);
   const current=logoUrl;
   stream.addEventListener('sourceopen',async()=>{
    try{
     const bytes=await clip.arrayBuffer();
     if(logoUrl!==current||stream.readyState!=='open')return;
     const buffer=stream.addSourceBuffer(mime);
     buffer.addEventListener('updateend',()=>{
      if(logoUrl===current&&stream.readyState==='open'&&!buffer.updating)stream.endOfStream();
     },{once:true});
     buffer.appendBuffer(bytes);
    }catch{
     if(logoUrl!==current)return;
     logoUnavailable=true;logo.classList.remove('playing');
     logo.removeAttribute('src');logo.load();URL.revokeObjectURL(current);logoUrl=undefined;
    }
   },{once:true});
  }
  logo.src=logoUrl;
 }
 async function loadLogo(file:string){
  logoLoading=true;
  try{
   const response=await fetch(new URL((import.meta.env?.PROD?'./assets/reel/':import.meta.env.VITE_REEL_BASE)+file,document.baseURI),{priority:'low'});
   if(!response.ok)throw Error('Title movie unavailable');
   const clip=await response.blob();
   if(!clip.size)throw Error('Empty title movie');
   if(!screen.hidden&&screen.dataset.state!=='leaving')attachLogo(clip);
  }catch{logoUnavailable=true;} // The decoded title image stays visible.
  finally{logoLoading=false;sync();}
 }
 function playback(video:HTMLVideoElement,file:string,active:boolean){
  if(screen.hidden||screen.dataset.state==='leaving'){
   if(video.hasAttribute('src')){
    video.pause();video.removeAttribute('src');video.load();
    video.classList.remove('playing');
   }
   if(video===logo&&logoUrl){URL.revokeObjectURL(logoUrl);logoUrl=undefined;}
   return;
  }
  if(!active||video.ended||video.error){video.pause();return;}
  if(video===logo&&!video.hasAttribute('src')){
   if(!logoLoading&&!logoUnavailable)void loadLogo(file);
   return;
  }
  if(!video.hasAttribute('src'))video.src=new URL(import.meta.env.VITE_REEL_BASE+file,document.baseURI).href;
  if(video.paused)void video.play().catch(()=>{/* Posters remain usable if autoplay is blocked. */});
 }
 // Let the iPad finish compiling before decoding the menu videos.
 // The same posters cover startup and both animations remain in the ready menu.
 function sync(){
  const ready=screen.dataset.state==='ready';
  const above=!ready||select.value==='above';
  select.hidden=!ready;
  layer.hidden=!above;
  if(above)screen.dataset.landscape='above';else delete screen.dataset.landscape;
  next.title=above?'Show 3D flyover':'Next flyover view';
  const moving=!saveData&&!document.hidden&&(ready||(!tablet&&screen.dataset.state==='loading'))&&
   !screen.classList.contains('motion-off')&&!document.querySelector('dialog[open]');
  playback(flight,'island-flight.mp4',moving&&above);
  playback(logo,'explorer-chrome.mp4',moving&&logo.isConnected&&!screen.classList.contains('scenic')&&title.offsetHeight>0);
 }
 function changeView(){
  sync();
  try{localStorage.setItem('belle-opening-view',select.value);}catch{}
 }
 select.onchange=()=>{changeView();if(select.value==='live')next.click();};
 next.addEventListener('click',()=>{
  if(select.value==='above'){select.value='live';changeView();}
 },true);
 const observer=new MutationObserver(sync);
 observer.observe(screen,{attributes:true,attributeFilter:['class','hidden','data-state']});
 observer.observe(document.body,{attributes:true,attributeFilter:['open'],subtree:true});
 document.addEventListener('visibilitychange',sync);
 window.addEventListener('resize',sync);
 sync();
}
