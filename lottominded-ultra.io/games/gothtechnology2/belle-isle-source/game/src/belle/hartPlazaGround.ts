// Pure local profile shared by the mapped surface and its render geometry.
// Positive local x runs along Jefferson. Positive z runs toward the river.
export const hart={
 east:-3489.81,south:2074.26,bearing:.53,ground:2,deck:6.3,
 ramp:{left:-51.5,right:-41.5,low:-30,high:21.6},
 north:{left:-24,right:8,low:11,high:33,steps:22},
 southStairs:{left:-101,right:-85,low:135,high:125,steps:16},
 bowl:{x:-94.5,z:48,sections:20,radius:29.4,lip:30.2,inner:13.5,rows:6,base:2.35},
 stage:{x:-4,z:121,r:14,base:2.48,first:117,tread:2.25,steps:8},
 pyramid:{x:-4,z:147,w:14,d:12,dw:1.55,dd:1.48,rise:.83,rows:6}
} as const;
const {east,south,bearing,ground,deck,ramp,north,southStairs,bowl,stage,pyramid}=hart;
const c=Math.cos(bearing),s=Math.sin(bearing);
const sector=2*Math.PI/bowl.sections,half=Math.cos(sector/2);
export type PlazaPoint=[number,number];
export const plazaBoundary:PlazaPoint[]=[
 // Follow Jefferson walk 27. Keep its curb and the Pylon forecourt at
 // street grade and set the north stairs behind the mapped sidewalk.
 [-164,-30],[ramp.left,ramp.low],[ramp.right,ramp.low],[-40.25,-30],
 [-40.25,-5.7],[-35,0],[-28,4.75],[-24,6.9],
 [north.left,north.low],[north.right,north.low],[22.75,11],[22.75,-7],
 [42,-7],[42,33],[3.5,50],[14,98],[14,171],[-25,171],
 [-34,140],[southStairs.right,southStairs.high],[southStairs.left,southStairs.high],
 [-115,121],[-155,121],[-155,74],[-136,71],[-134,42],[-164,36]
];
function inside(x:number,z:number){
 let hit=false;
 for(let i=0,j=plazaBoundary.length-1;i<plazaBoundary.length;j=i++){
  const a=plazaBoundary[i],b=plazaBoundary[j];
  if((a[1]>z)!==(b[1]>z)&&x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0])hit=!hit;
 }
 return hit;
}
function stairs(z:number,path:typeof north|typeof southStairs){
 const t=(z-path.low)/(path.high-path.low);
 return ground+(deck-ground)*Math.min(path.steps,1+Math.floor(t*path.steps))/path.steps;
}
function bowlFloor(dx:number,dz:number){
 // The rim and risers are polygons. Measure along the normal of the
 // actual facet instead of treating chord midpoints as a circular edge.
 let a=Math.atan2(-dz,dx);
 if(a<0)a+=2*Math.PI;
 const segment=Math.floor(a/sector),angle=(segment+.5)*sector;
 const r=(dx*Math.cos(angle)-dz*Math.sin(angle))/half;
 if(r>=bowl.lip)return deck;
 if(r>=bowl.radius)return deck+.26;
 if(r<=13.1)return bowl.base+.18;
 if(r<bowl.inner||(segment>=3&&segment<10))return bowl.base;
 const tier=1+Math.floor((r-bowl.inner)*bowl.rows/(bowl.radius-bowl.inner));
 return bowl.base+(deck-bowl.base)*tier/bowl.rows;
}

/** Off-site callers retain the existing road, park or river height. */
export function hartPlazaHeight(worldX:number,worldZ:number):number|undefined{
 if(worldX< -3647||worldX> -3391||worldZ<2027||worldZ>2258)return undefined;
 const dx=worldX-east,dz=worldZ-south;
 const x=c*dx-s*dz,z=s*dx+c*dz;
 if(x>=southStairs.left&&x<=southStairs.right&&z>=southStairs.high&&z<=southStairs.low)
  return stairs(z,southStairs);
 if(x>=ramp.left&&x<=ramp.right&&z>=ramp.low-1e-8&&z<=ramp.high)
  return ground+(deck-ground)*Math.max(0,z-ramp.low)/(ramp.high-ramp.low);
 if(!inside(x,z))return undefined;
 if(x>=north.left&&x<=north.right&&z>=north.low&&z<=north.high)return stairs(z,north);
 const bx=x-bowl.x,bz=z-bowl.z;
 if(bx*bx+bz*bz<=bowl.lip*bowl.lip)return bowlFloor(bx,bz);
 if(Math.abs(x-stage.x)<=stage.r&&Math.abs(z-stage.z)<stage.r){
  if(z<stage.first)
   return stage.base+(Math.abs(x-stage.x)<=11&&Math.abs(z-112)<=3.8 ? .42 : 0);
  const tier=1+Math.floor((z-stage.first)/stage.tread);
  return stage.base+(deck-stage.base)*tier/stage.steps;
 }
 const u=Math.abs(x-pyramid.x),v=Math.abs(z-pyramid.z);
 if(u<=pyramid.w&&v<=pyramid.d){
  if(u<=4.6&&v<=2.5)return deck+pyramid.rows*pyramid.rise+2.1;
  for(let i=pyramid.rows-1;i>=0;i--)
   if(u<=pyramid.w-i*pyramid.dw&&v<=pyramid.d-i*pyramid.dd)return deck+(i+1)*pyramid.rise;
 }
 return deck;
}
