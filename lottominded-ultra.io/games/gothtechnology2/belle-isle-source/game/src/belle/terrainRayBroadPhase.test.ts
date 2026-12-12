import {panelObstacles,panelSweepQueries} from './cadillacAccess.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {ParkTerrain,inside,segment,type ParkMap,type Point} from './terrain.ts';

const map=JSON.parse(fs.readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8')) as ParkMap;
type Vec={x:number;y:number;z:number};
type Box=ParkTerrain['boxes'][number];

/** Brute-force reference from the original building narrow phase. All fixtures
 * are outside the mapped island so independently authored colliders cannot
 * conceal a missing building hit. Rider water checks are stubbed to dry land.
 * This reference has no spatial rejection. */
function exhaustiveBoxes(boxes:Box[],o:Vec,d:Vec,max:number,half:number){
 let hit=max+1;
 for(const b of boxes){
  if(Math.min(o.y,o.y+d.y*max)>2+b.height+.2||Math.max(o.y,o.y+d.y*max)<2)continue;
  let low=0,high=max;
  const axes=[[o.x,d.x,b.minX-half,b.maxX+half],[o.z,d.z,b.minZ-half,b.maxZ+half],[o.y,d.y,2,2+b.height]];
  for(const [p,v,lo,hi]of axes){
   if(Math.abs(v)<1e-7){if(p<lo||p>hi){low=max+1;break;}}
   else{const a=(lo-p)/v,c=(hi-p)/v;low=Math.max(low,Math.min(a,c));high=Math.min(high,Math.max(a,c));}
  }
  if(!(low<=high&&low<hit))continue;
  if(!b.points){hit=low;continue;}
  const end=Math.min(high,max),steps=Math.max(1,Math.ceil((end-low)/.15));
  for(let i=0;i<=steps;i++){
   const t=low+(end-low)*i/steps,x=o.x+d.x*t,z=o.z+d.z*t;
   if(inside(x,z,b.points)||b.points.some((p,j)=>j>0&&segment(x,z,b.points![j-1],p).d<=half)){hit=t;break;}
  }
 }
 return hit<=max?hit:null;
}

function same(actual:number|null,expected:number|null,label:string){
 assert.equal(actual,expected,label);
}

test('swept building bounds preserve exhaustive ray hits across polygons, padding and axes',()=>{
 const terrain=new ParkTerrain(map),boxes:Box[]=[];
 let seed=0x184813;
 const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2**32;};
 for(let i=0;i<120;i++){
  const x=100000+random()*200,z=100000+random()*200,w=.2+random()*12,l=.2+random()*12;
  const points:Point[]=[[x,z],[x+w,z],[x+w,z+l*.4],[x+w*.4,z+l*.4],[x+w*.4,z+l],[x,z+l],[x,z]];
  boxes.push({minX:x,maxX:x+w,minZ:z,maxZ:z+l,height:.1+random()*30,...(i%2?{points}:{})});
 }
 terrain.boxes=boxes;terrain.land=()=>true;
 for(let i=0;i<2500;i++){
  const o={x:99980+random()*240,y:random()*38,z:99980+random()*240};
  const d={x:i%9===0?0:random()*4-2,y:i%3===0?0:random()*2-1,z:i%7===0?0:random()*4-2};
  const max=i%17===0?0:random()*64,half=[0,.16,.4,1.35,4][i%5];
  const expected=exhaustiveBoxes(boxes,o,d,max,half);
  same(terrain.raycastObstacle(o,d,max,half),expected,'rider fixture '+i);
  same(terrain.raycastCamera(o,d,max,half),expected,'camera fixture '+i);
  same(terrain.raycastFlight(o,d,max,half),expected,'flight fixture '+i);
 }
});

