type NativePaint = (x:number,z:number,heading:number)=>void;

/** Retain a CSS-collapsed overview's latest pose. Its separately painted
 * local map is unaffected. A ResizeObserver restores the overview before
 * first paint without querying geometry on every game frame. */
export function nativeMapPaint(canvas:HTMLCanvasElement,paint:NativePaint){
 let collapsed=false,observed=false;
 let pending:[number,number,number]|undefined;
 let observer:ResizeObserver|undefined;
 try{
  if(typeof ResizeObserver!=='undefined'){
   observer=new ResizeObserver(entries=>{
    const box=entries.find(e=>e.target===canvas)?.contentRect;
    if(!box)return;
    observed=true;
    collapsed=box.width===0&&box.height===0;
    if(!collapsed&&pending){
     const pose=pending;pending=undefined;paint(...pose);
    }
   });
   observer.observe(canvas);
  }
 }catch{observer?.disconnect();observer=undefined;}
 return (x:number,z:number,heading:number,solo:boolean)=>{
  if(observer&&!observed){
   // Browsers need not send an initial size notification for display:none.
   observed=true;
   try{collapsed=canvas.checkVisibility?.()===false;}catch{collapsed=false;}
  }
  if(solo&&collapsed){pending=[x,z,heading];return;}
  pending=undefined;
  paint(x,z,heading);
 };
}
