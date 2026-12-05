import type {ParkTerrain,ParkMap} from './terrain.ts';

export function guidePoints(roads:ParkMap['roads'],terrain:ParkTerrain){
 const blocked=placementQuery(terrain),out:[number,number][]=[];
 for(const road of roads)for(let i=1;i<road.points.length;i++){
  const [ax,az]=road.points[i-1],dx=road.points[i][0]-ax,dz=road.points[i][1]-az;
  const steps=Math.max(1,Math.ceil(Math.hypot(dx,dz)/8));
  for(let j=0;j<steps;j++){
   const x=ax+dx*j/steps,z=az+dz*j/steps;
   if(terrain.land(x,z)&&!blocked(x,z,2))out.push([x,z]);
  }
 }
 return out;
}

// Use only within a synchronous placement pass while the source bounds
// are static. The narrow-phase checks and their input order are unchanged.
export function placementQuery(terrain:ParkTerrain){
 type Boxes=ParkTerrain['boxes'];
 const cells=new Map<number,Map<number,Boxes>>(),empty:Boxes=[];
 const full=(x:number,z:number,m:number)=>terrain.obstructed(x,z,m);
 const source=terrain.boxes;
 if(!source?.length)return full;
 const pad=8,count=source.length;
 const cell=(x:number)=>Math.floor(x/96);
 for(const b of source){
  const x0=cell(b.minX-pad),x1=cell(b.maxX+pad),z0=cell(b.minZ-pad),z1=cell(b.maxZ+pad);
  if(![x0,x1,z0,z1].every(Number.isSafeInteger)||(x1-x0+1)*(z1-z0+1)>4096)return full;
  for(let x=x0;x<=x1;x++){
   let row=cells.get(x);
   if(!row)cells.set(x,row=new Map());
   for(let z=z0;z<=z1;z++){
    let boxes=row.get(z);
    if(!boxes)row.set(z,boxes=[]);
    boxes.push(b);
   }
  }
 }
 return (x:number,z:number,m:number)=>m>pad||source!==terrain.boxes||source.length!==count?
  full(x,z,m):terrain.obstructed(x,z,m,cells.get(cell(x))?.get(cell(z))??empty);
}
