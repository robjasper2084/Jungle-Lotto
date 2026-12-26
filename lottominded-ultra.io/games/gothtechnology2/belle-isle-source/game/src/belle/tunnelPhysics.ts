import {TUNNEL_END,TUNNEL_HEADING,TUNNEL_PORTAL,tunnelGroundY,tunnelLocal,tunnelSurfaceY,tunnelWorld} from './jeffersonTunnel.ts';

type Vec={x:number;y:number;z:number};
const curb=5.52,wall=6.1,parapet=6.92;
const [cx,cz]=tunnelWorld(0,0),ux=Math.sin(TUNNEL_HEADING),uz=Math.cos(TUNNEL_HEADING);
const upper=tunnelSurfaceY(0),deckSplit=upper-1;
const onDeck=(s:number,y:number)=>Math.abs(s)<=TUNNEL_PORTAL+1e-7 && y>=deckSplit;

// Static queries without a reference Y still build the surface roads. On the
// open ramps there is a single floor. Inside the crossing use the approach
// height to distinguish the two routes, just like the existing bridge deck.
export function trenchHeight(x:number,z:number,y:number){
 const p=tunnelLocal(x,z);
 if(!p||Math.abs(p.x)>wall||Math.abs(p.s)>TUNNEL_END||onDeck(p.s,y))return undefined;
 return tunnelGroundY(p.s,p.x);
}
export function trenchBlocked(x:number,z:number,margin:number,y?:number){
 const p=tunnelLocal(x,z);
 if(!p)return false;
 const side=Math.abs(p.x),s=Math.abs(p.s);
 if(side>parapet+margin||s>TUNNEL_END+margin)return false;
 // The deck parapets cross the ends of the upper road, not the lower lanes.
 const deck=y===undefined||y>=deckSplit;
 if(y!==undefined&&deck&&Math.abs(s-TUNNEL_PORTAL)<=.42+margin)return true;
 if(deck&&s<TUNNEL_PORTAL)return false;
 return side>=curb-margin;
}

// Collision envelopes in the local frame. The shallow arch is approximated
// conservatively with three strips. The southern wall follows the rising apron
// in four-metre sections so that low flights above the wall remain possible.
type Box={x0:number;x1:number;s0:number;s1:number;y0:number;y1:number};
const solids:Box[]=[];
function add(x0:number,x1:number,s0:number,s1:number,y0:number,y1:number){
 solids.push({x0,x1,s0,s1,y0,y1});
}
const roof=upper-1.78,floor=tunnelGroundY(0)-.16;
add(-3,3,-TUNNEL_PORTAL,TUNNEL_PORTAL,roof+.38,upper);
for(const sign of [-1,1]){
 const inner=Math.min(sign*curb,sign*parapet),outer=Math.max(sign*curb,sign*parapet);
 const edge=sign*TUNNEL_PORTAL;
 add(-parapet,parapet,edge-.42,edge+.42,upper,upper+1.13);
 add(Math.min(sign*3,sign*parapet),Math.max(sign*3,sign*parapet),-TUNNEL_PORTAL,TUNNEL_PORTAL,roof,upper);
 add(inner,outer,-TUNNEL_PORTAL,TUNNEL_PORTAL,floor,upper);
 add(inner,outer,-TUNNEL_END,-TUNNEL_PORTAL,floor,upper+1.38);
 add(inner,outer,TUNNEL_PORTAL,40,floor,upper+1.38);
 for(let start=40;start<TUNNEL_END;start+=4){
  const end=Math.min(start+4,TUNNEL_END);
  add(inner,outer,start,end,tunnelGroundY(start)-.16,tunnelSurfaceY(end)+1.38);
 }
}

/** Analytic swept slabs. A car ray uses its half-width laterally, not as a
 * vertical radius. A full half-width above the roof would stop a car on top
 * of Jefferson against the road surface it was already driving on. */
export function trenchRay(o:Vec,d:Vec,max:number,half:number){
 const dx=o.x-cx,dz=o.z-cz;
 const s=dx*ux+dz*uz,x=dz*ux-dx*uz;
 const ds=d.x*ux+d.z*uz,v=d.z*ux-d.x*uz;
 const s1=s+ds*max,x1=x+v*max;
 const minS=Math.min(s,s1)-half,maxS=Math.max(s,s1)+half;
 const minX=Math.min(x,x1)-half,maxX=Math.max(x,x1)+half;
 if(minS>TUNNEL_END||maxS< -TUNNEL_END||minX>parapet||maxX< -parapet)return null;
 const vertical=Math.min(half,.18);
 const minY=Math.min(o.y,o.y+d.y*max)-vertical,maxY=Math.max(o.y,o.y+d.y*max)+vertical;
 if(maxY<floor||minY>tunnelSurfaceY(TUNNEL_END)+1.38)return null;
 if(minX> -curb&&maxX<curb&&(minS>TUNNEL_PORTAL+.42||maxS< -TUNNEL_PORTAL-.42||maxY<roof))return null;
 let hit=Infinity;
 for(const box of solids){
  if(maxS<box.s0||minS>box.s1||maxX<box.x0||minX>box.x1||maxY<box.y0||minY>box.y1)continue;
  let lo=0,hi=max;
  if(v!==0){const a=(box.x0-half-x)/v,b=(box.x1+half-x)/v;lo=Math.max(lo,Math.min(a,b));hi=Math.min(hi,Math.max(a,b));}
  if(ds!==0){const a=(box.s0-half-s)/ds,b=(box.s1+half-s)/ds;lo=Math.max(lo,Math.min(a,b));hi=Math.min(hi,Math.max(a,b));}
  if(d.y!==0){const a=(box.y0-vertical-o.y)/d.y,b=(box.y1+vertical-o.y)/d.y;lo=Math.max(lo,Math.min(a,b));hi=Math.min(hi,Math.max(a,b));}
  if(lo<=hi&&lo<hit)hit=lo;
 }
 return hit===Infinity?null:hit;
}

/** Recheck the actual smoothed eye, which can lag the pre-clipped chase
 * position when entering a portal at speed or rotating beside a wall. */
export function clipTrenchView(target:Vec,eye:Vec){
 if(!tunnelLocal(target.x,target.z))return;
 const dx=eye.x-target.x,dy=eye.y-target.y,dz=eye.z-target.z;
 const hit=trenchRay(target,{x:dx,y:dy,z:dz},1,.16);
 if(hit===null)return;
 const t=Math.max(0,hit-.1/Math.max(1e-6,Math.hypot(dx,dy,dz)));
 eye.x=target.x+t*dx;eye.y=target.y+t*dy;eye.z=target.z+t*dz;
}
