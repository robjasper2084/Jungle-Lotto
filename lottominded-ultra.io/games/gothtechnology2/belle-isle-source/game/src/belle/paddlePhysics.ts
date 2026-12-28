import {PaddlePassages} from './paddlePassages.ts';
import {DETROIT_RIVER_CURRENT} from './detroitRiverEnvironment.ts';
import {type DisplayedWaterSurface,newWaterPose,sampleWaterPose} from './displayedWater.ts';
import type {FlightObstacle} from './hoverController.ts';
import type {ParkTerrain} from './terrain.ts';

export type PaddleKind='kayak'|'canoe';

// Metres, loaded kg, peak blade force in N, stroke cycles/s. Each kayak
// cycle drives twice. A longer open canoe has more windage and yaw inertia.
// These are game handling parameters, not measured boat specifications.
const profiles={
 kayak:{length:3.9,beam:.88,mass:122,draft:.095,force:368,hz:.76,drag:12,leeway:.017,turn:1.16,heel:.046},
 canoe:{length:4.8,beam:.94,mass:139,draft:.087,force:605,hz:.93,drag:11,leeway:.026,turn:.88,heel:.062}
} as const;
const waterOnly:never[]=[];
const tau=2*Math.PI;
const bound=(n:number,limit=1)=>Number.isFinite(n)?Math.max(-limit,Math.min(limit,n)):0;

/** The field belongs to the scene. Never advance the visual water clock here.
 * Heading zero faces +Z. Positive steering points the bow towards -X. */
export class PaddlePhysics {
 readonly kind:PaddleKind;
 readonly profile:typeof profiles[PaddleKind];
 readonly pose={x:0,y:0,z:0,speed:0,heading:0,pitch:0,roll:0};
 // Radians. +X blade pulls from 0 to π, then the kayak's -X blade pulls
 // until 2π. The single canoe blade takes the second half to recover.
 strokePhase=0;
 strokeDirection=1;
 // Filter visual commands on the same clock as the hull. The thrust and
 // rudder still respond to the raw input, including emergency reversals.
 strokeReach=1;
 strokeTurn=0;
 rideTime=0;
 effort=0;
 motor=false;
 private power=0;
 private rotation=0;
 private rudder=0;
 // +1 turns starboard (toward local -X), so rotate the drive about -Y.
 get motorSteer(){return this.rudder;}
 get motorEffort(){return this.power;}
 get propellerPhase(){return this.rotation;}
 collision=false;

 private readonly passages:PaddlePassages;
 get overhead(){return this.passages.cover(this.pose.x,this.pose.z);}
 private readonly terrain:ParkTerrain;
 private readonly water:DisplayedWaterSurface;
 private readonly traffic?:FlightObstacle;
 private readonly contact=newWaterPose();
 private readonly origin={x:0,y:0,z:0};
 private readonly down={x:0,y:-1,z:0};
 private readonly direction={x:0,y:0,z:0};
 private vx=0;
 private vz=0;
 private yawRate=0;
 private heaveRate=0;
 private pitchRate=0;
 private rollRate=0;
 private ready=false;
 // Game tuning for a large dog on the stern pad. Keep the original solo
 // hydrodynamics when the passenger is absent.
 private loaded=false;
 get loadedMass(){return this.profile.mass+(this.loaded?46:0);}
 private get sink(){return this.loaded?(this.kind==='kayak'?.025:.019):0;}
 private get trim(){return this.loaded?(this.kind==='kayak'?.021:.016):0;}

 constructor(kind:PaddleKind,terrain:ParkTerrain,water:DisplayedWaterSurface,traffic?:FlightObstacle){
  this.kind=kind;
  this.profile=profiles[kind];
  this.terrain=terrain;
  this.passages=new PaddlePassages(terrain);
  this.water=water;
  this.traffic=traffic;
 }

 get velocityX(){return this.vx;}
 get velocityZ(){return this.vz;}
 get waterSpeed(){
  return this.contact.datum?Math.hypot(this.vx,this.vz):
   Math.hypot(this.vx-DETROIT_RIVER_CURRENT[0],this.vz-DETROIT_RIVER_CURRENT[1]);
 }

