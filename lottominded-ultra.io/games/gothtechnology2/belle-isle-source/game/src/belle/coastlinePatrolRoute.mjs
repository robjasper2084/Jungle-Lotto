// The aerial patrol has its own spline and never takes ownership of ground
// traffic locks, player controls, or the playable Jetson's flight controller.
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
function inside(x,z,poly){
 let c=false;
 for(let i=0,j=poly.length-1;i<poly.length;j=i++){
  const a=poly[i],b=poly[j];
  if((a[1]>z)!==(b[1]>z)&&x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0])c=!c;
 }
 return c;
}
function bump(t,at){
 const d=Math.min(Math.abs(t-at),1-Math.abs(t-at))/.055;
 return Math.exp(-d*d);
}
function curve(a,b,c,d,t){
 const t2=t*t,t3=t2*t;
 return .5*((2*b)+(-a+c)*t+(2*a-5*b+4*c-d)*t2+(-a+3*b-3*c+d)*t3);
}
/** Build a distance-parametrized spline from the *island* boundary, not the
 * separate mainland/Detroit River shoreline layer. */
export function buildCoastlinePatrol(island){
 const poly=island.filter(p=>p.length>=2&&p.every(Number.isFinite));
 if(poly.length<6)return null;
 let area=0;
 for(let i=0;i<poly.length;i++){
  const [x,z]=poly[i],[xx,zz]=poly[(i+1)%poly.length];
  area+=x*zz-xx*z;
 }
 if(Math.abs(area)<1)return null;
 const center=poly.reduce((a,[x,z])=>({x:a.x+x/poly.length,z:a.z+z/poly.length}),{x:0,z:0});
 const anchors=[];
 let walked=0,last={x:poly[0][0],z:poly[0][1]};
 for(let i=0;i<poly.length;i++){
  const a=poly[(i+poly.length-2)%poly.length],b=poly[(i+2)%poly.length],here={x:poly[i][0],z:poly[i][1]};
  walked+=dist(here,last);last=here;
  if(i!==0&&walked<42)continue;
  walked=0;
  const dx=b[0]-a[0],dz=b[1]-a[1],l=Math.hypot(dx,dz)||1;
  const nx=-dz/l*Math.sign(area),nz=dx/l*Math.sign(area);
  const phase=i/poly.length;
  // Twice per lap the patrol cuts gently inland then returns to the coast.
  let inset=30+57*(bump(phase,.24)+bump(phase,.69));
  let point={x:here.x+nx*inset,z:here.z+nz*inset};
  for(let n=0;n<5&&!inside(point.x,point.z,poly);n++){
   inset*=.5;point={x:here.x+nx*inset,z:here.z+nz*inset};
  }
  if(!inside(point.x,point.z,poly))
   point={x:here.x+(center.x-here.x)*.05,z:here.z+(center.z-here.z)*.05};
  anchors.push(point);
 }
 if(anchors.length<8)return null;
 // Sample the Catmull-Rom geometry just once at initialization and use an
 // arc-length lookup at runtime: no large, variable-speed jumps on long edges.
 const nodes=[],subdivisions=8,n=anchors.length;
 for(let i=0;i<n;i++){
  const a=anchors[(i+n-1)%n],b=anchors[i],c=anchors[(i+1)%n],d=anchors[(i+2)%n];
  for(let k=0;k<subdivisions;k++){
   const t=k/subdivisions;
   nodes.push({x:curve(a.x,b.x,c.x,d.x,t),z:curve(a.z,b.z,c.z,d.z,t)});
  }
 }
 const lengths=[0];let length=0;
 for(let i=0;i<nodes.length;i++){
  length+=dist(nodes[i],nodes[(i+1)%nodes.length]);
  lengths.push(length);
 }
 if(length<800)return null;
 return {nodes,lengths,length,speed:13.5};
}
function position(course,s){
 const {nodes,lengths,length}=course;
 s=((s%length)+length)%length;
 let lo=0,hi=nodes.length;
 while(hi-lo>1){const mid=(lo+hi)>>1;if(lengths[mid]>s)hi=mid;else lo=mid;}
 const a=nodes[lo],b=nodes[(lo+1)%nodes.length];
 const t=clamp((s-lengths[lo])/(lengths[lo+1]-lengths[lo]||1),0,1);
 return {x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t};
}
export function patrolPose(course,seconds,terrain){
 const s=Math.max(0,seconds)*course.speed;
 const p=position(course,s),before=position(course,s-1.5),after=position(course,s+1.5);
 const heading=Math.atan2(after.x-before.x,after.z-before.z);
 const ground=terrain.height(p.x,p.z);
 const bob=2.3*Math.sin(seconds*.17)+1.2*Math.sin(seconds*.31);
 return {x:p.x,z:p.z,y:Math.max(65,ground+54)+bob,
  heading,speed:course.speed,pitch:.018*Math.sin(seconds*.27),
  roll:.045*Math.sin(seconds*.12),lift:1,rpm:.73};
}
