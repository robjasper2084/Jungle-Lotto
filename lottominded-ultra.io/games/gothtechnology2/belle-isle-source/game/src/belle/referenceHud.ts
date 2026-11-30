import type {ParkMap,Point} from './terrain.ts';

type Pose={x:number;z:number;headingY:number;speed:number};
type MapLocation=Readonly<{x:number;z:number;accuracy:number}>;
export type ReferenceMapOverlay={
 position:()=>MapLocation|null|undefined;
 /** A provider may opt in when draw produces no pixels without a location. */
 emptyWithoutPosition?:boolean;
 draw:(ctx:CanvasRenderingContext2D,px:(x:number)=>number,pz:(z:number)=>number)=>void;
};
/** Additive connected-city geometry; the original island map stays unchanged. */
export type ReferenceMapContext={
 land:readonly (readonly (readonly Point[])[])[];
 roads:readonly {points:readonly Point[];width:number;foot?:boolean;name?:string}[];
};
/** Keep a live location and its uncertainty inside the local map's label margin. */
export function referenceLocationRange(selected:number,pose:Pick<Pose,'x'|'z'>,location?:MapLocation|null){
 if(!location||![pose.x,pose.z,location.x,location.z,location.accuracy].every(Number.isFinite)||location.accuracy<0)return selected;
 const extent=Math.hypot(location.x-pose.x,location.z-pose.z)+location.accuracy;
 return Math.max(selected,Math.ceil(extent/.7/50)*50);
}
function mapBounds(points:readonly [number,number][]){
 let minX=Infinity,minZ=Infinity,maxX=-Infinity,maxZ=-Infinity;
 for(const [x,z] of points){minX=Math.min(minX,x);minZ=Math.min(minZ,z);maxX=Math.max(maxX,x);maxZ=Math.max(maxZ,z);}
 return {minX,minZ,maxX,maxZ};
}
/** Fixed world-space paths can be reused while the rider pans and zooms. */
function mappedPath(rings:readonly (readonly Point[])[],closed:boolean){
 const path=new Path2D();
 for(const points of rings){
  if(!points.length)continue;
  path.moveTo(...points[0]);
  for(let i=1;i<points.length;i++)path.lineTo(...points[i]);
  if(closed)path.closePath();
 }
 return {path,bounds:mapBounds(rings[0])};
}
/** North-up local navigation, drawn from the same mapped geometry as the full island guide. */
export function createReferenceHud(map:ParkMap,overlay?:ReferenceMapOverlay,context?:ReferenceMapContext){
 const panel=document.createElement('section');panel.id='reference-hud';panel.setAttribute('aria-label','Local navigation');
 panel.innerHTML='<div class="reference-map-frame"><button type="button" class="reference-map" aria-label="Change local map range"><canvas width="320" height="320" role="img" aria-label="Local street map, north at the top"></canvas><span>N ↑</span><small>350 m</small></button><button type="button" class="map-zoom-out" aria-label="Zoom map out">−</button><button type="button" class="map-zoom-in" aria-label="Zoom map in">+</button></div><div class="reference-readout"><output class="reference-speed" aria-label="Speed">0 <small>MPH</small></output><strong class="reference-place"></strong><span class="reference-objective"></span></div>';
 document.body.append(panel);panel.hidden=true;
 const canvas=panel.querySelector('canvas')!,ctx=canvas.getContext('2d')!,button=panel.querySelector('button')!,rangeLabel=button.querySelector('small')!;
 const zoomIn=panel.querySelector<HTMLButtonElement>('.map-zoom-in')!,zoomOut=panel.querySelector<HTMLButtonElement>('.map-zoom-out')!;
 const ranges=[80,180,350,700,1400,2800];let index=2;
 function selectRange(next:number){
  index=Math.max(0,Math.min(ranges.length-1,next));
  rangeLabel.textContent=ranges[index]+' m';
  zoomIn.disabled=index===0;zoomOut.disabled=index===ranges.length-1;
 }
 zoomIn.onclick=()=>selectRange(index-1);
 zoomOut.onclick=()=>selectRange(index+1);
 let suppressTap=false,pinchSpan=0;
 const pointers=new Map<number,PointerEvent>();
 const span=()=>{const [a,b]=pointers.values();return Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY);};
 button.onpointerdown=e=>{
  if(e.pointerType!=='touch')return;
  if(!pointers.size)suppressTap=false;
  pointers.set(e.pointerId,e);button.setPointerCapture(e.pointerId);
  if(pointers.size===2){pinchSpan=span();suppressTap=true;}
 };
 button.onpointermove=e=>{
  if(!pointers.has(e.pointerId))return;
  pointers.set(e.pointerId,e);
  if(pointers.size!==2)return;
  const size=span();
  if(size>pinchSpan*1.45||size<pinchSpan/1.45){selectRange(index+(size>pinchSpan?-1:1));pinchSpan=size;}
 };
 button.onpointerup=button.onpointercancel=button.onlostpointercapture=e=>{pointers.delete(e.pointerId);};
 button.onclick=e=>{if(suppressTap&&e?.detail){suppressTap=false;return;}selectRange((index+1)%ranges.length);};
 button.addEventListener('wheel',e=>{if(!e.deltaY)return;e.preventDefault();selectRange(index+Math.sign(e.deltaY));},{passive:false});
 const speedText=panel.querySelector('.reference-speed')!.firstChild!,place=panel.querySelector('.reference-place')!,objective=panel.querySelector('.reference-objective')!;
 const land='#657554',water='#254a59';
 const areaColors:Record<string,string>={wood:'#425e48',forest:'#425e48',beach:'#d4bf8d',garden:'#899965',pitch:'#809675',playground:'#bf9e76',golf_course:'#879966'};
 const polygons=[
  ...(map.mainland?.length?[{rings:[map.mainland],fill:'#747968'}]:[]),
  ...(context?.land??[]).map(rings=>({rings,fill:land})),
  {rings:[map.island],fill:land},
  ...(map.outerIslets||[]).map(i=>({rings:[i.points],fill:land})),
  ...map.areas.filter(a=>a.kind in areaColors).map(a=>({rings:[a.points,...(a.holes??[])],fill:areaColors[a.kind]})),
  ...map.water.flatMap(w=>[{rings:[w.points],fill:water},...w.holes.map(points=>({rings:[points],fill:land}))])
 ].filter(p=>p.rings[0]?.length).map(p=>({fill:p.fill,...mappedPath(p.rings,true)}));
 const roads=[...map.roads,...(context?.roads??[])].map(road=>({road,...mappedPath([road.points],false)}));
 const buildings=map.buildings.map(b=>mappedPath([b.points],true));
 const labelWidths=new Map<string,number>();
 type Destination={x:number;z:number;name:string};
 function drawMap(p:Pose,destination:Destination|undefined,range:number){
  const scale=160/range,px=(x:number)=>160+(x-p.x)*scale,pz=(z:number)=>160+(z-p.z)*scale;
  ctx.clearRect(0,0,320,320);ctx.fillStyle='#254a59';ctx.fillRect(0,0,320,320);
  const intersects=(b:ReturnType<typeof mapBounds>,radius:number)=>
   b.minX<=p.x+radius && b.maxX>=p.x-radius && b.minZ<=p.z+radius && b.maxZ>=p.z-radius;
  const pixel=1/scale;
  ctx.save();
  ctx.setTransform(scale,0,0,scale,px(0),pz(0));
  for(const shape of polygons)if(intersects(shape.bounds,range+pixel)){ctx.fillStyle=shape.fill;ctx.fill(shape.path,'evenodd');}
  if(range<=700){
   ctx.fillStyle='#b9b2a0';
   for(const b of buildings)if(intersects(b.bounds,range+pixel))ctx.fill(b.path);
  }
  ctx.lineJoin='round';ctx.lineCap='round';
  for(const {road,bounds,path} of roads){
   const width=road.foot?1.6:Math.max(2,road.width*scale);
   // Keep the antialiased edge and even the longest allowed miter at bends.
   if(!intersects(bounds,range+pixel*(1+width*ctx.miterLimit)))continue;
   ctx.strokeStyle=road.foot?'#e3d7b3':'#f3dfb6';ctx.lineWidth=width*pixel;
   ctx.setLineDash(road.foot&&range<=700?[3*pixel,4*pixel]:[]);
   ctx.stroke(path);
  }
  ctx.restore();
  ctx.lineJoin='round';ctx.lineCap='round';
  const labels:{left:number;top:number;right:number;bottom:number}[]=[];
  const label=(name:string,x:number,y:number)=>{
   if(labels.length>=4||x<8||x>305||y<42||y>260)return;
   ctx.font='600 19px system-ui';
   let width=labelWidths.get(name);
   if(width===undefined){width=ctx.measureText(name).width;labelWidths.set(name,width);}
   const left=x+width+8<315?x+6:x-width-6,top=y-20;
   if(left<4||labels.some(b=>left<b.right+5&&left+width>b.left-5&&top<b.bottom+3&&y>b.top-3))return;
   if(left<176&&left+width>144&&top<179&&y>140)return;
   ctx.strokeStyle='#253c3c';ctx.lineWidth=4;ctx.strokeText(name,left,y);ctx.fillStyle='#fff6de';ctx.fillText(name,left,y);
   labels.push({left,top,right:left+width,bottom:y});
  };
  for(const l of map.landmarks){if(Math.abs(l.x-p.x)>range||Math.abs(l.z-p.z)>range)continue;ctx.fillStyle='#e6c880';ctx.beginPath();ctx.arc(px(l.x),pz(l.z),3,0,Math.PI*2);ctx.fill();if(range<=700)label(l.name.replace('Anna Scripps Whitcomb Conservatory','Conservatory').replace('James Scott Memorial Fountain','Scott Fountain').replace('William Livingstone Memorial Lighthouse','Livingstone Light'),px(l.x),pz(l.z)-5);}
  if(range<=180)for(const {road,bounds} of roads){if(road.foot||!road.name||!intersects(bounds,range))continue;const v=road.points.find(([x,z])=>Math.abs(x-p.x)<range*.8&&Math.abs(z-p.z)<range*.75);if(v){const n=labels.length;label(road.name,px(v[0]),pz(v[1])-6);if(labels.length>n)break;}}
  if(destination){const dx=destination.x-p.x,dz=destination.z-p.z,d=Math.hypot(dx,dz),f=Math.min(1,range*.85/Math.max(1,d));ctx.strokeStyle='#ffcf79';ctx.lineWidth=2;ctx.setLineDash([5,6]);ctx.beginPath();ctx.moveTo(160,160);ctx.lineTo(160+dx*scale*f,160+dz*scale*f);ctx.stroke();ctx.setLineDash([]);ctx.fillStyle='#ffcf79';ctx.beginPath();ctx.arc(160+dx*scale*f,160+dz*scale*f,7,0,Math.PI*2);ctx.fill();}
  ctx.save();ctx.translate(160,160);ctx.rotate(-p.headingY);ctx.fillStyle='#a0fffa';ctx.strokeStyle='#15232c';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(0,13);ctx.lineTo(-9,-10);ctx.lineTo(0,-5);ctx.lineTo(9,-10);ctx.closePath();ctx.fill();ctx.stroke();ctx.restore();
  // GPS is local presentation only; draw after the game rider so a matching
  // position stays visible. The overlay owns validity and clears itself on Stop.
  overlay?.draw(ctx,px,pz);
 }
 let lastRange=0;
 let lastPaint:{x:number;z:number;heading:number;range:number;targetX?:number;targetZ?:number}|undefined;
 canvas.addEventListener('contextrestored',()=>{lastPaint=undefined;labelWidths.clear();});
 return{update(p:Pose,visible:boolean,destination:Destination|undefined,location:string,competition:boolean){
  panel.hidden=!visible;panel.classList.toggle('reference-competition',competition);if(!visible){lastPaint=undefined;return;}
  const fix=overlay?.position(),range=referenceLocationRange(ranges[index],p,fix);
  const rangeText=range+' m'+(range>ranges[index]?' · GPS':'');
  if(rangeLabel.textContent!==rangeText)rangeLabel.textContent=rangeText;
  if(range!==lastRange){lastRange=range;button.setAttribute('aria-label',`Local map range ${range} metres. Click to change range.`);}
  // Tracking overlays can change while the rider is still. The empty map can
  // retain its canvas pixels until a draw input changes.
  const cacheable=!overlay||(overlay.emptyWithoutPosition&&!fix);
  if(!cacheable||!lastPaint||lastPaint.x!==p.x||lastPaint.z!==p.z||lastPaint.heading!==p.headingY||
     lastPaint.range!==range||lastPaint.targetX!==destination?.x||lastPaint.targetZ!==destination?.z){
   drawMap(p,destination,range);
   lastPaint=cacheable?{x:p.x,z:p.z,heading:p.headingY,range,targetX:destination?.x,targetZ:destination?.z}:undefined;
  }
  const mph=Math.round(Math.abs(p.speed)*2.23694)+' ';
  if(speedText.nodeValue!==mph)speedText.nodeValue=mph;
  if(place.textContent!==location)place.textContent=location;
  const targetLabel=competition?'Follow the numbered gates':destination?`${destination.name} · ${Math.round(Math.hypot(destination.x-p.x,destination.z-p.z))} m`:'Explore Belle Isle';
  if(objective.textContent!==targetLabel)objective.textContent=targetLabel;
 }};
}
