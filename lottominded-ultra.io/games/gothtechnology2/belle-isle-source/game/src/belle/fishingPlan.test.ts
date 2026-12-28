import {RodBlank,lineLoad,bendAngle,FloatWake} from './fishingTackle.ts';
import {Group,MeshBasicMaterial,Vector3} from 'three';
import {castMotion,CAST_RELEASE} from './fishingMotion.ts';
import {test} from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {FishingSession,fishingSpots,CAST_SECONDS} from './fishingPlan.ts';import {ParkTerrain,type ParkMap} from './terrain.ts';
const map=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8')) as ParkMap;
test('fishing spots stand on clear dry ground and cast into open water',()=>{const terrain=new ParkTerrain(map),spots=fishingSpots(map);assert.equal(spots.length,3);for(const s of spots){assert(terrain.land(...s.stand));assert(!terrain.obstructed(...s.stand,1.4));assert(!terrain.land(...s.cast));assert(Math.hypot(s.cast[0]-s.stand[0],s.cast[1]-s.stand[1])>10);}});
function bite(){const s=new FishingSession();s.cast(.1);for(let i=0;i<200&&s.phase!=='bite';i++)s.tick(.05,false);assert.equal(s.phase,'bite');return s;}
test('hook, controlled reeling and easing land a fish; a held reel breaks the line',()=>{const s=bite();assert(s.hook());let held=true;for(let i=0;i<1500&&s.phase==='reeling';i++){if(s.tension>.72)held=false;if(s.tension<.3)held=true;s.tick(.05,held);}assert.equal(s.phase,'caught');const lost=bite();lost.hook();for(let i=0;i<300&&lost.phase==='reeling';i++)lost.tick(.05,true);assert.equal(lost.phase,'lost');});
test('missed bites expire, paused/invalid time cannot advance a fishing session',()=>{const s=bite(),age=s.age;s.tick(0,false);s.tick(NaN,true);assert.equal(s.age,age);for(let i=0;i<100;i++)s.tick(.05,false);assert.equal(s.phase,'lost');assert.match(s.reason,/let go/);});

test('bank cast loads the Kimodo stance before releasing, follows through and settles',()=>{
 const s=new FishingSession();
 const ready=castMotion(s);
 s.cast(0);
 const at=(phase:number)=>{s.age=phase*CAST_SECONDS;return castMotion(s);};
 const back=at(.3),forward=at(.57),end=at(1);
 assert(back.crouch>0&&back.lean<0&&forward.lean>0);
 assert(back.pitch>Math.PI/2&&forward.pitch<ready.pitch);
 assert(back.reach<forward.reach);
 assert.equal(at(CAST_RELEASE).flight,0);
 assert(forward.flight>0&&forward.flight<1);
 assert.equal(end.flight,1);
 for(const k of ['lean','crouch','pitch','reach','sweep','lift'] as const)assert.equal(end[k],ready[k]);
 let prev=0;
 for(let frame=0;frame<=90;frame++){
  const m=at(frame/90);
  assert(m.flight>=prev&&m.flight<=1);
  assert(Object.values(m).every(Number.isFinite));
  prev=m.flight;
 }
});
test('reduced motion leaves the hands at rest through the casting arc while the float travels',()=>{
 const s=new FishingSession(),still=castMotion(s,true);
 s.cast(.1);
 for(let i=0;i<=54;i++){
  s.age=i/60;
  const motion=castMotion(s,true);
  for(const k of ['lean','crouch','pitch','reach','sweep','lift'] as const)assert.equal(motion[k],still[k]);
  assert(Math.abs(motion.flight-i/54)<1e-6);
 }
});
test('tension release eases the body at line break and landing',()=>{
 const s=bite();s.hook();
 s.age=2;s.tension=.999;
 const loaded=castMotion(s);
 s.tick(.05,true);
 assert.equal(s.phase,'lost');
 assert.equal(s.age,0);
 assert(Math.abs(castMotion(s).pitch-loaded.pitch)<.01);
 for(let i=0;i<6;i++)s.tick(.05,false);
 assert.equal(castMotion(s).lean,0);
 const almost=bite();almost.hook();almost.age=12;almost.progress=.999;
 const before=castMotion(almost);
 almost.tick(.05,true);
 assert.equal(almost.phase,'caught');
 assert(Math.abs(castMotion(almost).pitch-before.pitch)<.01);
});

test('rod guides follow tension, release and break while the handle stays fixed',()=>{
 const s=new FishingSession(),rod=new Group(),m=new MeshBasicMaterial(),blank=new RodBlank(rod,m,m);
 const end=blank.bend(0).clone();
 assert(Math.abs(end.z+1.86)<1e-6);
 s.cast(0);s.age=.45*CAST_SECONDS;assert(bendAngle(s,false)>0);
 s.age=.62*CAST_SECONDS;assert(bendAngle(s,false)<0);
 s.phase='reeling';s.age=2;s.tension=.27;
 const light=lineLoad(s),start=blank.bend(bendAngle(s,false)).clone();
 s.tension=.96;
 const heavy=blank.bend(bendAngle(s,false));
 assert(lineLoad(s)>light&&heavy.y<start.y-.24&&heavy.z>start.z);
 assert.equal(bendAngle(s,true),0);
 assert(rod.position.equals(new Vector3()));
 assert(heavy.equals(rod.children.at(-1)!.position));
 s.phase='lost';s.tension=1;s.age=0;assert.equal(lineLoad(s),1);
 s.age=.25;assert.equal(lineLoad(s),0);assert(blank.bend(bendAngle(s,false)).equals(end));
});
test('landing wakes use the water datum, expire, and respect reduced motion',()=>{
 const wake=new FloatWake(),s=new FishingSession(),bob=new Vector3(3,1.07,5);
 for(const level of [0,1.05]){
  s.phase='waiting';s.age=.08;wake.show(s,bob,level,false);assert(wake.root.visible);
  assert.equal(wake.root.position.y,level+.015);
  s.age=1.5;wake.show(s,bob,level,false);assert(!wake.root.visible);
  s.phase='bite';s.age=.18;wake.show(s,bob,level,true);assert(!wake.root.visible);
  s.phase='reeling';wake.show(s,bob,level,false);assert(wake.root.visible);
  s.phase='lost';wake.show(s,bob,level,false);assert(!wake.root.visible);
 }
});
