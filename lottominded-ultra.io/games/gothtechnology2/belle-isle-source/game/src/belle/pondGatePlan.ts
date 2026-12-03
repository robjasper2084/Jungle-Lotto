/** Photo-informed, not a surveyed gate. Local u/v metres in Conservatory 107310050.
 * The mapped east pedestrian route (762687973) runs at u ~= 23, parallel to
 * this rail. Close the access on its pond side, never across the through-path.
 * The historical map's open returns remain archived for exact replay only.
 */
export const POND_GATE_SITE='107310050';
export const POND_GATE=Object.freeze({
 u:20.7,start:19,hinge:31.4,latch:33,end:34,base:2,
 postWidth:.11,capWidth:.14,postHeight:1.30,
 topRail:1.10,bottomRail:.16,railDepth:.05,railHeight:.045,
 picketWidth:.026,picketPitch:.15,picketTop:1.22,leafBottom:.08,
 leafGap:.025,frameWidth:.042,hardwareDepth:.08,
});
export type PondFencePanel={a:number;b:number;leaf:boolean};
const p=POND_GATE;
const sections=Math.ceil((p.hinge-p.start)/2.2);
/** Unique posts at the start, regular fence bays, hinge, latch and end. */
export const POND_GATE_POSTS:readonly number[]=Object.freeze([
 ...Array.from({length:sections+1},(_,i)=>i===sections?p.hinge:p.start+(p.hinge-p.start)*i/sections),
 p.latch,p.end,
]);
export const POND_GATE_PANELS:readonly PondFencePanel[]=Object.freeze(POND_GATE_POSTS.slice(1).map((v,i)=>{
 const a=POND_GATE_POSTS[i],leaf=a===p.hinge&&v===p.latch,trim=p.postWidth/2+(leaf?p.leafGap:0);
 return Object.freeze({a:a+trim,b:v-trim,leaf});
}));
/** Conservatory-local physical fence envelope: closed panels block a rider,
 * but retain their finite vertical extent for cameras and flying vehicles.
 * The old two angled/open return segments are deliberately not colliders.
 */
export function pondGateBlocked(u:number,v:number,margin:number,y?:number){
 if(Math.abs(u-p.u)>p.capWidth/2+margin||v<p.start-p.capWidth/2-margin||v>p.end+p.capWidth/2+margin)return false;
 const within=(a:number,b:number,half:number,bottom:number,top:number)=>{
  if(y!==undefined&&(y<p.base+bottom-margin||y>p.base+top+margin))return false;
  return Math.hypot(Math.max(0,Math.abs(u-p.u)-half),Math.max(0,a-v,v-b))<=margin;
 };
 for(const post of POND_GATE_POSTS)if(within(post-p.capWidth/2,post+p.capWidth/2,p.capWidth/2,-.025,p.postHeight))return true;
 for(const panel of POND_GATE_PANELS){
  if(within(panel.a,panel.b,panel.leaf?p.hardwareDepth/2:p.railDepth/2,p.leafBottom,p.picketTop))return true;
 }
 // Hardware spans the small installation gaps between leaf and hinge/latch.
 const leaf=POND_GATE_PANELS.find(panel=>panel.leaf)!;
 return [ [p.hinge+p.postWidth/2,leaf.a], [leaf.b,p.latch-p.postWidth/2] ].some(([a,b])=>within(a,b,p.hardwareDepth/2,.30,1.0));
}
