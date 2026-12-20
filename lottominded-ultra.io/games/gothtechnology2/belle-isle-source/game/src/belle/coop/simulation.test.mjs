import test from 'node:test';import assert from 'node:assert/strict';
import {PairSimulation,peerRay,riderProfile,coopFrameSeconds} from './simulation.ts';
import {assignPlayer,defaultPair,defaultSelection,CoopInput} from './coop.ts';
const command=(extra={})=>({throttle:0,steer:0,hop:false,recover:false,interact:false,brake:false,...extra});
const ground=()=>({sampleGround(x,z,out){Object.assign(out,{height:2,surface:'pavement',offCourse:false});out.normal={x:0,y:1,z:0};return out;},raycast(){return null;},raycastObstacle(){return null;},raycastFlight(){return null;},map:{water:[]},land(){return true;},height(){return 2;},obstructed(){return false;}});
const manifest=(a={},b={})=>{const p=defaultPair();return[assignPlayer(0,{...p[0],vehicleId:'euc',...a}),assignPlayer(1,{...p[1],riderId:'DS_Hoodie_Woman_01',vehicleId:'euc',...b})];};
const sim=(a={},b={})=>new PairSimulation(ground(),manifest(a,b),{x:10,y:2,z:10,heading:0});

test('both Jetson pilots reserve the enlarged hull through parking, recovery and remount',()=>{
 const s=sim({vehicleId:'jetson'},{vehicleId:'jetson:maverick'});
 assert.equal(s.radius(0),2.8);assert.equal(s.radius(1),2.8);
 const parked=s.hovers[0].pose;
 const distance=p=>Math.hypot(p.x-parked.x,p.z-parked.z);
 assert(distance(s.initial[1])>=6.4-1e-6);
 s.advance(1/120,[command({interact:true}),command()]);
 assert(!s.mounted[0]);assert(distance(s.actors[0].current)>3.3);
 assert(distance(s.recover(1,parked))>=6.4-1e-6);
 s.advance(1/120,[command({interact:true}),command()]);
 assert(s.mounted[0]);
});

test('both Jetson pilots opt into performance separately and can finish rolls and flips',()=>{
 for(const seat of [0,1]){
  const players=manifest({vehicleId:'jetson'},{vehicleId:'jetson:maverick'});
  const pair=new PairSimulation(ground(),players,{x:10,y:2,z:10,heading:0},true);
  const pilot=pair.hovers[seat],partner=pair.hovers[1-seat];
  assert.equal(pilot.highPerformance,false);
  assert.equal(pilot.togglePerformance(),true);
  assert.equal(partner.highPerformance,false);
  assert.equal(pilot.startTrick('left'),false);
  const commands=[command(),command()];
  commands[seat]=command({hop:true});pair.advance(1/60,commands);
  commands[seat]=command({lift:1});
  for(let i=0;i<330;i++)pair.advance(1/120,commands);
  commands[seat]=command();
  assert(pilot.pose.y-pilot.floor(pilot.pose.x,pilot.pose.z)>8);
  for(const move of seat?['right','back']:['left','front']){
   assert.equal(pilot.startTrick(move),true);
   for(let i=0;i<60;i++)pair.advance(1/120,commands);
   assert.equal(pilot.patrolMoves.pose.move,move);
   assert.equal(partner.patrolMoves.active,false);
   for(let i=0;i<300&&pilot.patrolMoves.active;i++)pair.advance(1/120,commands);
   assert.equal(pilot.patrolMoves.active,false);
  }
  assert.equal(pilot.togglePerformance(),false);
  assert.equal(pilot.startTrick('left'),false);
  assert.equal(partner.landed,true);
 }
});

