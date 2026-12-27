import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {ParkTerrain,type ParkMap} from './terrain.ts';
import {DisplayedWaterSurface} from './displayedWater.ts';
import {paddleCast,paddleLaunches,PaddleFishingSession} from './paddleFishing.ts';
import {PaddlePhysics} from './paddlePhysics.ts';
import {fishingSpots} from './fishingPlan.ts';
import {CastRange,CatchLog} from './paddleTackle.ts';

const map:ParkMap=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8'));
const terrain=new ParkTerrain(map,true),water=new DisplayedWaterSurface(map,terrain);
const launches=paddleLaunches(fishingSpots(map));

test('all eight mapped launches have a clear cast both at rest and after a ten second paddle',()=>{
 assert.deepEqual(launches.map(l=>l.name),['Blue Heron Lagoon','Lake Muskoday','Lake Okonoka','Sunset Point']);
 for(const kind of ['kayak','canoe'] as const){
  const sim=new PaddlePhysics(kind,terrain,water);
  for(const l of launches){
   water.prepare(0,l.x,l.z);
   assert(sim.reset(l.x,l.z,l.heading));
   assert(paddleCast(sim.pose,water,terrain));
   for(let i=0;i<600;i++){
    water.prepare(i/60,sim.pose.x,sim.pose.z);
    sim.advance(1/60,1,0,false,2,1);
    assert(!sim.collision);
   }
   const end=paddleCast(sim.pose,water,terrain);
   assert(end&&water.isWater(...end));
   const {x,z}=sim.pose;
   for(let i=0;i<120;i++)sim.advance(1/60,1,1,true,9,-6);
   assert.equal(sim.pose.x,x);assert.equal(sim.pose.z,z);
  }
 }
});

test('retrieve shortens before a solid obstruction or refuses if the hook would land too near the bow',()=>{
 const l=launches[0];
 const t=new ParkTerrain(map,true);
 t.registerBoulders([{x:l.x+Math.sin(l.heading)*10,z:l.z+Math.cos(l.heading)*10,bottom:0,top:6,radius:.5}]);
 const charged=paddleCast(l,water,t,undefined,6.85);
 assert(charged&&Math.abs(Math.hypot(charged[0]-l.x,charged[1]-l.z)-6.85)<1e-6);
 assert.equal(paddleCast(l,water,t,undefined,4.5),undefined);
 const short=paddleCast(l,water,t);
 assert(short&&Math.hypot(short[0]-l.x,short[1]-l.z)<9.5);
 assert.equal(paddleCast(l,water,t,()=>0),undefined);
 const inward={...launches[1],heading:launches[1].heading+Math.PI};
 const shore=paddleCast(inward,water,terrain);
 assert(shore&&water.isWater(...shore)&&Math.hypot(shore[0]-inward.x,shore[1]-inward.z)<10);
});

function strike(random:number,river=false){
 const s=new PaddleFishingSession({hour:17,waterLevel:river?0:1.05,windSpeed:4,waterKind:river?'river':'lake'});
 s.cast(random);
 for(let i=0;i<650&&s.phase!=='bite';i++)s.tick(1/60,false);
 assert.equal(s.phase,'bite');
 return s;
}
test('each species can be landed by balancing drag and retrieve in both water types',()=>{
 for(const river of [false,true]){
  const ids=new Set<number>();
  for(const seed of [.01,.25,.45,.58,.72,.99]){
   const s=strike(seed,river);
   ids.add(s.catchIndex);assert(s.hook());
   let reel=true;
   for(let i=0;i<2000&&s.phase==='reeling';i++){
    if(s.tension>.72)reel=false;
    if(s.tension<.34)reel=true;
    s.tick(1/60,reel);
   }
   assert.equal(s.phase,'caught');
   assert.equal(s.progress,1);
   assert(s.tackle.drift>0&&s.tackle.drift<.33);
  }
  assert.equal(ids.size,4);
 }
});

test('paused casts freeze, late strikes, sustained overload and slack all lose the fish, then allow a clean recast',()=>{
 for(const mode of ['late','snap','slack']){
  const s=strike(.85,true);
  const before=JSON.stringify(s);
  for(const d of [0,NaN,Infinity,-1])s.tick(d,true);
  assert.equal(JSON.stringify(s),before);
  if(mode!=='late')assert(s.hook());
  for(let i=0;i<250;i++)s.tick(.05,mode==='snap');
  assert.equal(s.phase,'lost');assert.match(s.reason,mode==='snap'?/snapped/:mode==='late'?/Missed/:/Slack/);
  s.cast(.32);assert.equal(s.phase,'casting');assert.equal(s.tension,.25);assert.equal(s.progress,0);
 }
});

test('bait changes habitat-weighted odds and a separate size roll determines catch measurements',()=>{
 const counts={worm:[0,0,0,0],minnow:[0,0,0,0],grub:[0,0,0,0]};
 for(const bait of ['worm','minnow','grub'] as const){
  for(let i=0;i<100;i++){
   const a=new PaddleFishingSession({hour:17}),b=new PaddleFishingSession({hour:17});
   a.bait=b.bait=bait;
   a.cast(i/100,0);b.cast(i/100,1);
   counts[bait][a.catchIndex]++;
   assert.equal(a.catchIndex,b.catchIndex);
   assert.equal(a.wait,b.wait);
   assert(a.cm<b.cm&&a.kg>0&&a.kg<b.kg);
  }
  assert(counts[bait].every(n=>n>0));
 }
 assert(counts.minnow[0]>counts.worm[0]&&counts.minnow[3]>counts.worm[3]);
 assert(counts.grub[1]>counts.worm[1]&&counts.grub[1]>counts.minnow[1]);
 assert(counts.worm[2]>counts.minnow[2]&&counts.worm[2]>counts.grub[2]);
});

