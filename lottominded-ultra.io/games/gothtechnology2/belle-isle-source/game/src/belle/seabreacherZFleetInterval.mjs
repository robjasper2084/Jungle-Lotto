// Diagnostic enclosure of the actual sampled RiverRoute and water-pose contract.
// No gameplay clearance or approval is issued by this module.
const finite=Number.isFinite, EPS=1e-6;
const v3=v=>Array.isArray(v)&&v.length===3&&v.every(finite);
const mul=(a,b)=>{const p=[a[0]*b[0],a[0]*b[1],a[1]*b[0],a[1]*b[1]];return [Math.min(...p),Math.max(...p)];};
const plus=(a,b)=>[a[0]+b[0],a[1]+b[1]];
const neg=a=>[-a[1],-a[0]];
const magnitude=a=>Math.max(Math.abs(a[0]),Math.abs(a[1]));
export function routeOriginBounds(route,d0,d1){
 const pts=route?.samples,L=route?.length;
 if(!finite(L)||L<=0||!Array.isArray(pts)||pts.length!==513||pts.some(p=>!finite(p?.x)||!finite(p?.z))||!finite(d0)||!finite(d1)||d0<0||d1<d0||d1/L>1e8)throw Error('Unsupported sampled route interval');
 const n=512;
 let minX=Infinity,minZ=Infinity,maxX=-Infinity,maxZ=-Infinity;
 function add(x,z){minX=Math.min(minX,x);minZ=Math.min(minZ,z);maxX=Math.max(maxX,x);maxZ=Math.max(maxZ,z);}
 function at(d){const u=((d%L)+L)%L/L*n,i=Math.min(n-1,Math.floor(u)),f=u-i,a=pts[i],b=pts[i+1];add(a.x+(b.x-a.x)*f,a.z+(b.z-a.z)*f);}
 if(d1-d0>=L){for(const p of pts)add(p.x,p.z);}
 else{
  at(d0);at(d1);
  // Include all piecewise-linear knots in the closed interval, with a small
  // extra segment on either side to avoid rounding away an exact knot.
  const first=Math.max(0,Math.floor(d0/L*n)-1),last=Math.ceil(d1/L*n)+1;
  for(let k=first;k<=last;k++){const i=k%n,p=pts[i];add(p.x,p.z);if(i===0&&k>0){const q=pts[n];add(q.x,q.z);}}
 }
 return {minX:minX-EPS,maxX:maxX+EPS,minZ:minZ-EPS,maxZ:maxZ+EPS};
}
export function encloseFleetInterval(v,localBounds,t0,t1){
 if(typeof v?.id!=='string'||!v.id||!finite(v.speed)||v.speed<0||!finite(v.phase)||v.phase<0||v.phase>1||!finite(v.length)||v.length<=0||!finite(v.width)||v.width<=0||!finite(t0)||!finite(t1)||t0<0||t1<t0||t1-t0>1||!v3(localBounds?.min)||!v3(localBounds?.max)||localBounds.min.some((a,i)=>a>localBounds.max[i]))throw Error('Incomplete fleet interval');
 const r=routeOriginBounds(v.route,v.phase*v.route.length+t0*v.speed,v.phase*v.route.length+t1*v.speed);
 // displayedWater.ts: river displacement <= .075+.045+.08, convex
 // triangle interpolation and edge fade, or inland datum 1.05 m. Keep both.
 const waterMin=-.201,waterMax=1.051,delta=waterMax-waterMin;
 const pitch=Math.atan2(delta,2*Math.max(.05,v.length*.4));
 const roll=Math.atan2(delta,2*Math.max(.05,v.width*.4));
 const sp=[-Math.sin(pitch),Math.sin(pitch)],cp=[Math.cos(pitch),1],sr=[-Math.sin(roll),Math.sin(roll)],cr=[Math.cos(roll),1];
 const [x,y,z]=localBounds.min.map((a,i)=>[a,localBounds.max[i]]);
 // Actual YXZ rotation: first Z roll, then X pitch, then Y heading.
 const x1=plus(mul(cr,x),neg(mul(sr,y))),y1=plus(mul(sr,x),mul(cr,y));
 const y2=plus(mul(cp,y1),neg(mul(sp,z))),z2=plus(mul(sp,y1),mul(cp,z));
 // Heading is unrestricted. Preserve an upper bound on the horizontal radius.
 const h=Math.hypot(magnitude(x1),magnitude(z2))+EPS;
 const min=[r.minX-h,waterMin+y2[0]-EPS,r.minZ-h],max=[r.maxX+h,waterMax+y2[1]+EPS,r.maxZ+h];
 if(!v3(min)||!v3(max))throw Error('Fleet envelope overflow');
 return {id:v.id,min,max};
}
