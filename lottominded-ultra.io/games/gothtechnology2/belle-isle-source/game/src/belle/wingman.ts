/** A shared, normalized energy reserve earned from actual tandem flight.
 * Only the simulation authority advances this model. Peers send boost intent,
 * never energy, draft quality, boost strength or a replacement pool state. */
export const WINGMAN=Object.freeze({minimumSpeed:6,minimumGap:5,maximumGap:28,maximumHeightGap:2.5,minimumAlignment:Math.cos(Math.PI/7),maximumLinkDistance:60,maximumLinkHeight:6,chargePerSecond:.12,drainPerSecond:.30,minimumCharge:.25,coordinationSeconds:.45,cooldownSeconds:.8});
export type WingmanRider=Readonly<{id:string;x:number;y:number;z:number;heading:number;speed:number;airborne:boolean;active:boolean;connected:boolean;requestBoost:boolean;brake:boolean;throttle:number;collision?:boolean}>;
export type WingmanSnapshot=Readonly<{version:1;pair:readonly [string,string]|null;energy:number;boost:number;drafting:string|null;leader:string|null;draftStrength:number;ready:boolean;engaged:boolean;waitingForPartner:boolean;cooldown:number}>;
export type WingmanClearance=(follower:WingmanRider,leader:WingmanRider)=>boolean;
const STEP=1/120;
const clamp=(value:number,min=0,max=1)=>Math.max(min,Math.min(max,value));
const smooth=(value:number)=>{const x=clamp(value);return x*x*(3-2*x);};
const finite=(r:WingmanRider)=>[r.x,r.y,r.z,r.heading,r.speed,r.throttle].every(Number.isFinite);
const eligible=(r:WingmanRider)=>finite(r)&&r.active===true&&r.connected===true&&r.airborne===true&&!r.brake&&!r.collision&&r.speed>=WINGMAN.minimumSpeed&&r.throttle>=0;
const linked=(a:WingmanRider,b:WingmanRider)=>Math.hypot(a.x-b.x,a.z-b.z)<=WINGMAN.maximumLinkDistance&&Math.abs(a.y-b.y)<=WINGMAN.maximumLinkHeight&&Math.cos(a.heading-b.heading)>.5;

/** Forward speed, heading and a narrow trailing corridor determine the slipstream.
 * The optional authority-owned clearance query excludes drafting through scenery. */
export function wingmanDraftStrength(follower:WingmanRider,leader:WingmanRider,lineClear:WingmanClearance=()=>true){
 if(follower.id===leader.id||!eligible(follower)||!eligible(leader))return 0;
 const dx=leader.x-follower.x,dz=leader.z-follower.z,s=Math.sin(leader.heading),c=Math.cos(leader.heading),gap=dx*s+dz*c;
 const side=Math.abs(dx*c-dz*s),height=Math.abs(leader.y-follower.y),alignment=Math.cos(leader.heading-follower.heading);
 const width=1+gap*.10;
 if(gap<WINGMAN.minimumGap||gap>WINGMAN.maximumGap||side>=width||height>=WINGMAN.maximumHeightGap||alignment<=WINGMAN.minimumAlignment||Math.abs(follower.speed-leader.speed)>Math.max(5,leader.speed*.35))return 0;
 if(!lineClear(follower,leader))return 0;
 const distance=smooth((gap-WINGMAN.minimumGap)/3)*smooth((WINGMAN.maximumGap-gap)/8);
 return distance*(1-(side/width)**2)*(1-(height/WINGMAN.maximumHeightGap)**2)*smooth((alignment-WINGMAN.minimumAlignment)/(1-WINGMAN.minimumAlignment))*clamp((Math.min(follower.speed,leader.speed)-WINGMAN.minimumSpeed)/12,.25,1);
}

