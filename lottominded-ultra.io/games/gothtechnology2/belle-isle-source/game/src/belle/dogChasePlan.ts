/** Pure, bounded pursuit planning. Production executes this module only in
 * dogChase.worker.ts. Terrain sampling and physical movement remain on the
 * game thread; a worker route never grants collision or enclosure permission. */
export type DogChasePoint={x:number;z:number};
export type DogChaseTarget=DogChasePoint&{id:string;kind:'deer'|'bird';y?:number;vx?:number;vz?:number;radius?:number;eligible?:boolean};
export type DogChaseGrid={originX:number;originZ:number;cellSize:number;width:number;height:number;walkable:Uint8Array;revision:number};
export type DogChaseRequest={generation:number;dog:DogChasePoint&{speed:number};targets:readonly DogChaseTarget[];nav:DogChaseGrid};
export type DogChaseMessage=DogChaseRequest&{type:'plan';requestId:number};
export type DogChaseCancel={type:'cancel';generation:number;requestId:number};
export type DogChaseResult={generation:number;requestId:number;navRevision:number;
 status:'route'|'stand-off'|'blocked'|'no-target'|'invalid-grid';targetId:string|null;
 targetKind:'deer'|'bird'|null;intercept:DogChasePoint|null;interceptSeconds:number;
 path:DogChasePoint[];partial:boolean;reason:string|null;visited:number;standOff:number};
export const DOG_CHASE_LIMITS=Object.freeze({replanMs:200,radius:40,maxLeadSeconds:2,maxTargetSpeed:9,
 maxGridSide:65,maxVisited:4225,maxTargets:64,maxPathPoints:128,minimumStandOff:1.3,workerTimeoutMs:1200});
const finite=(...values:number[])=>values.every(Number.isFinite);
const clamp=(n:number,a:number,b:number)=>Math.max(a,Math.min(b,n));

/** Shared eligibility only; target choice and route search stay in the worker.
 * The controller uses the same rule to invalidate a departed/airborne target
 * while an asynchronous replacement navigation window is being prepared. */
export function dogChaseTargetEligible(dog:DogChasePoint,target:DogChaseTarget|undefined|null):target is DogChaseTarget{
 return !!target&&typeof target.id==='string'&&target.id.length>0&&(target.kind==='deer'||target.kind==='bird')&&target.eligible!==false&&finite(target.x,target.z)&&Math.hypot(target.x-dog.x,target.z-dog.z)<=DOG_CHASE_LIMITS.radius;
}

/** Solve |relativePosition + targetVelocity * t| = pursuitSpeed * t,
 * retaining only a short prediction. Teleports and noisy velocities cannot
 * pull the planned intercept beyond the local chase radius. */
export function dogChaseIntercept(dog:DogChaseRequest['dog'],target:DogChaseTarget){
 const dx=target.x-dog.x,dz=target.z-dog.z,speed=clamp(Math.abs(dog.speed),1.5,7);
 let vx=Number.isFinite(target.vx)?target.vx!:0,vz=Number.isFinite(target.vz)?target.vz!:0;
 const velocity=Math.hypot(vx,vz);if(velocity>DOG_CHASE_LIMITS.maxTargetSpeed){const k=DOG_CHASE_LIMITS.maxTargetSpeed/velocity;vx*=k;vz*=k;}
 const a=vx*vx+vz*vz-speed*speed,b=2*(dx*vx+dz*vz),c=dx*dx+dz*dz;
 let seconds=Math.sqrt(c)/speed;
 if(Math.abs(a)<1e-7){if(Math.abs(b)>1e-7&&-c/b>=0)seconds=-c/b;}
 else{const discriminant=b*b-4*a*c;if(discriminant>=0){const root=Math.sqrt(discriminant),solutions=[(-b-root)/(2*a),(-b+root)/(2*a)].filter(t=>Number.isFinite(t)&&t>=0);if(solutions.length)seconds=Math.min(...solutions);}}
 seconds=clamp(seconds,0,DOG_CHASE_LIMITS.maxLeadSeconds);
 let x=target.x+vx*seconds,z=target.z+vz*seconds;
 const distance=Math.hypot(x-dog.x,z-dog.z);if(distance>DOG_CHASE_LIMITS.radius){const k=DOG_CHASE_LIMITS.radius/distance;x=dog.x+(x-dog.x)*k;z=dog.z+(z-dog.z)*k;}
 return {x,z,seconds};
}

