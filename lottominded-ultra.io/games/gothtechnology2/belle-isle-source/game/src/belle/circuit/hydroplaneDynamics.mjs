// Research-informed game physics prototype. Not a validated engineering simulator.
// Isolated fixed-step three-point contact, simplified aero, propulsion, current and telemetry.
export const HYDROPLANE_SPEC=Object.freeze({"massKg":3062,"lengthM":9.2,"beamM":4.2,"powerWatts":2237100,"stepSeconds":0.008333333333333333,"referenceSpeedMps":90,"gravity":9.81});
const CONTACTS=Object.freeze([{"name":"port","long":2.3,"side":-1.75,"spring":65000,"damping":6500},{"name":"starboard","long":2.3,"side":1.75,"spring":65000,"damping":6500},{"name":"propeller","long":-3.3,"side":0,"spring":90000,"damping":7500}].map(Object.freeze));
const MODES=Object.freeze({"arcade":0.85,"sport":0.5,"professional":0});
function clamp(x,lo,hi){return Math.min(hi,Math.max(lo,x));}
function requireFinite(x,lo,hi,label){if(!Number.isFinite(x)||x<lo||x>hi)throw new RangeError("Invalid "+label);return x;}
function smooth(x){x=clamp(x,0,1);return x*x*(3-2*x);}
function wrapAngle(x){return Math.atan2(Math.sin(x),Math.cos(x));}
function waterSample(sample,x,z,t){const w=sample(x,z,t);if(!w||typeof w!=="object")throw new RangeError("Missing water sample");return {wash:requireFinite(w.wash??0,-1,1,"wake height"),height:requireFinite(w.height,-50,50,"water height"),verticalVelocity:requireFinite(w.verticalVelocity??0,-12,12,"water velocity"),currentX:requireFinite(w.currentX??0,-8,8,"current X"),currentZ:requireFinite(w.currentZ??0,-8,8,"current Z")};}
export class HydroplaneDynamics{
 #s;#mode;#tick=0;
 constructor({x=0,z=0,heading=0,waterHeight=0,mode="professional",initialSpeedMps=0}={}){
  if(!Object.hasOwn(MODES,mode))throw new RangeError("Unknown handling mode");
  this.#mode=mode;this.#s=Object.freeze({x:requireFinite(x,-1e6,1e6,"x"),z:requireFinite(z,-1e6,1e6,"z"),heading:wrapAngle(requireFinite(heading,-1e6,1e6,"heading")),y:requireFinite(waterHeight,-50,50,"water height")-.136,verticalVelocity:0,speedMps:requireFinite(initialSpeedMps,0,95,"initial speed"),pitch:0,roll:0,pitchRate:0,rollRate:0,yawRate:0,spool:0,fuel:1,wash:0,temperatureLoad:0,damage:0,incident:null,contactLoadsN:Object.freeze([0,0,0]),aeroLiftN:0,planing:0,blowoverRisk:0,roosterTail:Object.freeze({intensity:0,heightM:0,lengthM:0}),groundSpeedMps:0,tick:0,timeSeconds:0});
 }
 snapshot(){return this.#s;}
 // Fixed physics step; no render delta, RNG, wall clock, DOM, networking or scene mutations.
 // Heading: +Z forward at zero, +X right; positive pitch raises bow, positive roll raises starboard.
 step(control,environment){
  const s=this.#s;if(s.incident)return s;
  const throttle=requireFinite(control?.throttle,0,1,"throttle"),steer=requireFinite(control?.steer,-1,1,"steer"),trim=requireFinite(control?.trim??0,-1,1,"trim");
  if(typeof environment?.sampleWater!=="function")throw new TypeError("Water sampler required");
  const windX=requireFinite(environment.windX??0,-35,35,"wind X"),windZ=requireFinite(environment.windZ??0,-35,35,"wind Z");
  const spec=HYDROPLANE_SPEC,dt=spec.stepSeconds,m=spec.massKg,g=spec.gravity,t=this.#tick*dt,sin=Math.sin(s.heading),cos=Math.cos(s.heading),assist=MODES[this.#mode];
  const center=waterSample(environment.sampleWater,s.x,s.z,t),planing=smooth((s.speedMps-8)/24),relWind=s.speedMps+center.currentX*sin+center.currentZ*cos-windX*sin-windZ*cos;
  const aeroQ=.5*1.225*Math.max(0,relWind)**2;
  // Tunable approximation, not a measured aerodynamic coefficient map.
  const aeroLift=clamp(aeroQ*4.2*(.86+2.4*s.pitch+trim*.09)*planing,0,2.2*m*g);
  const contacts=CONTACTS.map(c=>{const x=s.x+sin*c.long+cos*c.side,z=s.z+cos*c.long-sin*c.side,w=waterSample(environment.sampleWater,x,z,t),py=s.y+Math.sin(s.pitch)*c.long+Math.sin(s.roll)*c.side,vy=s.verticalVelocity+s.pitchRate*Math.cos(s.pitch)*c.long+s.rollRate*Math.cos(s.roll)*c.side,depth=w.height-py;return {wash:w.wash,depth,load:depth>0?clamp(c.spring*depth+c.damping*(w.verticalVelocity-vy),0,2.2*m*g):0};});
  const loadSum=contacts.reduce((a,c)=>a+c.load,0),frontContact=clamp((contacts[0].load+contacts[1].load)/(m*g*.35),0,1),propBite=clamp(contacts[2].depth/.045,0,1);
  const spool=s.spool+(throttle-s.spool)*(1-Math.exp(-dt/(throttle>s.spool?1.7:.8)));
  const wash=environment.v2?clamp(Math.max(s.wash*.98, ...contacts.map(c=>Math.abs(c.wash)*5)),0,1):0;
  const sideForce=environment.v2?clamp((contacts[0].wash-contacts[1].wash)*.25+(windX*cos-windZ*sin)*.001,-.05,.05)*planing:0;
  const fuel=environment.v2?clamp(s.fuel+dt*(environment.service?.10:-spool/580),0,1):1;
  const thrust=(fuel>0?1:0)*(1-.16*wash)*(1-.3*s.damage)*Math.min(31000,spec.powerWatts*.65*spool/Math.max(6,s.speedMps))*propBite;
  const drag=(environment.v2?Math.abs(s.yawRate)*s.speedMps*48:0)+55*s.speedMps+(5.4-4.25*planing)*s.speedMps**2;
  const speedMps=Math.max(0,s.speedMps+(thrust-drag)/m*dt);
  const yawTarget=sideForce+(1-.19*wash)*steer*Math.min(.32,11/Math.max(12,speedMps))*smooth(speedMps/8)*(.25+.75*propBite);
  const yawRate=s.yawRate+(yawTarget-s.yawRate)*(1-Math.exp(-dt*4.5)),heading=wrapAngle(s.heading+yawRate*dt);
  const vx=Math.sin(heading)*speedMps+center.currentX,vz=Math.cos(heading)*speedMps+center.currentZ;
  const hydroPitch=CONTACTS.reduce((a,c,i)=>a+c.long*contacts[i].load,0),hydroRoll=CONTACTS.reduce((a,c,i)=>a+c.side*contacts[i].load,0);
  const noseMoment=aeroQ*planing*(.04+4.5*Math.max(0,s.pitch-.07)-trim*.65)-assist*aeroQ*planing*clamp(s.pitch,-.4,.4)*3.2;
  const pitchRate=s.pitchRate+(hydroPitch+noseMoment-15000*s.pitchRate-18000*s.pitch)/19000*dt;
  const rollRate=s.rollRate+(hydroRoll-yawRate*speedMps*m*.45-12500*s.rollRate-18000*s.roll)/8500*dt;
  const verticalAcceleration=(loadSum+aeroLift)/m-g,verticalVelocity=s.verticalVelocity+verticalAcceleration*dt;
  const y=s.y+verticalVelocity*dt,pitch=s.pitch+pitchRate*dt,roll=s.roll+rollRate*dt;
  const temperatureLoad=clamp(s.temperatureLoad+(spool*spool-s.temperatureLoad)*dt/12,0,1);
  const blowoverRisk=smooth((Math.max(0,relWind)-52)/35)*smooth((Math.max(0,pitch)+Math.max(0,pitchRate)*.18-.045)/.22)*(1-.7*frontContact);
  const damage=environment.v2?clamp(s.damage+dt*(environment.service?-.09:Math.max(0,verticalAcceleration-19)*.045),0,1):s.damage;
  const incident=damage>=1?"hull failure":fuel===0?"fuel exhausted":pitch>.49&&pitchRate>0&&speedMps>45?"blow-over":Math.abs(roll)>.58?"rollover":y<center.height-1.5||verticalVelocity< -14?"hard-impact":speedMps>110?"overspeed":null;
  const tail=clamp(speedMps/spec.referenceSpeedMps,0,1)*spool*propBite*planing;
  const next={x:s.x+vx*dt,z:s.z+vz*dt,y,heading,verticalVelocity,speedMps,pitch,roll,pitchRate,rollRate,yawRate,spool,temperatureLoad,throttle,steer,fuel,wash,service:!!environment.service,damage:incident?1:damage,incident,contactLoadsN:Object.freeze(contacts.map(c=>c.load)),aeroLiftN:aeroLift,planing,blowoverRisk,roosterTail:Object.freeze({intensity:tail,heightM:18*tail,lengthM:91*tail}),groundSpeedMps:Math.hypot(vx,vz),tick:this.#tick+1,timeSeconds:(this.#tick+1)*dt};
  if(Object.values(next).some(v=>typeof v==="number"&&!Number.isFinite(v)))throw new RangeError("Non-finite hydroplane state");
  // Collision/shore clearance remains the authoritative integration adapter's responsibility.
  this.#tick++;this.#s=Object.freeze(next);return this.#s;
 }
}
