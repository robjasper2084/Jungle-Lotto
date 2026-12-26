import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import pc from '../game/node_modules/polygon-clipping/dist/polygon-clipping.esm.js';
import {makePavementPlan,corridorPolygons,smoothCorridorPoints,unionAll} from './pavement-plan.mjs';
const terrain={bridge:()=>({active:false})},road=(id,points,width,foot=false,surface='asphalt')=>({id,points,width,foot,surface}),area=polys=>polys.reduce((s,p)=>s+p.reduce((a,r,i)=>a+(i?-1:1)*Math.abs(r.reduce((v,q,j)=>{const n=r[(j+1)%r.length];return v+q[0]*n[1]-q[1]*n[0];},0)/2),0),0);
const plan=m=>makePavementPlan({roads:[],areas:[],...m},terrain);
test('a museum corridor remains pedestrian concrete rather than a six-metre asphalt strip',()=>{const p=plan({roads:[{...road('corridor',[[0,0],[12,0]],6.3),highway:'corridor',surfaceEvidence:'Material inferred from route type'}]});assert.equal(p.length,1);assert.equal(p[0].kind,'concrete');assert.ok(area(p[0].polygons)<33);});
test('plaza removes path strips while actual road crossing remains connected',()=>{const plaza=[[-8,-8],[8,-8],[8,8],[-8,8],[-8,-8]],p=plan({roads:[road('walk',[[-12,0],[12,0]],2,true,'ground'),road('road',[[0,-20],[0,20]],6)],areas:[{kind:'pedestrian',points:plaza}]});for(let i=0;i<p.length;i++)for(let j=i+1;j<p.length;j++)assert.ok(area(pc.intersection(p[i].polygons,p[j].polygons))<1e-7);assert.ok(area(pc.intersection(p.find(s=>s.kind==='gravel').polygons,[plaza]))<1e-7);assert.ok(area(pc.intersection(p.find(s=>s.kind==='asphalt').polygons,[plaza]))>95);});
test('bounded shared miters seal a bend and crossing without missing corners',()=>{const polygons=unionAll([...corridorPolygons([[0,0],[0,10],[10,10]],4),...corridorPolygons([[-8,5],[8,5]],4)]);assert.equal(polygons.length,1);assert.equal(polygons[0].length,1);assert.ok(area(pc.intersection(polygons,[[[-1,9],[1,9],[1,11],[-1,11],[-1,9]]]))>3.99);});
test('bridge layer does not punch a hole in a path underneath',()=>{const p=plan({roads:[{...road('deck',[[-10,0],[10,0]],4),bridge:true},road('under',[[0,-10],[0,10]],3,true,'concrete')]});assert.ok(area(pc.intersection(p[0].polygons,p[1].polygons))>11.9);assert.notEqual(p[0].level,p[1].level);});
test('sampled Belle Isle road and path junctions have a single ground material',()=>{const map=JSON.parse(fs.readFileSync(new URL('../game/public/belle/map.json',import.meta.url))),p=plan(map).filter(s=>s.level==='ground');
 const inside=(q,r)=>{let yes=false;for(let i=0,j=r.length-1;i<r.length;j=i++){const a=r[i],b=r[j];if((a[1]>q[1])!==(b[1]>q[1])&&q[0]<(b[0]-a[0])*(q[1]-a[1])/(b[1]-a[1])+a[0])yes=!yes;}return yes;};
 const polygons=p.flatMap(part=>part.polygons.map(r=>({r,kind:part.kind,minX:Math.min(...r[0].map(q=>q[0])),maxX:Math.max(...r[0].map(q=>q[0])),minZ:Math.min(...r[0].map(q=>q[1])),maxZ:Math.max(...r[0].map(q=>q[1]))})));
 let samples=0;for(const road of map.roads)if(!road.bridge)for(let i=1;i<road.points.length;i++){const a=road.points[i-1],b=road.points[i];for(const f of [.13,.51,.87]){const q=[a[0]+(b[0]-a[0])*f+.0037,a[1]+(b[1]-a[1])*f+.0019],hits=polygons.filter(p=>q[0]>p.minX&&q[0]<p.maxX&&q[1]>p.minZ&&q[1]<p.maxZ&&inside(q,p.r[0])&&!p.r.slice(1).some(h=>inside(q,h)));assert.ok(hits.length<=1,'Overlapping surfaces at '+q+' '+hits.map(h=>h.kind));samples++;}}
 assert.ok(samples>10000);assert.equal(map.roads.find(r=>r.id==='658420549').foot,true);
});

