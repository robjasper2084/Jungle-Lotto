import {InstancedBufferAttribute} from 'three';
import {refreshCardWeights,treeCardRange,treeCardWeight} from './treeCardRange.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import {NatureSpatialIndex,selectedPlantPools} from './natureSpatialIndex.ts';
const square=(p:{x:number;z:number},x:number,z:number)=>(p.x-x)**2+(p.z-z)**2;
function fixtures(){
 let state=208416;const random=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296);
 const all=Array.from({length:6500},(_,i)=>({i,id:i%9===0?'rock_1':'maple',x:Math.round((-450+random()*4450)*1000)/1000,z:Math.round((-750+random()*2450)*1000)/1000}));
 all.push({i:6500,id:'maple',x:-.1,z:-.1},{i:6501,id:'rock_1',x:-.1,z:-.1});
 return all;
}
test('spatial lookup returns identical exact-radius plants in original source order',()=>{
 const all=fixtures(),index=new NatureSpatialIndex(all);
 for(const [x,z,r] of [[0,0,.2],[-.1,-.1,.0001],[-450,150,75],[2136,300,140],[3700,-500,240],[-1000,-400,500],[0,0,1300],[6000,6000,30]]){
  const old=all.filter(p=>square(p,x,z)<r*r);
  const now=index.within(x,z,r);
  assert.deepEqual(now.map(p=>p.i),old.map(p=>p.i),[x,z,r].join(':'));
  for(const p of now)assert.strictEqual(p,all[p.i]);
 }
});
test('original distance-sort and rock radius yield exactly the same LOD selections',()=>{
 const all=fixtures(),trees=all.filter(p=>p.id==='maple');
 const treeIndex=new NatureSpatialIndex(trees),groundIndex=new NatureSpatialIndex(all);
 for(const [x,z,treeRadius,groundRadius,cap] of [[0,0,140,75,560],[-320,300,105,55,360],[3800,300,75,35,160],[0,0,96,96,48]]){
  const sorter=(a:{x:number;z:number},b:{x:number;z:number})=>square(a,x,z)-square(b,x,z);
  const oldTrees=trees.filter(p=>square(p,x,z)<treeRadius**2).sort(sorter).slice(0,48);
  const newTrees=treeIndex.within(x,z,treeRadius).sort(sorter).slice(0,48);
  assert.deepEqual(newTrees.map(p=>p.i),oldTrees.map(p=>p.i));
  const limit=(p:{id:string})=>(p.id.startsWith('rock')?groundRadius*1.65:groundRadius)**2;
  const oldGround=all.filter(p=>square(p,x,z)<limit(p)).sort(sorter).slice(0,cap);
  const newGround=groundIndex.within(x,z,groundRadius*1.65).filter(p=>square(p,x,z)<limit(p)).sort(sorter).slice(0,cap);
  assert.deepEqual(newGround.map(p=>p.i),oldGround.map(p=>p.i));
 }
});
test('zero radius, invalid coordinates, boundary exclusion and duplicate positions are stable',()=>{
 const points=[{x:0,z:0},{x:3,z:4},{x:6,z:8}],i=new NatureSpatialIndex(points,4);
 assert.deepEqual(i.within(0,0,5),[points[0]]);
 assert.deepEqual(i.within(0,0,5.000001),[points[0],points[1]]);
 for(const x of [NaN,Infinity])assert.deepEqual(i.within(x,0,20),[]);
 assert.deepEqual(i.within(0,0,0),[]);
 assert.throws(()=>new NatureSpatialIndex(points,0),/Invalid nature cell/);
 assert.throws(()=>new NatureSpatialIndex([{x:NaN,z:0}]),/Invalid nature placement/);
});