test('both Cadillac variants can drive independently, park, and remount',()=>{
 const s=sim({vehicleId:'cadillac'},{vehicleId:'hydraulic-cadillac'});
 assert(s.cars.every(Boolean));
 const before=s.cars.map(car=>({...car.pose}));
 for(let i=0;i<240;i++)s.advance(1/120,[command({throttle:1,steer:-.1}),command()]);
 assert(Math.hypot(s.cars[0].pose.x-before[0].x,s.cars[0].pose.z-before[0].z)>1);
 assert.equal(s.cars[1].pose.x,before[1].x);
 assert.equal(s.cars[1].pose.z,before[1].z);
 for(let i=0;i<160;i++)s.advance(1/120,[command({brake:true}),command({throttle:1})]);
 assert(Math.hypot(s.cars[1].pose.x-before[1].x,s.cars[1].pose.z-before[1].z)>1);
 s.advance(1/60,[command({interact:true}),command()]);
 assert.deepEqual(s.mounted,[false,true]);
 assert.equal(s.cars[0].gear,'P');
 const parked={...s.cars[0].pose};
 s.advance(1/60,[command({interact:true}),command()]);
 assert.deepEqual(s.mounted,[true,true]);
 assert.equal(s.cars[0].gear,'D');
 assert.equal(s.cars[0].pose.x,parked.x);
 assert.equal(s.cars[0].pose.z,parked.z);
});

test('two electric police Mustangs can drive independently on the bridge',()=>{
 const terrain=ground();terrain.bridge=()=>({active:true});
 const pair=new PairSimulation(terrain,manifest({vehicleId:'patrol'},{vehicleId:'patrol'}),{x:10,y:2,z:10,heading:0});
 const [one,two]=pair.cars;
 assert.notEqual(one,two);
 const start={...one.pose},other={...two.pose};
 assert(Math.hypot(start.x-other.x,start.z-other.z)>pair.radius(0)+pair.radius(1));
 assert(start.x>100&&start.z>180,'patrol spawns at the bridge');
 for(let i=0;i<120;i++)pair.advance(1/120,[command({throttle:1}),command()]);
 assert(Math.hypot(one.pose.x-start.x,one.pose.z-start.z)>.5);
 assert.equal(two.pose.x,other.x);assert.equal(two.pose.z,other.z);
 pair.advance(1/60,[command(),command({interact:true})]);
 assert.deepEqual(pair.mounted,[true,false]);assert.equal(two.gear,'P');assert.equal(one.gear,'D');
 pair.advance(1/60,[command(),command({interact:true})]);
 assert.deepEqual(pair.mounted,[true,true]);assert.equal(two.gear,'D');
});

test('the police bike takes off independently beside the Mach-E from either player slot',()=>{
 for(const seat of [0,1]){
  const fleet=['patrol','patrol'];fleet[seat]='patrol-hover';
  const players=manifest({vehicleId:fleet[0]},{vehicleId:fleet[1]});
  const pair=new PairSimulation(ground(),players,{x:10,y:2,z:10,heading:0},true);
  const bike=pair.hovers[seat],car=pair.cars[1-seat];
  assert.equal(bike.activeThrustProfile,'hoverbike');
  assert.equal(pair.cars[seat],undefined);
  assert.equal(pair.hovers[1-seat],undefined);
  const before={...car.pose},commands=[command(),command()];
  commands[seat].interact=true;pair.advance(1/60,commands);
  assert(!pair.mounted[seat]);
  pair.advance(1/60,commands);
  assert(pair.mounted[seat]);
  commands[seat]=command({hop:true});pair.advance(1/60,commands);
  commands[seat]=command({lift:1});
  for(let i=0;i<240;i++)pair.advance(1/120,commands);
  assert(bike.flying);assert(bike.pose.y>3);
  assert.equal(car.pose.x,before.x);assert.equal(car.pose.z,before.z);
 }
});