test('bounds retain appended boxes, tangencies, endpoints and near-parallel directions',()=>{
 const terrain=new ParkTerrain(map);terrain.boxes=[];terrain.land=()=>true;
 const o={x:100000,y:4,z:100000},d={x:1,y:0,z:0};
 assert.equal(terrain.raycastCamera(o,d,4,.16),null);
 terrain.boxes.push({minX:100004,maxX:100010,minZ:99999,maxZ:100001,height:5});
 same(terrain.raycastCamera(o,d,4,.16),exhaustiveBoxes(terrain.boxes,o,d,4,.16),'appended wall');
 assert.notEqual(terrain.raycastCamera(o,d,4,.16),null);
 same(terrain.raycastObstacle(o,d,8),exhaustiveBoxes(terrain.boxes,o,d,8,.4),'default rider padding');
 same(terrain.raycastCamera(o,d,8),exhaustiveBoxes(terrain.boxes,o,d,8,.16),'default camera padding');
 same(terrain.raycastFlight(o,d,8),exhaustiveBoxes(terrain.boxes,o,d,8,1.35),'default flight padding');
 for(const delta of[-1e-10,0,1e-10])for(const half of[0,.16,.4,1.35]){
  const ray={x:100000,y:4,z:100001+half+delta};
  for(const direction of[{x:1,y:0,z:0},{x:1,y:0,z:1e-8},{x:1,y:0,z:-1e-8}]){
   same(terrain.raycastCamera(ray,direction,4-half+delta,half),exhaustiveBoxes(terrain.boxes,ray,direction,4-half+delta,half),'edge '+delta+'/'+half);
  }
 }
 for(const max of[-1,0,1e-10,4,8])for(const half of[-.2,0,.16]){
  same(terrain.raycastCamera(o,d,max,half),exhaustiveBoxes(terrain.boxes,o,d,max,half),'finite/negative parameters');
 }
});

test('the Cadillac swept query uses the original collision rays inside and outside its local bounds',()=>{
 const terrain=new ParkTerrain(map);
 const x=100000,z=100000;
 terrain.land=()=>true;
 terrain.boxes=[
  {minX:x+2,maxX:x+3,minZ:z-.8,maxZ:z+.8,height:4},
  {minX:x+12,maxX:x+16,minZ:z+9,maxZ:z+14,height:5},
 ];
 const local=terrain.footprintClearance(x,z,5);
 for(const origin of [{x,y:3,z},{x,y:3,z:z+10}]){
  for(const direction of [{x:1,y:0,z:0},{x:1,y:0,z:.3},{x:-1,y:0,z:0}]){
   for(const max of [0,2,4,16])for(const half of [0,.15,1.05]){
    assert.equal(local.raycast(origin,direction,max,half),terrain.raycastObstacle(origin,direction,max,half));
   }
  }
 }
 assert.equal(local.raycast({x,y:3,z},{x:1,y:0,z:0},4,1.05),x+2-1.05-x);
 terrain.raycastObstacle=()=>.625;
 assert.equal(local.raycast({x,y:3,z},{x:1,y:0,z:0},4,1.05),.625);
});

test('panel points preserve tangencies, remote walls, water, custom obstacles and new sweeps',()=>{
 const terrain=new ParkTerrain(map,true),x=100000,z=100000;
 terrain.land=()=>false;
 terrain.boxes=[{minX:x+2,maxX:x+3,minZ:z-1,maxZ:z+1,height:4},
  {minX:x+6.01,maxX:x+8,minZ:z-.5,maxZ:z+.5,height:2}];
 const local=terrain.footprintClearance(x,z,6),blocked=panelObstacles(terrain,x,z,6);
 assert.equal(blocked(x,z,.125),false);
 assert.equal(local(x,z,2,.125),false);
 for(const dx of [0,1.875-1e-10,1.875,1.875+1e-10,2,3,5.5,5.99,7,13])
  for(const dz of [-1,0,.5,1.001])for(const pad of [-.1,0,.125,1,8])
   assert.equal(blocked(x+dx,z+dz,pad),terrain.obstructed(x+dx,z+dz,pad));
 terrain.boxes.push({minX:x-.1,maxX:x+.1,minZ:z-.1,maxZ:z+.1,height:2});
 assert.equal(panelObstacles(terrain,x,z,6)(x,z,.125),true);
 terrain.obstructed=()=>true;
 assert.equal(blocked(x-3,z,.125),true);
});