test('near draw slots preserve plan order after distance selection, ties and clipping',()=>{
 const all=fixtures();
 const tied=Array.from({length:70},(_,i)=>({i:all.length+i,id:i%3?'maple':'rock_1',x:4,z:3}));
 all.push(...tied);
 const index=new NatureSpatialIndex(all);
 for(const [x,z,r,cap] of [[0,0,140,48],[-202,376,105,36],[42,63,75,20],[0,0,5,20],[0,0,5.1,23],[23,34,290,560],[1e4,1e4,10,12]]){
  const candidates=index.within(x,z,r);
  const selected=new Set(candidates.slice().sort((a,b)=>square(a,x,z)-square(b,x,z)).slice(0,cap));
  const groups=selectedPlantPools(candidates,selected);
  for(const id of ['maple','rock_1','unused']){
   const actual=groups.get(id)??[],expected=all.filter(p=>p.id===id&&selected.has(p));
   assert.equal(actual.length,expected.length);
   for(let i=0;i<actual.length;i++)assert.strictEqual(actual[i],expected[i]);
  }
 }
});

test('separate tree and ground plans cannot alias slots with equal IDs and positions',()=>{
 const tree={id:'same',x:4,z:1},ground={...tree};
 const both=new Set([ground,tree]);
 assert.strictEqual(selectedPlantPools([tree],both).get(tree.id)?.[0],tree);
 assert.strictEqual(selectedPlantPools([ground],both).get(ground.id)?.[0],ground);
 assert.equal(selectedPlantPools([tree],new Set([ground])).size,0);
 assert.equal(selectedPlantPools([],both).size,0);
});

test('card refresh preserves camera and horizon boundaries and signals only actual Float32 changes',()=>{
 for(const [split,flight,ultra] of [[false,false,false],[true,false,false],[false,true,false],[false,false,true]]){
  const range=treeCardRange(7,split,false,false,flight,ultra)!;
  for(const horizon of [850,1300,1550,2100,Infinity]){
   const plants=[0,range.start,range.end,(range.start+range.end)/2,Number.isFinite(horizon)?horizon:5000]
    .flatMap(r=>[-1,-1e-8,0,1e-8,1].flatMap(delta=>[{x:r+delta,z:0},{x:0,z:r+delta}]));
   const weights=new Float32Array(plants.length),attr=new InstancedBufferAttribute(weights,1);
   for(const [x,z] of [[0,0],[0,0],[222,401],[307,555],[265,467],[602,1087],[-120,512],[0,0]]){
    const expected=Float32Array.from(plants,p=>treeCardWeight(Math.sqrt((p.x-x)**2+(p.z-z)**2),range,horizon));
    const changed=expected.some((value,i)=>value!==weights[i]);
    const version=attr.version;
    const first=expected.findIndex((value,i)=>value!==weights[i]);
    let end=expected.length;
    while(end>0&&expected[end-1]===weights[end-1])end--;
    assert.equal(refreshCardWeights(attr,plants,x,z,range,horizon),changed);
    assert.deepEqual(new Uint32Array(weights.buffer),new Uint32Array(expected.buffer));
    assert.equal(refreshCardWeights(attr,plants,x,z,range,horizon),false);
    assert.equal(attr.version,version+Number(changed));
    assert.deepEqual(attr.updateRanges,changed?[{start:first,count:end-first}]:[]);
    attr.clearUpdateRanges();
   }
  }
 }
});

test('a hidden crown card keeps every dirty slot until the renderer uploads it',()=>{
 const attr=new InstancedBufferAttribute(new Float32Array(6),1);
 const range=treeCardRange(7,false,false,false)!;
 const rows=[0,10,235,25,20,0].map(x=>({x,z:0}));
 assert.equal(refreshCardWeights(attr,rows,0,0,range,1300),true);
 assert.deepEqual(attr.updateRanges,[{start:2,count:1}]);
 rows[4].x=190;
 assert.equal(refreshCardWeights(attr,rows,0,0,range,1300),true);
 assert.deepEqual(attr.updateRanges,[{start:2,count:3}]);
 assert.equal(refreshCardWeights(attr,rows,0,0,range,1300),false);
 assert.deepEqual(attr.updateRanges,[{start:2,count:3}]);
 rows[1].x=180;
 refreshCardWeights(attr,rows,0,0,range,1300);
 assert.deepEqual(attr.updateRanges,[{start:1,count:4}]);
 assert.equal(attr.version,3);
 attr.clearUpdateRanges();
 rows[2].x=12;
 refreshCardWeights(attr,rows,0,0,range,1300);
 assert.deepEqual(attr.updateRanges,[{start:2,count:1}]);
});