 /** Test the prospective hull including the rotating tips, not just the
  * centre's path. Use the below-deck reference to retain bridge clearance. */
 canPlace(x:number,z:number,heading:number,loaded=this.loaded){
  if(!Number.isFinite(x)||!Number.isFinite(z)||!Number.isFinite(heading))return false;
  const {length,beam}=this.profile,half=length*.5,radius=beam*.5;
  const dx=Math.sin(heading),dz=Math.cos(heading),datum=this.water.datum(x,z);
  // Let the water polygon decide whether there is a channel. Road decks
  // are overhead, tested below by the same solid rays as rocks and piers.
  for(let i=-2;i<=2;i++){
   const along=i*half*.5,px=x+along*dx,pz=z+along*dz;
   for(let j=-1;j<=1;j++){
    const side=j*radius,tx=px+side*dz,tz=pz-side*dx;
    if(Math.abs(tx)>7500||Math.abs(tz)>7500||this.terrain.land(tx,tz,datum,waterOnly)||this.water.datum(tx,tz)!==datum)return false;
   }
  }
  // Solid/traffic rays use a beam-width capsule from stern to bow. Probe
  // just below the waterline for submerged rocks and higher for the paddler.
  const y=this.water.height(x,z),o=this.origin,d=this.direction;
  const tucked=this.passages.cover(x,z)>.98;
  const extra=loaded?(this.kind==='kayak'?.025:.019):0;
  d.x=dx;d.z=dz;
  for(let i=0;i<3;i++){
   const reach=i===2?.52:half;
   o.x=x-dx*reach;o.z=z-dz*reach;o.y=y+(i===0?-this.profile.draft-extra:i===1?(tucked?.12:.22):(tucked?.38:1.03));
   const r=tucked&&i===2?.22:radius;
   if(this.terrain.raycastFlight(o,d,reach*2,r)!=null||this.traffic?.(o,d,reach*2,r)!=null)return false;
  }
  if(loaded){
   // Check the raised stern passenger underneath bridges and low obstacles.
   o.x=x-dx*1.44;o.z=z-dz*1.44;o.y=y+(tucked?.35:this.kind==='kayak'?1.01:1.09);
   if(this.terrain.raycastFlight(o,d,.72,.27)!=null||this.traffic?.(o,d,.72,.27)!=null)return false;
  }
  if(this.kind==='kayak'){
   // The submerged drive stays fitted even when paddling with power off.
   // Limit extra draft to its actual footprint ahead of the seat.
   o.x=x+dx*.95;o.z=z+dz*.95;o.y=y-this.profile.draft-extra;
   const depth=.34-this.profile.draft;
   if(this.terrain.raycastFlight(o,this.down,depth,.16)!=null||this.traffic?.(o,this.down,depth,.16)!=null)return false;
  }
  return true;
 }

 /** A blocked launch leaves the last valid state intact. */
 reset(x:number,z:number,heading:number,loaded=false){
  if(!this.canPlace(x,z,heading,loaded))return false;
  this.loaded=loaded;
  const {length,beam}=this.profile,c=sampleWaterPose(this.water,x,z,heading,length,beam,this.contact);
  Object.assign(this.pose,{x,y:c.height-this.sink,z,heading,speed:0,pitch:c.pitch-this.trim,roll:c.roll});
  this.vx=this.vz=this.yawRate=this.heaveRate=this.pitchRate=this.rollRate=0;
  this.motor=false;this.power=this.rotation=this.rudder=0;
  this.strokePhase=this.effort=0;
  this.strokeDirection=this.strokeReach=1;
  this.strokeTurn=this.rideTime=0;
  this.collision=false;
  this.ready=true;
  return true;
 }

