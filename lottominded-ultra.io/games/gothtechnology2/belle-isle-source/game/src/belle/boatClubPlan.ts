/** Mapped Detroit Boat Club footprint, with game berths on its river side.
 * Local +Z faces the river; all coordinates are metres, +Y up. */
export const BOAT_CLUB={id:'107192915',x:657.085,z:737.947,heading:-2.757994,width:54.4,depth:25};
export function clubWorld(u:number,v:number){const c=Math.cos(BOAT_CLUB.heading),s=Math.sin(BOAT_CLUB.heading);return{x:BOAT_CLUB.x+c*u+s*v,z:BOAT_CLUB.z-s*u+c*v};}
export function clubLocal(x:number,z:number){const c=Math.cos(BOAT_CLUB.heading),s=Math.sin(BOAT_CLUB.heading),dx=x-BOAT_CLUB.x,dz=z-BOAT_CLUB.z;return{u:c*dx-s*dz,v:s*dx+c*dz};}
export const CLUB_PIERS=[{u:-23,v:22,width:2,length:18},{u:23,v:22,width:2,length:18}];
export const CLUB_BERTHS={offshore:{...clubWorld(-17.5,24),heading:BOAT_CLUB.heading},hydroplane:{...clubWorld(15,24),heading:BOAT_CLUB.heading}};
// Inside the east pier, between the hydroplane and the floating sub dock.
// Angle the bow into the open fairway to clear the two moored submarines.
export const JET_SKI_BERTH={...clubWorld(19.8,29),heading:BOAT_CLUB.heading-.53};
export const RIDE_BERTHS={...CLUB_BERTHS,jetski:JET_SKI_BERTH};
export function clubPierDeck(x:number,z:number,margin=0){const p=clubLocal(x,z);return CLUB_PIERS.some(d=>Math.abs(p.u-d.u)<=d.width/2+margin&&Math.abs(p.v-d.v)<=d.length/2+margin);}
export function clubQuay(x:number,z:number,margin=0){const p=clubLocal(x,z);return p.u>=-34-margin&&p.u<=28+margin&&p.v>=-30-margin&&p.v<=14.2+margin;}
