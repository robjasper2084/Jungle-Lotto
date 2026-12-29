import {deerMotion} from './deerMotion.mjs';
// Metres in deer-local space. X points toward the nose. Both the baked
// surface and the rig use these landmarks so the joints stay inside the leg.
const fore={hip:[.395,.808],elbow:[.377,.605],joint:[.396,.346],ankle:[.373,.111],width:.117};
const hind={hip:[-.455,.819],elbow:[-.343,.592],joint:[-.542,.344],ankle:[-.526,.112],width:.119};
export function legProfile(front,side){
 const {hip,elbow,joint,ankle,width}=front?fore:hind;
 const footZ=side*width,topZ=side*.13;
 // A slightly open stance keeps the pair readable in profile. The pastern
 // slopes forward to meet the heel, with the toe beyond it.
 const ankleX=ankle[0]+side*(front?-.012:-.037);
 const sole=[ankleX+.04,0,footZ];
 const ux=joint[0]-hip[0],uy=joint[1]-hip[1],vx=sole[0]-joint[0],vy=sole[1]-joint[1];
 const cross=ux*vy-uy*vx,dot=ux*vx+uy*vy;
 return {
  front,side,hip:[...hip,topZ],elbow:[...elbow,topZ],joint:[...joint,topZ],
  ankle:[ankleX,ankle[1],footZ],heel:[ankleX+.023,.052,footZ],
  sole,ux,uy,vx,vy,dot,lengthProduct:Math.hypot(dot,cross),rest:Math.atan2(cross,dot)
 };
}

// Keep the two links and the toes rigid. Flex shortens the reach during
// recovery. Solving the horizontal projection puts the foot at its stride
// target, then a small shoulder/hip glide absorbs the remaining height.
function setFoot(leg,travel,lift,bob,pace){
 const {hip,lower,profile}=leg;
 const {front,hip:a,sole:c,ux,uy,vx,vy,lengthProduct,rest}=profile;
 // Solve from the full hip-to-foot distance. Near extension ease into
 // the joint limit so the hock never snaps straight in mid-air.
 const target=c[0]-a[0]+travel,drop=a[1]+bob-lift;
 const desired=(target*target+drop*drop-ux*ux-uy*uy-vx*vx-vy*vy)/(2*lengthProduct);
 const limit=Math.cos(Math.abs(rest)+.02),d=limit-desired;
 const flex=Math.acos(Math.max(-1,limit-.5*(d+Math.sqrt(d*d+.00034))));
 // A standing foreleg can be just past straight. Ease through neutral at
 // toe-off instead of flipping the carpus to the other side in one frame.
 const bend=pace*(front ? -flex-rest+2*Math.max(0,rest)*(1-Math.min(1,lift/.036)) : flex-rest);
 const cos=Math.cos(bend),sin=Math.sin(bend);
 const x=ux+vx*cos-vy*sin,y=uy+vx*sin+vy*cos;
 const height=Math.sqrt(Math.max(0,x*x+y*y-target*target));
 const turn=Math.atan2(target,height)-Math.atan2(x,-y);
 hip.rotation.z=turn;
 lower.rotation.z=bend;
 // The leading or trailing edge of the sole, whichever is lower, touches down.
 hip.position.y=height+lift-bob+soleRadius*Math.abs(Math.sin(turn+bend));
}

export const soleRadius=.046;
// Interpolate the Blender control curves. Warp stance and recovery separately
// so the vertical keys always agree with the footfall clock at any speed.
function sample(row,t){
 const i=Math.min(119,Math.floor(t));
 return row[i]+(row[i+1]-row[i])*(t-i);
}
function curve(key,t,run){
 const walk=sample(deerMotion.walk[key],t);
 return walk+(sample(deerMotion.bound[key],t)-walk)*run;
}