test('police high performance remains independent and both hoverbikes reject aerial tricks',()=>{
 const pair=new PairSimulation(ground(),manifest({vehicleId:'patrol-hover'},{vehicleId:'hoverbike'}),{x:10,y:2,z:10,heading:0},true);
 const [bike,partner]=pair.hovers;
 assert.equal(bike.highPerformance,true);
 assert.equal(partner.highPerformance,false);
 assert.equal(partner.togglePerformance(),false);
 assert.equal(bike.startTrick('left'),false);
 pair.advance(1/60,[command({hop:true}),command({hop:true})]);
 for(let i=0;i<330;i++)pair.advance(1/120,[command({lift:1}),command({lift:1})]);
 for(const rider of [bike,partner])assert(rider.pose.y-rider.floor(rider.pose.x,rider.pose.z)>8);
 assert.equal(bike.togglePerformance(),false);
 assert.equal(bike.startTrick('right'),false);
 assert.equal(bike.togglePerformance(),true);
 const before={...partner.pose},initialHeading=bike.pose.heading;
 for(const move of ['left','right','front','back']){
  assert.equal(bike.startTrick(move),false);
  assert.equal(partner.startTrick(move),false);
  for(let i=0;i<30;i++)pair.advance(1/120,[command({throttle:1,steer:.3}),command()]);
  assert.equal(partner.patrolMoves.active,false);
  assert.equal(bike.patrolMoves.active,false);
 }
 assert(bike.pose.speed>0);
 assert.notEqual(bike.pose.heading,initialHeading);
 assert.equal(partner.pose.x,before.x);assert.equal(partner.pose.z,before.z);
});

test('split-screen applies the faster electric tune to the vehicle regardless of player slot',()=>{
 for(const ev of [0,1]){
  const fleet=['chrysler-black','chrysler-black'];fleet[ev]='patrol';
  const pair=sim({vehicleId:fleet[0]},{vehicleId:fleet[1]});
  assert(pair.cars[ev].topSpeed>pair.cars[1-ev].topSpeed);
  for(let i=0;i<60;i++)pair.advance(1/120,[command({throttle:1}),command({throttle:1})]);
  assert(pair.cars[ev].pose.speed>pair.cars[1-ev].pose.speed);
 }
});

test('a Cadillac crew can start when the current location has no safe land',()=>{
 const terrain=ground();
 terrain.map.spawn={x:10,z:10,heading:0};
 terrain.land=x=>x<60;
 const pair=new PairSimulation(terrain,manifest({vehicleId:'cadillac'},{vehicleId:'hydraulic-cadillac'}),{x:200,y:2,z:10,heading:0});
 assert(pair.initial.every(p=>terrain.land(p.x,p.z)&&p.x<30));
 assert(Math.hypot(pair.initial[0].x-pair.initial[1].x,pair.initial[0].z-pair.initial[1].z)>pair.radius(0)+pair.radius(1));
 for(let i=0;i<2;i++)assert(pair.cars[i].valid(pair.initial[i].x,pair.initial[i].z,pair.initial[i].heading));
});

