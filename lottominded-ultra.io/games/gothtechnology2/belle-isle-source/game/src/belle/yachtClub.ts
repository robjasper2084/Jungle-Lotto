import layout from './yachtClubLayout.json' with {type:'json'};
import {clubLocal,BOAT_CLUB,CLUB_PIERS} from './boatClubPlan.ts';
const zPorts=typeof location!=='undefined';
function finger(x:number,z:number){
 if(!zPorts)return null;
 if(Math.abs(x-BOAT_CLUB.x)<75&&Math.abs(z-BOAT_CLUB.z)<75){
  const p=clubLocal(x,z),pier=CLUB_PIERS[1];return {x:pier.u-p.u,v:pier.v+pier.length/2+4.8-p.v,deck:.87}
 }
 if(Math.abs(x-layout.center[0])>150||Math.abs(z-layout.center[1])>150)return null;
 const p=yachtLocal(x,z),pier=layout.piers[1];return {x:p.u-pier.u,v:p.v-pier.end+4.8,deck:2}
}
export const YACHT=layout;
const c=Math.cos(layout.angle),s=Math.sin(layout.angle);
export function yachtWorld(u:number,v:number){return {x:layout.center[0]+c*u-s*v,z:layout.center[1]+s*u+c*v};}
export function yachtLocal(x:number,z:number){const dx=x-layout.center[0],dz=z-layout.center[1];return {u:c*dx+s*dz,v:-s*dx+c*dz};}
function polygon(u:number,v:number){let hit=false;const p=layout.polygon;for(let i=0,j=p.length-1;i<p.length;j=i++)if((p[i][1]>v)!==(p[j][1]>v)&&u<(p[j][0]-p[i][0])*(v-p[i][1])/(p[j][1]-p[i][1])+p[i][0])hit=!hit;return hit;}
export function yachtInside(x:number,z:number){const {u,v}=yachtLocal(x,z);return u>-55&&u<67&&v>-21&&v<26&&polygon(u,v);}
// Enclose the hall and every pier. Check finger() first since it also covers the distant Boat Club.
const yachtReach=Math.max(Math.hypot(67,26),...layout.piers.map(p=>
 Math.hypot(Math.abs(p.u)+p.width/2,Math.max(Math.abs(p.end),Math.abs(p.start)))))+1;
function outsideYacht(x:number,z:number){return Math.abs(x-layout.center[0])>yachtReach||Math.abs(z-layout.center[1])>yachtReach;}
export function yachtDeck(x:number,z:number,margin=0){
 const a=finger(x,z);if(a&&Math.abs(a.x)<.89+margin&&a.v>=-3.28-margin&&a.v<=4.82+margin)return true;
 if(margin===0&&outsideYacht(x,z))return false;
 const {u,v}=yachtLocal(x,z);
 return layout.piers.some(p=>Math.abs(u-p.u)<p.width/2+margin&&v>=p.end-margin&&v<=p.start+margin);
}
export function yachtFloor(x:number,z:number){
 const a=finger(x,z);if(a&&Math.abs(a.x)<.89&&a.v>=-3.28&&a.v<=4.82)return .45+Math.min(1,Math.max(0,(a.v-2.36)/2.27))*(a.deck-.45);
 if(outsideYacht(x,z))return null;
 if(yachtDeck(x,z))return 2;
 const {u,v}=yachtLocal(x,z);if(u< -55||u>67||v< -21||v>26||!polygon(u,v))return null;
 const t=layout.stairs;if(u<=t.u1)return t.high;if(u<t.u0&&Math.abs(v-t.v)<t.width/2)return t.low+(t.high-t.low)*(t.u0-u)/(t.u0-t.u1);return 2;
}
export function yachtRoom(x:number,z:number){const a=finger(x,z);if(a&&yachtDeck(x,z)&&a.deck<1)return 'Boat Club · Pier 2';if(yachtDeck(x,z))return 'Yacht Club · Marina piers';if(!yachtInside(x,z))return null;const {u,v}=yachtLocal(x,z);return 'Yacht Club · '+(u< -27?'Timber hall':u< -17?'Grand staircase':Math.abs(u+7)<4?'Commodores passage':u>16?'East lounge':'Main lobby');}
/** Include both remote finger piers, even outside the Yacht Club walls. */
export function outsideMarinas(x:number,z:number,r:number){
 return (Math.abs(x-BOAT_CLUB.x)>75+r||Math.abs(z-BOAT_CLUB.z)>75+r)&&
  (Math.abs(x-layout.center[0])>150+r||Math.abs(z-layout.center[1])>150+r);
}
export function yachtBlocked(x:number,z:number,margin=0,y=3){const a=finger(x,z);if(a&&y<3.1&&Math.abs(Math.abs(a.x)-2.49)<1.3+margin&&Math.abs(a.v)<2.62+margin)return true;const {u,v}=yachtLocal(x,z);if(u< -55-margin||u>67+margin||v< -21-margin||v>26+margin)return false;
 if(layout.walls.some(w=>{if(y>2+w.height)return false;const dx=w.b[0]-w.a[0],dz=w.b[1]-w.a[1],t=Math.max(0,Math.min(1,((u-w.a[0])*dx+(v-w.a[1])*dz)/(dx*dx+dz*dz)));return Math.hypot(u-w.a[0]-t*dx,v-w.a[1]-t*dz)<.23+margin;}))return true;
 // Upper hall retaining wall and the stair balustrades keep riders away from a drop.
 if(y<6.6&&Math.abs(u+27)<.18+margin&&Math.abs(v)>2.7-margin&&v>-17.9&&v<23.9)return true;
 if(y<6.6&&u< -17&&u> -27&&Math.abs(Math.abs(v)-2.7)<.12+margin)return true;
 return layout.solids.some(b=>y<2+b.height&&Math.abs(u-b.u)<b.w/2+margin&&Math.abs(v-b.v)<b.d/2+margin);
}
export function yachtRay(o:{x:number;y:number;z:number},d:{x:number;y:number;z:number},max:number,half=.4,flight=false){if(!finger(o.x,o.z)&&(Math.abs(o.x-layout.center[0])>76+max||Math.abs(o.z-layout.center[1])>76+max||Math.hypot(o.x-layout.center[0],o.z-layout.center[1])>75+max))return null;const steps=Math.max(1,Math.ceil(max/.08));for(let i=0;i<=steps;i++){const t=max*i/steps,x=o.x+d.x*t,y=o.y+d.y*t,z=o.z+d.z*t;const local=yachtLocal(x,z);if(yachtBlocked(x,z,half,y)||(flight&&y>9.4&&((y<14&&yachtInside(x,z))||(y<20&&local.u>-14-half&&local.u< -half&&local.v> -11-half&&local.v<3+half))))return t;}return null;}
