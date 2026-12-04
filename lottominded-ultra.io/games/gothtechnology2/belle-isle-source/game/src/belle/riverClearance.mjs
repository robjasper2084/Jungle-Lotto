// Only surface occupancy on the mapped river. No synthetic wet depths.
export function afloat(terrain,p,q){
 const r=3;
 if(p.depth!==0||q.depth!==0||terrain.land(q.x,q.z,0))return false;
 for(let k=0;k<8;k++){
  const a=k*Math.PI/4;
  if(terrain.land(q.x+Math.sin(a)*r,q.z+Math.cos(a)*r,0))return false;
 }
 const dist=Math.hypot(q.x-p.x,q.z-p.z),d=dist>1e-8?
  {x:(q.x-p.x)/dist,y:0,z:(q.z-p.z)/dist}:{x:Math.sin(q.heading),y:0,z:Math.cos(q.heading)};
 for(const y of [.42,1.35])if(terrain.raycastFlight({x:p.x,y,z:p.z},d,dist+.01,r)!==null)return false;
 return true;
}