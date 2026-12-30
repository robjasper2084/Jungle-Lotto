import {SERENGETI_ARRIVAL,SERENGETI_DOOR} from './serengetiExterior.ts';
type Side='left'|'right';
type Walker={x:number;z:number;footBlend:number};
// The film and walk live outside the startup / Pages asset inventory. Pin
// them as a pair and verify bytes before parsing any gallery scripts.
const origin='https://raw.githubusercontent.com/robjasper2084/Jungle-Lotto/7beb30cab8fa7b64ba0b83479ee259cb10a8c610/media/Serengeti/';
export const galleryMedia={
 walk:{file:'Serengeti.pack',bytes:12934386,digest:'995c2f9cdd8813d0d2c95a3260cc2e76dd46de4dfcb0dc6296d0f672f233eb4b'},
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
 return new Response(stream).blob();
}

// This 17.9 MB walk is digest-pinned above. Patch the short UTF-8
// markers only, leaving the large geometry and texture payloads as Blob
// slices. A photo fallback must never certify a successful WebGL entrance.
export async function galleryDocument(input:Blob,side:Side){
 const body=189016,focus=192461,ready=11747672;
 // The close button is the first focusable element. Avoid requesting initial
 // autofocus across the sandbox boundary. Keep all category targets tappable
 // while the two embedded typefaces are resolving.
 const style='<style>#foodNav button{flex:1 1 0;min-width:48px;min-height:48px}#menuDialog #menuClose{flex-basis:48px;width:48px;height:48px}</style>';
 const attribute=' autofocus';
 const tag='<body>',message="window.parent.postMessage('serengeti:ready','*');";
 const [header,auto,notify]=await Promise.all([
  input.slice(body,body+tag.length).text(),input.slice(focus,focus+attribute.length).text(),input.slice(ready,ready+message.length).text()
 ]);
 if(header!==tag||auto!==attribute||notify!==message)throw Error('Unexpected gallery template');
 return new Blob([
  input.slice(0,body),side==='right'?'<body data-entry="right">':'<body data-entry="left">',
  style,input.slice(body+tag.length,focus),input.slice(focus+attribute.length,ready),
  "window.parent.postMessage(photo?'serengeti:stills':'serengeti:ready','*');",
  input.slice(ready+message.length)
 ],{type:'text/html;charset=utf-8'});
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
 let source:string|undefined,readyTimer:ReturnType<typeof setTimeout>|undefined;
 // Stage just the verified bytes while the visitor walks toward the doors.
 // No second renderer runs while the user is still exploring the street.
 let staged:{controller:AbortController;result:Promise<Blob|null>}|undefined;
 function prepare(){
  if(staged||dialog.open)return;
  const controller=new AbortController();
  const result=load('walk',controller.signal).catch(()=>null);
  staged={controller,result};
 }
 function discard(){staged?.controller.abort();staged=undefined;}
 function reveal(){
  clearTimeout(readyTimer);dialog.classList.remove('sg-waiting');
  status.remove();
  frame?.focus({preventScroll:true});
 }
 function cleanup(){
  discard();clearTimeout(readyTimer);dialog.classList.remove('sg-waiting');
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
  if(!dialog.open||!frame||e.source!==frame.contentWindow)return;
  if(e.data==='serengeti:leave')close();
  if(e.data==='serengeti:ready'||e.data==='serengeti:stills'){
   dialog.dataset.view=e.data==='serengeti:ready'?'3d':'stills';
   reveal();
  }
 });
 async function show(which:Visit,side:Side){
  delete dialog.dataset.view;
  request?.abort();
  if(which==='film')discard();
  const pending=staged;staged=undefined;
  request=pending?.controller??new AbortController();
  dialog.classList.toggle('sg-waiting',which==='walk');
  const {signal}=request;
  stage.replaceChildren(status);
  status.textContent=which==='film'?'Loading the film · 4.87 MB':'Walking inside…';
  const timer=setTimeout(()=>request?.signal===signal&&request.abort('timeout'),60000);
  try{
   const content=pending?await pending.result:await load(which,signal);
   if(!content)throw Error('Could not prepare the gallery');
   signal.throwIfAborted();
   if(which==='walk'){
    const html=await galleryDocument(content,side);
    signal.throwIfAborted();
    frame=document.createElement('iframe');frame.title='Walk through Serengeti Galleries and browse the menu';
    frame.setAttribute('sandbox','allow-scripts');frame.referrerPolicy='no-referrer';
    // Keep the open street doors visible until the first interior frame.
    source=URL.createObjectURL(html);frame.src=source;
    stage.append(frame);
    readyTimer=setTimeout(()=>{if(!signal.aborted)reveal();},30000);
   }else{
    film=document.createElement('video');film.controls=true;film.playsInline=true;
    film.setAttribute('aria-label','Serengeti Galleries · gallery, production studios and cellar');
    source=URL.createObjectURL(content);film.src=source;stage.replaceChildren(film);
    film.focus({preventScroll:true});
   }
  }catch{
   if(!dialog.open||request?.signal!==signal)return;
   status.textContent='The visit could not load. Check the connection and try again, or return to the street.';
   dialog.classList.remove('sg-waiting');
   retry.onclick=()=>void show(which,side);stage.replaceChildren(status,retry);
  }finally{clearTimeout(timer);}
 }
 function open(which:Visit,side:Side='left'){
  if(dialog.open)return;
  dialog.showModal();enter();back.focus();void show(which,side);
 }
 return {open,close,prepare,discard,get active(){return dialog.open;}};
}


