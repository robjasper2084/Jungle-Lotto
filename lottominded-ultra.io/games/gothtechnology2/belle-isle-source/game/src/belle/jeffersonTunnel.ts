/** East Grand Boulevard, in metres. Station 0 is the centre of East Jefferson.
 * +station runs to the island, +x is the driver's right. Keep the original
 * surveyed bridge and its apron's height, including at the merge. */
// Sightline from the historic opening to the centre of the bridge nose.
export const TUNNEL_HEADING=Math.atan2(338.97,612.26)-Math.atan2(7,220);
const ux=Math.sin(TUNNEL_HEADING),uz=Math.cos(TUNNEL_HEADING);
const smooth=(a:number,b:number,q:number)=>{const t=Math.min(1,Math.max(0,(q-a)/(b-a)));return t*t*(3-2*t);};
export const TUNNEL_PORTAL=23.5,TUNNEL_END=123;

export function tunnelWorld(s:number,x:number):[number,number]{
 return [94.62+(s-220)*ux-x*uz,161.41+(s-220)*uz+x*ux];
}
export function tunnelLocal(wx:number,wz:number){
 if(wx< -142||wx>147||wz< -234||wz>195)return null;
 const dx=wx-94.62,dz=wz-161.41;
 return {s:220+dx*ux+dz*uz,x:-dx*uz+dz*ux};
}
// The apron rises along the bridge axis, slightly oblique to the portal.
const angle=Math.atan2(7,220),c=Math.cos(angle),sn=Math.sin(angle);
export function tunnelSurfaceY(s:number,x=0){return 2+4*smooth(-180,0,(s-220)*c-x*sn);}
export function tunnelGroundY(s:number,x=0){return tunnelSurfaceY(s,x)-5.65*(1-smooth(TUNNEL_PORTAL,TUNNEL_END,Math.abs(s)));}
export function tunnelRoadY(s:number,x=0){return tunnelGroundY(s,x)+.075;}

/** Identify the driven roadway on both approaches. Jefferson traffic passes
 * directly over the same coordinates, so horizontal distance is insufficient. */
export function tunnelPlace(x:number,y:number,z:number){
 const p=tunnelLocal(x,z);
 if(!p||p.s< -166||p.s>221||Math.abs(p.x)>5.52||Math.abs(y-tunnelGroundY(p.s,p.x))>.65)return;
 if(Math.abs(p.s)<=TUNNEL_PORTAL)return 'Belle Isle Tunnel';
 return p.s<0?'East Grand Boulevard':'MacArthur Bridge approach';
}

/** Keep the lower road name after dismount without changing surface or GPS labels. */
export function walkingTunnelPlace(pose:{x:number;y:number;z:number;footBlend:number},locationFollowing:boolean){
 if(locationFollowing||pose.footBlend<=.5)return;
 const place=tunnelPlace(pose.x,pose.y,pose.z);
 return place==='Belle Isle Tunnel'?place:undefined;
}