test('both CORLEO seats steer toward their own left and right keyboard inputs',()=>{
 for(const seat of [0,1])for(const right of [false,true]){
  const s=sim({vehicleId:'corleo'},{vehicleId:'corleo:maverick'}),input=new CoopInput(seat?'arrows':'wasd');
  input.read(new Set(),[]);
  for(let i=0;i<13*120;i++)s.advance(1/120,[command(),command()]);
  const before={...s.actors[seat].current},other={...s.actors[1-seat].current};
  const keys=new Set(seat?['ArrowUp',right?'ArrowRight':'ArrowLeft']:['KeyW',right?'KeyD':'KeyA']);
  for(let i=0;i<120;i++){const commands=[command(),command()];commands[seat]=input.read(keys,[]);s.advance(1/120,commands);}
  const after=s.actors[seat].current;
  const lateral=-(after.x-before.x)*Math.cos(before.headingY)+(after.z-before.z)*Math.sin(before.headingY);
  assert(lateral*(right?1:-1)>.2,'selected rider turned to the wrong side');
  assert.equal(s.actors[1-seat].current.x,other.x);assert.equal(s.actors[1-seat].current.z,other.z);
 }
});
test('two actual RideCore controllers and separately selected fit profiles',()=>{
 const s=sim({riderId:'DS_Mascot_Suit_01'},{});assert.notEqual(s.actors[0],s.actors[1]);assert.notEqual(s.actors[0].controller,s.actors[1].controller);
 assert.equal(s.actors[0].profile.motionScale,.48);assert.equal(s.actors[1].profile.motionScale,1);
 assert(riderProfile('DS_Man_01').footDownStop);assert.equal(riderProfile('DS_Mascot_Hoodie_01').footDownStop,false);
});
test('Player 1 movement never moves Player 2',()=>{
 const s=sim();const before=s.actors.map(c=>({...c.current}));
 // Turn away from the second player's spawn; only one command stream is active.
 for(let i=0;i<240;i++)s.advance(1/120,[command({throttle:1,steer:.15}),command()]);
 assert(Math.hypot(s.actors[0].current.x-before[0].x,s.actors[0].current.z-before[0].z)>1);
 assert(Math.hypot(s.actors[1].current.x-before[1].x,s.actors[1].current.z-before[1].z)<.01);
});
test('the selected city versus speed profile is applied to the motor, not only its label',()=>{
 const city=sim({vehicleId:'euc:city'}),speed=sim({vehicleId:'euc:speed'});
 for(const s of [city,speed])s.actors[1].reset({position:{x:500,y:2,z:500},headingY:0});
 for(let i=0;i<180;i++){city.advance(1/120,[command({throttle:1,steer:-.1}),command()]);speed.advance(1/120,[command({throttle:1,steer:-.1}),command()]);}
 assert(speed.actors[0].current.speed>city.actors[0].current.speed+.2);
});
test('Speed 22 reaches 70 mph on level pavement while the other wheels keep their limits',()=>{
 const limit=70*.44704;
 for(const [vehicleId,kph] of [['euc',21.8*3.6],['euc:city',34.923],['euc:tour',59.546],['euc:trail',80.467]]){
  const s=sim({vehicleId},{vehicleId:'euc:speed'});
  const [other,fast]=s.actors,gas=command({throttle:1});
  for(let i=0;i<15*120;i++){
   s.advance(1/120,[gas,gas]);
   assert(fast.current.speed<=limit+1e-9);
   assert(other.current.speed<=kph/3.6+1e-9);
  }
  assert(Math.abs(fast.current.speed-limit)<.001);
  assert.equal(other.controller.regulatedSpeed,false);
  for(let i=0;i<5*120;i++)s.advance(1/120,[command(),command({brake:true})]);
  assert(Math.abs(fast.current.speed)<.15);
 }
});
test('pause freezes both complete simulation clocks and clears queued actions',()=>{
 const s=sim();s.advance(.25,[command({throttle:1}),command({throttle:-1})]);const before=s.actors.map(a=>a.snapshot());
 s.advance(4,[command({throttle:1,hop:true}),command({throttle:1})],true);assert.deepEqual(s.actors.map(a=>a.snapshot()),before);
});
test('each player can ride or walk without toggling their partner',()=>{
 const s=sim();s.advance(1/60,[command({interact:true}),command()]);for(let i=0;i<120;i++)s.advance(1/120,[command(),command()]);
 assert(s.actors[0].current.footBlend>.5);assert.equal(s.actors[1].current.footBlend,0);
});
test('recovering a rider chooses dry ground and maintains peer separation',()=>{
 const s=sim();const peer=s.actors[1].current;
 const placed=s.recover(0,{x:peer.x,y:peer.y,z:peer.z,heading:0});assert(Math.hypot(placed.x-peer.x,placed.z-peer.z)>2);
});
test('same input stream remains frame-rate independent at 30/60/120Hz',()=>{
 const results=[];for(const hz of [30,60,120]){const s=sim();for(let i=0;i<hz;i++)s.advance(1/hz,[command({throttle:1,steer:.1}),command({throttle:-1})]);results.push(s.actors.map(a=>({...a.current})));}
 for(const r of results.slice(1))for(let i=0;i<2;i++)for(const k of ['x','z','speed','headingY'])assert(Math.abs(r[i][k]-results[0][i][k])<1e-7,k);
});
test('swept peer collision catches a body before the ray endpoint, not another floor',()=>{
 const o={x:0,y:3,z:0},d={x:0,y:0,z:1},peer={x:0,y:2,z:4};assert(Math.abs(peerRay(o,d,6,peer,1)-3)<1e-8);assert.equal(peerRay(o,d,2,peer,1),null);assert.equal(peerRay({...o,y:8},d,6,peer,1),null);
});
test('overlapping bodies may back away but cannot continue further into a contact',()=>{
 assert.equal(peerRay({x:0,y:3,z:.5},{x:0,y:0,z:1},3,{x:0,y:2,z:1},1),0);
 assert.equal(peerRay({x:0,y:3,z:.5},{x:0,y:0,z:-1},3,{x:0,y:2,z:1},1),null);
});
test('head-on riders cannot pass through one another',()=>{
 const s=sim();const a=s.actors[0],b=s.actors[1];a.reset({position:{x:0,y:2,z:-6},headingY:0});b.reset({position:{x:0,y:2,z:6},headingY:Math.PI});let minimum=Infinity;
 for(let i=0;i<600;i++){s.advance(1/120,[command({throttle:1}),command({throttle:1})]);minimum=Math.min(minimum,Math.hypot(a.current.x-b.current.x,a.current.z-b.current.z));}
 assert(minimum>1.32,'players overlapped: '+minimum);assert(a.current.z<b.current.z,'players passed through each other');
});
test('bad frame times fail rather than introducing NaNs or endless stepping',()=>{
 const s=sim();for(const v of [NaN,Infinity,-1])assert.throws(()=>s.advance(v,[command(),command()]));s.advance(50,[command({throttle:1}),command()]);assert(Number.isFinite(s.actors[0].current.x));
});

