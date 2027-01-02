import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {clubLocal,clubWorld,CLUB_PIERS,clubPierDeck,clubQuay} from './boatClubPlan.ts';
import {clockWorld,clockLocal,clockHillHeight,floralClock} from './activitiesPlan.ts';
import {aquariumWorld,aquariumLocal,aquariumFloor} from './aquarium.ts';
import {YACHT,yachtWorld,yachtLocal,yachtDeck,yachtFloor,yachtInside} from './yachtClub.ts';

const aquarium=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8')).aquarium;
const around=(...edges)=>edges.flatMap(edge=>[edge-1e-7,edge,edge+1e-7]);

test('Boat Club deck and quay retain their local edges and padded queries',()=>{
 for(const m of [0,.35,75]){
  for(const d of CLUB_PIERS){
   for(const u of around(d.u-d.width/2-m,d.u,d.u+d.width/2+m)){
    for(const v of around(d.v-d.length/2-m,d.v,d.v+d.length/2+m)){
     const p=clubWorld(u,v),a=clubLocal(p.x,p.z);
     const expected=CLUB_PIERS.some(q=>Math.abs(a.u-q.u)<=q.width/2+m&&Math.abs(a.v-q.v)<=q.length/2+m);
     assert.equal(clubPierDeck(p.x,p.z,m),expected);
    }
   }
  }
  for(const x of around(-34-m,0,28+m))for(const z of around(-30-m,0,14.2+m)){
   const p=clubWorld(x,z),{u,v}=clubLocal(p.x,p.z);
   assert.equal(clubQuay(p.x,p.z,m),u>=-34-m&&u<=28+m&&v>=-30-m&&v<=14.2+m);
  }
 }
});

test('Yacht Club pier ends, hall edges and stair heights retain their local tests',()=>{
 for(const m of [0,.35,160])for(const pier of YACHT.piers){
  for(const x of around(pier.u-pier.width/2-m,pier.u,pier.u+pier.width/2+m)){
   for(const z of around(pier.end-m,pier.start+m)){
    const p=yachtWorld(x,z),{u,v}=yachtLocal(p.x,p.z);
    const expected=YACHT.piers.some(d=>Math.abs(u-d.u)<d.width/2+m&&v>=d.end-m&&v<=d.start+m);
    assert.equal(yachtDeck(p.x,p.z,m),expected);
    if(!m)assert.equal(yachtFloor(p.x,p.z),expected?2:null);
   }
  }
 }
 const t=YACHT.stairs;
 for(const x of around(-55,t.u1,t.u0,67))for(const z of around(-21,t.v-t.width/2,t.v,t.v+t.width/2,26)){
  const p=yachtWorld(x,z),{u,v}=yachtLocal(p.x,p.z);
  const floor=u<=t.u1?t.high:u<t.u0&&Math.abs(v-t.v)<t.width/2?t.low+(t.high-t.low)*(t.u0-u)/(t.u0-t.u1):2;
  assert.equal(yachtFloor(p.x,p.z),yachtInside(p.x,p.z)?floor:null);
 }
});

test('Browser-only boarding ramps include the separate Boat Club pier',async()=>{
 const previous=Object.getOwnPropertyDescriptor(globalThis,'location');
 let ports;
 try{
  if(!previous)globalThis.location=new URL('https://localhost/');
  ports=await import('./yachtClub.ts?ports');
 }finally{if(!previous)delete globalThis.location;}
 const boat=CLUB_PIERS[1],marina=YACHT.piers[1];
 for(const remote of [true,false])for(const x of around(-.89,0,.89))for(const v of around(-3.28,2.36,4.63,4.82)){
  const p=remote?clubWorld(boat.u-x,boat.v+boat.length/2+4.8-v):yachtWorld(marina.u+x,marina.end-4.8+v);
  const q=remote?clubLocal(p.x,p.z):yachtLocal(p.x,p.z);
  const a=remote?boat.u-q.u:q.u-marina.u,b=remote?boat.v+boat.length/2+4.8-q.v:q.v-marina.end+4.8;
  const onRamp=Math.abs(a)<.89&&b>=-3.28&&b<=4.82;
  assert.equal(ports.yachtDeck(p.x,p.z),onRamp||yachtDeck(p.x,p.z));
  const height=.45+Math.min(1,Math.max(0,(b-2.36)/2.27))*((remote?.87:2)-.45);
  assert.equal(ports.yachtFloor(p.x,p.z),onRamp?height:yachtFloor(p.x,p.z));
 }
});

test('Clock hill matches its offset ellipse at every sampled edge',()=>{
 const c=floralClock;
 for(let i=0;i<64;i++)for(const r of [0,...around(1),10]){
  const angle=i*Math.PI/32;
  const [x,z]=clockWorld(r*c.hillWidth*Math.cos(angle),c.hillOffset+r*c.hillDepth*Math.sin(angle));
  const [u,v]=clockLocal(x,z),rho=(u/c.hillWidth)**2+((v-c.hillOffset)/c.hillDepth)**2;
  assert.equal(clockHillHeight(x,z),rho<1?2+c.hillRise*(1-rho)**2:2);
 }
});

test('Aquarium stair and landing heights retain authored tread boundaries',()=>{
 const s=aquarium.stairs;
 const edges=[s.outsideStart,s.landingStart,s.landingEnd,s.insideEnd];
 for(let i=1;i<s.count;i++)edges.push(s.outsideStart+i*s.tread,s.landingEnd+i*s.tread);
 for(const x of around(-s.width/2,0,s.width/2))for(const z of around(...edges)){
  const p=aquariumWorld(aquarium,x,z),{u,v}=aquariumLocal(aquarium,p.x,p.z);
  let height=null;
  if(Math.abs(u)<=s.width/2&&v>=s.outsideStart&&v<=s.insideEnd){
   const n=v<s.landingStart?Math.min(s.count,Math.floor((v-s.outsideStart+1e-8)/s.tread)+1):
    v<=s.landingEnd?s.count:Math.max(0,s.count-1-Math.floor((v-s.landingEnd+1e-8)/s.tread));
   height=2+s.rise*n;
  }
  assert.equal(aquariumFloor(aquarium,p.x,p.z),height);
 }
 assert.equal(aquariumFloor({...aquarium,stairs:undefined},...aquarium.center),null);
});

test('Distant bridge coordinates retain the same default support',()=>{
 for(const [x,z] of [[0,0],[0,800],[1e4,-1e4],[-1e4,1e4]]){
  assert.equal(clubPierDeck(x,z),false);
  assert.equal(clubQuay(x,z),false);
  assert.equal(yachtDeck(x,z),false);
  assert.equal(yachtFloor(x,z),null);
  assert.equal(clockHillHeight(x,z),2);
  assert.equal(aquariumFloor(aquarium,x,z),null);
 }
});
