import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {RideCore} from '../../runtime/ride-core/src/ridecore.ts';
import {ParkTerrain} from './terrain.ts';
import {beachStart,SwimMotion,treadDepth} from './swimMotion.ts';
import {swimDepth} from './swimDepth.ts';

const t=new ParkTerrain(JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8')));
const {x,z,dx,dz}=beachStart(t)!;
const spawn={position:{x,y:t.height(x,z),z},headingY:Math.atan2(dx,dz)};
test('mapped beach permits wading, buoyant treading, surface dive and return',()=>{
 const core=new RideCore(t,{spawn}),s=new SwimMotion(t),p=core.current;
 core.advance(1/60,{dismount:true,instantDismount:true});
 const run=(seconds:number,throttle=0,hop=false)=>{
  for(let i=0;i<seconds*30;i++){
   s.advance(core,1/30,{throttle,hop:hop&&i===0},true);
   if(!t.land(p.x,p.z))assert(p.y>=-swimDepth(t,p.x,p.z)-.02);
  }
 };
 run(2,1);assert(p.y<0&&p.y>-1);
 run(9,1);run(2);assert(Math.abs(p.y+treadDepth)<.05);
 run(3,0,true);assert(p.y<-2.5);assert(s.diving);
 run(3,0,true);assert(Math.abs(p.y+treadDepth)<.05);
 run(15,-1);assert(t.land(p.x,p.z));assert.equal(p.footMode,2);
 assert.equal(core.controller.terrain,t);assert.equal(p.parkX,x);
});
test('wheel stays on the baseline collision path even while swimmer enabled',()=>{
 const core=new RideCore(t,{spawn}),s=new SwimMotion(t),baseline=new RideCore(t,{spawn});
 for(let i=0;i<180;i++){
  s.advance(core,1/60,{throttle:1},true);
  baseline.advance(1/60,{throttle:1});assert.deepEqual(core.current,baseline.current);
 }
});

test('a low bank can be climbed; solid obstacles remain solid at the waterline',()=>{
 const bank=Object.create(t) as ParkTerrain;
 bank.land=(_x,z)=>z<=0;
 bank.height=()=>2;
 bank.raycastCamera=()=>null;
 const core=new RideCore(bank,{spawn:{position:{x:50,y:2,z:-2},headingY:0}});
 const s=new SwimMotion(bank);
 core.advance(1/60,{dismount:true,instantDismount:true});
 const move=(throttle:number,seconds:number)=>{
  for(let i=0;i<seconds*30;i++)s.advance(core,1/30,{throttle},true);
 };
 move(1,3);assert(core.current.z>0);assert(core.current.y< -1.2);
 bank.raycastCamera=()=>0;
 const blocked=core.current.z;move(-1,1);assert.equal(core.current.z,blocked);
 bank.raycastCamera=()=>null;
 move(-1,7);assert(core.current.z<0);assert.equal(core.current.y,2);
});

test('Lagoon wading stays above the sediment and cannot dive',()=>{
 const bank=Object.create(t) as ParkTerrain;
 bank.land=(_x,z)=>z<=0;bank.height=()=>2;bank.raycastCamera=()=>null;
 const core=new RideCore(bank,{spawn:{position:{x:50,y:2,z:-2},headingY:0}});
 const swim=new SwimMotion(bank);swim.datum=()=>1.05;
 core.advance(1/60,{dismount:true,instantDismount:true});
 for(let i=0;i<240;i++)swim.advance(core,1/60,{throttle:1,hop:i===230},true);
 assert(core.current.z>0);assert(Math.abs(core.current.y-.22)<.001);assert(!swim.diving);
});

test('held depth commands accumulate at 120 Hz and surface without toggling',()=>{
 const bank=Object.create(t) as ParkTerrain;
 bank.land=(_x,z)=>z<=0;bank.height=()=>2;bank.raycastCamera=()=>null;
 const core=new RideCore(bank,{spawn:{position:{x:50,y:2,z:-2},headingY:0}});
 const swim=new SwimMotion(bank);
 core.advance(1/60,{dismount:true,instantDismount:true});
 const move=(seconds:number,throttle=0,swimVertical=0)=>{for(let i=0;i<seconds*120;i++)swim.advance(core,1/120,{throttle,swimVertical},true);};
 move(3,1);move(2);const surface=core.current.y;
 move(2,0,1);assert(swim.diving);assert(core.current.y<surface-.5);
 move(4,0,-1);assert(!swim.diving);assert(Math.abs(core.current.y+treadDepth)<.08);
});