test('co-op fixed ticks use bounded wall time rather than the presentation-only dt cap',()=>{
 assert.equal(coopFrameSeconds(.05,6000,1000),.25);
 assert.equal(coopFrameSeconds(.016,1016,1000),.016);
 assert.equal(coopFrameSeconds(.05,10000,0),.05);
});
test('pausing or an invalid/regressed clock cannot add catch-up simulation',()=>{
 assert.equal(coopFrameSeconds(.05,10000,1000,true),0);
 assert.equal(coopFrameSeconds(.05,1000,1100),0);
 assert.equal(coopFrameSeconds(NaN,NaN,0),0);
 assert.equal(coopFrameSeconds(.05,10000,0),.05);
});
test('slow renderer still advances both real controllers without an unbounded jump',()=>{
 const s=sim({riderId:'DS_Man_01',vehicleId:'euc:city'});s.advance(.05,[command(),command()]);const before=s.actors.map(c=>({...c.current}));
 for(let i=1;i<=8;i++)s.advance(coopFrameSeconds(.05,1000+i*15000,1000+(i-1)*15000),[command({throttle:-1}),command()]);
 assert(Math.hypot(s.actors[0].current.x-before[0].x,s.actors[0].current.z-before[0].z)>.12);
 assert(Math.hypot(s.actors[1].current.x-before[1].x,s.actors[1].current.z-before[1].z)<.01);
 assert(Math.hypot(s.actors[0].current.x-before[0].x,s.actors[0].current.z-before[0].z)<6);
});

const mixed=()=>new PairSimulation(ground(),Array.from({length:4},(_,i)=>assignPlayer(i,{...defaultSelection(i),vehicleId:i%2?'euc':'hoverbike'})),{x:10,y:2,z:10,heading:0});

