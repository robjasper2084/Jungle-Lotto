import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {bridgeSolid,bridgeRay,FlightSolids} from './flightCollision.ts';import {ParkTerrain,type ParkMap} from './terrain.ts';import {HoverController} from './hoverController.ts';import {BoatController} from './boatController.ts';import {seasonLook,treeBlend} from './seasonModel.ts';
import {greenhouseLocal,greenhouseWorld} from './conservatory.ts';
import {CONSERVATORY_GAZEBO,CONSERVATORY_SEATS,CONSERVATORY_SIGN} from './conservatoryGardenPlan.ts';
import {POND_GATE} from './pondGatePlan.ts';
import {CorleoController} from './vehicles/corleoController.ts';
const map=JSON.parse(fs.readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8')) as ParkMap;
const b=map.bridge,dx=(b.b[0]-b.a[0])/b.length,dz=(b.b[1]-b.a[1])/b.length;
function at(t:number,side:number,y:number){return{x:b.a[0]+(b.b[0]-b.a[0])*t+dz*side,z:b.a[1]+(b.b[1]-b.a[1])*t-dx*side,y};}
test('bridge arch crown is open to boats and low flight; piers and deck stay solid',()=>{assert.equal(bridgeRay(map,at(.5,-30,2.2),{x:dz,y:0,z:-dx},60,.9),null);assert.equal(bridgeSolid(map,at(.5,0,9.9)),true);assert.equal(bridgeSolid(map,at(9/19,0,2)),true);assert.equal(bridgeSolid(map,at(.5,-2.35,8.8)),true);});
test('ascending under the deck hits the underside',()=>{const hit=bridgeRay(map,at(.5,0,5),{x:0,y:1,z:0},8,.85);assert(hit!==null&&hit<5);});
test('tree and lamp broadphase detects swept hits without blocking overflight',()=>{const solids=new FlightSolids();solids.add({x:10,z:0,bottom:2,top:8,radius:.3,kind:'tree'});assert(Math.abs(solids.ray({x:0,y:3,z:0},{x:1,y:0,z:0},20,1)!-8.7)<.01);assert.equal(solids.ray({x:0,y:10,z:0},{x:1,y:0,z:0},20,1),null);assert.equal(solids.ray({x:10,y:10,z:0},{x:0,y:-1,z:0},5,1),2);});
test('hover crosses the bridge underneath without snapping up to the deck',()=>{const terrain=new ParkTerrain(map),p=at(.5,-24,0),c=new HoverController(terrain,{...p,heading:Math.atan2(dz,-dx)});c.launch();for(let n=0;n<360;n++)c.advance(1/60,{throttle:.7,steer:0,lift:0,boost:false,brake:false});assert(c.pose.y<3);assert(terrain.bridge(c.pose.x,c.pose.z).side>13);});
test('river launch crosses the open arch and respects piers',()=>{const terrain=new ParkTerrain(map),c=new BoatController(terrain),p=at(.5,-24,0);c.reset(p.x,p.z,Math.atan2(dz,-dx));for(let n=0;n<600;n++)c.advance(1/60,1,0,false);assert(terrain.bridge(c.pose.x,c.pose.z).side>13);const pier=at(9/19,-24,0);c.reset(pier.x,pier.z,Math.atan2(dz,-dx));for(let n=0;n<600;n++)c.advance(1/60,1,0,false);assert(terrain.bridge(c.pose.x,c.pose.z).side< -12);assert.equal(c.pose.speed,0);});
test('seasonal density removes hardwood leaves in winter and retains evergreen canopy',()=>{assert.equal(seasonLook(1).density,0);assert.equal(seasonLook(7).density,1);assert(seasonLook(10).autumn>.5);assert.equal(seasonLook(1,true).density,1);assert.equal(treeBlend(100,140),1);assert.equal(treeBlend(140,140),0);assert(treeBlend(126,140)>.4&&treeBlend(126,140)<.6);});

const conservatory=map.conservatory!;
const gardenPoint=(u:number,v:number,y:number)=>({...greenhouseWorld(conservatory,u,v),y});
const towardGlass={x:Math.cos(conservatory.yaw),y:0,z:-Math.sin(conservatory.yaw)};
const up={x:0,y:1,z:0},down={x:0,y:-1,z:0};
const glassApproach=greenhouseWorld(conservatory,-24,3);
const flightHeading=Math.atan2(towardGlass.x,towardGlass.z);
const glassWall=conservatory.walls[0];
const wallFootprint=greenhouseWorld(conservatory,(glassWall.a[0]+glassWall.b[0])/2,(glassWall.a[1]+glassWall.b[1])/2);
const idle={throttle:0,steer:0,lift:0,brake:false,boost:false};

test('aircraft cross the conservatory glazing at low and high elevations',()=>{
  const terrain=new ParkTerrain(map);
  const elevations=[3,30,80,399];
  for(const y of elevations)assert(terrain.raycastFlight({...glassApproach,y},towardGlass,15,.35)!==null);
  assert.deepEqual(elevations.map(y=>terrain.raycastFlight({...glassApproach,y},towardGlass,15,.35,'aircraft')),[null,null,null,null]);
});

test('aircraft can climb and descend over conservatory walls, beds and furniture',()=>{
  const terrain=new ParkTerrain(map),bed=conservatory.beds[0],seat=CONSERVATORY_SEATS[0];
  const points=[wallFootprint,greenhouseWorld(conservatory,bed.u,bed.v),greenhouseWorld(conservatory,seat.u,seat.v)];
  for(const point of points)assert(terrain.obstructed(point.x,point.z,.2));
  for(const direction of [up,down]){
    const origins=points.map(point=>({...point,y:15}));
    assert.deepEqual(origins.map(origin=>terrain.raycastFlight(origin,direction,5,.2)),[0,0,0]);
    assert.deepEqual(origins.map(origin=>terrain.raycastFlight(origin,direction,5,.2,'aircraft')),[null,null,null]);
  }
});

test('legacy garden-wall footprints remain solid for ground travel only',()=>{
  const legacyWalls=conservatory.gardenWalls!;
  const terrain=new ParkTerrain({...map,conservatory:{...conservatory,id:'legacy-conservatory'},
    buildings:map.buildings.filter(building=>building.id!==conservatory.id)});
  const {a,b}=legacyWalls[1];
  const origin=gardenPoint((a[0]+b[0])/2,(a[1]+b[1])/2,3);
  assert(terrain.obstructed(origin.x,origin.z,.1));
  assert.equal(terrain.raycastFlight(origin,up,5,.1),0);
  assert.equal(terrain.raycastFlight(origin,up,5,.1,'aircraft'),null);
});

test('ground, camera, companion and rock-support queries still hit glass after an aircraft query',()=>{
  const terrain=new ParkTerrain(map);
  const origin={...glassApproach,y:3};
  const solidHit=terrain.raycastFlight(origin,towardGlass,15,.35);
  assert(solidHit!==null&&solidHit>6&&solidHit<7);

  terrain.raycastFlight(origin,towardGlass,15,.35,'aircraft');

  assert.equal(terrain.raycastFlight(origin,towardGlass,15,.35,'solid'),solidHit);
  assert.equal(terrain.raycastFlight(origin,towardGlass,15,.35),solidHit);
  assert.equal(terrain.raycastObstacle(origin,towardGlass,15,.35),solidHit);
  assert.equal(terrain.raycastCamera(origin,towardGlass,15,.35),solidHit);
  assert.equal(terrain.raycastCompanion(origin,towardGlass,15,.35),solidHit);
  assert.equal(terrain.raycastWithRockSupport(origin,towardGlass,15,.35,[]),solidHit);
});

test('aircraft still hit the garden gazebo roof, entrance sign and closed pond gate',()=>{
  const terrain=new ParkTerrain(map),gazebo=CONSERVATORY_GAZEBO,sign=CONSERVATORY_SIGN,gate=POND_GATE;
  const roof=gardenPoint(gazebo.u,gazebo.v,gazebo.base+gazebo.ridge+1.5);
  const signApproach=gardenPoint(sign.u-2,sign.v,3.1);
  const gateApproach=gardenPoint(23,(gate.hinge+gate.latch)/2,gate.base+.85);
  const towardGate={x:-towardGlass.x,y:0,z:-towardGlass.z};
  assert(terrain.raycastFlight(roof,down,3,.2,'aircraft')!==null);
  assert(terrain.raycastFlight(signApproach,towardGlass,2,.27,'aircraft')!==null);
  assert(terrain.raycastFlight(gateApproach,towardGate,2.3,.25,'aircraft')!==null);
  assert.equal(terrain.raycastFlight({...gateApproach,y:8},towardGate,2.3,.25,'aircraft'),null);
});

test('aircraft collision still detects the bridge deck, trees and other buildings',()=>{
  const terrain=new ParkTerrain(map);
  const bridgeHit=terrain.raycastFlight(at(.5,0,5),up,8,.85,'aircraft');
  assert(bridgeHit!==null&&bridgeHit>4&&bridgeHit<5);

  const fixture={x:6000,y:3,z:6000};
  const east={x:1,y:0,z:0};
  terrain.flightSolids.add({x:fixture.x+10,z:fixture.z,bottom:2,top:8,radius:.5,kind:'tree'});
  terrain.boxes.push({minX:fixture.x+20,maxX:fixture.x+25,minZ:fixture.z-2,maxZ:fixture.z+2,height:10});
  assert.equal(terrain.raycastFlight(fixture,east,16,.5,'aircraft'),9);
  assert.equal(terrain.raycastFlight({...fixture,y:10},east,25,.5,'aircraft'),19.5);
});

for(const [profile,mode] of [['hoverbike','classic'],['jetson','classic'],['legacy','drone']] as const){
  const name=mode==='drone'?'drone':profile;
  test(name+' flies through the mapped conservatory glazing with and without reduced motion',()=>{
    const terrain=new ParkTerrain(map),spawn={...glassApproach,y:4,heading:flightHeading};
    for(const reducedMotion of [false,true]){
      const controller=new HoverController(terrain,spawn,undefined,profile);
      controller.setMode(mode);
      assert(controller.startFlight(spawn));
      for(let frame=0;frame<180&&greenhouseLocal(conservatory,controller.pose.x,controller.pose.z).u<-15;frame++){
        controller.advance(1/60,{...idle,throttle:1,reducedMotion});
        assert(!controller.collision,'glass stopped forward flight');
        assert(!controller.hazard,'greenhouse glazing was advertised as a flight hazard');
      }
      assert(greenhouseLocal(conservatory,controller.pose.x,controller.pose.z).u>=-15);
    }
  });

  test(name+' climbs and descends from above the conservatory wall footprint',()=>{
    const terrain=new ParkTerrain(map),spawn={...wallFootprint,y:15,heading:flightHeading};
    const controller=new HoverController(terrain,spawn,undefined,profile);
    controller.setMode(mode);
    for(const lift of [1,-1]){
      assert(controller.startFlight(spawn));
      for(let frame=0;frame<60;frame++){
        controller.advance(1/60,{...idle,lift,reducedMotion:true});
        assert(!controller.collision,'glass stopped vertical flight');
      }
      assert((controller.pose.y-spawn.y)*lift>1);
    }
  });
}

test('Jetson uses aircraft clearance through descent and restores ground clearance at touchdown',()=>{
  const terrain=new ParkTerrain(map);
  const spawn={...wallFootprint,y:terrain.height(wallFootprint.x,wallFootprint.z)+3,heading:-conservatory.yaw};
  const controller=new HoverController(terrain,spawn,undefined,'jetson');
  assert(controller.startFlight(spawn));
  controller.land();
  assert.equal(controller.collisionLayer,'aircraft');

  for(let frame=0;frame<300&&!controller.landed;frame++){
    controller.advance(1/60,{...idle,reducedMotion:true});
    assert(!controller.collision,'glass stopped the landing descent');
  }
  assert(controller.landed);
  assert.equal(controller.collisionLayer,'solid');
  assert(Math.abs(controller.pose.y-(controller.floor(spawn.x,spawn.z)+.18))<.12);

  controller.launch();
  for(let frame=0;frame<60;frame++)controller.advance(1/60,{...idle,lift:1,reducedMotion:true});
  assert(controller.pose.y>spawn.y);
  assert.equal(controller.collisionLayer,'aircraft');
});

test('Jetson ground placement and exit still respect conservatory glazing while flagged airborne',()=>{
  const terrain=new ParkTerrain(map),spawn={...wallFootprint,heading:-conservatory.yaw};
  const controller=new HoverController(terrain,spawn,undefined,'jetson');
  controller.flying=true;
  assert(controller.landed);
  assert(controller.canPlaceJetson({...glassApproach,heading:spawn.heading}));
  assert(!controller.canPlaceJetson(spawn));
  assert.equal(controller.exitPoint(),null);
});

test('grounded Corleo stops before the mapped conservatory glazing',()=>{
  const terrain=new ParkTerrain(map);
  const controller=new CorleoController(terrain,{...glassApproach,heading:flightHeading});
  for(let frame=0;frame<180&&!controller.collision;frame++)controller.advance(1/60,{...idle,throttle:1});
  assert(controller.collision);
  assert(!controller.flying);
  const {u}=greenhouseLocal(conservatory,controller.pose.x,controller.pose.z);
  assert(u>-20&&u<-17);
});
