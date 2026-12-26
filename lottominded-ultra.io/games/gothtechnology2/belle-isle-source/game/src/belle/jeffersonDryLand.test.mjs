import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import clip from 'polygon-clipping';
import {districts} from './detroitGround.ts';
import {JEFFERSON_DRY,JEFFERSON_END} from './jeffersonDryLand.ts';
import {macArthurLanding} from './macArthurLanding.ts';
import {ParkTerrain} from './terrain.ts';
import {RIVER_PATCH_SIZE,RIVER_PATCH_SEGMENTS} from './riverPatch.ts';

const map=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8'));
const grid=RIVER_PATCH_SIZE/RIVER_PATCH_SEGMENTS;
const box=(l,r,t,b)=>[[[l,t],[r,t],[r,b],[l,b],[l,t]]];
const ground=clip.union([map.mainland],districts.land);
const realWater=[...map.water.map(w=>[w.points,...w.holes]),...districts.water.map(p=>[p])];

// Sweep the complete road width with square end caps. This overestimates
// the paved corridor even at turns and strip boundaries.
test('the smallest possible dry mask covers both edges of the complete Jefferson alignment',t=>{
 const strips=JEFFERSON_DRY.map(([l,a,b],i)=>{
  const right=JEFFERSON_DRY[i+1]?.[0]??JEFFERSON_END;
  return box(l+(i===0?grid:0),right-(right===JEFFERSON_END?grid:0),a,b);
 });
 const roads=[...map.roads,...districts.roads].filter(r=>/jefferson/i.test(r.name));
 assert.equal(roads.length,79);
 let count=0;
 for(const road of roads)for(let i=1;i<road.points.length;i++){
  const a=road.points[i-1],b=road.points[i],h=road.width*.5;
  // Independent X and Z expansion by one whole cell covers all moving
  // grid snaps. Include horizontal and vertical sections without division.
  for(const [[tl,tr,br]] of strips){
   const l=tl[0]-h-grid,r=tr[0]+h+grid;
   const dx=b[0]-a[0],dz=b[1]-a[1];
   if(Math.max(a[0],b[0])<l||Math.min(a[0],b[0])>r)continue;
   const enter=dx?Math.max(0,((dx>0?l:r)-a[0])/dx):0;
   const leave=dx?Math.min(1,((dx>0?r:l)-a[0])/dx):1;
   for(const fraction of [enter,leave]){
    const z=a[1]+dz*fraction;
    assert(z-h>=tl[1]&&z+h<=br[1],road.id+' outside dry strip '+tl+' at '+z+' ± '+h);
   }
  }
  for(const [x] of [a,b])assert(x-h>=JEFFERSON_DRY[0][0]+grid&&x+h<=JEFFERSON_END-grid);
  count++;
 }
 t.diagnostic(roads.length+' road records, '+count+' full-width segments');
});

test('the largest possible snapped exclusions remove only real land and preserve ponds',()=>{
 for(const [i,[x,a,b]] of JEFFERSON_DRY.entries()){
  const right=JEFFERSON_DRY[i+1]?.[0]??JEFFERSON_END;
  const land=box(x-grid,right+grid,a-grid,b+grid);
  assert.equal(clip.difference(land,ground).length,0,'land coverage at '+x);
  for(const wet of realWater)assert.equal(clip.intersection(land,wet).length,0,'mapped water at '+x);
 }
 const island=box(360,538,815,914);
 assert.equal(clip.difference(island,[map.island]).length,0);
 for(const wet of realWater)assert.equal(clip.intersection(island,wet).length,0);
});

test('both surveyed coast cuts contain the entire graded landing including the four return walls',()=>{
 const terrain=new ParkTerrain(map,true);
 for(const island of [false,true]){
  const {ground,wings}=macArthurLanding(map.bridge,terrain,island);
  const [left,right]=island?[360,538]:[48,155];
  const bounds=island?box(left+grid,right-grid,700,914-grid):box(left+grid,right-grid,-200,300);
  // The Jefferson ramp continues west beyond the shoreline strip, on
  // the adjacent dry street run. Boundary snapping leaves no gap there.
  const apron=island?bounds:clip.union(bounds,box(-50+grid,48+grid,-120,205));
  const dry=clip.intersection(apron,[island?map.island:map.mainland]);
  for(const g of [ground,...wings]){
   const p=g.getAttribute('position'),index=g.getIndex();
   // The convex hull of all positions encloses every indexed triangle.
   const pts=Array.from({length:p.count},(_,i)=>[p.getX(i),p.getZ(i)]).sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
   function half(points){
    const hull=[];
    for(const v of points){
     while(hull.length>1){
      const a=hull.at(-2),b=hull.at(-1);
      if((b[0]-a[0])*(v[1]-a[1])>(b[1]-a[1])*(v[0]-a[0]))break;
      hull.pop();
     }
     hull.push(v);
    }
    return hull.slice(0,-1);
   }
   const perimeter=[...half(pts),...half(pts.reverse())];
   assert.equal(clip.difference([perimeter],dry).length,0);
   assert(index.count>0);
   g.dispose();
  }
 }
});