test('mixed vehicle spawning and recovery avoid tree and low ceiling solids omitted by ground footprints',()=>{
 const terrain=ground(),blocked=(o,d,max,half)=>Math.hypot(o.x-14,o.z-10)<half+1&&o.y+max>=5?Math.max(0,5-o.y):null;
 terrain.raycastObstacle=blocked;terrain.raycastFlight=blocked;
 const s=new PairSimulation(terrain,manifest({vehicleId:'corleo'},{vehicleId:'jetson'}),{x:10,y:2,z:10,heading:0});
 assert(Math.hypot(s.initial[1].x-14,s.initial[1].z-10)>2.4);
 const recovered=s.recover(1,{x:14,y:2,z:10,heading:0});assert(Math.hypot(recovered.x-14,recovered.z-10)>2.4);
 s.advance(1/60,[command(),command({hop:true})]);for(let i=0;i<240;i++)s.advance(1/120,[command(),command()]);assert(s.hovers[1].flying);assert(s.hovers[1].pose.y>3);
});
test('four players can fly and ride simultaneously without moving idle partners',()=>{const s=mixed(),before=s.actors.map(c=>({...c.current}));s.advance(1/60,[command({hop:true}),command(),command(),command()]);for(let i=0;i<240;i++)s.advance(1/120,[command({throttle:1}),command({throttle:1}),command(),command()]);assert(s.hovers[0].flying);assert(s.actors[0].current.y>3);assert(Math.hypot(s.actors[0].current.x-before[0].x,s.actors[0].current.z-before[0].z)>1);assert(Math.hypot(s.actors[1].current.x-before[1].x,s.actors[1].current.z-before[1].z)>.5);for(const i of [2,3])assert(Math.hypot(s.actors[i].current.x-before[i].x,s.actors[i].current.z-before[i].z)<.01);});
test('recover resets only that hoverbike, clears its queued takeoff and respects all peers',()=>{const s=mixed();s.advance(.02,[command({hop:true}),command(),command(),command()]);const peers=s.actors.slice(1).map(a=>({...a.current}));s.advance(.02,[command({recover:true,hop:true,throttle:1}),command(),command(),command()]);assert.equal(s.hovers[0].flying,false);assert.equal(s.hovers[0].pose.speed,0);for(let i=1;i<4;i++){assert.equal(s.actors[i].current.x,peers[i-1].x);assert(Math.hypot(s.actors[0].current.x-s.actors[i].current.x,s.actors[0].current.z-s.actors[i].current.z)>2);}});
test('landed hover dismount and remount preserve partner vehicles',()=>{const s=mixed();s.advance(.02,[command({interact:true}),command(),command(),command()]);assert.equal(s.mounted[0],false);for(let i=0;i<60;i++)s.advance(1/120,[command(),command(),command(),command()]);s.advance(.02,[command({interact:true}),command(),command(),command()]);assert.equal(s.mounted[0],true);assert.equal(s.hovers[2].landed,true);assert.equal(s.actors[1].current.footBlend,0);});
test('bad input counts fail before any player simulation advances',()=>{const s=mixed();assert.throws(()=>s.advance(.1,[command(),command()]));});

test('V3 preview selects independent local co-op profiles without changing default manifests',()=>{
 const players=manifest({vehicleId:'hoverbike'},{vehicleId:'jetson:maverick'});
 const base=new PairSimulation(ground(),players,{x:10,y:2,z:10,heading:0});
 const preview=new PairSimulation(ground(),players,{x:10,y:2,z:10,heading:0},true);
 assert.deepEqual(base.hovers.map(h=>h.activeThrustProfile),['legacy','legacy']);
 assert.deepEqual(preview.hovers.map(h=>h.activeThrustProfile),['hoverbike','jetson']);
 assert.notEqual(preview.hovers[0],preview.hovers[1]);
 const mixed=new PairSimulation(ground(),manifest({vehicleId:'corleo'},{vehicleId:'jetson'}),{x:10,y:2,z:10,heading:0},true);
 assert.deepEqual(mixed.hovers.map(h=>h.activeThrustProfile),['legacy','jetson']);
 preview.advance(1/120,[command({hop:true}),command({hop:true})]);
 const before=preview.hovers.map(h=>({...h.pose}));preview.advance(.25,[command(),command()],true);
 assert.deepEqual(preview.hovers.map(h=>h.pose),before);
});
