import type {ParkTerrain} from './terrain.ts';
import {conservativeRiverBedDepth,type RiverBedField} from './riverExplorationPlan.ts';

type Point={x:number;y:number;z:number};
export type Ray=(origin:Point,direction:Point,distance:number,radius:number)=>number|null;
type Node=Point&{neighbors:number[]};
export type RiverGraph={nodes:Node[];tileNodes:number[][]};

export function riverSafety(terrain:ParkTerrain,field:RiverBedField,trafficRay:Ray=()=>null){
 const wet=(x:number,z:number)=>!terrain.land(x,z,0)&&!terrain.map.water.some(w=>terrain.contains(x,z,w.points)&&!w.holes.some(h=>terrain.contains(x,z,h)));
 const depth=(x:number,z:number,radius=0)=>conservativeRiverBedDepth(field,{minX:x-radius,maxX:x+radius,minZ:z-radius,maxZ:z+radius})??0;
 const safePoint=(p:Point,radius:number)=>{
  if(![p.x,p.y,p.z,radius].every(Number.isFinite)||radius<0||p.y>.2)return false;
  const margin=Math.max(5,radius);
  for(let i=0;i<8;i++){const angle=i*Math.PI/4;if(!wet(p.x+margin*Math.sin(angle),p.z+margin*Math.cos(angle)))return false;}
  if(-p.y+1.45>depth(p.x,p.z,margin))return false;
  const origin={x:p.x,y:p.y-1.4,z:p.z},up={x:0,y:1,z:0};
  return terrain.raycastFlight(origin,up,2.8,margin)===null&&trafficRay(origin,up,2.8,margin)===null;
 };
 const clearSegment=(a:Point,b:Point,radius:number,check=safePoint)=>{
  const length=Math.hypot(b.x-a.x,b.y-a.y,b.z-a.z),count=Math.max(1,Math.ceil(length/3));
  if(!Number.isFinite(length)||count>96)return false;
  const p={x:0,y:0,z:0};
  for(let i=0;i<=count;i++){const t=i/count;p.x=a.x+(b.x-a.x)*t;p.y=a.y+(b.y-a.y)*t;p.z=a.z+(b.z-a.z)*t;if(!check(p,radius))return false;}
  return true;
 };
 return {wet,depth,safePoint,clearSegment};
}

/** Both startup paths use the same directed edge tests and insertion order.
 * The dedicated worker has no UI events to yield for. */
export async function buildRiverGraph(field:RiverBedField,{depth,safePoint,clearSegment}:ReturnType<typeof riverSafety>,yieldTask?:()=>Promise<void>):Promise<RiverGraph>{
 const nodes:Node[]=[],tileNodes:number[][]=[];
 for(const tile of field.tiles){
  // Reverse edges revisit the same probes. Only memoize exact coordinates
  // while building this static tile, before traffic attaches. Runtime and
  // swept-motion queries retain the live safety checks.
  const samples=new Map<string,boolean>();
  const graphSafe=(p:Point,radius:number)=>{
   const key=p.x+','+p.y+','+p.z+','+radius;
   const known=samples.get(key);
   if(known!==undefined)return known;
   const valid=safePoint(p,radius);samples.set(key,valid);return valid;
  };
  const ids:number[]=[],grid=new Map<string,number>();
  for(let row=5;row<tile.rows-5;row+=6){for(let col=5;col<tile.cols-5;col+=6){
   const x=tile.originX+col*field.step,z=tile.originZ+row*field.step,bottom=depth(x,z,5);
   if(bottom<8.2)continue;const node:Node={x,y:Math.max(-10.3,-bottom+2.0),z,neighbors:[]};
   if(!graphSafe(node,5))continue;const index=nodes.length;grid.set(col+','+row,index);nodes.push(node);ids.push(index);
  }if(yieldTask)await yieldTask();}
  let edgeBatch=0;
  for(const [key,index] of grid){const [col,row]=key.split(',').map(Number);
   for(const [dx,dz] of [[6,0],[0,6],[-6,0],[0,-6],[6,6],[-6,6],[6,-6],[-6,-6]]){
    const neighbor=grid.get((col+dx)+','+(row+dz));
    if(neighbor!==undefined&&clearSegment(nodes[index],nodes[neighbor],5,graphSafe))nodes[index].neighbors.push(neighbor);
   }
   if(yieldTask&&++edgeBatch%8===0)await yieldTask();
  }
  tileNodes.push(ids);
 }
 return {nodes,tileNodes};
}
