import type {ParkTerrain} from './terrain.ts';
import {dogWaterPathClear,type DogWaterEnvironment,type DogWaterPoint} from './dogSwimming.ts';
import type {DogChaseGrid} from './dogChasePlan.ts';
import {getRockContactSurface} from './rockContacts.ts';
import {bridgeSolid} from './flightCollision.ts';
import {BANK_RUN,WING_END,WING_INNER} from './macArthurGrade.ts';

/** Static collision samples are cached by world cell. Preparing a changed
 * window is amortized: at most 64 new cells per 15 Hz behavior tick. */
export class DogChaseNavigation {
 private terrain:ParkTerrain;private env:DogWaterEnvironment;private cache=new Map<string,number>();private pending:DogChaseGrid|null=null;private ready:DogChaseGrid|null=null;
 private cursor=0;private revision=0;private center={x:Infinity,z:Infinity};private boxCount=-1;
 private local:ReturnType<ParkTerrain['footprintClearance']>|null=null;
 private rockProfile='';private referenceY=0;
 private nearBridge=false;
 sampledCells=0;lastSamples=0;
 constructor(terrain:ParkTerrain,environment:DogWaterEnvironment){this.terrain=terrain;this.env=environment;}
 get grid(){return this.ready;}
 get preparing(){return this.pending!==null;}
 update(point:DogWaterPoint){
  const profile=getRockContactSurface(this.terrain)?.snapshot().profile??'',changed=this.boxCount!==this.terrain.boxes.length||profile!==this.rockProfile;this.rockProfile=profile;
  if(changed){this.boxCount=this.terrain.boxes.length;this.cache.clear();}
  let levelChanged=this.nearBridge&&point.y!==undefined&&(point.y<4)!==(this.referenceY<4);
  if(levelChanged){
   // The rounded banks cross y=4 continuously. Keep the current plan on
   // that single surface, but recheck the deck level when we leave it.
   const {t,side}=this.terrain.bridge(point.x,point.z);
   const run=Math.min(t,1-t)*this.terrain.map.bridge.length;
   if(run>=0&&run<BANK_RUN&&Math.abs(side)>=WING_INNER&&Math.abs(side)<WING_END)levelChanged=false;
  }
  if(changed||levelChanged||Math.hypot(point.x-this.center.x,point.z-this.center.z)>8){
   this.center={x:Math.round(point.x/8)*8,z:Math.round(point.z/8)*8};this.cursor=0;this.ready=null;
   this.referenceY=point.y??this.terrain.height(point.x,point.z);
   // Cull once per window. The 38 m neighbourhood includes all corner
   // cells and their inflated footprints, including both bank edges.
   const bridge=this.terrain.map?.bridge;
   if(bridge){
    const {t,side}=this.terrain.bridge(this.center.x,this.center.z);
    this.nearBridge=Math.abs(side)<=WING_END+38&&Math.min(t,1-t)*bridge.length>=-38;
   }
   this.local=this.terrain.footprintClearance(this.center.x,this.center.z,38);
   this.pending={originX:this.center.x-24,originZ:this.center.z-24,cellSize:2,width:25,height:25,walkable:new Uint8Array(625),revision:++this.revision};
  }
  this.lastSamples=0;if(!this.pending)return;
  const lower=this.nearBridge&&this.referenceY<4;
  while(this.cursor<625&&this.lastSamples<64){
   const index=this.cursor++,x=this.pending.originX+(index%25)*2,z=this.pending.originZ+Math.floor(index/25)*2,key=(lower?'low:':'')+x+','+z;
   let value=this.cache.get(key);
   if(value===undefined){
    // Inflation covers a cell half-diagonal plus the dog's body radius. Thin
    // fence bars/gates therefore block adjacent cells, not just exact centers.
    let floor=this.terrain.height(x,z,lower?this.referenceY:undefined);value=this.local!(x,z,floor,1.72)?1:0;
    if(!value){const sample=this.env.sample(x,z,this.referenceY);if(sample?.tag==='Water-Surface'){
     floor=sample.surface;
     value=1;for(const [dx,dz]of [[-1.72,0],[1.72,0],[0,-1.72],[0,1.72]])if(!this.env.sample(x+dx,z+dz)){value=0;break;}
    }else if(sample?.tag==='Rock-Surface'){
     floor=sample.floor;
     // The worker may start from an already supported rock top. Its exact
     // body footprint must be clear; per-frame geometry sweeps still own
     // every inter-cell edge and every climb/landing.
     value=1;for(const [dx,dz]of [[-.28,0],[.28,0],[0,-.28],[0,.28]])if(!dogWaterPathClear(this.env,{x,y:sample.floor,z},{x:x+dx,z:z+dz},true)){value=0;break;}
    }}
    // Match the two body heights in dogGroundContacts.clearWithContacts.
    // The static 2D clearance query alone cannot distinguish deck and pier.
    if(value&&this.nearBridge&&(bridgeSolid(this.terrain.map,{x,y:floor+.34,z},1.72)||
       bridgeSolid(this.terrain.map,{x,y:floor+.68,z},1.72)))value=0;
    this.cache.set(key,value);this.lastSamples++;this.sampledCells++;
   }
   this.pending.walkable[index]=value;
  }
  if(this.cursor===625){this.ready=this.pending;this.pending=null;}
  while(this.cache.size>4096)this.cache.delete(this.cache.keys().next().value!);
 }
}
