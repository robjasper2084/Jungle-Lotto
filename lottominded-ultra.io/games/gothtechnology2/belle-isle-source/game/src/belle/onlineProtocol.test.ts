import test from 'node:test';import assert from 'node:assert/strict';
import {createPose} from '../../runtime/ride-core/src/controller.ts';
import {BELLE_PROTOCOL,explorerRoster,explorerFrame,ExplorerBuffer,networkSky,cleanName} from './onlineProtocol.ts';
const id=(n:number)=>'00000000-0000-4000-a000-'+String(n).padStart(12,'0');
const member=(n:number)=>({id:id(n),name:'Explorer '+n,joined:n,protocol:BELLE_PROTOCOL,voice:false});
const frame=(seq:number,x=0,headingY=0)=>({seq,pose:{...createPose(),x,headingY},mode:'ride',seat:0,active:true});
test('rooms accept only Belle Isle members, cap four and elect the oldest consistently',()=>{const a=[member(4),member(1),member(2),member(3),member(5),member(1),{...member(6),protocol:'elmwood-rooms-v1'}];assert.deepEqual(explorerRoster(a).map(m=>m.id),[1,2,3,4].map(id));assert.equal(explorerRoster(a.filter(m=>m.id!==id(1)))[0].id,id(2));});
test('display names are bounded text and malformed members cannot claim membership',()=>{assert.equal(cleanName('<Hello>\u202e'), 'Hello');assert.equal(cleanName('x'.repeat(50)).length,24);assert.equal(explorerRoster([{...member(1),joined:Infinity},{...member(2),voice:'invalid'}]).length,0);});
test('only supported optional Sky Circuit capability survives presence sanitization',()=>{
 const rows=explorerRoster([{...member(1),circuit:1},{...member(2),circuit:99},{...member(3),circuit:'1'},member(4)]);
 assert.equal(rows[0].circuit,1);for(const row of rows.slice(1))assert.equal(row.circuit,undefined);
});
test('pose validation rejects stale packets, missing fields and unsafe transforms',()=>{assert.ok(explorerFrame(frame(1)));assert.equal(explorerFrame(frame(1),1),undefined);assert.equal(explorerFrame({...frame(2),pose:{...createPose(),x:Infinity}}),undefined);assert.equal(explorerFrame({...frame(2),pose:{x:0}}),undefined);assert.equal(explorerFrame({...frame(2),seat:2}),undefined);assert.equal(explorerFrame(frame(2,90000)),undefined);});
test('remote interpolation takes the short path across angle wrap',()=>{const b=new ExplorerBuffer();b.push(frame(1,0,Math.PI-.1),100);b.push(frame(2,10,-Math.PI+.1),200);const out=b.sample(280)!;assert.equal(out.pose.x,5);assert.ok(Math.abs(out.pose.headingY-Math.PI)<1e-8);assert.equal(b.push(frame(1,500),300),false);assert.equal(b.sample(4000),undefined);});
test('travel and vehicle changes snap without racing across the island',()=>{const b=new ExplorerBuffer();b.push(frame(1),100);b.push(frame(2,500),200);assert.equal(b.sample(201)?.pose.x,500);b.push({...frame(3,501),mode:'hover'},300);assert.equal(b.sample(301)?.mode,'hover');b.push({...frame(4,502),active:false},400);assert.equal(b.sample(401),undefined);});
test('Cadillac frames preserve the live variant, steering, gear, and silver access panels',()=>{
 const telemetry={steering:-.32,gear:'R',panels:[1,.25,0]};
 const silver={...frame(1),vehicle:'cadillac',cadillac:telemetry,brake:true};
 assert.deepEqual(explorerFrame(silver)?.cadillac,telemetry);
 const hydraulic={...frame(2,1),vehicle:'hydraulic-cadillac',cadillac:{steering:.14,gear:'D'}};
 const buffer=new ExplorerBuffer();
 assert(buffer.push(silver,100));assert(buffer.push(hydraulic,200));
 assert.equal(buffer.sample(201)?.vehicle,'hydraulic-cadillac');
 assert.deepEqual(buffer.sample(201)?.cadillac,hydraulic.cadillac);
 for(const cadillac of [null,{...telemetry,steering:1},{...telemetry,gear:'X'},{...telemetry,panels:[0,2,0]}]){
  assert.equal(explorerFrame({...silver,cadillac}),undefined);
 }
 assert.equal(explorerFrame({...hydraulic,cadillac:telemetry}),undefined);
 assert.equal(explorerFrame({...silver,mode:'hover'}),undefined);
});
test('shared sky accepts only supported finite settings',()=>{assert.ok(networkSky({hour:18.5,cycle:true,dayMinutes:20,clouds:'changing'}));for(const bad of [{hour:24},{dayMinutes:0},{clouds:'broken'},{cycle:'yes'}])assert.equal(networkSky({hour:18.5,cycle:true,dayMinutes:20,clouds:'changing',...bad}),undefined);});
test('hydraulic stances and hops survive the network with bounded body and axle travel',()=>{
 const suspension={heave:.14,pitch:-.04,roll:.07,front:.105,rear:0};
 const car={...frame(1),vehicle:'hydraulic-cadillac',cadillac:{steering:0,gear:'D',suspension}};
 assert.deepEqual(explorerFrame(car)?.cadillac?.suspension,suspension);
 for(const front of [true,false]){
  const peak={heave:.34,pitch:front?-.125:.125,roll:0,front:front?.46:0,rear:front?0:.46};
  assert.deepEqual(explorerFrame({...car,cadillac:{...car.cadillac,suspension:peak}})?.cadillac?.suspension,peak);
 }
 const buffer=new ExplorerBuffer();
 buffer.push(car,100);
 buffer.push({...car,seq:2,cadillac:{...car.cadillac,suspension:{...suspension,heave:0,front:0}}},200);
 assert.equal(buffer.sample(280)?.cadillac?.suspension?.heave,.07);
 assert.equal(buffer.sample(280)?.cadillac?.suspension?.front,.0525);
 for(const invalid of [null,{...suspension,front:-1},{...suspension,front:.47},{...suspension,rear:.47},{...suspension,heave:12},{...suspension,roll:NaN}]){
  assert.equal(explorerFrame({...car,cadillac:{...car.cadillac,suspension:invalid}}),undefined);
 }
 assert.equal(explorerFrame({...car,vehicle:'cadillac'}),undefined);
 const silver={...car,vehicle:'cadillac',cadillac:{...car.cadillac,suspension:{...suspension,front:0}}};
 assert.deepEqual(explorerFrame(silver)?.cadillac,silver.cadillac);
 const deck={...car,cadillac:{...car.cadillac,panels:[.7,0,0],suspension:{...suspension,threeWheelLift:.12}}};
 assert.deepEqual(explorerFrame(deck)?.cadillac,deck.cadillac);
 assert.equal(explorerFrame({...deck,cadillac:{...deck.cadillac,panels:[.7,.1,0]}}),undefined);
 for(const lift of [.2,-.181,Infinity,NaN,'1']){
  assert.equal(explorerFrame({...deck,cadillac:{...deck.cadillac,suspension:{...suspension,threeWheelLift:lift}}}),undefined);
 }
});

