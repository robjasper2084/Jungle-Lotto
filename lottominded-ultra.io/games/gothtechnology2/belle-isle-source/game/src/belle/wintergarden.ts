import {Raycaster,Vector2,type WebGLRenderer} from 'three';
import {atCabin,arrowInput,CABIN,ENTRY,KIOSK,LEVELS,LEVEL_NAMES,moveWintergarden,RIVERSIDE_LOOK,WINTERGARDEN_NAME} from './wintergardenLayout.ts';
import {createWintergardenScene} from './wintergardenScene.ts';

export function createWintergarden(skins:string,onExit:()=>void){
 const {scene,camera,cabin,gate,lighting,kioskScreen}=createWintergardenScene(skins);
 const dialog=document.createElement('dialog');
 dialog.className='wintergarden';dialog.setAttribute('aria-labelledby','wintergarden-title');
 dialog.innerHTML=`
  <header class="wintergarden-header">
   <div><h2 id="wintergarden-title">${WINTERGARDEN_NAME}</h2><p data-level aria-live="polite"></p></div>
   <button type="button" data-exit>Return to Riverwalk</button>
  </header>
  <div class="wintergarden-actions">
   <button type="button" data-kiosk>Information kiosk <kbd>E</kbd></button>
   <button type="button" data-river>Look across the river</button>
   <fieldset data-lift>
    <legend>Glass elevator</legend>
    <div>${LEVEL_NAMES.map((name,i)=>`<button type="button" data-floor="${i}">${name}</button>`).join('')}</div>
   </fieldset>
   <p data-moving role="status" hidden></p>
  </div>
  <aside data-directory hidden aria-label="Wintergarden information">
   <h3>Wintergarden</h3>
   <p>The glass atrium connects the Renaissance Center to the Detroit Riverwalk. Look up for the suspended steel vault and across the river to Windsor.</p>
   <p>The glass elevator serves the lobby, mezzanine and upper gallery.</p>
   <button type="button" data-close-info>Close kiosk</button>
  </aside>
  <footer class="wintergarden-footer">
   <p>WASD to walk · drag to look · E to interact</p>
   <div class="wintergarden-touch" aria-label="Walking controls">
    <button type="button" data-key="ArrowLeft" aria-label="Turn left">↶</button>
    <button type="button" data-key="KeyW" aria-label="Walk forward">↑</button>
    <button type="button" data-key="KeyS" aria-label="Walk backward">↓</button>
    <button type="button" data-key="ArrowRight" aria-label="Turn right">↷</button>
   </div>
  </footer>`;
 document.body.append(dialog);
 const find=<E extends HTMLElement=HTMLElement>(selector:string)=>dialog.querySelector<E>(selector)!;
 const actions=find('.wintergarden-actions');
 const levelText=find('[data-level]');
 const elevator=find('[data-lift]');
 const movingText=find('[data-moving]');
 const kioskButton=find<HTMLButtonElement>('[data-kiosk]');
 const riverButton=find<HTMLButtonElement>('[data-river]');
 const directory=find('[data-directory]');
 const exitButton=find<HTMLButtonElement>('[data-exit]');
 const closeInfo=find<HTMLButtonElement>('[data-close-info]');
 const floors=Array.from(dialog.querySelectorAll<HTMLButtonElement>('[data-floor]'));
 const touchButtons=Array.from(dialog.querySelectorAll<HTMLButtonElement>('[data-key]'));
 const held=new Set<string>();
 const touches=new Map<number,string>();
 const movement=new Set(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight']);
 let pos={x:ENTRY.x,z:ENTRY.z},yaw=ENTRY.yaw,pitch=.06;
 let level=0,cabinLevel=0,liftY=0,targetLevel=0,liftMoving=false;
 let pointer:number|undefined,lastX=0,lastY=0,dragDistance=0;
 let inputSuspended=false;
 let lastWidth=0,lastHeight=0;
 const pointerRay=new Raycaster(),pointerNdc=new Vector2();
 const clampPitch=()=>{pitch=Math.max(-1.13,Math.min(1.18,pitch));};
 function clear(){
  const lookPointer=pointer,touchPointers=[...touches.keys()];
  held.clear();touches.clear();pointer=undefined;
  if(lookPointer!==undefined&&dialog.hasPointerCapture(lookPointer))dialog.releasePointerCapture(lookPointer);
  for(const button of touchButtons)for(const id of touchPointers)if(button.hasPointerCapture(id))button.releasePointerCapture(id);
 }
 // Recovery owns the pause. Only transient input is discarded here; the
 // visitor, camera and elevator remain exactly where that pause began.
 function setInputSuspended(value:boolean){inputSuspended=value;clear();}
 const byKiosk=()=>level===0&&Math.hypot(pos.x-KIOSK.x,pos.z-KIOSK.z)<3.6;
 const byRiver=()=>pos.z>12&&Math.abs(pos.x)>4;
 const byExit=()=>level===0&&pos.z>12&&Math.abs(pos.x)<4;
 function setDirectory(open:boolean){
  directory.hidden=!open;
  clear();
  if(open)closeInfo.focus();
  else if(byKiosk())kioskButton.focus();
  else exitButton.focus();
 }
 const syncExteriorHud=()=>document.body.classList.toggle('wintergarden-active',dialog.open);
 dialog.addEventListener('close',syncExteriorHud);
 function leave(){
  if(!dialog.open)return;
  dialog.close();syncExteriorHud();
  clear();onExit();
 }
 function faceRiver(){
  yaw=Math.atan2(RIVERSIDE_LOOK.x-pos.x,RIVERSIDE_LOOK.z-pos.z);
  pitch=Math.atan2(RIVERSIDE_LOOK.y-liftY-1.63,Math.hypot(RIVERSIDE_LOOK.x-pos.x,RIVERSIDE_LOOK.z-pos.z));
 }
 function interact(){
  if(!directory.hidden){setDirectory(false);return;}
  if(liftMoving)return;
  if(byKiosk())setDirectory(true);
  else if(byExit())leave();
  else if(byRiver())faceRiver();
  else if(atCabin(pos.x,pos.z))floors.find(button=>!button.disabled)?.focus();
 }
 function travel(floor:number){
  if(liftMoving||floor===level||!atCabin(pos.x,pos.z))return;
  // The accessible floor prompt boards the cabin directly from its landing.
  pos={x:CABIN.x,z:CABIN.z};targetLevel=floor;cabinLevel=level;liftY=LEVELS[level];
  yaw=Math.PI/2;pitch=.03;liftMoving=true;clear();
  movingText.textContent='Traveling to '+LEVEL_NAMES[floor];
  exitButton.focus({preventScroll:true});
 }
 function walk(dt:number,keys:ReadonlySet<string>){
  const input=arrowInput(keys);
  yaw+=input.turn*dt*1.8;
  const scale=dt*3.55/Math.max(1,Math.hypot(input.forward,input.strafe));
  const sin=Math.sin(yaw),cos=Math.cos(yaw);
  if(input.forward||input.strafe)pos=moveWintergarden(pos,
   scale*(sin*input.forward-cos*input.strafe),
   scale*(cos*input.forward+sin*input.strafe),level,cabinLevel===level);
 }
 function refresh(){
  const focused=document.activeElement;
  const name=LEVEL_NAMES[level];
  if(levelText.textContent!==name)levelText.textContent=name;
  const informationOpen=!directory.hidden;
  kioskButton.hidden=informationOpen||liftMoving||!byKiosk();
  riverButton.hidden=informationOpen||liftMoving||!byRiver();
  movingText.hidden=!liftMoving;
  elevator.hidden=informationOpen||liftMoving||!atCabin(pos.x,pos.z);
  if(!elevator.hidden)floors.forEach((button,i)=>{button.disabled=i===level;});
  actions.hidden=kioskButton.hidden&&riverButton.hidden&&movingText.hidden&&elevator.hidden;
  if(dialog.open&&focused instanceof HTMLElement&&dialog.contains(focused)&&focused.closest('[hidden]')){
   exitButton.focus({preventScroll:true});
  }
 }
 exitButton.onclick=()=>{if(!inputSuspended)leave();};
 kioskButton.onclick=()=>{if(!inputSuspended)setDirectory(true);};
 riverButton.onclick=()=>{if(!inputSuspended)faceRiver();};
 closeInfo.onclick=()=>{if(!inputSuspended)setDirectory(false);};
 floors.forEach((button,i)=>button.onclick=()=>{if(!inputSuspended)travel(i);});
 dialog.addEventListener('cancel',event=>{if(inputSuspended)return;event.preventDefault();if(!directory.hidden)setDirectory(false);else leave();});
 window.addEventListener('keydown',event=>{
  if(inputSuspended||!dialog.open||(event.code!=='KeyE'&&!movement.has(event.code)))return;
  event.stopImmediatePropagation();
  if(!directory.hidden){
   if(event.code==='KeyE'&&!event.repeat){event.preventDefault();setDirectory(false);}
   return;
  }
  if(event.code==='KeyE'){event.preventDefault();if(!event.repeat)interact();return;}
  if(movement.has(event.code)){event.preventDefault();held.add(event.code);}
 },true);
 window.addEventListener('keyup',event=>held.delete(event.code));
 window.addEventListener('blur',clear);document.addEventListener('visibilitychange',clear);
 dialog.addEventListener('pointerdown',event=>{
  if(inputSuspended||event.target!==dialog||event.button!==0||pointer!==undefined||!directory.hidden||liftMoving)return;
  pointer=event.pointerId;lastX=event.clientX;lastY=event.clientY;dragDistance=0;
  dialog.setPointerCapture(event.pointerId);
 });
 dialog.addEventListener('pointermove',event=>{
  if(inputSuspended||pointer!==event.pointerId)return;
  const dx=event.clientX-lastX,dy=event.clientY-lastY;
  dragDistance+=Math.hypot(dx,dy);
  yaw-=dx*.0045;
  pitch+=dy*.0035;clampPitch();
  lastX=event.clientX;lastY=event.clientY;
 });
 function endLook(event:PointerEvent){if(pointer===event.pointerId)pointer=undefined;}
 dialog.addEventListener('pointerup',event=>{
  if(inputSuspended)return;
  if(pointer===event.pointerId&&dragDistance<6&&byKiosk()){
   const bounds=dialog.getBoundingClientRect();
   pointerNdc.set(2*(event.clientX-bounds.left)/bounds.width-1,1-2*(event.clientY-bounds.top)/bounds.height);
   pointerRay.setFromCamera(pointerNdc,camera);
   if(pointerRay.intersectObject(kioskScreen,false).length)setDirectory(true);
  }
  endLook(event);
 });
 dialog.addEventListener('pointercancel',endLook);
 dialog.addEventListener('lostpointercapture',endLook);
 touchButtons.forEach(button=>{
  const key=button.dataset.key!;
  button.onpointerdown=event=>{
   if(inputSuspended||event.button!==0)return;
   touches.set(event.pointerId,key);button.setPointerCapture(event.pointerId);
  };
  const release=(event:PointerEvent)=>{touches.delete(event.pointerId);};
  button.onpointerup=release;button.onpointercancel=release;button.onlostpointercapture=release;
  button.onclick=event=>{if(!inputSuspended&&event.detail===0&&!liftMoving&&directory.hidden)walk(.15,new Set([key]));};
 });

 function enter(){
  if(dialog.open)return;
  pos={x:ENTRY.x,z:ENTRY.z};yaw=ENTRY.yaw;pitch=.06;
  level=0;cabinLevel=0;liftY=0;targetLevel=0;liftMoving=false;
  directory.hidden=true;clear();refresh();
  dialog.showModal();syncExteriorHud();exitButton.focus({preventScroll:true});
 }
 function frame(renderer:WebGLRenderer,dt:number,night:number,reduced:boolean){
  let arrived=false;
  if(liftMoving){
   const destination=LEVELS[targetLevel],delta=destination-liftY;
   if(reduced||Math.abs(delta)<=dt*3.25){
    liftY=destination;level=targetLevel;cabinLevel=level;liftMoving=false;
    arrived=true;
   }else liftY+=Math.sign(delta)*dt*3.25;
  }else if(directory.hidden){
   walk(dt,touches.size?new Set([...held,...touches.values()]):held);
  }
  cabin.position.y=liftY;
  gate.visible=liftMoving;
  camera.position.set(pos.x,1.63+LEVELS[level]+(liftMoving?liftY-LEVELS[level]:0),pos.z);
  camera.lookAt(camera.position.x+Math.sin(yaw)*Math.cos(pitch),
   camera.position.y+Math.sin(pitch),camera.position.z+Math.cos(yaw)*Math.cos(pitch));
  const {clientWidth,clientHeight}=renderer.domElement;
  if(clientWidth&&clientHeight&&(clientWidth!==lastWidth||clientHeight!==lastHeight)){
   camera.aspect=clientWidth/clientHeight;camera.updateProjectionMatrix();
   lastWidth=clientWidth;lastHeight=clientHeight;
  }
  lighting(night);refresh();
  if(arrived)floors.find(button=>!button.disabled)?.focus({preventScroll:true});
  renderer.render(scene,camera);
 }
 return {get active(){return dialog.open;},camera,enter,frame,setInputSuspended};
}
