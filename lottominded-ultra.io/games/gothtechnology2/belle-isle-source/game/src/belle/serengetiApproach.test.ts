import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {RideCore} from '../../runtime/ride-core/src/ridecore.ts';
import {ParkTerrain,type ParkMap} from './terrain.ts';
import {riderQueries} from './riderQueries.ts';
import {SwimMotion} from './swimMotion.ts';
import {alignScottMap} from './fountainLayout.ts';
import {prepareWaterfrontMap} from './waterfrontPlan.ts';
import {prepareCoastGuardMap} from './coastGuard.ts';
import {planJeffersonBuildings,registerJeffersonBuildingSolids} from './jeffersonBuildings.ts';
import {districtCollisions} from './jeffersonBlocks.ts';
import {createJeffersonSidewalkSurface,type JeffersonSidewalkData} from './jeffersonSidewalks.ts';
import {planStreetLights} from './streetLightPlan.ts';
import {SERENGETI_VISIT,streetFurniture} from './serengetiBlock.ts';
import {nearSerengeti,SERENGETI_DOOR} from './serengetiExterior.ts';
import {entranceMotion} from './serengetiVenue.ts';

test('Meldrum walking route still enters after riding, using tablet collision queries and SwimMotion',()=>{
 const map:ParkMap=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8'));
 alignScottMap(map);prepareCoastGuardMap(map);prepareWaterfrontMap(map);
 const terrain=new ParkTerrain(map,true);
 const data:JeffersonSidewalkData=JSON.parse(readFileSync(new URL('./jeffersonSidewalks.json',import.meta.url),'utf8'));
 const sidewalks=createJeffersonSidewalkSurface(data,(x,z)=>terrain.height(x,z));
 terrain.registerPedestrianSupport(sidewalks);
 registerJeffersonBuildingSolids(terrain,planJeffersonBuildings(map,(x,z)=>terrain.height(x,z)));
 for(const l of planStreetLights(map))terrain.flightSolids.add({x:l.x,z:l.z,bottom:l.y,top:l.y+l.height,radius:.15,kind:'lamp'});
 terrain.boxes.push(...streetFurniture(terrain.height(SERENGETI_DOOR.x,SERENGETI_DOOR.z)));
 districtCollisions(terrain);
 const {x,z,yaw}=SERENGETI_VISIT;
 assert.ok(terrain.land(x,z)&&!terrain.obstructed(x,z,1.2));
 const probes=riderQueries(terrain),swimmer=new SwimMotion(terrain);
 const core=new RideCore(probes.sampler,{spawn:{position:{x:map.spawn.x,y:2,z:map.spawn.z},headingY:map.spawn.heading}});
 const move=(dt:number,throttle:number)=>probes.advance(()=>swimmer.advance(core,dt,{throttle},true));
 // The physical report has aggregates only. This reproduces the same order
 // with a synthetic cadence, not the exact missing frame-by-frame trace.
 for(let i=0;i<1513;i++)move(.05,1);
 core.clearPendingActions();
 core.reset({position:{x,y:terrain.height(x,z),z},headingY:yaw});
 core.advance(1/60,{dismount:true,instantDismount:true});
 const motion=entranceMotion(),p=core.current;
 const dx=p.x-SERENGETI_DOOR.x,dz=p.z-SERENGETI_DOOR.z;
 assert.ok(Math.abs(dx*Math.cos(yaw)-dz*Math.sin(yaw)-1.1)<.001);
 assert.equal(p.footMode,2);assert.equal(p.footBlend,1);
 const sample=(dt:number)=>motion.step(p,nearSerengeti(p.x,p.z),dt);
 for(let i=0;i<10;i++){move(.045,0);assert.equal(sample(.045).entry,undefined);}
 let prepared=false,entered=false;
 for(let i=0;i<445;i++){
  const dt=Math.min(.05,i===9?.077:(20-.077)/444);
  move(dt,1);
  const result=sample(dt);
  prepared||=result.prepare;
  if(!result.entry)continue;
  assert.equal(result.entry,'left');assert.ok(prepared&&result.opening>.98);
  assert.ok(p.footBlend>.95&&nearSerengeti(p.x,p.z)&&p.speed>0);
  entered=true;break;
 }
 assert.ok(entered);
 sidewalks.dispose();
});
