// Standalone Hydrofest race policy. No DOM, graphics, network or live-game imports.
// Gate events must come from a trusted, direction-checked swept hull/course adapter.
// 2018 course distance; heat lengths and penalties are configurable game rules, not a certified rulebook.
const QUALIFY_POINTS=Object.freeze([100,80,70,60,50,40]);
const HEAT_POINTS=Object.freeze([400,300,225,169,127,95]);
export const DETROIT_HYDROFEST=Object.freeze({"courseMiles":2.72,"minQualifyingMph":130,"preliminaryRounds":4,"heatLaps":3,"finalLaps":5,"finalSize":6,"gateCount":4,"greenAtMs":10000,"timeLimitMs":1800000});
function requireRule(condition,message){if(!condition)throw new RangeError(message);}
function validRoster(ids){requireRule(Array.isArray(ids)&&ids.length>=2&&ids.length<=6&&ids.every(id=>typeof id==="string"&&id.trim().length>0)&&new Set(ids).size===ids.length,"Expected two to six distinct boat IDs");return [...ids];}
function validateRules(overrides={}){const r={...DETROIT_HYDROFEST,...overrides};for(const k of ["courseMiles","minQualifyingMph"])requireRule(Number.isFinite(r[k])&&r[k]>0,`Invalid ${k}`);for(const k of ["preliminaryRounds","heatLaps","finalLaps","finalSize","gateCount","timeLimitMs"])requireRule(Number.isSafeInteger(r[k])&&r[k]>0,`Invalid ${k}`);requireRule(r.finalSize>=2&&r.finalSize<=6&&r.gateCount>=2&&r.gateCount<=64,"Invalid field or gate count");requireRule(Number.isSafeInteger(r.greenAtMs)&&r.greenAtMs>=0&&Number.isSafeInteger(r.greenAtMs+r.timeLimitMs),"Invalid race clock");return Object.freeze(r);}
export class HydrofestSession{
 #boats=new Map();#clock=0;#state="open";#flag="green";#results=null;#mode;#laps;#rules;
 constructor(ids,mode,rules={}){this.#rules=validateRules(rules);requireRule(["qualifying","heat","final"].includes(mode),"Invalid session mode");this.#mode=mode;this.#laps=mode==="qualifying"?1:mode==="heat"?this.#rules.heatLaps:this.#rules.finalLaps;validRoster(ids).forEach((id,seed)=>this.#boats.set(id,{id,seed,status:"waiting",nextGate:0,laps:0,extraLaps:0,lapStart:null,lastGateAt:-1,bestLapMs:null,finishMs:null}));}
 #boat(id){const b=this.#boats.get(id);requireRule(b,"Unknown boat");return b;}
 #time(at){requireRule(this.#state==="open","Session is terminal");requireRule(Number.isSafeInteger(at)&&at>=this.#clock,"Clock must be monotonic integer milliseconds");this.#clock=at;}
 tick(at){this.#time(at);return this.snapshot();}
 recordGate(id,gate,at){const b=this.#boat(id),r=this.#rules;requireRule(Number.isInteger(gate)&&gate>=0&&gate<r.gateCount,"Invalid gate");this.#time(at);if(at>r.greenAtMs+r.timeLimitMs||!["waiting","active"].includes(b.status)||gate!==b.nextGate||at<=b.lastGateAt)return false;if(at<r.greenAtMs&&(this.#mode==="qualifying"||gate===0&&b.status==="active"))return false;
 if(b.status==="waiting"){b.status="active";b.extraLaps=at<r.greenAtMs?1:0;b.lapStart=Math.max(at,r.greenAtMs);b.nextGate=1;}
 else if(gate===0){const lapMs=at-b.lapStart;if(lapMs<=0)return false;b.laps++;b.bestLapMs=b.bestLapMs===null?lapMs:Math.min(b.bestLapMs,lapMs);b.lapStart=at;b.nextGate=1;if(b.laps>=this.#laps+b.extraLaps){b.status="finished";b.finishMs=at-(this.#mode==="qualifying"?at-lapMs:r.greenAtMs);}}
 else b.nextGate=(gate+1)%r.gateCount;
 b.lastGateAt=at;return true;}
 flag(value,at){requireRule(["green","yellow","red"].includes(value),"Invalid flag");this.#time(at);this.#flag=value;if(value==="red")this.#state="aborted";return this.snapshot();}
 retire(id,status,at){const b=this.#boat(id);requireRule(["dnf","dsq"].includes(status),"Invalid retirement");this.#time(at);if(b.status==="dsq"||b.status==="dnf"||b.status==="dns"||b.status==="finished"&&status!=="dsq")return false;b.status=status==="dnf"&&b.status==="waiting"?"dns":status;return true;}
 close(at){requireRule(at>=this.#rules.greenAtMs,"Cannot close before green");this.#time(at);for(const b of this.#boats.values()){if(b.status==="waiting")b.status="dns";else if(b.status==="active")b.status="dnf";}
 const qualifying=this.#mode==="qualifying";const rows=[...this.#boats.values()].sort((a,b)=>Number(b.status==="finished")-Number(a.status==="finished")||(a.finishMs??Infinity)-(b.finishMs??Infinity)||a.seed-b.seed);let place=0,qualPlace=0;this.#results=rows.map(b=>{const finished=b.status==="finished",mph=b.bestLapMs===null?null:this.#rules.courseMiles*3600000/b.bestLapMs,eligible=qualifying&&finished&&mph>=this.#rules.minQualifyingMph;const position=finished?++place:null;const points=qualifying?(eligible?(QUALIFY_POINTS[qualPlace++]??30):0):finished?(HEAT_POINTS[position-1]??0):0;return Object.freeze({id:b.id,status:b.status,position,laps:b.laps,extraLaps:b.extraLaps,elapsedMs:b.finishMs,bestLapMs:b.bestLapMs,bestLapMph:mph,eligible,points});});this.#state="closed";return this.results();}
 results(){requireRule(this.#state==="closed","Results are not official");return this.#results.map(row=>({...row}));}
 snapshot(){return{mode:this.#mode,state:this.#state,flag:this.#flag,phase:this.#state!=="open"?this.#state:this.#clock<this.#rules.greenAtMs?"countdown":"racing",clockMs:this.#clock,countdownMs:Math.max(0,this.#rules.greenAtMs-this.#clock),targetLaps:this.#laps,gateCount:this.#rules.gateCount,boats:[...this.#boats.values()].map(({seed,...b})=>({...b}))};}
}
export class HydrofestWeekend{
 #rules;#ids;#phase="qualifying";#round=1;#active=null;#rank=[];#points=new Map();#history=[];#winner=null;
 constructor(ids,overrides={}){this.#ids=validRoster(ids);this.#rules=validateRules(overrides);this.#ids.forEach(id=>this.#points.set(id,0));}
 #seeded(){return [...this.#rank].sort((a,b)=>this.#points.get(b)-this.#points.get(a)||this.#rank.indexOf(a)-this.#rank.indexOf(b));}
 begin(){requireRule(["qualifying","heat","final"].includes(this.#phase)&&!this.#active,"No new session available");const ids=this.#phase==="qualifying"?this.#ids:this.#phase==="heat"?this.#rank:this.#seeded().slice(0,this.#rules.finalSize);this.#active=new HydrofestSession(ids,this.#phase,this.#rules);return this.#active;}
 settle(){requireRule(this.#active,"No active session");const s=this.#active.snapshot();requireRule(s.state==="closed"||s.state==="aborted","Session is still open");if(s.state==="aborted"){this.#active=null;return this.snapshot();}
 const rows=this.#active.results();this.#history.push({phase:this.#phase,round:this.#round,rows:rows.map(r=>({...r}))});for(const row of rows)this.#points.set(row.id,this.#points.get(row.id)+row.points);this.#active=null;
 if(this.#phase==="qualifying"){this.#rank=rows.filter(r=>r.eligible).map(r=>r.id);this.#phase=this.#rank.length>=2?"heat":"insufficient-field";}
 else if(this.#phase==="heat"){if(this.#round===this.#rules.preliminaryRounds)this.#phase="final";else this.#round++;}
 else{this.#winner=rows.find(r=>r.position===1)?.id??null;this.#phase="complete";}
 return this.snapshot();}
 snapshot(){return{phase:this.#phase,round:this.#round,active:!!this.#active,winner:this.#winner,finalSeeds:this.#seeded().slice(0,this.#rules.finalSize),points:Object.fromEntries(this.#points),history:this.#history.map(h=>({...h,rows:h.rows.map(r=>({...r}))}))};}
}