test('scoped monument checks preserve hits at the sweep boundary and use the full queries outside it',()=>{
 const terrain=new ParkTerrain(map,true),x=100000,z=100000;
 terrain.land=()=>true;
 terrain.boxes=[];
 terrain.monuments.splice(0,terrain.monuments.length,
  {x:x+4,z,radius:.75,height:2},
  {x:x+6.5,z,radius:1,height:2},
  {x:x+8,z:z+3,radius:.4,height:2},
  {x:x-12,z:z-2,radius:1,height:2});
 const local=panelSweepQueries(terrain,x,z,6);
 for(const dx of [-12,-4,0,4,5.5,6,6.5,8]){
  for(const dz of [-2,0,.75,.75+1e-9,1,3]){
   for(const half of [0,.15,1]){
    assert.equal(local.obstructed(x+dx,z+dz,half),terrain.obstructed(x+dx,z+dz,half));
    for(const max of [.02,1,5,12]){
     const origin={x:x+dx,y:3,z:z+dz};
     for(const direction of [{x:1,y:0,z:0},{x:-1,y:0,z:0},{x:.6,y:.01,z:.8}]){
      assert.equal(local.raycast(origin,direction,max,half),terrain.raycastObstacle(origin,direction,max,half));
     }
    }
   }
  }
 }
 assert.equal(local.raycast({x,y:3,z:z+.75},{x:1,y:0,z:0},5,0),4);
 assert.equal(local.obstructed(x+5.6,z,0),true);
 terrain.obstructed=()=>true;
 assert.equal(local.obstructed(x,z,0),true);
});

test('a parked panel skips empty collision grids and still hits a fence across a cell boundary',()=>{
 const x=100000,z=100000;
 const terrain=new ParkTerrain({...map,facilities:{version:1,sites:[],gates:[],notes:'',
  fences:[{id:'panel-edge-fence',a:[x+.2,z-2],b:[x+.2,z+2],style:'stone',height:2}]}},true);
 terrain.land=()=>true;
 terrain.boxes=[];
 const origin={x:x-1,y:3,z},direction={x:1,y:0,z:0};
 assert.equal(terrain.facilities.hasPanelCandidates(x-2,z,3),true);
 assert.equal(terrain.facilities.hasPanelCandidates(x-5,z,3),false);
 const reaching=panelSweepQueries(terrain,x-2,z,3);
 assert.equal(reaching.obstructed(x-.01,z,.1),true);
 assert.equal(reaching.raycast(origin,direction,1.75,.1),terrain.raycastObstacle(origin,direction,1.75,.1));
 assert.ok(reaching.raycast(origin,direction,1.75,.1)!==null);
 const empty=panelSweepQueries(terrain,x-5,z,3);
 assert.equal(empty.obstructed(x-5,z,.1),false);
 assert.equal(empty.raycast({x:x-5,y:3,z},direction,1,.1),null);
 assert.equal(empty.obstructed(x-.01,z,.1),true);
 assert.equal(empty.raycast(origin,direction,1.75,.1),reaching.raycast(origin,direction,1.75,.1));
 terrain.facilities.blocked=()=>true;
 terrain.facilities.ray=()=>.125;
 const custom=panelSweepQueries(terrain,x-5,z,3);
 assert.equal(custom.obstructed(x-5,z,.1),true);
 assert.equal(custom.raycast({x:x-5,y:3,z},direction,1,.1),.125);
});

test('panel footprint rejects only unreachable landmarks and rail slabs',()=>{
 const terrain=new ParkTerrain(map,true);
 const centers=[[651.777,1236.503],[100000,100000],...terrain.lagoonRails.map(b=>b.a)];
 for(const building of [map.aquarium,map.dossin])if(building)centers.push(building.center);
 for(const [x,z] of centers){
  const scoped=panelSweepQueries(terrain,x,z,6);
  for(const dx of [-5.8,-2,0,2,5.8])for(const dz of [-4,0,4])for(const half of [0,.1,.8]){
   const origin={x:x+dx,y:3,z:z+dz};
   assert.equal(scoped.obstructed(origin.x,origin.z,half),terrain.obstructed(origin.x,origin.z,half));
   for(const [direction,max] of [[{x:.8,y:0,z:.6},.12],[{x:0,y:1,z:0},3],[{x:.02,y:0,z:0},18]] as const){
    assert.equal(scoped.raycast(origin,direction,max,half),terrain.raycastObstacle(origin,direction,max,half));
   }
  }
 }
});
