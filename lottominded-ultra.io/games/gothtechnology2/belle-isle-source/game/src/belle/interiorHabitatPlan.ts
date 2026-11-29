import {inside,ParkTerrain,type ParkMap,type Point} from './terrain.ts';
import {roadIndex} from './streetPlan.ts';
import type {Plant} from './naturePlan.ts';

export type IslandHabitat={birds:[number,number,number][],stones:[number,number,number,number][]};
const cellSize=140;
const cell=(x:number,z:number)=>Math.floor(x/cellSize)+','+Math.floor(z/cellSize);
const round=(n:number)=>Math.round(n*100)/100;

/** Bake from the same trees and vegetation that players see on the island. */
export function planIslandHabitat(map:ParkMap,trees:readonly Plant[],ground:readonly Plant[]):IslandHabitat{
 const terrain=new ParkTerrain(map),road=roadIndex(map.roads);
 const restricted=map.areas.filter(a=>['beach','pitch','track','pedestrian','playground','golf_course','garden','swimming_pool','marina','fitness_station','outdoor_seating'].includes(a.kind)||/cricket|ballfield|tennis/i.test(a.name));
 const clear=(x:number,z:number,pad:number)=>inside(x,z,map.island)&&terrain.land(x,z)&&!terrain.bridge(x,z).active&&!terrain.obstructed(x,z,pad)
  &&!road(x,z,'',pad)&&!restricted.some(a=>inside(x,z,a.points)&&!a.holes?.some(h=>inside(x,z,h)));
 let seed=41639;
 const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
 const plan:IslandHabitat={birds:[],stones:[]},birdCells=new Set<string>(),rockCells=new Set<string>();
 for(const tree of trees){
  const key=cell(tree.x,tree.z);
  if(birdCells.has(key))continue;
  const angle=random()*Math.PI*2,x=round(tree.x+Math.cos(angle)*4),z=round(tree.z+Math.sin(angle)*4);
  if(!clear(x,z,4.6))continue;
  birdCells.add(key);
  const species=random()<.53?0:1;
  plan.birds.push([x,z,species]);
  const bx=round(x+Math.cos(angle+1)*3),bz=round(z+Math.sin(angle+1)*3);
  if(clear(bx,bz,4.6))plan.birds.push([bx,bz,species]);
 }
 for(const plant of ground){
  const key=cell(plant.x,plant.z);
  if(rockCells.has(key)||!clear(plant.x,plant.z,4.8))continue;
  rockCells.add(key);
  const count=3+Math.floor(random()*5);
  for(let i=0;i<count;i++){
   const a=random()*Math.PI*2,d=i===0?0:1.5+random()*6.3;
   const x=round(plant.x+d*Math.cos(a)),z=round(plant.z+d*Math.sin(a));
   const radius=round(i===0?.56+random()*.39:i%2?.27+random()*.25:.13+random()*.14);
   if(!clear(x,z,3+radius)||plan.stones.some(r=>Math.abs(r[0]-x)<2&&Math.hypot(r[0]-x,r[1]-z)<radius+r[2]))continue;
   plan.stones.push([x,z,radius,round(a)]);
  }
 }
 return plan;
}
