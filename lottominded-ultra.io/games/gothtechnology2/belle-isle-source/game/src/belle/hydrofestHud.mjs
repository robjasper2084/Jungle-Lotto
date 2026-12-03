/** Layout controls only. Race state and driving remain owned by the race view. */
export function installHydrofestHud({onSetupOpen,onSetupClose}={}){
 const dialog=document.getElementById('setup-dialog'),toggle=document.getElementById('setup-toggle'),close=document.getElementById('setup-close');
 if(!dialog||!toggle||!close)throw Error('Hydrofest setup controls are missing.');
 if(dialog.dataset.hudReady==='true')return;
 dialog.dataset.hudReady='true';
 const open=()=>{
  if(dialog.open)return;
  dialog.showModal();toggle.setAttribute('aria-expanded','true');
  document.dispatchEvent(new CustomEvent('hydrofest:setup-open'));onSetupOpen?.();
 };
 const dismissed=()=>{
  toggle.setAttribute('aria-expanded','false');
  document.dispatchEvent(new CustomEvent('hydrofest:setup-close'));onSetupClose?.();
  toggle.focus({preventScroll:true});
 };
 const closeDialog=()=>dialog.close();
 // Labels/whitespace may receive focus after touch. Keep all modal keyboard
 // events away from the race's global driving and camera shortcuts.
 const isolateKeys=e=>{if(dialog.open)e.stopPropagation();};
 toggle.setAttribute('aria-expanded','false');toggle.addEventListener('click',open);
 close.addEventListener('click',closeDialog);dialog.addEventListener('close',dismissed);
 dialog.addEventListener('keydown',isolateKeys);dialog.addEventListener('keyup',isolateKeys);
 const header=document.querySelector('.race-header'),banner=document.getElementById('banner');
 const offsets=new Map();
 const updateInsets=()=>{
  for(const [name,element] of [['--race-header-bottom',header],['--race-overlay-bottom',banner]]){
   if(!element)continue;
   const value=Math.ceil(element.getBoundingClientRect().bottom)+9+'px';
   if(offsets.get(name)!==value){offsets.set(name,value);document.documentElement.style.setProperty(name,value);}
  }
 };
 // Camera/next-session labels can wrap on a narrow phone. Reserve the actual
 // toolbar and banner height instead of letting them cover the race HUD.
 const observer=new ResizeObserver(updateInsets);
 if(header)observer.observe(header);if(banner)observer.observe(banner);
 addEventListener('resize',updateInsets);updateInsets();
 return {open,close:closeDialog,dispose(){
  if(dialog.open)dialog.close();toggle.removeEventListener('click',open);close.removeEventListener('click',closeDialog);
  dialog.removeEventListener('close',dismissed);dialog.removeEventListener('keydown',isolateKeys);dialog.removeEventListener('keyup',isolateKeys);delete dialog.dataset.hudReady;
  observer.disconnect();removeEventListener('resize',updateInsets);
  for(const name of offsets.keys())document.documentElement.style.removeProperty(name);
 }};
}