test('three-wheel lift follows the correct front corner and blends back to a level older frame',()=>{
 const message=(seq:number,threeWheelLift?:number)=>({
  ...frame(seq),vehicle:'hydraulic-cadillac',cadillac:{steering:0,gear:'D',suspension:{
   heave:.09,pitch:-.02,roll:.04,front:0,rear:0,...(threeWheelLift===undefined?{}:{threeWheelLift})}}
 });
 for(const lift of [.18,-.18]){
  const buffer=new ExplorerBuffer();
  assert(buffer.push(message(1),100));
  assert(buffer.push(message(2,lift),200));
  assert(buffer.push(message(3),300));
  assert.equal(buffer.sample(280)?.cadillac?.suspension?.threeWheelLift,lift/2);
  assert.equal(buffer.sample(330)?.cadillac?.suspension?.threeWheelLift,lift);
  assert.equal(buffer.sample(380)?.cadillac?.suspension?.threeWheelLift,lift/2);
  assert.equal(buffer.sample(430)?.cadillac?.suspension?.threeWheelLift,undefined);
 }
});

test('only the Mach-E can send patrol lights and sirens in a road frame',()=>{
 const road={siren:2,turn:-1,beacon:1,door:.4};
 const update={...frame(1),cadillac:{road,steering:.13,gear:'D'}};
 const received=explorerFrame({...update,vehicle:'patrol'});
 assert.equal(received?.vehicle,'patrol');
 assert.deepEqual(received?.cadillac?.road,road);
 assert.equal(explorerFrame({...update,vehicle:'patrol',cadillac:{...update.cadillac,road:{...road,siren:3}}}),undefined);
 for(const vehicle of ['chrysler-black','patrol-impostor','patrol-mustang','patrol-hover','cadillac']){
  for(const [beacon,siren] of [[1,0],[0,2]])
   assert.equal(explorerFrame({...update,vehicle,cadillac:{...update.cadillac,road:{...road,beacon,siren}}}),undefined);
 }
});
test('Detroit Police hoverbike alerts stay separate from road cars and civilian flight',()=>{
 const bike={...frame(1),mode:'hover',vehicle:'patrol-hover',lights:false};
 for(const beacon of [false,true])for(const siren of [0,1,2]){
  const received=explorerFrame({...bike,hoverPatrol:{beacon,siren,extra:true}});
  assert.deepEqual(received?.hoverPatrol,{beacon,siren});
  assert.equal(received?.lights,false);
 }
 const alerts={beacon:true,siren:1};
 for(const hoverPatrol of [null,false,{},alerts.siren,{...alerts,siren:-1},{...alerts,siren:3},{...alerts,siren:'1'},{...alerts,beacon:1}]){
  assert.equal(explorerFrame({...bike,hoverPatrol}),undefined);
 }
 for(const vehicle of ['onewheel','hoverbike','corleo','jetson','patrol','patrol-mustang',undefined]){
  assert.equal(explorerFrame({...bike,vehicle,hoverPatrol:alerts}),undefined);
 }
 for(const invalid of [{mode:'ride'},{mode:'slide'},{livery:'industrial'},{cadillac:{steering:0,gear:'D'}}])
  assert.equal(explorerFrame({...bike,...invalid}),undefined);
 const buffer=new ExplorerBuffer();
 assert(buffer.push({...bike,hoverPatrol:alerts},100));
 assert.deepEqual(buffer.sample(101)?.hoverPatrol,alerts);
 assert(buffer.push({...bike,vehicle:'hoverbike',seq:2},200));
 assert.equal(buffer.sample(201)?.hoverPatrol,undefined);
 assert.equal(buffer.sample(201)?.vehicle,'hoverbike');
});
test('both bikes transmit the chosen rider and older packets use vehicle-specific defaults',()=>{
 for(const [vehicle,fallback] of [['patrol-hover','officer'],['hoverbike','hero']]){
  const packet={...frame(1),vehicle,mode:'hover'};
  assert.equal(explorerFrame(packet)?.bikeRider,fallback);
  for(const bikeRider of ['officer','hi-vis','hero']){
   const received=explorerFrame({...packet,bikeRider});
   assert.equal(received?.bikeRider,bikeRider);
   assert.equal(received?.hoverPatrol,undefined);
  }
  for(const bikeRider of ['maverick','',true,null,1,['officer'],{rider:'hero'}])
   assert.equal(explorerFrame({...packet,bikeRider}),undefined);
  for(const invalid of [{mode:'ride'},{mode:'slide'},{pilot:'professional'},{livery:'industrial'}])
   assert.equal(explorerFrame({...packet,bikeRider:'officer',...invalid}),undefined);
 }
 for(const vehicle of ['jetson','corleo','onewheel','patrol',undefined])
  assert.equal(explorerFrame({...frame(1),mode:'hover',vehicle,bikeRider:'hero'}),undefined);
 assert.equal(explorerFrame({...frame(1),vehicle:'patrol',bikeRider:'officer'}),undefined);
 assert.equal(explorerFrame({...frame(1),mode:'hover',vehicle:'hoverbike',bikeRider:'officer',hoverPatrol:{beacon:true,siren:2}}),undefined);
});
test('a remote rider switch keeps the same bike in motion and does not leak to other vehicles',()=>{
 const buffer=new ExplorerBuffer(),bike={mode:'hover',vehicle:'patrol-hover',hoverPatrol:{beacon:true,siren:1}};
 assert(buffer.push({...frame(1),...bike},100));
 assert.equal(buffer.sample(101)?.bikeRider,'officer');
 assert(buffer.push({...frame(2,10),...bike,bikeRider:'hi-vis'},200));
 const moving=buffer.sample(280);
 assert.equal(moving?.pose.x,5);
 assert.equal(moving?.bikeRider,'hi-vis');
 assert.deepEqual(moving?.hoverPatrol,bike.hoverPatrol);
 assert(buffer.push({...frame(3,15),mode:'hover',vehicle:'hoverbike'},300));
 assert.equal(buffer.sample(301)?.bikeRider,'hero');
 assert(buffer.push({...frame(4,15),mode:'hover',vehicle:'jetson',pilot:'professional'},400));
 assert.equal(buffer.sample(401)?.bikeRider,undefined);
});
test('only Jetson ONE can send flight tricks, with either pilot',()=>{
 const packet={...frame(1),mode:'hover',trick:{move:'front',progress:.4}};
 for(const vehicle of ['hoverbike','patrol-hover','onewheel','corleo','patrol','cadillac',undefined])
  assert.equal(explorerFrame({...packet,vehicle}),undefined);
 const jetson={...packet,vehicle:'jetson',pilot:'maverick',livery:'sport_blue'};
 assert.deepEqual(explorerFrame(jetson)?.trick,packet.trick);
 assert.deepEqual(explorerFrame({...jetson,pilot:'professional'})?.trick,packet.trick);
 assert.equal(explorerFrame({...jetson,hoverPatrol:{beacon:true,siren:2}}),undefined);
 assert.equal(explorerFrame({...jetson,mode:'ride'}),undefined);
 const pilot=new ExplorerBuffer();
 assert(pilot.push(jetson,100));
 assert(pilot.push({...frame(2),mode:'hover',vehicle:'patrol-hover'},200));
 assert.equal(pilot.sample(201)?.trick,undefined);
});
test('neither hoverbike can roll or flip even with valid patrol signals',()=>{
 for(const vehicle of ['hoverbike','patrol-hover']){
  const buffer=new ExplorerBuffer(),hoverPatrol=vehicle==='patrol-hover'?{siren:1,beacon:true}:undefined;
  const bike={...frame(1),mode:'hover',vehicle,hoverPatrol};
  assert(buffer.push(bike,100));
  for(const move of ['left','right','front','back']){
   assert.equal(buffer.push({...bike,seq:2,trick:{move,progress:.5}},200),false);
  }
  assert(buffer.push({...bike,seq:2},200));
  const sample=buffer.sample(280);
  assert.equal(sample?.trick,undefined);
  assert.deepEqual(sample?.hoverPatrol,hoverPatrol);
 }
});
test('Jetson rolls and flips accept bounded progress and discard untrusted extra fields',()=>{
 const packet=(trick:unknown)=>({...frame(1),mode:'hover',vehicle:'jetson',trick});
 for(const move of ['left','right','front','back'])for(const progress of [0,.5,1]){
  const update=packet({move,progress,heading:1});
  assert.deepEqual(explorerFrame(update)?.trick,{move,progress});
  assert.equal(explorerFrame({...update,vehicle:'hoverbike'}),undefined);
 }
 for(const trick of [null,false,[],{move:'spin',progress:0},{progress:0},{move:'left'},
  ...[NaN,Infinity,-.1,1.01,true,'0.1'].map(progress=>({move:'front',progress}))]){
  assert.equal(explorerFrame(packet(trick)),undefined);
 }
});
test('Jetson smoothly enters, completes and chains tricks without changing flight angles',()=>{
 const buffer=new ExplorerBuffer();
 function send(seq:number,move?:string,progress?:number){
  const trick=move?{move,progress}:undefined;
  assert(buffer.push({...frame(seq),mode:'hover',vehicle:'jetson',trick},seq*100));
 }
 send(1);send(2,'left',.25);send(3,'left',.75);send(4,'back',.25);send(5,'back',.75);send(6);
 const sample=(at:number)=>buffer.sample(at+130)?.trick;
 assert.deepEqual(sample(150),{move:'left',progress:.125});
 assert.deepEqual(sample(250),{move:'left',progress:.5});
 assert.deepEqual(sample(325),{move:'left',progress:.875});
 assert.deepEqual(sample(375),{move:'back',progress:.125});
 assert.deepEqual(sample(550),{move:'back',progress:.875});
 assert.equal(sample(600),undefined);
 assert.deepEqual(sample(200),{move:'left',progress:.25});
 assert.equal(buffer.sample(380)?.pose.groundRoll,0);
 assert.equal(buffer.sample(380)?.hoverPatrol,undefined);
});