// Distances are measured in the front wall frame. A visitor can turn,
// inspect the windows, or walk past without being admitted sideways.
const c=Math.cos(SERENGETI_ARRIVAL.yaw),s=Math.sin(SERENGETI_ARRIVAL.yaw);
export function entranceMotion(){
 let amount=0,lastDepth=Infinity,latched=false,pending:Side|undefined;
 const output={opening:0,changed:false,entry:undefined as Side|undefined,prepare:false};
 return {
  // Closing a visit happens at the same sidewalk position. Require a step
  // away from the door before another forward crossing can start a visit.
  returned(){latched=true;pending=undefined;lastDepth=Infinity;},
  step(p:Walker,eligible:boolean,dt:number){
   const dx=p.x-SERENGETI_DOOR.x,dz=p.z-SERENGETI_DOOR.z;
   const depth=-dx*s-dz*c,across=dx*c-dz*s;
   const offset=Math.abs(Math.abs(across)-1.1);
   const onFoot=eligible&&p.footBlend>.95&&depth>=0;
   const inside=onFoot&&depth<=3.85&&offset<=1.16;
   const inward=Number.isFinite(lastDepth)&&depth<lastDepth-.00001;
   if(depth>2.15||offset>1.45)latched=false;
   if(!onFoot||depth>1.05||offset>.66||depth>lastDepth+.015)pending=undefined;
   else if(!latched&&depth<=.82&&offset<=.655&&inward)pending=across>=0?'left':'right';
   const prev=amount;
   amount=Math.max(0,Math.min(1,amount+(inside?1/.54:-1/.72)*Math.max(0,dt)));
   output.changed=amount!==prev;
   output.opening=amount*amount*(3-2*amount);
   output.prepare=inside&&!latched&&offset<.95&&(inward||!!pending);
   output.entry=undefined;
   if(pending&&amount>=.95){
    output.entry=pending;latched=true;pending=undefined;
   }
   lastDepth=onFoot?depth:Infinity;
   return output;
  }
 };
}

export function installGalleryDoor(canApproach:()=>boolean,state:()=>Walker,enter:()=>void,leave:()=>void,animate:(amount:number)=>void){
 const motion=entranceMotion();
 const visit=createGalleryVisit(enter,()=>{motion.returned();leave();});
 const entry=document.createElement('div');entry.className='sg-entry';entry.hidden=true;
 const film=action('Watch film');
 entry.append(film);document.body.append(entry);
 film.onclick=()=>{
  if(visit.active||!canApproach()||state().footBlend<=.95)return;
  entry.hidden=true;visit.open('film');
 };
 function update(dt:number){
  if(visit.active)return;
  const enabled=canApproach(),p=state();
  const result=motion.step(p,enabled,dt);
  if(result.changed)animate(result.opening);
  if(result.prepare)visit.prepare();
  else if(!enabled||p.footBlend<=.95)visit.discard();
  const hidden=!enabled||p.footBlend<=.95||!!result.entry;
  if(entry.hidden!==hidden)entry.hidden=hidden;
  if(result.entry)visit.open('walk',result.entry);
 }
 return {update,get active(){return visit.active;}};
}