/** Fixed 120 Hz accounting makes the pool independent of UI/render cadence. */
export class WingmanLink{
 private pair:readonly [string,string]|null=null;
 private energy=0;private boost=0;private boostVelocity=0;private accumulator=0;private clock=0;
 private drafting:string|null=null;private leader:string|null=null;private draftStrength=0;
 private armed=false;private locked=false;private engaged=false;private waitingForPartner=false;private cooldown=0;
 private lastRequest:[boolean,boolean]=[false,false];private requestAt:[number,number]=[-Infinity,-Infinity];
 snapshot():WingmanSnapshot{return {version:1,pair:this.pair?[...this.pair]:null,energy:this.energy,boost:this.boost,drafting:this.drafting,leader:this.leader,draftStrength:this.draftStrength,ready:this.armed&&!this.locked&&this.energy>=WINGMAN.minimumCharge&&this.cooldown===0,engaged:this.engaged,waitingForPartner:this.waitingForPartner,cooldown:this.cooldown};}
 /** Pause cannot earn charge or replay a held request when play resumes. */
 suspend(){if(this.engaged||this.boost>0)this.cooldown=Math.max(this.cooldown,WINGMAN.cooldownSeconds);this.accumulator=0;this.boost=this.boostVelocity=0;this.drafting=this.leader=null;this.draftStrength=0;this.armed=false;this.locked=false;this.engaged=this.waitingForPartner=false;this.lastRequest=[false,false];this.requestAt=[-Infinity,-Infinity];}
 /** A new teammate, disconnect, recovery or new run starts a fresh reserve. */
 reset(){this.suspend();this.pair=null;this.energy=this.cooldown=this.clock=0;}
 advance(seconds:number,riders:readonly WingmanRider[],paused=false,lineClear:WingmanClearance=()=>true):WingmanSnapshot{
  if(!Number.isFinite(seconds)||seconds<0)throw new RangeError('Wingman frame time must be finite and non-negative');
  if(riders.length!==2||riders.some(r=>typeof r.id!=='string'||!r.id||r.id.length>128||r.connected!==true||!finite(r))||riders[0].id===riders[1].id){this.reset();return this.snapshot();}
  const ids=[riders[0].id,riders[1].id] as const;
  if(!this.pair||this.pair[0]!==ids[0]||this.pair[1]!==ids[1]){this.reset();this.pair=ids;}
  if(paused||!riders.every(eligible)||!linked(riders[0],riders[1])){this.suspend();return this.snapshot();}
  this.accumulator+=Math.min(seconds,.25);
  while(this.accumulator+1e-10>=STEP){this.step(riders as readonly [WingmanRider,WingmanRider],lineClear);this.accumulator=Math.max(0,this.accumulator-STEP);}
  return this.snapshot();
 }
 private step(riders:readonly [WingmanRider,WingmanRider],lineClear:WingmanClearance){
  this.clock+=STEP;this.cooldown=Math.max(0,this.cooldown-STEP);
  const requests=riders.map(r=>r.requestBoost===true) as [boolean,boolean],both=requests.every(Boolean),none=requests.every(v=>!v);
  if(!this.armed&&none)this.armed=true;
  if(none)this.locked=false;
  for(let i=0;i<2;i++){if(requests[i]&&!this.lastRequest[i])this.requestAt[i]=this.clock;if(!requests[i])this.requestAt[i]=-Infinity;}
  this.lastRequest=requests;
  this.waitingForPartner=this.armed&&requests.some(Boolean)&&!both&&!this.engaged;
  const a=wingmanDraftStrength(riders[0],riders[1],lineClear),b=wingmanDraftStrength(riders[1],riders[0],lineClear);
  this.draftStrength=Math.max(a,b);this.drafting=this.draftStrength>0?riders[a>=b?0:1].id:null;this.leader=this.draftStrength>0?riders[a>=b?1:0].id:null;
  if(this.engaged&&(!both||riders.some(r=>r.throttle<=.08)||this.energy<=0)){this.engaged=false;this.cooldown=WINGMAN.cooldownSeconds;}
  if(!this.engaged&&this.armed&&!this.locked&&both&&riders.every(r=>r.throttle>.08)&&Math.abs(this.requestAt[0]-this.requestAt[1])<=WINGMAN.coordinationSeconds&&this.energy>=WINGMAN.minimumCharge&&this.cooldown===0){this.engaged=true;this.locked=true;this.waitingForPartner=false;}
  const target=this.engaged?1:0,frequency=this.engaged?14:24,error=this.boost-target,beta=this.boostVelocity+frequency*error,e=Math.exp(-frequency*STEP),old=this.boost;
  const next=target+(error+beta*STEP)*e;
  this.boost=clamp(next,Math.min(old,target),Math.max(old,target));this.boostVelocity=(this.boostVelocity-frequency*beta*STEP)*e;
  if(next!==this.boost)this.boostVelocity=0;
  if(!this.engaged&&this.boost<.00001){this.boost=this.boostVelocity=0;}
  if(this.boost>0){
   const available=this.energy/(WINGMAN.drainPerSecond*STEP);this.boost=Math.min(this.boost,available);
   this.energy=Math.max(0,this.energy-this.boost*WINGMAN.drainPerSecond*STEP);
   if(this.energy===0){this.engaged=false;this.locked=true;this.cooldown=WINGMAN.cooldownSeconds;this.boostVelocity=0;}
  }else if(!both)this.energy=Math.min(1,this.energy+this.draftStrength*WINGMAN.chargePerSecond*STEP);
 }
}

/** Display-only decoder for snapshots from an authenticated host. Never use a
 * received snapshot to seed authoritative energy or accept a client energy field. */
export function parseWingmanSnapshot(value:unknown):WingmanSnapshot|null{
 if(!value||typeof value!=='object')return null;const v=value as Record<string,unknown>;
 if(v.version!==1||!['energy','boost','draftStrength'].every(k=>typeof v[k]==='number'&&Number.isFinite(v[k])&&(v[k] as number)>=0&&(v[k] as number)<=1)||typeof v.cooldown!=='number'||!Number.isFinite(v.cooldown)||v.cooldown<0||v.cooldown>WINGMAN.cooldownSeconds||!['ready','engaged','waitingForPartner'].every(k=>typeof v[k]==='boolean'))return null;
 const pair=v.pair===null?null:Array.isArray(v.pair)&&v.pair.length===2&&v.pair.every(id=>typeof id==='string'&&id.length>0&&id.length<=128)&&v.pair[0]!==v.pair[1]?v.pair as [string,string]:undefined;
 if(pair===undefined||!['drafting','leader'].every(k=>v[k]===null||typeof v[k]==='string'&&pair?.includes(v[k] as string)))return null;
 if((v.drafting===null)!==(v.leader===null)||v.drafting!==null&&v.drafting===v.leader)return null;
 if(pair===null&&(v.energy!==0||v.boost!==0||v.draftStrength!==0||v.cooldown!==0||v.ready||v.engaged||v.waitingForPartner)||v.ready&&(v.engaged||v.cooldown!==0)||v.drafting===null&&v.draftStrength!==0)return null;
 return {version:1,pair:pair?[...pair]:null,energy:v.energy as number,boost:v.boost as number,drafting:v.drafting as string|null,leader:v.leader as string|null,draftStrength:v.draftStrength as number,ready:v.ready as boolean,engaged:v.engaged as boolean,waitingForPartner:v.waitingForPartner as boolean,cooldown:v.cooldown};
}
