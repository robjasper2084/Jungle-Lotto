import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as T from 'three';
import {ParkTerrain,inside,segment,type ParkMap} from './terrain.ts';
import {greenhouseWorld} from './conservatory.ts';
import {CONSERVATORY_GAZEBO,CONSERVATORY_GAZEBO_POSTS,CONSERVATORY_SEATS,CONSERVATORY_POTS,CONSERVATORY_SIGN,conservatoryPondPlan} from './conservatoryGardenPlan.ts';
import {addConservatoryGarden} from './conservatoryGarden.ts';

const map=JSON.parse(fs.readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8')) as ParkMap;
const cfg=map.conservatory!,terrain=new ParkTerrain(map);
test('new benches and pots have solid footprints while their viewing approaches remain clear',()=>{
  for(const p of [...CONSERVATORY_SEATS,...CONSERVATORY_POTS]){
    const w=greenhouseWorld(cfg,p.u,p.v);assert(terrain.obstructed(w.x,w.z,.25));
  }
  for(const [u,v]of [[0,32],[0,33],[0,34],[0,-28],[0,-29],[0,-30],[-24,0],[0,0],[16,0],[23,24],[23,34]]){
    const w=greenhouseWorld(cfg,u,v);assert(!terrain.obstructed(w.x,w.z,.35),'clear viewing approach '+u+','+v);
  }
});
test('pond additions keep full plant radii away from paths, glazing, rails and monuments',()=>{
  const plan=conservatoryPondPlan(map),pond=map.water.find(w=>w.id==='hydro-6')!;
  assert(plan.banks.length>10);assert(plan.reeds.length>2);
  for(const p of plan.banks){
    const w=greenhouseWorld(cfg,p.u,p.v);assert(!inside(w.x,w.z,pond.points));
    for(const r of map.roads)for(let i=1;i<r.points.length;i++)assert(segment(w.x,w.z,r.points[i-1],r.points[i]).d>r.width/2+p.radius+.24);
    for(const wall of [...cfg.walls,...cfg.gardenWalls||[]])assert(segment(p.u,p.v,wall.a as [number,number],wall.b as [number,number]).d>p.radius+.19);
  }
  for(const p of plan.reeds){
    const w=greenhouseWorld(cfg,p.u,p.v);assert(inside(w.x,w.z,pond.points));
    for(let i=1;i<pond.points.length;i++)assert(segment(w.x,w.z,pond.points[i-1],pond.points[i]).d>p.radius);
  }
});
test('garden geometry uses six opaque bounded batches and culls outside the conservatory',()=>{
  const scene=new T.Scene(),garden=addConservatoryGarden(scene,map);
  assert.equal(garden.stats.batches,6);assert(garden.stats.triangles<150000);assert(garden.stats.fernCrowns>=50);
  garden.update(...cfg.center as [number,number]);assert(garden.root.visible);
  for(const o of garden.root.children){
    const mesh=o as T.Mesh,g=mesh.geometry,material=mesh.material as T.MeshStandardMaterial;
    assert(!material.transparent);assert(!material.map);assert(g.boundingSphere&&Number.isFinite(g.boundingSphere.radius));
    for(const n of g.attributes.position.array)assert(Number.isFinite(n));
    g.dispose();material.dispose();
  }
  garden.update(0,0);assert(!garden.root.visible);
});

test('gazebo is centered on the mapped terrace with a clear entrance from its connecting path',()=>{
 const site=CONSERVATORY_GAZEBO,center=greenhouseWorld(cfg,site.u,site.v);
 const loop=map.roads.find(r=>r.id==='107230555')!.points;
 assert(inside(center.x,center.z,loop));
 assert(terrain.land(center.x,center.z));
 for(const [x,z] of CONSERVATORY_GAZEBO_POSTS){
  const p=greenhouseWorld(cfg,site.u+x,site.v-z);
  assert(inside(p.x,p.z,loop)&&terrain.obstructed(p.x,p.z,.1));
 }
 const entry=greenhouseWorld(cfg,site.u,site.v+3);
 const direction={x:(center.x-entry.x)/3,y:0,z:(center.z-entry.z)/3};
 assert.equal(terrain.raycastObstacle({...entry,y:site.base+.6},direction,2.9,.25),null);
 const above=site.base+site.ridge+1.5;
 assert.equal(terrain.raycastFlight({...entry,y:above},direction,4,.2),null);
 assert(terrain.raycastFlight({...center,y:above},{x:0,y:-1,z:0},3,.2)!>0);
 const gazebo=addConservatoryGarden(new T.Scene(),map).root.getObjectByName('Conservatory garden gazebo') as T.Mesh;
 assert(gazebo.castShadow&&gazebo.geometry.attributes.position.count/3<1250);
});

test('the garden sign blocks at walking height and leaves the adjacent approach clear',()=>{
 const sign = greenhouseWorld(cfg, CONSERVATORY_SIGN.u, CONSERVATORY_SIGN.v);
 const start = greenhouseWorld(cfg, CONSERVATORY_SIGN.u-2, CONSERVATORY_SIGN.v);
 const direction = {x:(sign.x-start.x)/2,y:0,z:(sign.z-start.z)/2};
 const adjacent = greenhouseWorld(cfg, CONSERVATORY_SIGN.u-2, CONSERVATORY_SIGN.v+CONSERVATORY_SIGN.halfWidth+.75);
 assert(terrain.raycastObstacle({...start,y:3.1},direction,2,.27) !== null);
 assert.equal(terrain.raycastObstacle({...adjacent,y:3.1},direction,2,.27),null);
});
