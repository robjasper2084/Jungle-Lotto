import layout from './waterfrontLayout.json' with {type:'json'};
import type {Point} from './terrain.ts';
export const southPier=layout.piers.find(p=>p.id==='1127402263')!;
const piers=southPier.points as Point[];
// The last landward turn of mapped park path 507290017.
export const southDeck:Point[]=[[3227.94,787.85],...piers];
function normal(a:Point,b:Point):Point{
  const dx=b[0]-a[0],dz=b[1]-a[1],length=Math.hypot(dx,dz);
  return [dz/length,-dx/length];
}
export function pierEdge(points:Point[],index:number,offset:number):Point{
  const center=points[index],before=normal(points[Math.max(0,index-1)],points[Math.max(1,index)]);
  const after=normal(points[Math.min(index,points.length-2)],points[Math.min(index+1,points.length-1)]);
  const factor=offset/(1+before[0]*after[0]+before[1]*after[1]);
  return [center[0]+(before[0]+after[0])*factor,center[1]+(before[1]+after[1])*factor];
}
const outline=[...southDeck.map((_,i)=>pierEdge(southDeck,i,-southPier.width/2)),
  ...southDeck.map((_,i)=>pierEdge(southDeck,i,southPier.width/2)).reverse()];
const xs=outline.map(p=>p[0]),zs=outline.map(p=>p[1]);
const bounds=[Math.min(...xs),Math.max(...xs),Math.min(...zs),Math.max(...zs)];
export function onSouthPier(x:number,z:number,margin:number){
  if(x<bounds[0]-margin||x>bounds[1]+margin||z<bounds[2]-margin||z>bounds[3]+margin)return false;
  let inside=false;
  for(let i=0,j=outline.length-1;i<outline.length;j=i++){
    const a=outline[j],b=outline[i],dx=b[0]-a[0],dz=b[1]-a[1];
    if((a[1]>z)!==(b[1]>z)&&x<a[0]+dx*(z-a[1])/dz)inside=!inside;
    const t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz)));
    if((x-a[0]-dx*t)**2+(z-a[1]-dz*t)**2<=margin*margin+1e-10)return true;
  }
  return inside;
}
// Shear the last bay at each end onto the bisector, so the two original
// rail meshes meet on both edges of a turn. The rest of the pier stays put.
export function joinedPierVertex(index:number,x:number,z:number):Point{
  const a=southDeck[index],b=southDeck[index+1],n=normal(a,b),length=Math.hypot(b[0]-a[0],b[1]-a[1]);
  const along=(x-a[0])*(-n[1])+(z-a[1])*n[0],side=(x-a[0])*n[0]+(z-a[1])*n[1];
  const end=along<length/2?index:index+1,center=southDeck[end],edge=pierEdge(southDeck,end,side);
  const weight=Math.max(0,1-Math.abs(along-(end===index?0:length))/3);
  return [x+(edge[0]-center[0]-n[0]*side)*weight,z+(edge[1]-center[1]-n[1]*side)*weight];
}
