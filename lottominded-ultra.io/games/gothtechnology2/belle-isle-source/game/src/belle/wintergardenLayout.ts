export const WINTERGARDEN_NAME='RenCen Wintergarden';
// Atwater Street, on the river side of the complex. The angle and playable
// dimensions are authored from the historic site maps and photographs.
export const WINTERGARDEN_DOOR={x:-3088,z:2067,yaw:.51};
const east=Math.cos(WINTERGARDEN_DOOR.yaw),south=Math.sin(WINTERGARDEN_DOOR.yaw);
export function wintergardenWorld(u:number,v:number){
 return {x:WINTERGARDEN_DOOR.x+east*u+south*v,z:WINTERGARDEN_DOOR.z-south*u+east*v};
}
export function wintergardenLocal(x:number,z:number){
 const dx=x-WINTERGARDEN_DOOR.x,dz=z-WINTERGARDEN_DOOR.z;
 return {u:east*dx-south*dz,v:south*dx+east*dz};
}
export const wintergardenArrival=wintergardenWorld(0,7);
export function nearWintergardenDoor(x:number,z:number){
 if(Math.abs(x-WINTERGARDEN_DOOR.x)>13||Math.abs(z-WINTERGARDEN_DOOR.z)>13)return false;
 const {u,v}=wintergardenLocal(x,z);
 return Math.abs(u)<5&&v>=.9&&v<10;
}

export type Footprint={x:number;z:number;w:number;d:number};
export const ATRIUM={w:54,d:34,wallHeight:15,vaultRise:5};
export const EXTERIOR_HALL={x:0,z:-ATRIUM.d/2,w:ATRIUM.w,d:ATRIUM.d};
export const TOWERS=[
 {x:0,z:-59,r:19,height:217},{x:-33,z:-32,r:15,height:118},
 {x:33,z:-32,r:15,height:118},{x:-33,z:-81,r:15,height:118},
 {x:33,z:-81,r:15,height:118},{x:68,z:-38,r:13,height:87},{x:68,z:-73,r:13,height:87},
];
export function wintergardenExteriorCollision(base:number){
 const {x,z,w,d}=EXTERIOR_HALL;
 const hall=[[-1,-1],[-1,1],[1,1],[1,-1],[-1,-1]].map(([u,v])=>wintergardenWorld(x+u*w/2,z+v*d/2));
 const towers=TOWERS.map(tower=>({
  height:tower.height,
  ring:Array.from({length:19},(_,i)=>wintergardenWorld(
   tower.x+Math.sin(i*Math.PI/9)*tower.r,tower.z+Math.cos(i*Math.PI/9)*tower.r)),
 }));
 return [{height:ATRIUM.wallHeight+ATRIUM.vaultRise,ring:hall},...towers].map(({height,ring})=>({
  minX:Math.min(...ring.map(p=>p.x)),maxX:Math.max(...ring.map(p=>p.x)),
  minZ:Math.min(...ring.map(p=>p.z)),maxZ:Math.max(...ring.map(p=>p.z)),
  height,base,points:ring.map(p=>[p.x,p.z] as [number,number]),
 }));
}
export const LEVELS=[0,5.25,10.5] as const;
export const LEVEL_NAMES=['Riverwalk lobby','Mezzanine','Upper gallery'] as const;
export const ENTRY={x:0,z:15,yaw:Math.PI};
export const CABIN={x:-18,z:-10.5,w:3.4,d:3.2};
export const KIOSK={x:9,z:9,w:1.2,d:.68};
export const COLUMNS=[-16,16].flatMap(x=>[-4,5].map(z=>({x,z,radius:.62})));
export const PLANTERS=[-10,10].flatMap(x=>[-1,4].map(z=>({x,z,radius:1.45})));
export const RIVERSIDE_LOOK={x:5,y:1.55,z:140};
const halfWidth=ATRIUM.w/2,halfDepth=ATRIUM.d/2;
const sideWidth=5,bridgeDepth=4;
export const UPPER_DECKS:Footprint[]=[
 {x:-halfWidth+sideWidth/2,z:0,w:sideWidth,d:ATRIUM.d},
 {x:halfWidth-sideWidth/2,z:0,w:sideWidth,d:ATRIUM.d},
 {x:0,z:-halfDepth+bridgeDepth/2,w:ATRIUM.w-2*sideWidth,d:bridgeDepth},
 {x:0,z:halfDepth-bridgeDepth/2,w:ATRIUM.w-2*sideWidth,d:bridgeDepth},
 {x:-20,z:CABIN.z,w:4,d:7},
 {x:CABIN.x,z:CABIN.z,w:CABIN.w,d:CABIN.d},
];
const bodyRadius=.28;
export function inFootprint(x:number,z:number,rect:Footprint,margin=0){
 return Math.abs(x-rect.x)<=rect.w/2+margin&&Math.abs(z-rect.z)<=rect.d/2+margin;
}
/** The atrium void and the elevator shaft have no walking support. */
export function canWalk(x:number,z:number,level:number,cabinHere:boolean){
 if(!inFootprint(x,z,{x:0,z:0,w:ATRIUM.w,d:ATRIUM.d},-bodyRadius))return false;
 if(inFootprint(x,z,CABIN,bodyRadius)){
  if(!cabinHere)return false;
  const nearDoor=x<CABIN.x-CABIN.w/2+bodyRadius;
  if(Math.abs(z-CABIN.z)>CABIN.d/2-bodyRadius||(!nearDoor&&x>CABIN.x+CABIN.w/2-bodyRadius))return false;
 }
 if(level>0&&!UPPER_DECKS.some(deck=>inFootprint(x,z,deck)))return false;
 if(COLUMNS.some(c=>Math.hypot(x-c.x,z-c.z)<c.radius+bodyRadius))return false;
 return level>0||(!inFootprint(x,z,KIOSK,bodyRadius)&&!PLANTERS.some(p=>Math.hypot(x-p.x,z-p.z)<p.radius+bodyRadius));
}
export function moveWintergarden(from:{x:number;z:number},dx:number,dz:number,level:number,cabinHere:boolean){
 let {x,z}=from;
 const steps=Math.max(1,Math.ceil(Math.hypot(dx,dz)/.18));
 for(let i=0;i<steps;i++){
  const nextX=x+dx/steps,nextZ=z+dz/steps;
  if(canWalk(nextX,z,level,cabinHere))x=nextX;
  if(canWalk(x,nextZ,level,cabinHere))z=nextZ;
 }
 return {x,z};
}
export function atCabin(x:number,z:number){
 return Math.abs(z-CABIN.z)<2&&x>CABIN.x-4.2&&x<CABIN.x+1.55;
}
export function arrowInput(held:ReadonlySet<string>){
 return {
  forward:Number(held.has('KeyW')||held.has('ArrowUp'))-Number(held.has('KeyS')||held.has('ArrowDown')),
  strafe:Number(held.has('KeyD'))-Number(held.has('KeyA')),
  turn:Number(held.has('ArrowLeft'))-Number(held.has('ArrowRight')),
 };
}
