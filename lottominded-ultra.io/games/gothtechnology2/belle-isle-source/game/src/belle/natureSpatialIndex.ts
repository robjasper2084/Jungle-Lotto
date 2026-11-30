/** Source-order-preserving spatial queries for immutable nature placements.
 * This is exact culling on existing coordinates, not geometry simplification:
 * visible instances, distances, materials and LOD thresholds are unchanged.
 */
export class NatureSpatialIndex<T extends {x:number;z:number}> {
 private cells=new Map<string,number[]>();
 private readonly points: readonly T[];
 private readonly cellSize: number;
 constructor(points: readonly T[], cellSize = 96) {
  this.points = points;
  this.cellSize = cellSize;
  if(!Number.isFinite(cellSize)||cellSize<=0)throw Error('Invalid nature cell size');
  points.forEach((p,i)=>{
   if(!Number.isFinite(p.x)||!Number.isFinite(p.z))throw Error('Invalid nature placement');
   const key=Math.floor(p.x/cellSize)+','+Math.floor(p.z/cellSize);
   const list=this.cells.get(key);
   if(list)list.push(i);else this.cells.set(key,[i]);
  });
 }
 visitWithin(x:number,z:number,r:number,visit:(index:number,distanceSq:number)=>void){
  if(![x,z,r].every(Number.isFinite)||r<=0)return;
  const x0=Math.floor((x-r)/this.cellSize),x1=Math.floor((x+r)/this.cellSize);
  const z0=Math.floor((z-r)/this.cellSize),z1=Math.floor((z+r)/this.cellSize);
  const r2=r*r;
  const consider=(i:number)=>{
   const p=this.points[i],d=(p.x-x)**2+(p.z-z)**2;
   if(d<r2)visit(i,d);
  };
  if((x1-x0+1)*(z1-z0+1)>this.points.length/2){
   for(let i=0;i<this.points.length;i++)consider(i);
   return;
  }
  for(let a=x0;a<=x1;a++)for(let b=z0;b<=z1;b++){
   const list=this.cells.get(a+','+b);
   if(list)for(const i of list)consider(i);
  }
 }
 within(x:number,z:number,r:number):T[]{
  const ids:number[]=[];
  this.visitWithin(x,z,r,i=>ids.push(i));
  return ids.sort((a,b)=>a-b).map(i=>this.points[i]);
 }
}
