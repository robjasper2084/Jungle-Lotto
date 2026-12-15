import {swimDepth} from './swimDepth.ts';
import type {ParkTerrain} from './terrain.ts';
import type {TerrainSampler,GroundSample} from '../simulation/world.ts';

type Ground=Pick<ParkTerrain,'rockTop'|'sampleGround'|'beaches'|'raycast'|'raycastCompanion'>;
export const drying=(previous:number,depth:number,seconds:number)=>Math.max(0,Math.min(1,depth/.46),previous-seconds/30);
/** A private sampler leaves riders' water barrier and physical rocks intact. */
export class CompanionSurface implements TerrainSampler{
 private ground={height:0,normal:{x:0,y:1,z:0},surface:'pavement' as const,offCourse:false};
 referenceY?:number;
 depth=0;rock=false;
 terrain:Ground;waterHeight:(x:number,z:number)=>number;
 constructor(terrain:Ground,waterHeight:(x:number,z:number)=>number){this.terrain=terrain;this.waterHeight=waterHeight;}
 raycast(...args:Parameters<Ground['raycast']>){return this.terrain.raycast(...args);}
 raycastObstacle(...args:Parameters<Ground['raycastCompanion']>){return this.terrain.raycastCompanion(...args);}
 private support(x:number,z:number){
  const terrain=this.terrain,g=terrain.sampleGround(x,z,this.ground,this.referenceY);
  const rock=terrain.rockTop(x,z);
  const water=g.offCourse?this.waterHeight(x,z):-Infinity;
  const bed=g.offCourse?water-swimDepth(terrain,x,z):g.height;
  const floor=Math.max(bed,rock);
  this.depth=Math.max(0,water-floor);this.rock=rock>bed&&this.depth<.49;
  return Math.max(floor,water-.49);
 }
 /** Search only on a player command. Reject walls, abrupt drops and routes
  * through deep water to reach an isolated rock. Movement still uses normal sweeps. */
 excursion(dog:{x:number;z:number;heading:number},kind:'swim'|'rocks'|'shore'){
  const start=this.support(dog.x,dog.z);
  let best:{x:number;z:number}|undefined,score=-Infinity;
  for(let i=0;i<16;i++){
   const angle=dog.heading+i*Math.PI/8,dx=Math.sin(angle),dz=Math.cos(angle);
   let y=start,rocks=0;
   for(let j=1;j<=20;j++){
    const distance=j*.75,x=dog.x+distance*dx,z=dog.z+distance*dz;
    const height=this.support(x,z);
    if(!Number.isFinite(height)||Math.abs(height-y)>1.25)break;
    if(this.terrain.raycastCompanion({x:x-dx*.75,y:y+.48,z:z-dz*.75},{x:dx,y:0,z:dz},.97,.24)!=null)break;
    y=height;
    if(kind==='rocks'&&this.depth>=.46)break;
    if(this.rock)rocks++;
    const hit=kind==='rocks'?this.rock&&distance>=2.25:
     kind==='swim'?this.depth>=.8&&distance>=3:this.depth===0&&!this.rock&&this.terrain.sampleGround(x,z,this.ground,this.referenceY).offCourse===false;
    if(!hit)continue;
    // Leave room for the stopping tolerance and front paws on dry land.
    if(kind==='shore'&&this.terrain.sampleGround(x-dx*.55,z-dz*.55,this.ground,this.referenceY).offCourse)continue;
    const rank=(kind==='rocks'?rocks*2:0)-distance*.3+Math.cos(angle-dog.heading)*.15;
    if(rank>score){best={x,z};score=rank;}
    if(kind!=='rocks')break;
   }
  }
  this.support(dog.x,dog.z);
  return best;
 }
 floor=(x:number,z:number)=>this.support(x,z);
 sampleGround(x:number,z:number,out:GroundSample){
  out.height=this.support(x,z);
  out.offCourse=Math.abs(x)>7397||Math.abs(z)>7397;out.surface='pavement';
  if(this.rock){
   // Bounded torso lean provides traction. Independent paw IK handles the
   // local slope and fractures that a single support plane cannot represent.
   const h=(u:number,v:number)=>Math.max(out.height-.22,Math.min(out.height+.22,this.terrain.rockTop(u,v)));
   const nx=h(x-.3,z)-h(x+.3,z),nz=h(x,z-.3)-h(x,z+.3),n=Math.hypot(nx,1,nz);
   out.normal.x=nx/n;out.normal.y=1/n;out.normal.z=nz/n;
  }else if(this.depth>0){out.normal.x=out.normal.z=0;out.normal.y=1;}
  else Object.assign(out.normal,this.ground.normal);
  return out;
 }
}
