// Detroit Yacht Club is registered in the original game's metres, east X / south Z.
export function berthPlan(layout,map){
 const c=Math.cos(layout.angle),s=Math.sin(layout.angle);
 const [x,z]=layout.center;
 const world=(u,v)=>[x+c*u-s*v,z+s*u+c*v];
 const local=([X,Z])=>[c*(X-x)+s*(Z-z),-s*(X-x)+c*(Z-z)];
 const pier=layout.piers[1],u=pier.u,v=pier.end-4.8;
 const land=[map.island,map.mainland,...map.outerIslets.map(x=>x.points),...map.landPolygons].map(poly=>poly.map(local));
 function inside(x,y,poly){
  let hit=false;for(let i=0,j=poly.length-1;i<poly.length;j=i++){
   const [a,b]=poly[i],[c,d]=poly[j];
   if((b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a)hit=!hit;
  }return hit
 }
 // Disallow intersections with all four sides, including edges crossing between samples.
 function touches(poly,x0,x1,y0,y1){
  if(inside(x0,y0,poly))return true;
  for(let j=0;j<poly.length;j++){
   const a=poly[j],b=poly[(j+1)%poly.length];let lo=0,hi=1;
   for(const [axis,min,max] of [[0,x0,x1],[1,y0,y1]]){
    const delta=b[axis]-a[axis];
    if(Math.abs(delta)<1e-10){if(a[axis]<min||a[axis]>max)hi=-1}
    else{const first=(min-a[axis])/delta,last=(max-a[axis])/delta;
     lo=Math.max(lo,Math.min(first,last));hi=Math.min(hi,Math.max(first,last))}
   }if(hi>=lo)return true;
  }return false
 }
 const swept=[u-4,u+4,v-11.7,v+2.7];
 const [u0,u1,v0,v1]=swept;
 if(land.some(poly=>touches(poly,...swept)))throw Error('Dock preview intersects mapped land');
 for(const b of layout.boats){
  const w=.5*(Math.abs(Math.sin(b.yaw))*b.length+Math.abs(Math.cos(b.yaw))*b.width);
  const d=.5*(Math.abs(Math.cos(b.yaw))*b.length+Math.abs(Math.sin(b.yaw))*b.width);
  if(b.u+w>=u0&&b.u-w<=u1&&b.v+d>=v0&&b.v-d<=v1)throw Error('Berth occupied');
 }
 if(layout.piers.some(p=>p.u+p.width/2>=u0&&p.u-p.width/2<=u1&&p.end<=v1&&p.start>=v0))throw Error('Pier obstruction');
 return {world,local,u,v,end:pier.end,heading:Math.PI-layout.angle,angle:layout.angle,swept};
}
export function mooring(plan,side,amount,t){
 if(!Number.isFinite(amount)||!Number.isFinite(t)||Math.abs(side)!==1)throw Error('Invalid berth input');
 const u=plan.u+side*2.49,k=Math.max(0,Math.min(1,amount)),v=plan.v-9*k*k*(3-2*k);
 const [x,z]=plan.world(u,v);
 return {x,z,depth:0,heading:plan.heading,heave:.036*Math.sin(t*1.31+side),pitch:.009*Math.sin(t*1.61+side)};
}
