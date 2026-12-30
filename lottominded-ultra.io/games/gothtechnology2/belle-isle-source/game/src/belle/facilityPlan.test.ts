import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import {ParkTerrain,segment,type ParkMap} from './terrain.ts';import {FacilityCollision,facilityPlan} from './facilityPlan.ts';
const map=JSON.parse(fs.readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8')) as ParkMap,plan=facilityPlan(map),terrain=new ParkTerrain(map);
test('an empty panel cell does not hide a fence beyond its left edge',()=>{
 const collision=new FacilityCollision({...map,facilities:{version:1,sites:[],gates:[],notes:'',
  fences:[{id:'edge',a:[-32.25,8],b:[-32.25,12],height:2,style:'stone'}]}});
 const o={x:-31,y:3,z:10},d={x:-1,y:0,z:0};
 assert.equal(collision.blocked(o.x,o.z,.1),false);
 assert.equal(collision.ray(o,d,.5,.1),null);
 assert.equal(collision.blocked(-32,10,.1),true);
 assert.equal(collision.ray(o,d,1,.1),collision.ray(o,d,2,.1));
 assert.ok(collision.ray(o,d,1,.1)!==null);
 assert.equal(collision.ray({...o,y:5},d,2,.1),null);
});
test('mapped facilities include shelters, restrooms, sheds and gates without duplicate footprints',()=>{const s=map.facilities!.sites;assert.equal(s.length,new Set(s.map(s=>s.id)).size);assert(s.filter(s=>s.kind==='shelter').length>=20);assert(s.filter(s=>s.kind==='restroom').length>=8);assert(s.filter(s=>s.kind==='shed').length>=2);assert(map.facilities!.gates.length>15);assert(s.every(s=>map.buildings.some(b=>b.id===s.id)));});
test('shelters have open centers and their support posts collide',()=>{for(const s of plan.shelters){assert(!terrain.facilities.blocked(...s.site.center,.32),s.site.name+' center');assert(!terrain.boxes.some(b=>b.points===s.site.points));for(const p of s.posts)assert(terrain.facilities.blocked(...p,.32),s.site.name+' post');}});
test('new fences keep mapped road and pedestrian centerlines clear',()=>{const fences=new FacilityCollision({...map,facilities:{...map.facilities!,sites:[],gates:[]}});for(const r of map.roads)for(let i=1;i<r.points.length;i++){const a=r.points[i-1],b=r.points[i],l=Math.hypot(b[0]-a[0],b[1]-a[1]),steps=Math.ceil(l/1.2);for(let j=0;j<=steps;j++){const x=a[0]+(b[0]-a[0])*j/steps,z=a[1]+(b[1]-a[1])*j/steps;assert(!fences.blocked(x,z,.35),'route '+r.id+' at '+x+','+z);}}});
test('open gates do not block their center, and fence raycasts stop at visible height',()=>{const gates=new FacilityCollision({...map,facilities:{...map.facilities!,sites:[],fences:[]}});for(const g of map.facilities!.gates)assert(!gates.blocked(...g.p,.4),g.id);const sample={...map,facilities:{version:1,sites:[],gates:[],notes:'test',fences:[{id:'test',a:[0,0] as [number,number],b:[5,0] as [number,number],height:1.25,style:'iron' as const}]}};const c=new FacilityCollision(sample);assert(c.ray({x:2,y:3,z:-3},{x:0,y:0,z:1},6,.3)!<3);assert.equal(c.ray({x:2,y:4,z:-3},{x:0,y:0,z:1},6,.3),null);});
