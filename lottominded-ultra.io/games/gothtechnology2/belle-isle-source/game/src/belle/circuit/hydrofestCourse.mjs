// Course reference and swept timing adapter. Historical anchors are event boundaries, NOT buoy coordinates.
// Inputs must come from the authoritative fixed-step simulation and a verified full-hull corridor.
export const HYDROFEST_2018_REFERENCE=Object.freeze({...{"year":2018,"datum":"NAD83","courseMiles":2.72,"zoneSource":"https://www.govinfo.gov/content/pkg/FR-2018-07-17/html/2018-15159.htm","distanceSource":"https://missmadisonhydro.com/2021-schedule/chevy-detroit-hydrofest/","surveyedBuoys":false},anchors:Object.freeze([{"name":"Douglas MacArthur Bridge","latitude":42.341766666666665,"longitude":-83.00026666666666},{"name":"Belle Isle Crib Light","latitude":42.35341666666667,"longitude":-82.9666}].map(Object.freeze))});
function check(ok,message){if(!ok)throw new RangeError(message);}
function point(p){check(p&&Number.isFinite(p.x)&&Number.isFinite(p.z)&&Math.abs(p.x)<=1e7&&Math.abs(p.z)<=1e7,"Invalid world point");return Object.freeze({x:p.x,z:p.z});}
function side(d){return Math.abs(d)<=1e-8?0:Math.sign(d);}
function signed(p,g){return (p.x-g.a.x)*g.nx+(p.z-g.a.z)*g.nz;}
export function compileGates(raw,clearance=2.1){
 check(Array.isArray(raw)&&raw.length>=2&&raw.length<=64,"Invalid gate count");
 check(Number.isFinite(clearance)&&clearance>=0,"Invalid gate clearance");
 const gates=raw.map((g,index)=>{const a=point(g.a),b=point(g.b),f=point(g.forward),dx=b.x-a.x,dz=b.z-a.z,len=Math.hypot(dx,dz),flen=Math.hypot(f.x,f.z);check(len>2*clearance&&flen>0,"Degenerate gate");const ux=dx/len,uz=dz/len,nx=-uz,nz=ux,align=(f.x*nx+f.z*nz)/flen;check(Math.abs(align)>=.5,"Gate forward vector must cross its line");const sign=Math.sign(align);return Object.freeze({index,a,b,ux,uz,nx:nx*sign,nz:nz*sign,len,clearance});});
 for(let i=0;i<gates.length;i++)for(let j=i+1;j<gates.length;j++){const a=gates[i],b=gates[j],s1=side(signed(b.a,a)),s2=side(signed(b.b,a)),s3=side(signed(a.a,b)),s4=side(signed(a.b,b));const overlap=(p,q,r,s)=>Math.max(Math.min(p,q),Math.min(r,s))<=Math.min(Math.max(p,q),Math.max(r,s))+1e-8;check(!(s1*s2<=0&&s3*s4<=0&&overlap(a.a.x,a.b.x,b.a.x,b.b.x)&&overlap(a.a.z,a.b.z,b.a.z,b.b.z)),"Intersecting or touching gates");}
 return Object.freeze(gates);
}
function gateSweep(g,from,to,priorSide,fromMs,toMs){
 const d0=signed(from,g),d1=signed(to,g),s0=side(d0)||priorSide,s1=side(d1);
 if(!s0||!s1||s0===s1)return null;
 const fraction=side(d0)===0?0:d0/(d0-d1);
 if(fraction<0||fraction>1)return null;
 const x=from.x+(to.x-from.x)*fraction,z=from.z+(to.z-from.z)*fraction,along=(x-g.a.x)*g.ux+(z-g.a.z)*g.uz;
 if(along<g.clearance||along>g.len-g.clearance)return null;
 return {gate:g.index,direction:s1>0?"forward":"reverse",fraction,atMs:Math.floor(fromMs+(toMs-fromMs)*fraction),x,z};
}
export class HydrofestGateTracker{
 #session;#gates;#poses;#sides;#clock;#sweepAllowed;#maxFrameMs;#maxSpeedMps;
 constructor({session,gates,initial,sweepAllowed,clearanceM=2.1,maxFrameMs=100,maxSpeedMps=100}){
  check(typeof sweepAllowed==="function","Trusted swept hull corridor validation required");
  check(Number.isSafeInteger(maxFrameMs)&&maxFrameMs>0&&maxFrameMs<=250,"Invalid frame interval");
  check(Number.isFinite(maxSpeedMps)&&maxSpeedMps>0&&maxSpeedMps<=150,"Invalid maximum speed");
  const s=session.snapshot();check(s.state==="open"&&s.boats.every(b=>b.status==="waiting"),"Tracker requires a fresh session");
  this.#gates=compileGates(gates,clearanceM);check(this.#gates.length===s.gateCount,"Session/course gate count mismatch");
  this.#session=session;this.#clock=s.clockMs;this.#sweepAllowed=sweepAllowed;this.#maxFrameMs=maxFrameMs;this.#maxSpeedMps=maxSpeedMps;this.#poses=this.#readPoses(initial,s.boats);
  this.#sides=new Map();
  for(const [id,p] of this.#poses){check(sweepAllowed(id,p,p)===true,"Invalid starting hull position");this.#sides.set(id,this.#gates.map(g=>side(signed(p,g))));}
 }
 #readPoses(samples,boats){check(Array.isArray(samples)&&samples.length===boats.length,"Complete authoritative roster required");const ids=new Set(boats.map(b=>b.id)),out=new Map();for(const sample of samples){check(sample&&ids.has(sample.id)&&!out.has(sample.id),"Unknown or duplicate boat sample");out.set(sample.id,point(sample));}return out;}
 advanceFrame(atMs,samples){
  const s=this.#session.snapshot();check(s.state==="open"&&s.clockMs===this.#clock,"Session clock changed outside tracker");
  const dt=atMs-this.#clock;check(Number.isSafeInteger(atMs)&&dt>0&&dt<=this.#maxFrameMs,"Invalid or missing simulation step");
  const poses=this.#readPoses(samples,s.boats),nextSides=new Map(),events=[];
  // Validate the entire frame before touching session state. Caller must abort or replay
  // authoritative substeps on rejection; no resync/teleport shortcut is provided.
  for(const b of s.boats){const from=this.#poses.get(b.id),to=poses.get(b.id),prior=this.#sides.get(b.id);
   if(b.status==="active"||b.status==="waiting"){
    check(Math.hypot(to.x-from.x,to.z-from.z)<=this.#maxSpeedMps*dt/1000+1e-6,"Implausible hull displacement");
    check(this.#sweepAllowed(b.id,from,to)===true,"Swept hull left the verified corridor");
    for(const g of this.#gates){const e=gateSweep(g,from,to,prior[g.index],this.#clock,atMs);if(e)events.push({...e,id:b.id});}
   }
   nextSides.set(b.id,this.#gates.map(g=>side(signed(to,g))||prior[g.index]));
  }
  events.sort((a,b)=>a.atMs-b.atMs||a.fraction-b.fraction||(a.id<b.id?-1:a.id>b.id?1:0)||a.gate-b.gate);
  const result=events.map(e=>({...e,accepted:e.direction==="forward"&&this.#session.recordGate(e.id,e.gate,e.atMs)}));
  this.#session.tick(atMs);this.#poses=poses;this.#sides=nextSides;this.#clock=atMs;
  return {clockMs:atMs,events:result,snapshot:this.#session.snapshot()};
 }
}