test('pavement stops at authored stairs and buildings instead of covering their floors',()=>{const map=JSON.parse(fs.readFileSync(new URL('../game/public/belle/map.json',import.meta.url))),c=map.aquarium,s=c.stairs,world=(u,v)=>[c.center[0]+Math.cos(c.yaw)*u-Math.sin(c.yaw)*v,c.center[1]-Math.sin(c.yaw)*u-Math.cos(c.yaw)*v],ring=[world(-s.width/2+.02,s.outsideStart+.02),world(s.width/2-.02,s.outsideStart+.02),world(s.width/2-.02,s.insideEnd-.02),world(-s.width/2+.02,s.insideEnd-.02)];ring.push(ring[0]);const p=plan(map);for(const part of p)assert.ok(area(pc.intersection(part.polygons,[ring]))<1e-7);});


test('open picnic shelter retains its path but enclosed shelters still remove exterior paving',()=>{
 const footprint=[[-4,-4],[4,-4],[4,4],[-4,4],[-4,-4]];
 const source={roads:[road('path',[[-10,0],[10,0]],2,true,'concrete')],buildings:[{id:'open',points:footprint}],facilities:{sites:[{id:'open',kind:'shelter'}]}};
 const open=plan(source);assert(area(pc.intersection(open[0].polygons,[footprint]))>15.9);
 const enclosed=plan({...source,buildings:[{id:'107202856',points:footprint}],facilities:{sites:[{id:'107202856',kind:'shelter'}]}});
 assert(area(pc.intersection(enclosed[0].polygons,[footprint]))<1e-7);
});

test('actual trail 1119933394 remains paved under the mapped open shelter',()=>{
 const m=JSON.parse(fs.readFileSync(new URL('../game/public/belle/map.json',import.meta.url))),parts=plan(m);
 const probe=[[[3462.6,435.8],[3463.0,435.8],[3463.0,436.2],[3462.6,436.2],[3462.6,435.8]]];
 assert(parts.reduce((sum,p)=>sum+area(pc.intersection(p.polygons,probe)),0)>.159);
});

test('visual road fillets round the rendering at a bend but do not rewrite mapped points',()=>{
 const original=[[0,0],[0,12],[12,12]],before=structuredClone(original),visual=smoothCorridorPoints(original,6);
 assert.deepEqual(original,before);assert.deepEqual(visual[0],original[0]);assert.deepEqual(visual.at(-1),original.at(-1));
 assert(visual.length>original.length);
 assert(visual.some(p=>p[0]>0&&p[0]<1&&p[1]>11&&p[1]<12));
 for(const p of visual)assert(p.every(Number.isFinite));
});
test('closed loops, hairpins and straight road endpoints retain their original shape',()=>{
 const closed=[[0,0],[0,20],[20,20],[20,0],[0,0]],tight=[[0,0],[0,10],[.1,0]];
 assert.deepEqual(smoothCorridorPoints(closed,6),closed);
 assert.deepEqual(smoothCorridorPoints(tight,6),tight);
 assert.deepEqual(smoothCorridorPoints([[0,0],[0,12]],8),[[0,0],[0,12]]);
});

import {islandLandingFrame,cutIslandLandingFlatLand,repairIslandLandingPavement} from './island-landing-repair.mjs';

test('MacArthur island caps are clipped to the upper apron, not lifted over the authored deck or lower trail',()=>{
 const map={bridge:{a:[0,0],b:[0,100],length:100,width:26}},frame=islandLandingFrame(map.bridge);
 const vertices=[[-.6,-2,2.065],[-.6,2,2.065],[.2,0,6.065],[-20,-2,2.065],[-21,0,2.065],[-20,2,2.065]];
 const raw=Float32Array.from(vertices.flatMap(([s,w,y])=>{const [x,z]=frame.world(s,w);return [x,y,z,0,1,0,x/8,z/8]}));
 const part={kind:'asphalt',offset:0,vertices:6,indices:[0,1,2,3,4,5],ranges:[]},meta={version:1,stride:8,groups:[part],triangles:2,bytes:raw.byteLength};
 const fixed=repairIslandLandingPavement(map,meta,new Uint8Array(raw.buffer)),p=fixed.meta.groups[0];
 const v=new Float32Array(fixed.bytes.buffer);assert.equal(fixed.repairs[0].affected,1);
 assert.deepEqual(p.indices.slice(-3),[3,4,5],'the lower trail keeps its original indices');
 assert.deepEqual(v.slice(24,48),raw.slice(24,48),'the lower trail keeps its original packed bits');
 assert(p.indices.slice(0,-3).every(i=>v[i*8+1]>5.9&&frame.local(v[i*8],v[i*8+2])[0]>=-1e-4));
 assert.equal(repairIslandLandingPavement(map,fixed.meta,fixed.bytes).repairs.length,0);
});