function validGrid(nav:DogChaseGrid){
 return !!nav&&finite(nav.originX,nav.originZ,nav.cellSize,nav.revision)&&Number.isInteger(nav.revision)&&nav.revision>=0&&nav.cellSize>=.25&&nav.cellSize<=4&&
  Number.isInteger(nav.width)&&Number.isInteger(nav.height)&&nav.width>=3&&nav.height>=3&&
  nav.width<=DOG_CHASE_LIMITS.maxGridSide&&nav.height<=DOG_CHASE_LIMITS.maxGridSide&&
  nav.walkable instanceof Uint8Array&&nav.walkable.length===nav.width*nav.height&&nav.walkable.every(n=>n===0||n===1);
}
/** Small binary heap; bounded grid work stays off the render thread. */
class Frontier{
 private values:{id:number;score:number;cost:number}[]=[];
 get length(){return this.values.length;}
 add(id:number,score:number,cost:number){const value={id,score,cost};let i=this.values.length;this.values.push(value);while(i>0){const p=(i-1)>>1;if(this.values[p].score<=score)break;this.values[i]=this.values[p];i=p;}this.values[i]=value;}
 take(){const first=this.values[0],last=this.values.pop()!;if(this.values.length){let i=0;while(true){let child=i*2+1;if(child>=this.values.length)break;if(child+1<this.values.length&&this.values[child+1].score<this.values[child].score)child++;if(this.values[child].score>=last.score)break;this.values[i]=this.values[child];i=child;}this.values[i]=last;}return first;}
}
function cellPoint(nav:DogChaseGrid,id:number):DogChasePoint{return{x:nav.originX+(id%nav.width)*nav.cellSize,z:nav.originZ+Math.floor(id/nav.width)*nav.cellSize};}
function cellIndex(nav:DogChaseGrid,p:DogChasePoint){const x=Math.round((p.x-nav.originX)/nav.cellSize),z=Math.round((p.z-nav.originZ)/nav.cellSize);return x<0||z<0||x>=nav.width||z>=nav.height?-1:z*nav.width+x;}
const neighbors=[[-1,0],[1,0],[0,-1],[0,1],[-1,-1],[-1,1],[1,-1],[1,1]] as const;
function pathTo(nav:DogChaseGrid,start:number,end:number,came:Int32Array){
 const ids:number[]=[];let cursor=end;
 while(cursor!==start&&cursor>=0&&ids.length<=nav.walkable.length){ids.push(cursor);cursor=came[cursor];}
 if(cursor!==start)return [];
 return ids.reverse().map(i=>cellPoint(nav,i));
}
function routeTo(nav:DogChaseGrid,start:number,origin:DogChasePoint,goal:DogChasePoint,radius:number,budget:number){
 const count=nav.walkable.length,costs=new Float64Array(count).fill(Infinity),came=new Int32Array(count).fill(-1),closed=new Uint8Array(count),queue=new Frontier();
 const distance=(id:number)=>{const p=cellPoint(nav,id);return Math.hypot(p.x-goal.x,p.z-goal.z);};
 costs[start]=0;queue.add(start,distance(start),0);let best=start,bestDistance=distance(start),visited=0,reached=false;
 while(queue.length&&visited<budget){
  const item=queue.take(),id=item.id;if(closed[id]||item.cost!==costs[id])continue;closed[id]=1;visited++;
  const d=distance(id);if(d<bestDistance-1e-8||Math.abs(d-bestDistance)<1e-8&&costs[id]<costs[best]){best=id;bestDistance=d;}
  if(d<=radius){best=id;reached=true;break;}
  const x=id%nav.width,z=Math.floor(id/nav.width);
  for(const [ox,oz]of neighbors){const nx=x+ox,nz=z+oz;if(nx<0||nz<0||nx>=nav.width||nz>=nav.height)continue;const next=nz*nav.width+nx;
   if(!nav.walkable[next]||closed[next])continue;
   const point=cellPoint(nav,next);if(Math.hypot(point.x-origin.x,point.z-origin.z)>DOG_CHASE_LIMITS.radius)continue;
   // A diagonal cannot cut through a closed gate, wall or blocked corner.
   if(ox&&oz&&(!nav.walkable[z*nav.width+nx]||!nav.walkable[nz*nav.width+x]))continue;
   const cost=costs[id]+nav.cellSize*(ox&&oz?Math.SQRT2:1);if(cost>=costs[next])continue;
   costs[next]=cost;came[next]=id;queue.add(next,cost+Math.max(0,distance(next)-radius),cost);
  }
 }
 return {path:pathTo(nav,start,best,came),visited,reached,best,bestDistance};
}

