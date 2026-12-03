// Bounded, deterministic water disturbance from prior authoritative boat poses.
// Tunable game approximation, not measured Detroit River hydrodynamics.
export const HYDRO_WAKE=Object.freeze({emitTicks:24,lifetimeTicks:840,stepSeconds:1/120,cellM:32,maxPackets:210,spreadMps:2.6,maxHeightM:.24});
const wakeCap=(x,a,b)=>Math.max(a,Math.min(b,x));
const wakeSmooth=x=>{x=wakeCap(x,0,1);return x*x*(3-2*x);};
export class HydrofestWakeField{
 #packets=[];#grid=new Map();#tick=-1;#sampleCount=0;#hitCount=0;
 advance(tick,boats){
  if(!Number.isSafeInteger(tick)||tick!==this.#tick+1||!Array.isArray(boats)||boats.length>6)throw RangeError('Wake field requires ordered fixed steps and a bounded fleet');
  this.#tick=tick;
  if(tick%HYDRO_WAKE.emitTicks!==0)return;
  this.#packets=this.#packets.filter(p=>tick-p.tick<HYDRO_WAKE.lifetimeTicks);
  // All packets use the same prior-step pose, never a partially updated fleet.
  for(const boat of boats){
   if(!boat.active)continue;
   const p=boat.pose;if(![p.x,p.z,p.heading,p.speedMps,p.spool,p.planing].every(Number.isFinite))throw RangeError('Invalid wake pose');
   const speed=wakeCap(p.speedMps,0,110),strength=wakeSmooth((speed-8)/30)*wakeCap(p.spool,0,1)*wakeCap(p.planing,0,1);
   if(strength<.025)continue;
   const dx=Math.sin(p.heading),dz=Math.cos(p.heading);
   this.#packets.push({id:boat.id,tick,x:p.x-dx*4.3,z:p.z-dz*4.3,dx,dz,half:Math.max(4,speed*.12),amplitude:.095*strength});
  }
  if(this.#packets.length>HYDRO_WAKE.maxPackets)this.#packets.splice(0,this.#packets.length-HYDRO_WAKE.maxPackets);
  this.#grid.clear();
  for(const p of this.#packets){
   const cx=Math.floor(p.x/HYDRO_WAKE.cellM),cz=Math.floor(p.z/HYDRO_WAKE.cellM),key=cx+','+cz;
   const cell=this.#grid.get(key)??[];cell.push(p);this.#grid.set(key,cell);
  }
 }
 sample(id,x,z){
  const tick=this.#tick,cell=HYDRO_WAKE.cellM,cx=Math.floor(x/cell),cz=Math.floor(z/cell);
  let h=0,vy=0;this.#sampleCount++;
  // Smooth compact envelopes: longitudinal packet taper, expanding crest/trough,
  // fade-in and fade-out. Evaluate all three hull contacts with this same field.
  for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){
   for(const p of this.#grid.get((cx+i)+','+(cz+j))??[]){
    if(p.id===id)continue;
    const age=(tick-p.tick)/120;if(age<=0||age>=7)continue;
    const rx=x-p.x,rz=z-p.z,along=rx*p.dx+rz*p.dz,lateral=Math.abs(rx*p.dz-rz*p.dx);
    if(Math.abs(along)>=p.half)continue;
    const u=(lateral-(1.8+HYDRO_WAKE.spreadMps*age))/3.5;
    if(Math.abs(u)>=1)continue;
    const alongWeight=.5+.5*Math.cos(Math.PI*along/p.half),w=.5+.5*Math.cos(Math.PI*u),wave=Math.cos(Math.PI*u*1.65);
    const ramp=wakeSmooth(age/.4),fade=wakeSmooth((7-age)/1.4),amp=p.amplitude*alongWeight*ramp*fade;
    const du=-HYDRO_WAKE.spreadMps/3.5;
    const dr=age<.4?6*(age/.4)*(1-age/.4)/.4:0,df=age>5.6?-6*((7-age)/1.4)*(1-(7-age)/1.4)/1.4:0;
    h+=amp*w*wave;
    vy+=p.amplitude*alongWeight*(dr*fade+ramp*df)*w*wave+amp*(-.5*Math.PI*Math.sin(Math.PI*u)*wave-w*Math.PI*1.65*Math.sin(Math.PI*u*1.65))*du;
   }
  }
  if(Math.abs(h)>1e-5)this.#hitCount++;
  const t=Math.tanh(h/HYDRO_WAKE.maxHeightM);
  return {height:HYDRO_WAKE.maxHeightM*t,verticalVelocity:wakeCap(vy*(1-t*t),-2,2)};
 }
 diagnostics(){return {packets:this.#packets.length,samples:this.#sampleCount,affectedSamples:this.#hitCount};}
 // Visual wave crests have the same timestamps, expansion and fade as physics.
 crests(){const out=[];for(const p of this.#packets){const age=(this.#tick-p.tick)/120;if(age<=0||age>=7)continue;const offset=1.8+HYDRO_WAKE.spreadMps*age,amp=p.amplitude*wakeSmooth(age/.4)*wakeSmooth((7-age)/1.4);for(const sign of [-1,1])out.push({x:p.x+p.dz*offset*sign,z:p.z-p.dx*offset*sign,heading:Math.atan2(p.dx,p.dz),length:2*p.half,height:amp});}return out;}
}
