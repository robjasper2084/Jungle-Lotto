/** Single-press views for the river. Keep driving and camera input independent. */
export const surfaceViews=['chase','fpp','wide','low','elevated'] as const;
export const diveViews=['chase','cockpit','orbit','follow','periscope'] as const;
export type SurfaceView=typeof surfaceViews[number];
type WaterView=SurfaceView|typeof diveViews[number];
const names:Record<WaterView,string>={
 chase:'Chase',cockpit:'Cockpit',fpp:'Cockpit',orbit:'Orbit',follow:'Follow',periscope:'Scope',
 wide:'Wide',low:'Low',elevated:'High'
};
export function viewIndex(e:Pick<KeyboardEvent,'code'|'ctrlKey'|'altKey'|'metaKey'|'shiftKey'>){
 if(e.ctrlKey||e.altKey||e.metaKey||e.shiftKey||!/^(Digit|Numpad)[1-5]$/.test(e.code))return -1;
 return Number(e.code.slice(-1))-1;
}
export function installWaterViews<V extends WaterView>(pad:HTMLElement,views:readonly V[],select:(view:V)=>void){
 const row=document.createElement('div');
 row.className='water-views';
 row.setAttribute('role','group');row.setAttribute('aria-label','Camera views');
 const buttons=views.map((v,index)=>{
  const button=document.createElement('button'),key=String(index+1);
  button.type='button';button.dataset.view=v;button.setAttribute('aria-keyshortcuts',key);
  button.title=(v==='periscope'?'Periscope near the surface':names[v])+' · '+key;
  button.innerHTML='<kbd>'+key+'</kbd>'+names[v];
  // Keep held helm keys working immediately after a mouse or touch selection.
  button.onpointerdown=e=>e.preventDefault();
  button.onclick=e=>{select(v);if(e.detail)button.blur();};
  row.append(button);return button;
 });
 pad.append(row);
 let current:string|undefined;
 return (view:string)=>{
  if(view===current)return;
  current=view;buttons.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.view===view)));
 };
}