function hooked(size:number){
 const s=new PaddleFishingSession({hour:17,waterKind:'river'});
 s.cast(.99,size);
 for(let i=0;i<220&&s.phase!=='bite';i++)s.tick(.05,false);
 assert(s.hook());
 return s;
}

test('a running fish takes more line on light drag and less tension reaches the rod',()=>{
 const light=hooked(1),tight=hooked(1);
 for(const s of [light,tight])for(let i=0;i<20;i++)s.tick(.05,true);
 const before=light.lineOut;
 assert.equal(tight.lineOut,before);
 light.drag=.15;tight.drag=1;
 for(const s of [light,tight]){
  for(let i=0;i<20;i++)s.tick(.05,false);
  assert(s.running);
  assert(s.lineOut>before&&s.lineOut<=s.distance);
 }
 assert(light.lineOut>tight.lineOut+.4);
 assert(light.tension<tight.tension-.15);
 light.drag=.7;
 for(let i=0;i<32;i++)light.tick(.05,true);
 assert(!light.running&&light.lineOut<before);
});

test('larger fish load the line harder, tire more slowly, and recasts reset energy',()=>{
 const small=hooked(0),large=hooked(1);
 for(const s of [small,large])for(let i=0;i<15;i++)s.tick(.05,true);
 assert(large.tackle.pull>small.tackle.pull&&large.tension>small.tension);
 assert(small.stamina<large.stamina&&large.stamina<1);
 for(let i=0;i<140;i++)large.tick(.05,false);
 assert.equal(large.phase,'lost');
 large.cast(.01,.5);
 assert.equal(large.stamina,1);
 assert(!large.running);
 assert.equal(large.lineOut,large.distance);
 assert.equal(large.cm,24);
});

test('balanced retrieve lands all species at full range before 35 seconds including bite wait',()=>{
 for(const waterKind of ['lake','river'] as const){
  const species=new Set<number>();
  for(const bait of ['worm','minnow','grub'] as const)for(const seed of [.01,.32,.58,.72,.99]){
   const s=new PaddleFishingSession({hour:1,waterKind,windSpeed:8});
   s.bait=bait;s.distance=15;s.cast(seed,1);
   species.add(s.catchIndex);
   assert.equal(s.lineOut,15);
   let reel=true;
   for(let i=0;i<700&&s.phase!=='caught'&&s.phase!=='lost';i++){
    if(s.phase==='bite')assert(s.hook());
    if(s.tension>.68)reel=false;
    if(s.tension<.32)reel=true;
    s.tick(.05,reel);
    assert(s.lineOut>=2.65&&s.lineOut<=s.distance);
    assert(s.stamina>=0&&s.stamina<=1);
   }
   assert.equal(s.phase,'caught');
   assert(!s.running&&s.elapsed<35);
   assert.equal(s.lineOut,2.65);
  }
  assert.equal(species.size,4);
 }
});

test('a short shoreline retrieve ends at its checked bank clearance',()=>{
 const s=new PaddleFishingSession({waterKind:'lake'});
 s.distance=4;s.landingRange=3.5;
 s.cast(.12,.5);
 assert.equal(s.lineOut,4);
 for(let i=0;i<220&&s.phase!=='bite';i++)s.tick(.05,false);
 assert(s.hook());
 for(let i=0;i<30&&s.phase==='reeling';i++){
  s.tick(.05,true);
  assert(s.lineOut>=3.5&&s.lineOut<=4);
 }
 assert.equal(s.phase,'caught');
 assert.equal(s.lineOut,3.5);
});

test('charged casts, full recasts and landings stay in water at each named bank',()=>{
 for(const spot of fishingSpots(map)){
  const s=new PaddleFishingSession(),range=new CastRange(spot,s,terrain);
  const far=range.target(range.range(0));
  assert.deepEqual(far,spot);
  assert(range.range(.32)<range.range(.75));
  for(const hold of [.18,.32,.75,1.6]){
   const target=range.target(range.range(hold));
   assert(water.isWater(...target.cast));
   assert(water.isWater(...range.target(s.landingRange).cast));
  }
  assert.deepEqual(range.target(range.range(4)),far);
 }
});

test('a short cast never reaches inside a hull and the journal keeps the larger fish',()=>{
 const {x,z}=launches[0];
 const s=new PaddleFishingSession(),cast=paddleCast(launches[0],water,terrain)!;
 const range=new CastRange({id:'paddle',name:'Lagoon',stand:[x,z],cast,level:1.05},s,terrain);
 assert(range.range(.18)>=5&&range.range(.7)<range.maximum);
 const log=new CatchLog();
 s.cast(0,1);log.add(s,'Lagoon');assert(log.best);
 const high=s.cm;
 const other=new PaddleFishingSession();
 other.cast(0,0);log.add(other,'Lake');assert(!log.best);
 assert(log.summary().includes('Yellow perch '+high+' cm'));
});
