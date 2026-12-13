import type {ParkMap} from './terrain.ts';
export type Area='marina'|'course'|'preserve'|'river'|'island';
export const zoneKey='belle-loading-area';
const localShots={
 harbor:'Harbor Vista',grove:'Nature Preserve Morning',sprint:'Hydroplane Sprint',city:'Detroit to the Riverbed'
};
type LocalShot=keyof typeof localShots;
const dives={'launch-dive':'Seabreacher · First Dive','perch-patrol':'Perch Patrol','surface-run':'Back to the Surface'};
const rides={
 'lift-off':'Hoverbike Takeoff',cadillac:'Cadillac Cruise','jet-ski':'Jet Ski · Boat Club Run',
 'one-wheel':'One Wheel Across MacArthur',speedboat:'Speedboat on the Detroit River',jetson:'Jetson ONE · Over Belle Isle'
};
export const shots={...dives,'bridge-approach':'MacArthur Bridge',onboard:'On Board at Hydrofest',...localShots,...rides};
export type Shot=keyof typeof shots;
export const isLocalShot=(shot:Shot)=>Object.hasOwn(localShots,shot);
export const isDive=(shot:Shot)=>Object.hasOwn(dives,shot);
export const chapterSeconds=7;
export function shuffle(area:string,previous:string,random=Math.random):LocalShot[]{
 const ids=(Object.keys(localShots) as LocalShot[]);
 for(let i=ids.length-1;i>0;i--){
  const j=Math.floor(random()*(i+1));[ids[i],ids[j]]=[ids[j],ids[i]];
 }
 const local:LocalShot|undefined=area==='preserve'?'grove':area==='course'?'sprint':area==='marina'?'harbor':undefined;
 const first=local&&local!==previous?local:
  ids.find(s=>s!==previous&&(area!=='river'||s!=='grove'))!;
 // Keep the nearby scene early without repeating the last opener.
 const lead:LocalShot[]=local&&local!==first?[first,local]:[first];
 return [...lead,...ids.filter(s=>!lead.includes(s))];
}
export function loadingPlaylist(area:string,previous:string,query:URLSearchParams,lastDive=''){
 const preserve=query.get('loading')==='preserve';
 const locations=shuffle(preserve?'preserve':area,preserve?'':previous);
 const diveOrder=Object.keys(dives) as (keyof typeof dives)[];
 const next=(diveOrder.findIndex(id=>id===lastDive)+1)%diveOrder.length;
 const opening=diveOrder.slice(next).concat(diveOrder.slice(0,next));
 // Keep the three-part dive together and alternate rides with the island views.
 const reel:Shot[]=[
  'bridge-approach','lift-off',...opening,'cadillac','onboard',locations[0],
  'jet-ski',locations[1],'one-wheel',locations[2],'speedboat',locations[3],'jetson'
 ];
 // Only the explicit nature preview should override the bridge opener.
 const ordered=preserve?['grove' as const,...reel.filter(id=>id!=='grove')]:reel;
 return query.get('reel')==='short'?ordered.slice(0,1):ordered;
}
export function loadingArea(map:ParkMap,x:number,z:number,marine:boolean):Area{
 if(marine)return 'course';
 if(Math.hypot(x-3127.02,z+9.59)<265)return 'preserve';
 if(Math.hypot(x-657.085,z-737.947)<105)return 'marina';
 // Compare squared distance to full segments, including a non-repeated seam.
 const close=(points:ParkMap['island'])=>{
  for(let i=0,j=points.length-1;i<points.length;j=i++){
   const [a,b]=points[j],[u,v]=points[i],dx=u-a,dz=v-b;
   if(x<Math.min(a,u)-85||x>Math.max(a,u)+85||z<Math.min(b,v)-85||z>Math.max(b,v)+85)continue;
   const t=Math.max(0,Math.min(1,((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz||1)));
   if((x-a-t*dx)**2+(z-b-t*dz)**2<=85**2)return true;
  }return false;
 };
 if(map.outerIslets?.some(islet=>close(islet.points)))return 'marina';
 return close(map.island)||close(map.shoreline)||map.water.some(l=>close(l.points))?'river':'island';
}
export function read(key:string){try{return localStorage.getItem(key)||''}catch{return ''}}
export function write(key:string,value:string){try{localStorage.setItem(key,value)}catch{/* Storage is optional. */}}
export function rememberArea(map:ParkMap){
 let previous=read(zoneKey),next=0;
 return (ms:number,x:number,z:number,boat:boolean,sub=false)=>{
  if(!sub&&ms<next)return;
  next=ms+1800;
  const area=sub?'marina':loadingArea(map,x,z,boat);
  if(area!==previous){previous=area;write(zoneKey,area)}
 };
}