export function poseLegs(animal){
 const {legs,speed,stride,s}=animal;
 if(speed===0){
  for(const leg of legs){
   const {hip,lower,profile}=leg;
   hip.position.fromArray(profile.hip);
   hip.rotation.z=lower.rotation.z=leg.roll=leg.dx=leg.dy=0;
  }
  animal.lastStride=stride;
  return 0;
 }
 const pace=Math.min(1,speed/.9),ratio=Math.max(0,Math.min(1,(speed-1.1)/3.5));
 const run=ratio*ratio*(3-2*ratio);
 const length=.83+run*1.47;
 animal.gait=(animal.gait+(stride-animal.lastStride)/(length*s))%1;
 animal.lastStride=stride;
 const duty=.58-.345*run,cycle=animal.gait;
 const bob=pace*curve('height',120*cycle,run);
 for(const leg of legs){
  const {profile,hip,lower}=leg;
  const {front,side,ankle,sole}=profile;
  const offset=(front?.25+.14*run:0)+(side>0?.5-.415*run:0);
  const phase=(cycle-offset+1)%1;
  const swing=Math.max(0,(phase-duty)/(1-duty));
  const t=phase<duty?30*phase/duty:30+90*swing;
  // Linear travel cancels the deer's displacement until the toe leaves.
  const reach=phase<duty?duty*.5-phase:duty*(swing*swing*(3-2*swing)-.5);
  const lift=pace*curve(front?'foreLift':'hindLift',t,run);
  const travel=pace*(length*reach+curve(front?'foreSweep':'hindSweep',t,run));
  hip.position.x=profile.hip[0];
  setFoot(leg,travel,lift,bob,pace);

  // The leg solver gives the support plane for a rigid foot. Rotate the
  // pastern about its own ankle, compensating at the shoulder/hip so that
  // both claws roll over their original toe contact instead of skidding.
  const axis=hip.rotation.z+lower.rotation.z;
  const pitch=pace*curve(front?'forePitch':'hindPitch',t,run);
  const airborne=Math.min(1,lift/.105);
  leg.roll=(pitch-axis)*(1-airborne*(front?.43:.82));
  const a=axis+leg.roll,ds=Math.sin(axis)-Math.sin(a),dc=Math.cos(axis)-Math.cos(a);
  const x=sole[0]-ankle[0],y=-ankle[1];
  leg.dx=x*dc-y*ds+soleRadius*(1-Math.cos(a))*(1-airborne);
  leg.dy=x*ds+y*dc+soleRadius*(Math.abs(Math.sin(a))-Math.abs(Math.sin(axis)));
 }
 return bob;
}

// Apply the four distal pivots before GPU skinning, retaining the original
// eleven-bone palette, one shared material and one draw per animal.
export function prepareHooves(root,legs){
 const {position,normal,skinIndex}=root.geometry.attributes;
 const groups=legs.map(()=>[]);
 for(let i=0;i<position.count;i++){
  const id=skinIndex.getX(i),y=position.getY(i);
  if(id<4||id%2||y>=.158)continue;
  const u=Math.min(1,Math.max(0,(y-.071)/.087));
  groups[(id-4)/2].push([i,1-u*u*(3-2*u),position.getX(i),y,normal.getX(i),normal.getY(i)]);
 }
 // Batch nearby vertices into short upload ranges. Static body, face
 // and antler data stay resident when just the pasterns move.
 const ranges=[];
 for(const i of groups.flat().map(row=>row[0]).sort((a,b)=>a-b)){
  const tail=ranges.at(-1);
  if(tail&&i-tail.end<=40)tail.end=i;
  else ranges.push({start:i,end:i});
 }
 let active=false;
 return ()=>{
  const moving=legs.some(l=>l.roll!==0);
  if(!moving&&!active)return;
  active=moving;
  for(let k=0;k<legs.length;k++){
   const {hip,dx,dy,roll,profile:{ankle}}=legs[k];
   hip.position.x+=dx;hip.position.y+=dy;
   const c=Math.cos(roll)-1,s=Math.sin(roll);
   for(const [i,w,x,y,nx,ny] of groups[k]){
    const u=x-ankle[0],v=y-ankle[1];
    position.setXY(i,x+w*(c*u-s*v),y+w*(s*u+c*v));
    normal.setXY(i,nx+w*(c*nx-s*ny),ny+w*(s*nx+c*ny));
   }
  }
  for(const attr of [position,normal]){
   attr.clearUpdateRanges();
   for(const {start,end} of ranges)attr.addUpdateRange(3*start,3*(end-start+1));
   attr.needsUpdate=true;
  }
 };
}
