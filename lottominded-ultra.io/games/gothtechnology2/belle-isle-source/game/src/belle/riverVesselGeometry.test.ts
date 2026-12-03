import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {vesselModel} from './riverVessels.ts';
import {buildDetailedRiverHull,RIVER_DETAIL_VERTEX_LIMIT} from './riverVesselGeometry.ts';
import {DRY_MARITIME_FRAME} from './maritimePresentation.ts';
const cases=[['freighter',190,23],['freighter',170,22],['tanker',145,21],['excursion',63,14],['fishing',6.5,2.5]] as const;
const features={freighter:['cargo-hatch-coamings','stepped-aft-superstructure'],tanker:['flush-cargo-deck','cargo-pipes','valve-manifolds'],excursion:['three-passenger-decks','individual-saloon-windows','rescue-launches'],fishing:['raked-windshield','padded-seating','outboard-motor']};
test('every actual fleet size selects the new geometry inside its exact historical collision envelope',()=>{
 for(const [kind,l,w] of cases)for(const weather of [false,true]){
  const old=vesselModel(kind,l,w,weather,false),v=vesselModel(kind,l,w,weather,true);
  try{
   assert.equal(v.realism.enabled,true,kind+': '+v.realism.rejected);assert.deepEqual(v.localBounds.min.toArray(),old.localBounds.min.toArray());assert.deepEqual(v.localBounds.max.toArray(),old.localBounds.max.toArray());
   assert.equal(v.group.children.length,2);assert.equal(v.group.children[1],v.lamps);
   const mesh=v.group.children[0] as T.Mesh;assert(!Array.isArray(mesh.material));assert.equal(mesh.geometry.groups.length,0);
   assert(v.localBounds.containsBox(new T.Box3().setFromObject(v.group)));
   assert(v.realism.vertices<=RIVER_DETAIL_VERTEX_LIMIT[kind]);
   const d=v.realism.details!;assert.equal(d.hullBands,5);assert(d.glazingPanels>0);for(const name of features[kind])assert(d.features.includes(name));
   const before=mesh.geometry;v.updatePresentation({...DRY_MARITIME_FRAME,running:true,wetness:.8,night:1,windX:8});assert.equal(mesh.geometry,before);
   if(weather){assert(v.lamps.visible);assert.equal(v.presentationSnapshot().surface!.wetness,.8);}
  }finally{old.dispose();v.dispose();}
 }
});
test('detailed geometry uses finite unit-facing normals, bounded vertices, proper roles and no new material groups',()=>{
 for(const [kind,l,w] of cases){
  const {geometry:g,details}=buildDetailedRiverHull(kind,l,w,true);
  try{
   const position=g.getAttribute('position'),normal=g.getAttribute('normal'),color=g.getAttribute('color'),roles=g.getAttribute('marineSurface'),flex=g.getAttribute('marineFlex');
   assert.equal(position.count,details.vertices);assert.equal(g.index,null);assert.equal(g.groups.length,0);
   for(const a of [normal,color,roles,flex,g.getAttribute('uv')])assert.equal(a.count,position.count);
   for(let i=0;i<position.count;i++){
    assert(Number.isFinite(position.getX(i)+position.getY(i)+position.getZ(i)));
    const n=Math.hypot(normal.getX(i),normal.getY(i),normal.getZ(i));assert(n>.90&&n<1.1,kind+' invalid normal at '+i);
    assert(Math.hypot(flex.getX(i),flex.getY(i))<=.24);
   }
   for(const role of [0,1,2,3,4,6])assert(Array.from(roles.array).includes(role),kind+' missing role '+role);
   const min=g.boundingBox!.min,max=g.boundingBox!.max;assert(min.y<0&&max.y>0);assert(min.z<=-l*.49&&max.z>=l*.49);
  }finally{g.dispose();}
 }
});