/** Trim the final segment at the target's personal space, instead of placing
 * the dog's next waypoint inside the deer or bird body. */
function trimAtStandOff(from:DogChasePoint,path:DogChasePoint[],target:DogChasePoint,radius:number){
 const result:DogChasePoint[]=[];let previous=from;
 for(const point of path){const dx=point.x-previous.x,dz=point.z-previous.z,rx=previous.x-target.x,rz=previous.z-target.z,a=dx*dx+dz*dz,b=2*(rx*dx+rz*dz),c=rx*rx+rz*rz-radius*radius;
  if(c<=0)break;
  const discriminant=b*b-4*a*c;
  if(a>1e-10&&discriminant>=0){const t=(-b-Math.sqrt(discriminant))/(2*a);if(t>=0&&t<=1){result.push({x:previous.x+dx*t,z:previous.z+dz*t});return result;}}
  result.push(point);previous=point;
 }
 return result;
}

export function planDogChase(request:DogChaseRequest,requestId=0):DogChaseResult{
 const base:DogChaseResult={generation:request?.generation,requestId,navRevision:request?.nav?.revision??-1,status:'invalid-grid',targetId:null,targetKind:null,intercept:null,interceptSeconds:0,path:[],partial:false,reason:'Invalid navigation snapshot',visited:0,standOff:DOG_CHASE_LIMITS.minimumStandOff};
 if(!request||!Number.isInteger(request.generation)||request.generation<0||!request.dog||!finite(request.dog.x,request.dog.z,request.dog.speed)||!validGrid(request.nav)||!Array.isArray(request.targets))return base;
 const {nav,dog}=request,start=cellIndex(nav,dog);
 if(start<0||!nav.walkable[start])return{...base,status:'blocked',reason:'Dog is outside the prepared walkable navigation grid'};
 const targets=request.targets.filter(t=>dogChaseTargetEligible(dog,t))
  .sort((a,b)=>Math.hypot(a.x-dog.x,a.z-dog.z)-Math.hypot(b.x-dog.x,b.z-dog.z)||a.id.localeCompare(b.id)).slice(0,DOG_CHASE_LIMITS.maxTargets);
 if(!targets.length)return{...base,status:'no-target',reason:'No eligible nearby deer or bird'};
 let budget=DOG_CHASE_LIMITS.maxVisited,firstBlocked:DogChaseResult|undefined;
 for(const target of targets){
  const prediction=dogChaseIntercept(dog,target),intercept={x:prediction.x,z:prediction.z},standOff=Math.max(DOG_CHASE_LIMITS.minimumStandOff,clamp(Number.isFinite(target.radius)?target.radius!:0,0,2)+.78);
  const result={...base,targetId:target.id,targetKind:target.kind,intercept,interceptSeconds:prediction.seconds,standOff,reason:null};
  if(Math.hypot(dog.x-intercept.x,dog.z-intercept.z)<=standOff||Math.hypot(dog.x-target.x,dog.z-target.z)<=standOff)return{...result,status:'stand-off',visited:DOG_CHASE_LIMITS.maxVisited-budget};
  const route=routeTo(nav,start,dog,intercept,standOff,budget);budget-=route.visited;
  if(!route.path.length&&route.reached){const center=cellPoint(nav,start);if(Math.hypot(center.x-dog.x,center.z-dog.z)>.05)route.path.push(center);}
  const fullPath=trimAtStandOff(dog,trimAtStandOff(dog,route.path,target,standOff),intercept,standOff),path=fullPath.slice(0,DOG_CHASE_LIMITS.maxPathPoints),partial=!route.reached||fullPath.length>path.length;
  if(path.length)return{...result,status:'route',path,partial,reason:partial?'Route stops at the reachable navigation boundary':null,visited:DOG_CHASE_LIMITS.maxVisited-budget};
  firstBlocked??={...result,status:'blocked',partial:true,reason:'No collision-clear approach from the current navigation cell',visited:DOG_CHASE_LIMITS.maxVisited-budget};
  if(budget<=0)break;
 }
 return{...firstBlocked!,visited:DOG_CHASE_LIMITS.maxVisited-budget};
}
