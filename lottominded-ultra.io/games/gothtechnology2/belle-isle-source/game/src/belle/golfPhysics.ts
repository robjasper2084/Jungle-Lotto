import type {GroundSample} from '../../runtime/ride-core/src/terrain.ts';

/** Short-game approximation in metres, seconds and kilograms. These are model
 * parameters, not a measured ball or a calibrated professional golf simulator. */
export const GOLF_PHYSICS=Object.freeze({step:1/120,maxFrame:.1,maxSteps:12,gravity:9.81,radius:.024,mass:.04593,dragCoefficient:.25,restSpeed:.035});
export type GolfLie='sand'|'green'|'fairway';
export type GolfEnvironment={windX?:number;windZ?:number;humidity?:number;temperatureC?:number;pressureHpa?:number;reducedMotion?:boolean};
export type GolfAir={windX:number;windZ:number;humidity:number;temperatureC:number;pressureHpa:number;density:number};
export type GolfGroundSampler=(x:number,z:number,out:GroundSample)=>GroundSample;
export type GolfBallState={x:number;y:number;z:number;vx:number;vy:number;vz:number;groundHeight:number;supportOffset:number;grounded:boolean};
const bounded=(value:number|undefined,fallback:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,Number.isFinite(value)?value!:fallback));

/** Ideal dry-air + water-vapour partial densities. At the same pressure and
 * temperature, added water vapour reduces air density. It is never turf wetness.
 * The vapour pressure uses a bounded Magnus approximation over local temperatures.
 * Missing temperature and pressure use explicit 20 C / 1013.25 hPa model defaults. */
export function golfAir(environment:GolfEnvironment={}):GolfAir{
 const temperatureC=bounded(environment.temperatureC,20,-30,45),pressureHpa=bounded(environment.pressureHpa,1013.25,850,1100),humidity=bounded(environment.humidity,.5,0,1);
 const kelvin=temperatureC+273.15,pressure=pressureHpa*100,vapour=humidity*610.94*Math.exp(17.625*temperatureC/(temperatureC+243.04));
 const density=(pressure-vapour)/(287.05*kelvin)+vapour/(461.5*kelvin);
 return {windX:bounded(environment.windX,0,-30,30),windZ:bounded(environment.windZ,0,-30,30),humidity,temperatureC,pressureHpa,density};
}
export const golfResistance=(lie:GolfLie)=>lie==='sand'?4.5:lie==='green'?.48:1.35;
export function normalizeGolfGround(ground:GroundSample,fallback=2){
 if(!Number.isFinite(ground.height))ground.height=fallback;
 const n=ground.normal,length=Math.hypot(n.x,n.y,n.z);
 if(!Number.isFinite(length)||length<1e-6||n.y/length<.2){n.x=n.z=0;n.y=1;}
 else{n.x/=length;n.y/=length;n.z/=length;}
 return ground;
}
export function golfContactOffset(ground:GroundSample){return GOLF_PHYSICS.radius/Math.max(.2,ground.normal.y);}

/** One fixed step, no allocations. sampleGround must describe the same support
 * surfaces as the visible course. Drag uses velocity relative to the wind:
 * https://www1.grc.nasa.gov/beginners-guide-to-aeronautics/drag-equation/
 * Air drag is applied during flight; authored turf rolling resistance governs
 * contact. No humidity-to-friction shortcut or hidden weather source is used. */