const banksArea=2*10*(26-13.75);
function checkBanks(flat,world){
 const rectangle=(left,right)=>[[0,left],[-10,left],[-10,right],[0,right],[0,left]].map(p=>world(...p));
 for(const sign of [-1,1]){
  const tab=rectangle(sign*13.75,sign*26);
  assert.ok(area(pc.intersection(flat,[tab]))<1e-6,'no second layer beneath a rounded shoulder');
 }
 const trail=rectangle(-13.75,13.75);
 assert.ok(Math.abs(area(pc.intersection(flat,[trail]))-275)<1e-6,'the flat underpass is continuous');
}

test('MacArthur landing replaces one flat footprint without removing unrelated land or opening a water hole',()=>{
 const map={bridge:{a:[0,0],b:[0,100],length:100,width:26}},outer=[[-100,50],[100,50],[100,250],[-100,250],[-100,50]];
 const original=[[outer]],result=cutIslandLandingFlatLand(map,original);
 assert.equal(result[0].length,2);assert.equal(original[0].length,1);
 assert.equal(result[0][0],outer);assert.ok(Math.abs(area(original)-area(result)-110*76-banksArea)<1e-6);
 for(const sign of [-1,1]){
  const pond=[[17,93],[17,95],[18,95],[18,93],[17,93]].map(([x,z])=>[sign*x,z]);
  assert.throws(()=>cutIslandLandingFlatLand(map,[[outer,pond]]),/uninterrupted dry-land/);
 }
 const island=JSON.parse(fs.readFileSync(new URL('../game/public/belle/map.json',import.meta.url)));
 const dry=JSON.parse(fs.readFileSync(new URL('../game/public/belle/beach-land.json',import.meta.url)));
 const frame=islandLandingFrame(island.bridge),footprint=[[0,-38],[110,-38],[110,38],[0,38],[0,-38]].map(p=>frame.world(...p));
 assert.ok(area(pc.intersection(dry,[footprint]))<1e-6,'no redundant flat ground beneath the actual island ramp');
 checkBanks(dry,frame.world);
});

test('the committed real pavement has no lower cap references or metre-high short triangles at the abutment',()=>{
 const map=JSON.parse(fs.readFileSync(new URL('../game/public/belle/map.json',import.meta.url))),frame=islandLandingFrame(map.bridge);
 const meta=JSON.parse(fs.readFileSync(new URL('../game/public/belle/pavement.json',import.meta.url))),raw=Uint8Array.from(fs.readFileSync(new URL('../game/public/belle/pavement.bin',import.meta.url)));
 assert.equal(repairIslandLandingPavement(map,meta,raw).repairs.length,0,'pack is already corrected, not repaired during gameplay');
 let examined=0;
 for(const p of meta.groups){
  const v=new Float32Array(raw.buffer,raw.byteOffset+p.offset,p.vertices*8);
  for(let i=0;i<p.indices.length;i+=3){
   const points=p.indices.slice(i,i+3).map(j=>[v[j*8],v[j*8+1],v[j*8+2]]);
   const local=points.map(q=>frame.local(q[0],q[2]));
   if(Math.max(...local.map(q=>q[0]))<=-5||Math.min(...local.map(q=>q[0]))>=8||Math.min(...local.map(q=>Math.abs(q[1])))>=18)continue;
   const dy=Math.max(...points.map(q=>q[1]))-Math.min(...points.map(q=>q[1]));
   const edge=Math.max(...points.flatMap(a=>points.map(b=>Math.hypot(a[0]-b[0],a[2]-b[2]))));
   assert(!(dy>2&&edge<1),'unrepaired pavement cliff');examined++;
  }
 }
 assert(examined>100,'real landing triangles were exercised');
});

import {cutMainlandLandingFlatLand} from '../game/src/belle/mainlandLanding.ts';
import {repairMainlandLandingPavement} from './island-landing-repair.mjs';

