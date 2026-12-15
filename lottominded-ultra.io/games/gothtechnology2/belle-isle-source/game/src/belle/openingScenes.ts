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
 // The title is a fragmented H.264 MP4. Append its original segments as
 // one stream so the browser never has to seek through remote fragments.
 const logoCodec='video/mp4; codecs="avc1.64002a"';
 let logoUrl:string|undefined;
 function prepareLogo(url:string){
  if(tablet||typeof MediaSource==='undefined'||!MediaSource.isTypeSupported(logoCodec)){
   logo.src=url;return;
  }
  const media=new MediaSource(),src=URL.createObjectURL(media);
  logoUrl=src;
  const fallback=()=>{
   if(logoUrl!==src)return;
   URL.revokeObjectURL(src);logoUrl=undefined;
   logo.src=url;sync();
  };
  media.addEventListener('sourceopen',async()=>{
   try{
    const response=await fetch(url);
    if(!response.ok)throw Error('Title movie unavailable');
    const data=await response.arrayBuffer();
    if(logoUrl!==src||media.readyState!=='open')return;
    const buffer=media.addSourceBuffer(logoCodec);
    buffer.addEventListener('error',fallback,{once:true});
    buffer.addEventListener('updateend',()=>{
     if(logoUrl===src&&media.readyState==='open')media.endOfStream();
    },{once:true});
    buffer.appendBuffer(data);
   }catch{fallback();}
  },{once:true});
  logo.src=src;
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
  if(!video.hasAttribute('src')){
   const url=new URL(import.meta.env.VITE_REEL_BASE+file,document.baseURI).href;
   if(video===logo)prepareLogo(url);else video.src=url;
  }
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
