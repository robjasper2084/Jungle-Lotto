import type {Point,ParkMap} from './terrain.ts';
import {BANK_RUN,WING_END,WING_INNER} from './macArthurGrade.ts';

export function cutMainlandLandingFlatLand(bridge:ParkMap['bridge'],flat:Point[][][]):Point[][][]{
 return cutLandingFlatLand(bridge,flat,'mainland');
}

/** Used at build time for Belle Isle and at scene creation for Jefferson.
 * Distance is positive inland. Only the two banks project under the span,
 * leaving the original flat trail between them. Never modify collision rings. */
export function cutLandingFlatLand(bridge:ParkMap['bridge'],flat:Point[][][],end:'mainland'|'island'):Point[][][]{
 const island=end==='island',origin=island?bridge.b:bridge.a,inland=island?1:-1,depth=island?110:180;
 const ux=(bridge.b[0]-bridge.a[0])/bridge.length,uz=(bridge.b[1]-bridge.a[1])/bridge.length;
 const world=(d:number,w:number):Point=>[origin[0]+ux*d*inland+uz*w,origin[1]+uz*d*inland-ux*w];
 const local=([x,z]:Point):Point=>[((x-origin[0])*ux+(z-origin[1])*uz)*inland,(x-origin[0])*uz-(z-origin[1])*ux];
 const ring=[world(0,-38),world(depth,-38),world(depth,38),world(0,38),
  world(0,WING_END),world(-BANK_RUN,WING_END),world(-BANK_RUN,WING_INNER),world(0,WING_INNER),
  world(0,-WING_INNER),world(-BANK_RUN,-WING_INNER),world(-BANK_RUN,-WING_END),world(0,-WING_END),world(0,-38)];
 function inside(q:Point,r:Point[]){
  let yes=false;for(let i=0,j=r.length-1;i<r.length;j=i++){
   const a=r[j],b=r[i];if((a[1]>q[1])!==(b[1]>q[1])&&q[0]<(b[0]-a[0])*(q[1]-a[1])/(b[1]-a[1])+a[0])yes=!yes;
  }return yes;
 }
 // Check each part separately. A pond inside the approach or either bank,
 // even one that contains none of the corners, must stop the cut.
 function touchesBox(p:Point,q:Point,start:number,stop:number,left:number,right:number){
  let low=0,high=1;
  for(const [i,min,max] of [[0,start,stop],[1,left,right]]){
   const d=q[i]-p[i];if(Math.abs(d)<1e-10){if(p[i]<min||p[i]>max)return false;continue;}
   const t=(min-p[i])/d,u=(max-p[i])/d;low=Math.max(low,Math.min(t,u));high=Math.min(high,Math.max(t,u));if(low>high)return false;
  }return true;
 }
 function touches(a:Point,b:Point){
  const p=local(a),q=local(b);
  if(Math.max(p[0],q[0]) < -BANK_RUN||Math.min(p[0],q[0])>depth||
     Math.max(p[1],q[1]) < -38||Math.min(p[1],q[1])>38)return false;
  return touchesBox(p,q,0,depth,-38,38)||touchesBox(p,q,-BANK_RUN,0,WING_INNER,WING_END)||
   touchesBox(p,q,-BANK_RUN,0,-WING_END,-WING_INNER);
 }
 const area=(r:Point[])=>r.reduce((sum,p,i)=>{const q=r[(i+1)%r.length];return sum+p[0]*q[1]-q[0]*p[1];},0)/2;
 const owners=flat.map((p,i)=>({p,i})).filter(({p})=>ring.every(q=>inside(q,p[0])&&!p.slice(1).some(h=>inside(q,h)))&&!p.some(r=>r.some((q,i)=>touches(q,r[(i+1)%r.length]))));
 if(owners.length!==1)throw Error(island?'MacArthur island landing must occupy one uninterrupted dry-land polygon':
  'MacArthur Jefferson landing must occupy one uninterrupted mainland polygon');
 const {p,i}=owners[0],hole=area(ring)*area(p[0])>0?ring.slice().reverse():ring;
 return flat.map((part,j)=>i===j?[...part,hole]:part);
}
