import type {Point,ParkMap} from './terrain.ts';

// Replace only the flat render footprint with the existing graded approach.
// The authored land and collision rings remain immutable.
export function cutMainlandLandingFlatLand(bridge:ParkMap['bridge'],flat:Point[][][]):Point[][][]{
 const ux=(bridge.b[0]-bridge.a[0])/bridge.length,uz=(bridge.b[1]-bridge.a[1])/bridge.length;
 const world=(s:number,w:number):Point=>[bridge.a[0]+ux*s+uz*w,bridge.a[1]+uz*s-ux*w];
 const local=([x,z]:Point):Point=>[(x-bridge.a[0])*ux+(z-bridge.a[1])*uz,(x-bridge.a[0])*uz-(z-bridge.a[1])*ux];
 const ring:Point[]=[world(-180,-38),world(0,-38),world(0,38),world(-180,38),world(-180,-38)];
 function inside(q:Point,r:Point[]){
  let yes=false;for(let i=0,j=r.length-1;i<r.length;j=i++){
   const a=r[j],b=r[i];if((a[1]>q[1])!==(b[1]>q[1])&&q[0]<(b[0]-a[0])*(q[1]-a[1])/(b[1]-a[1])+a[0])yes=!yes;
  }return yes;
 }
 function touches(a:Point,b:Point){
  const p=local(a),q=local(b);let low=0,high=1;
  for(const [i,min,max] of [[0,-180,0],[1,-38,38]]){
   const d=q[i]-p[i];if(Math.abs(d)<1e-10){if(p[i]<min||p[i]>max)return false;continue;}
   const t=(min-p[i])/d,u=(max-p[i])/d;low=Math.max(low,Math.min(t,u));high=Math.min(high,Math.max(t,u));if(low>high)return false;
  }return true;
 }
 const area=(r:Point[])=>r.reduce((sum,p,i)=>{const q=r[(i+1)%r.length];return sum+p[0]*q[1]-q[0]*p[1];},0)/2;
 const owners=flat.map((p,i)=>({p,i})).filter(({p})=>ring.every(q=>inside(q,p[0])&&!p.slice(1).some(h=>inside(q,h)))&&!p.some(r=>r.some((q,i)=>touches(q,r[(i+1)%r.length]))));
 if(owners.length!==1)throw Error('MacArthur Jefferson landing must occupy one uninterrupted mainland polygon');
 const {p,i}=owners[0],hole=area(ring)*area(p[0])>0?ring.slice().reverse():ring;
 return flat.map((part,j)=>i===j?[...part,hole]:part);
}