 advance(dt:number,throttle:number,steer:number,anchored:boolean,windX=0,windZ=0){
  const p=this.pose;
  if(!this.ready||!Number.isFinite(dt)||dt<=0)return p;
  const duration=Math.min(dt,.1),steps=Math.ceil(duration*60),h=duration/steps;
  const drive=anchored?0:bound(throttle),turn=anchored?0:bound(steer);
  const electric=this.kind==='kayak'&&this.motor;
  const request=Math.max(Math.abs(drive),Math.abs(turn)),a=this.profile;
  const ux=(this.contact.datum?0:DETROIT_RIVER_CURRENT[0])+bound(windX,24)*a.leeway;
  const uz=(this.contact.datum?0:DETROIT_RIVER_CURRENT[1])+bound(windZ,24)*a.leeway;
  this.collision=false;
  for(let i=0;i<steps;i++){
   this.effort=electric?0:this.effort+(request-this.effort)*(1-Math.exp(-h*9));
   if(electric&&!anchored){
    // Soft-start the motor and pass through neutral on direction changes.
    this.power+=(drive-this.power)*(1-Math.exp(-h*3.8));
    if(Math.abs(this.power)<.001)this.power=0;
    this.rudder+=(turn-this.rudder)*(1-Math.exp(-h*8));
    if(Math.abs(this.rudder)<.001)this.rudder=0;
    if(this.power)this.rotation=(this.rotation+tau*(1+6*this.power*h))%tau;
   }else this.power=this.rudder=0;
   if(this.effort<.001)this.effort=0;
   if(drive)this.strokeDirection=Math.sign(drive);
   this.rideTime+=h;
   if(this.kind==='canoe')this.strokeTurn+=(turn-this.strokeTurn)*(1-Math.exp(-h*7));
   const reach=drive?this.strokeDirection:turn?Math.sign(turn):this.strokeDirection;
   this.strokeReach+=Math.max(-h*5.4,Math.min(h*5.4,reach-this.strokeReach));
   if(this.effort)this.strokePhase=(this.strokePhase+tau*a.hz*(.57+.43*this.effort)*h)%tau;
   const stroke=Math.sin(this.strokePhase);
   const blade=this.kind==='kayak'?Math.abs(stroke):Math.max(0,stroke);
   // Touring mode targets 5.64 m/s under power, with a gentler reverse.
   const thrust=electric?this.power*(this.power<0?158:438):drive*blade*a.force*(drive<0?.61:1);
   if(anchored){
    this.vx=this.vz=this.yawRate=p.speed=0;
   }else{
    // Keep world momentum through a turn. Relative water drag opposes
    // sideways slip much more strongly than travel along the keel.
    const sx=Math.sin(p.heading),cz=Math.cos(p.heading);
    const u=(this.vx-ux)*sx+(this.vz-uz)*cz,v=(this.vx-ux)*cz-(this.vz-uz)*sx;
    const forward=(thrust-u*(10+a.drag*Math.abs(u)))/this.loadedMass;
    const lateral=-v*(1.65+2.4*Math.abs(v));
    this.vx+=h*(forward*sx+lateral*cz);
    this.vz+=h*(forward*cz-lateral*sx);
    // Sweep strokes can pivot at a standstill. Water resists yaw on release.
    const sweep=electric?.76+.37*Math.abs(this.power):.38+blade*(this.kind==='kayak'?.98:1.95);
    const steering=electric?this.rudder:turn;
    this.yawRate+=(-steering*a.turn*sweep-this.yawRate)*(1-Math.exp(-h*3.6));
    if(Math.abs(this.yawRate)<.00001)this.yawRate=0;
    this.move(h);
    p.speed=this.vx*Math.sin(p.heading)+this.vz*Math.cos(p.heading);
   }
   this.float(h,thrust,this.kind==='kayak'?stroke:blade);
  }
  return p;
 }

 private move(h:number){
  const p=this.pose,x=p.x+h*this.vx,z=p.z+h*this.vz,yaw=p.heading+h*this.yawRate;
  if(x===p.x&&z===p.z&&yaw===p.heading)return;
  if(this.canPlace(x,z,yaw)){
   p.x=x;p.z=z;p.heading=yaw;
   return;
  }
  this.collision=true;
  // If a turning bow hits first, retain a safe straight escape. Conversely,
  // let the player pivot away when a current has pinned them to the bank.
  if(yaw!==p.heading&&this.canPlace(x,z,p.heading)){
   p.x=x;p.z=z;this.yawRate=0;
   return;
  }
  // Slide along an abutment if one component of the step is still legal.
  // Recheck both tips and the drive, even on the shortened movement.
  if(x!==p.x&&z!==p.z){
   const xFirst=Math.abs(this.vx)>=Math.abs(this.vz);
   for(let i=0;i<2;i++){
    const slideX=(i===0)===xFirst,tx=slideX?x:p.x,tz=slideX?p.z:z;
    if(!this.canPlace(tx,tz,yaw))continue;
    p.x=tx;p.z=tz;p.heading=yaw;
    if(slideX)this.vz=0;else this.vx=0;
    return;
   }
  }
  if(yaw!==p.heading&&this.canPlace(p.x,p.z,yaw))p.heading=yaw;
  else this.yawRate=0;
  this.vx=this.vz=0;
 }

 private float(h:number,thrust:number,stroke:number){
  const p=this.pose,a=this.profile;
  const c=sampleWaterPose(this.water,p.x,p.z,p.heading,a.length,a.beam,this.contact);
  // Linearized buoyancy about the loaded draft, then damp the difference
  // between the hull and the wave plane. Anchoring keeps all three axes live.
  const waterline=c.height*.4+(c.bow+c.stern+c.positiveSide+c.negativeSide)*.15;
  const pitch=c.pitch-this.trim-.009*thrust/this.loadedMass;
  const heel=this.water.snapshot().reducedMotion?0:-stroke*this.effort*a.heel+.34*p.speed*this.yawRate/9.81;
  this.heaveRate+=(9.81/(a.draft+this.sink)*(waterline-this.sink-p.y)-14*this.heaveRate)*h;
  this.pitchRate+=(82*(pitch-p.pitch)-12*this.pitchRate)*h;
  this.rollRate+=(53*(c.roll+heel-p.roll)-8.4*this.rollRate)*h;
  p.y+=h*this.heaveRate;
  p.pitch+=h*this.pitchRate;
  p.roll+=h*this.rollRate;
 }
}
