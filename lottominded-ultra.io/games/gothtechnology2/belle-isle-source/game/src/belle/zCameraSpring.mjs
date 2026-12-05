// Stable, critically-damped chase camera. No per-frame allocations.
// Works with THREE.Vector3 and plain {x,y,z} objects; leave cockpit cameras exact.
export function springFollow(current,target,velocity,seconds,lag=.18,snapDistance=24){
 const dx=target.x-current.x,dy=target.y-current.y,dz=target.z-current.z;
 const safe=[current.x,current.y,current.z,target.x,target.y,target.z,
  velocity.x,velocity.y,velocity.z,seconds,lag].every(Number.isFinite);
 if(!safe||dx*dx+dy*dy+dz*dz>snapDistance*snapDistance){
  for(const axis of ['x','y','z']){current[axis]=target[axis];velocity[axis]=0;}
  return current;
 }
 const dt=Math.max(0,Math.min(.1,seconds)),omega=2/Math.max(.035,lag),decay=Math.exp(-omega*dt);
 for(const axis of ['x','y','z']){
  const offset=current[axis]-target[axis],delta=(velocity[axis]+omega*offset)*dt;
  current[axis]=target[axis]+(offset+delta)*decay;
  velocity[axis]=(velocity[axis]-omega*delta)*decay;
 }
 return current;
}