test('Jefferson graded approach replaces only its one flat owner; collision source is immutable',()=>{
 const map=JSON.parse(fs.readFileSync(new URL('../game/public/belle/map.json',import.meta.url)));
 const district=JSON.parse(fs.readFileSync(new URL('../game/src/belle/detroitDistricts.json',import.meta.url)));
 const extension=JSON.parse(fs.readFileSync(new URL('../game/src/belle/jeffersonExtension.json',import.meta.url)));
 const flat=[...district.flat,...extension.flat],before=JSON.stringify(flat),fixed=cutMainlandLandingFlatLand(map.bridge,flat);
 assert.equal(JSON.stringify(flat),before);assert.equal(fixed[0][0],flat[0][0]);
 assert.equal(fixed[0].length,flat[0].length+1);
 for(let i=1;i<flat.length;i++)assert.equal(fixed[i],flat[i]);
 assert.ok(Math.abs(area(flat)-area(fixed)-180*76-banksArea)<1e-6);
 assert.ok(area(pc.intersection(fixed,[fixed[0].at(-1)]))<1e-6);
 const b=map.bridge,ux=(b.b[0]-b.a[0])/b.length,uz=(b.b[1]-b.a[1])/b.length;
 checkBanks(fixed,(d,w)=>[b.a[0]-ux*d+uz*w,b.a[1]-uz*d-ux*w]);
});

test('Jefferson pavement split retains both upper and lower projected coverage plus unrelated indices',()=>{
 const map={bridge:{a:[0,0],b:[0,100],length:100,width:26}};
 const points=[[-1,-.2,6.065],[1,-.2,6.065],[0,.2,2.065],[-1,2,2.065],[1,2,2.065],[0,3,2.065]];
 const raw=Float32Array.from(points.flatMap(([x,z,y])=>[x,y,z,0,1,0,x/8,z/8]));
 const part={kind:'asphalt',offset:0,vertices:6,indices:[0,2,1,3,5,4],ranges:[]};
 const meta={version:1,stride:8,groups:[part],triangles:2,bytes:raw.byteLength};
 const fixed=repairMainlandLandingPavement(map,meta,new Uint8Array(raw.buffer)),p=fixed.meta.groups[0];
 assert.equal(fixed.repairs[0].affected,1);assert.deepEqual(p.indices.slice(-3),[3,5,4]);
 const v=new Float32Array(fixed.bytes.buffer);assert.deepEqual(v.slice(24,48),raw.slice(24,48));
 for(let i=0;i<p.indices.length;i+=3){
  const y=p.indices.slice(i,i+3).map(j=>v[j*8+1]);assert.ok(Math.max(...y)-Math.min(...y)<.01);
 }
 assert.ok(fixed.repairs[0].maxAreaError<1e-6);
 assert.equal(repairMainlandLandingPavement(map,fixed.meta,fixed.bytes).repairs.length,0);
});

test('committed real Jefferson pavement has no mixed four-metre abutment triangles',()=>{
 const map=JSON.parse(fs.readFileSync(new URL('../game/public/belle/map.json',import.meta.url)));
 const meta=JSON.parse(fs.readFileSync(new URL('../game/public/belle/pavement.json',import.meta.url))),raw=Uint8Array.from(fs.readFileSync(new URL('../game/public/belle/pavement.bin',import.meta.url)));
 assert.equal(repairMainlandLandingPavement(map,meta,raw).repairs.length,0);
 const b=map.bridge,ux=(b.b[0]-b.a[0])/b.length,uz=(b.b[1]-b.a[1])/b.length;
 let upper=0,lower=0;
 for(const p of meta.groups){const v=new Float32Array(raw.buffer,raw.byteOffset+p.offset,p.vertices*8);
  for(let i=0;i<p.indices.length;i+=3){
   const q=p.indices.slice(i,i+3).map(j=>{const dx=v[j*8]-b.a[0],dz=v[j*8+2]-b.a[1];return [dx*ux+dz*uz,dx*uz-dz*ux,v[j*8+1]];});
   if(Math.max(...q.map(a=>a[0]))<-5||Math.min(...q.map(a=>a[0]))>5||Math.min(...q.map(a=>Math.abs(a[1])))>18)continue;
   assert.ok(Math.max(...q.map(a=>a[2]))-Math.min(...q.map(a=>a[2]))<2);
   if(q.every(a=>a[2]>5.9))upper++;if(q.every(a=>a[2]<2.1))lower++;
  }
 }
 assert.ok(upper>100&&lower>100,'both actual pavement levels remain present');
});
