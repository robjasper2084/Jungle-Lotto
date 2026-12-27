// The film and walk live outside the startup / Pages asset inventory. Pin
// them as a pair and verify bytes before parsing any gallery scripts.
const origin='https://raw.githubusercontent.com/robjasper2084/Jungle-Lotto/a4715b476425e203cabbcf57de4d50927dc8a07e/media/Serengeti/';
export const galleryMedia={
 walk:{file:'Serengeti.pack',bytes:12923663,digest:'914c201882e05032a61a3d1ef618550e0ed11937ad156714e201f8cd17506ec2'},
 film:{file:'Serengeti_H264.mp4',bytes:4866013,digest:'6db68e3ddac74b39698cf4bebf54da16d810666144a43519edc3ac3880ecd0c0'},
} as const;
type Visit=keyof typeof galleryMedia;
export async function galleryContent(which:Visit,signal:AbortSignal){
 const spec=galleryMedia[which];
 const res=await fetch(origin+spec.file,{signal,credentials:'omit',referrerPolicy:'no-referrer'});
 if(!res.ok)throw Error('Unavailable gallery media');
 const bytes=await res.arrayBuffer();
 if(bytes.byteLength!==spec.bytes)throw Error('Incomplete gallery media');
 const hash=await crypto.subtle.digest('SHA-256',bytes);
 if(Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('')!==spec.digest)throw Error('Unexpected gallery media');
 signal.throwIfAborted();
 if(which==='film')return new Blob([bytes],{type:'video/mp4'});
 const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'),{signal});
 return new Response(stream).text();
}

function action(text:string){
 const button=document.createElement('button');button.type='button';button.textContent=text;return button;
}
export function createGalleryVisit(enter:()=>void,leave:()=>void,load=galleryContent){
 const dialog=document.createElement('dialog');dialog.className='sg-visit';
 dialog.setAttribute('aria-label','Serengeti Galleries at 6470 East Jefferson');
 const bar=document.createElement('div');bar.className='sg-bar';
 const name=document.createElement('strong');name.textContent='Serengeti Galleries';
 const back=action('Return to Jefferson');
 const stage=document.createElement('div');stage.className='sg-stage';
 const status=document.createElement('p');status.setAttribute('role','status');
 const retry=action('Try again');
 bar.append(name,back);dialog.append(bar,stage);document.body.append(dialog);
 let request:AbortController|undefined,frame:HTMLIFrameElement|undefined,film:HTMLVideoElement|undefined;
 let source:string|undefined;
 function cleanup(){
  if(!request)return;
  request.abort();request=undefined;
  if(film){film.pause();film.removeAttribute('src');film.load();film=undefined;}
  if(source){URL.revokeObjectURL(source);source=undefined;}
  stage.replaceChildren();frame=undefined;
  leave();
 }
 function close(){
  if(dialog.open)dialog.close();
  cleanup();
 }
 back.onclick=close;
 dialog.addEventListener('cancel',e=>{e.preventDefault();close();});
 dialog.addEventListener('close',()=>{if(!dialog.open)cleanup();});
 window.addEventListener('pagehide',close);
 window.addEventListener('message',e=>{
  if(dialog.open&&frame&&e.source===frame.contentWindow&&e.data==='serengeti:leave')close();
 });
 async function show(which:Visit){
  request?.abort();
  request=new AbortController();
  const {signal}=request;
  stage.replaceChildren(status);
  status.textContent=which==='film'?'Loading the film · 4.87 MB':'Opening the gallery · 12.9 MB';
  const timer=setTimeout(()=>request?.signal===signal&&request.abort('timeout'),60000);
  try{
   const content=await load(which,signal);
   signal.throwIfAborted();
   if(typeof content==='string'){
    frame=document.createElement('iframe');frame.title='Walk through Serengeti Galleries and browse the menu';
    frame.setAttribute('sandbox','allow-scripts');frame.referrerPolicy='no-referrer';
    frame.onload=()=>{if(!signal.aborted)frame?.focus({preventScroll:true});};
    frame.srcdoc=content;stage.replaceChildren(frame);
   }else{
    film=document.createElement('video');film.controls=true;film.playsInline=true;
    film.setAttribute('aria-label','Serengeti Galleries · gallery, production studios and cellar');
    source=URL.createObjectURL(content);film.src=source;stage.replaceChildren(film);
    film.focus({preventScroll:true});
   }
  }catch{
   if(!dialog.open||request?.signal!==signal)return;
   status.textContent='The visit could not load. Check the connection and try again, or return to the street.';
   retry.onclick=()=>void show(which);stage.replaceChildren(status,retry);
  }finally{clearTimeout(timer);}
 }
 function open(which:Visit){
  if(dialog.open)return;
  dialog.showModal();enter();back.focus();void show(which);
 }
 return {open,close,get active(){return dialog.open;}};
}

export function installGalleryDoor(canApproach:()=>boolean,state:()=>{footBlend:number;speed:number},enter:()=>void,leave:()=>void){
 const visit=createGalleryVisit(enter,leave);
 const entry=document.createElement('div');entry.className='sg-entry';entry.hidden=true;
 const walk=action('Enter Serengeti · E'),film=action('Watch film');
 entry.append(walk,film);document.body.append(entry);
 function ready(){const p=state();return p.footBlend>.95&&Math.abs(p.speed)<.8;}
 function start(which:Visit){
  if(visit.active||!canApproach()||!ready())return;
  entry.hidden=true;visit.open(which);
 }
 walk.onclick=()=>start('walk');film.onclick=()=>start('film');
 window.addEventListener('keydown',event=>{
  if(event.code!=='KeyE'||event.ctrlKey||event.metaKey||event.altKey||event.repeat||!canApproach()||!ready()||
    (event.target as HTMLElement)?.closest?.('button,a,input,textarea,select,summary,[contenteditable]'))return;
  event.preventDefault();event.stopImmediatePropagation();start('walk');
 },true);
 function update(){
  const hidden=visit.active||!canApproach();
  if(entry.hidden!==hidden)entry.hidden=hidden;
  if(hidden)return;
  const disabled=!ready();
  if(walk.disabled!==disabled){walk.disabled=disabled;film.hidden=disabled;}
  const label=!disabled?'Enter Serengeti · E':state().footBlend<=.95?'Dismount for Serengeti':'Stop to enter Serengeti';
  if(walk.textContent!==label)walk.textContent=label;
 }
 return {update,get active(){return visit.active;}};
}