export function stepGolfBall(ball:GolfBallState,dt:number,air:GolfAir,lie:GolfLie,sampleGround:GolfGroundSampler,ground:GroundSample,next:GroundSample){
 const g=GOLF_PHYSICS.gravity;
 normalizeGolfGround(sampleGround(ball.x,ball.z,ground),ball.groundHeight);
 const n=ground.normal;ball.groundHeight=ground.height;ball.supportOffset=golfContactOffset(ground);
 let worldY=ball.groundHeight+ball.supportOffset+ball.y;
 if(ball.grounded){
  // Solid-sphere rolling: 5/7 of gravity projected onto the support plane.
  const ax=g*n.y*n.x*5/7,az=g*n.y*n.z*5/7;
  ball.vx+=ax*dt;ball.vz+=az*dt;ball.vy=-(ball.vx*n.x+ball.vz*n.z)/n.y;
  const speed=Math.hypot(ball.vx,ball.vy,ball.vz),resistance=golfResistance(lie)*n.y;
  const scale=speed?Math.max(0,speed-resistance*dt)/speed:0;
  ball.vx*=scale;ball.vy*=scale;ball.vz*=scale;
  ball.x+=ball.vx*dt;ball.z+=ball.vz*dt;
  normalizeGolfGround(sampleGround(ball.x,ball.z,next),ground.height);
  ball.groundHeight=next.height;ball.supportOffset=golfContactOffset(next);ball.y=0;
  ball.vy=-(ball.vx*next.normal.x+ball.vz*next.normal.z)/next.normal.y;
  const downhill=g*Math.hypot(next.normal.x,next.normal.z)*5/7;
  if(Math.hypot(ball.vx,ball.vy,ball.vz)<GOLF_PHYSICS.restSpeed&&downhill<=golfResistance(lie)*next.normal.y){ball.vx=ball.vy=ball.vz=0;return true;}
  return false;
 }
 const ux=ball.vx-air.windX,uy=ball.vy,uz=ball.vz-air.windZ,speed=Math.hypot(ux,uy,uz);
 const drag=.5*air.density*GOLF_PHYSICS.dragCoefficient*Math.PI*GOLF_PHYSICS.radius**2/GOLF_PHYSICS.mass*speed;
 ball.vx-=drag*ux*dt;ball.vy-=g*dt+drag*uy*dt;ball.vz-=drag*uz*dt;
 ball.x+=ball.vx*dt;ball.z+=ball.vz*dt;worldY+=ball.vy*dt;
 normalizeGolfGround(sampleGround(ball.x,ball.z,next),ground.height);
 ball.groundHeight=next.height;ball.supportOffset=golfContactOffset(next);ball.y=worldY-ball.groundHeight-ball.supportOffset;
 if(ball.y<=0){
  ball.y=0;const nx=next.normal.x,ny=next.normal.y,nz=next.normal.z,normalSpeed=ball.vx*nx+ball.vy*ny+ball.vz*nz;
  if(normalSpeed<0){
   const bounce=-normalSpeed>.85,elasticity=lie==='sand'?.10:.24,normal=bounce?-normalSpeed*elasticity:0;
   ball.vx=(ball.vx-normalSpeed*nx)*.71+normal*nx;
   ball.vy=(ball.vy-normalSpeed*ny)*.71+normal*ny;
   ball.vz=(ball.vz-normalSpeed*nz)*.71+normal*nz;ball.grounded=!bounce;
  }else ball.grounded=true;
 }
 return false;
}

export function golfContactTime(power:number){return .12+.08*bounded(power,.45,.03,1);}
export function golfStrikeDuration(power:number){return golfContactTime(power)+.26+.12*bounded(power,.45,.03,1);}
/** Accuracy is deliberate strike contact, separate from aim (wind compensation
 * must not be mistaken for a mishit). Signed contact ranges from -1 to +1. */
export function golfLaunch(club:'putter'|'wedge',power:number,aim:number,contact=0){
 const p=bounded(power,.45,.03,1),offset=bounded(contact,0,-1,1),accuracy=1-Math.abs(offset),direction=aim+offset*(.025+.055*p);
 const speed=(club==='putter'?.5+p*7.8:3+p*12)*(1-.16*(1-accuracy));
 return {vx:Math.sin(direction)*speed,vz:Math.cos(direction)*speed,vy:club==='wedge'?speed*.6:0,accuracy};
}
/** Procedural cue for the existing club and ring. Physics/contact time is the
 * same in reduced motion; only the visible swing and pulse are suppressed. */
export function golfStrikePose(elapsed:number,power:number,contact:number,reduced=false){
 const p=bounded(power,.45,.03,1),offset=bounded(contact,0,-1,1),time=Math.max(0,Number.isFinite(elapsed)?elapsed:0),hit=golfContactTime(p),duration=golfStrikeDuration(p);
 const active=time<duration,impact=time>=hit,u=Math.min(1,time/hit),v=Math.max(0,Math.min(1,(time-hit)/(duration-hit)));
 const along=impact?(.15+.4*p)*Math.sin(v*Math.PI/2):-.13*(1-u)-(.12+.35*p)*Math.sin(Math.PI*u);
 return {active,impact,accuracy:1-Math.abs(offset),along:reduced?0:along,lateral:offset*.024,
  pitch:reduced?0:impact?-(.12+.35*p)*Math.sin(v*Math.PI/2):(.12+.35*p)*Math.sin(Math.PI*u),
  yaw:offset*(.06+.10*p),ringVisible:impact&&time<hit+.14,ringScale:reduced?1:1+(.25+.5*p)*Math.sin(Math.PI*Math.max(0,Math.min(1,(time-hit)/.14)))};
}
