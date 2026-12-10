// Same-world authored game volume. This is NOT the surveyed geography adapter.
const finite=Number.isFinite;
const radius=3,halfHeight=1.5,worldLimit=7397;
const valid=p=>p&&[p.x,p.z,p.depth,p.heading].every(finite)&&p.depth>=0&&Math.max(Math.abs(p.x),Math.abs(p.z))<=worldLimit;
export function createUnifiedRiverVolume({wet,bed,excluded,solidRay,trafficRay,surfaceSweep}){
 // Each 1 m cache cell certifies its whole hull-expanded rectangle, not its
 // centre. Static authored map/bed data only; dynamic vessels are never cached.
 const cells=new Map();
 const cellDepth=(i,j)=>{
  const key=i+','+j,prior=cells.get(key);if(prior!==undefined)return prior;
  const b={minX:i-radius,maxX:i+1+radius,minZ:j-radius,maxZ:j+1+radius};
  let result=0;
  if(Math.max(Math.abs(b.minX),Math.abs(b.maxX),Math.abs(b.minZ),Math.abs(b.maxZ))<=worldLimit&&!excluded(b)){
   let clear=true;
   for(const x of [b.minX,(b.minX+b.maxX)/2,b.maxX])for(const z of [b.minZ,(b.minZ+b.maxZ)/2,b.maxZ])if(!wet(x,z))clear=false;
   const value=clear?bed(b):null;
   if(finite(value)&&value>=halfHeight)result=value;
  }
  if(cells.size>=2048)cells.delete(cells.keys().next().value);
  cells.set(key,result);return result;
 };
 function depth(a,b=a){
  if(![a.x,a.z,b.x,b.z].every(finite))return 0;
  const x0=Math.floor(Math.min(a.x,b.x)),x1=Math.floor(Math.max(a.x,b.x)),z0=Math.floor(Math.min(a.z,b.z)),z1=Math.floor(Math.max(a.z,b.z));
  if((x1-x0+1)*(z1-z0+1)>256)return 0;
  let value=Infinity;for(let j=z0;j<=z1;j++)for(let i=x0;i<=x1;i++)value=Math.min(value,cellDepth(i,j));
  return finite(value)?value:0;
 }
 function clearSegment(a,b,altA=0,altB=0,pitch=0,orientationExtent=0){
  const dy=altB-b.depth-(altA-a.depth),dx=b.x-a.x,dz=b.z-a.z,dist=Math.hypot(dx,dy,dz);
  const d=dist>1e-8?{x:dx/dist,y:dy/dist,z:dz/dist}:{x:0,y:1,z:0};
  const extent=Math.max(halfHeight,Math.abs(Math.sin(pitch))*2.55+.75,orientationExtent);
  if(orientationExtent>0){
   // A vertical column at the swept midpoint, expanded by half the travel,
   // covers intermediate heights missed by the three ordinary hull rays.
   const low=Math.min(altA-a.depth,altB-b.depth)-extent,high=Math.max(altA-a.depth,altB-b.depth)+extent;
   const o={x:(a.x+b.x)/2,y:low,z:(a.z+b.z)/2},d={x:0,y:1,z:0},margin=radius+Math.hypot(dx,dz)/2;
   if(solidRay(o,d,high-low,margin)!=null||trafficRay(o,d,high-low,margin)!=null)return false;
  }
  for(const offset of [-extent,0,extent]){
   const o={x:a.x,y:altA-a.depth+offset,z:a.z},length=Math.max(.01,dist);
   if(solidRay(o,d,length,radius)!=null||trafficRay(o,d,length,radius)!=null)return false;
  }
  return true;
 }
 function sample(x,z){
  const p={x,z,depth:0,heading:0};
  if(!valid(p)||!wet(x,z))return undefined;
  const available=depth(p);
  // Preserve legacy surface-only access to shallow or excluded cells.
  // They grant exactly zero diving allowance.
  return {wet:true,bottomDepth:Math.max(halfHeight,available),surfaceClear:true,fishNear:false};
 }
 function sweep(a,b,altA=0,altB=0,pitch=0,orientationExtent=0){
  if(!valid(a)||!valid(b)||![altA,altB,pitch,orientationExtent].every(finite)||altA<0||altB<0||orientationExtent<0||orientationExtent>5)return false;
  if(!wet(a.x,a.z)||!wet(b.x,b.z))return false;
  if(a.depth===0&&b.depth===0){
   if(!surfaceSweep(a,b))return false;
   return altA||altB||orientationExtent?clearSegment(a,b,altA,altB,pitch,orientationExtent):true;
  }
  const available=depth(a,b),extent=Math.max(halfHeight,Math.abs(Math.sin(pitch))*2.55+.75,orientationExtent);
  if(available<halfHeight||Math.max(a.depth,b.depth)+extent>available+1e-6)return false;
  if(!clearSegment(a,b,altA,altB,pitch,orientationExtent))return false;
  return true;
 }
 function breachClearance(p,dist,peak=6.5){
  if(!valid(p)||!finite(dist)||dist<0||dist>80)return false;
  const d={x:Math.sin(p.heading),y:0,z:Math.cos(p.heading)},start={...p,depth:0};
  for(let i=0,n=Math.max(1,Math.ceil(dist));i<=n;i++){
   const q={...start,x:p.x+d.x*dist*i/n,z:p.z+d.z*dist*i/n};
   if(!surfaceSweep(q,q))return false;
  }
  for(const y of [1,3,5,peak]){const o={x:p.x,y,z:p.z};if(solidRay(o,d,dist+.01,radius)!=null||trafficRay(o,d,dist+.01,radius)!=null)return false;}
  return true;
 }
 return {sample,sweep,depth,breachClearance,bedAt:(x,z)=>bed({minX:x,maxX:x,minZ:z,maxZ:z})};
}
