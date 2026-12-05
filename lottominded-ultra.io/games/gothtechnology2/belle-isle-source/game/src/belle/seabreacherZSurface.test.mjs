import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {createZSurfaceSampler,zSurfaceGrid,zSurfaceState,zWaveHeight,Z_WAVE_GLSL} from './seabreacherZSurface.mjs';
import {createTrainingBasin} from './seabreacherZTrainingBasin.mjs';

test('CPU water contacts match the actual indexed, displaced cinematic surface triangles and geometric normals',()=>{
 for(const bounds of [{minX:-30,maxX:30,minZ:-40,maxZ:40},{minX:3073.31,maxX:3141.87,minZ:-43.42,maxZ:32.19}]){
  const grid=zSurfaceGrid(bounds),sample=createZSurfaceSampler(bounds),geometry=new T.PlaneGeometry(grid.width,grid.length,grid.segmentsX,grid.segmentsZ).rotateX(-Math.PI/2),position=geometry.getAttribute('position');
  const state=zSurfaceState(12.73,{pose:{x:grid.centerX+.17,z:grid.centerZ+6.41,heading:.63,depth:0},speed:4});
  for(let i=0;i<position.count;i++)position.setY(i,zWaveHeight(position.getX(i)+grid.centerX,position.getZ(i)+grid.centerZ,state));
  const mesh=new T.Mesh(geometry,new T.MeshBasicMaterial({side:T.DoubleSide}));mesh.position.set(grid.centerX,0,grid.centerZ);mesh.updateMatrixWorld();
  for(let i=0;i<130;i++){
   const x=grid.centerX+Math.sin((i+.137)*1.312)*grid.width*.47,z=grid.centerZ+Math.cos((i+.311)*.613)*grid.length*.47;
   const hit=new T.Raycaster(new T.Vector3(x,3,z),new T.Vector3(0,-1,0),0,6).intersectObject(mesh)[0],actual=sample(x,z,state);
   assert(hit&&actual);assert(Math.abs(hit.point.y-actual.height)<3e-7);assert(hit.face.normal.distanceTo(new T.Vector3(actual.normal.x,actual.normal.y,actual.normal.z))<3e-6);
  }
  geometry.dispose();mesh.material.dispose();
 }
 assert.match(Z_WAVE_GLSL,/zHeight/);assert.match(Z_WAVE_GLSL,/trail\*zWake/);
});

test('training sampler uses the shared explicit water clock and freezes waves for reduced motion',()=>{
 const basin=createTrainingBasin(),state={...zSurfaceState(2,{pose:{x:0,z:-14,heading:0,depth:0},speed:4}),enabled:true,simulationTime:5,reduced:false};
 basin.setSurfaceState(state);const a=basin.surface(0,-14,5),b=basin.surface(0,-14,6);assert.notEqual(a.height,b.height);assert.equal(a.kind,'authored-training-wave-mesh');
 assert.equal(b.time,3);assert(Math.abs(basin.sample(0,-14,6).bottomDepth-14-b.height)<1e-10);
 basin.setSurfaceState({...state,reduced:true});assert.deepEqual(basin.surface(0,-14,5),basin.surface(0,-14,30));
 basin.setSurfaceState(null);assert.deepEqual(basin.surface(0,0),{kind:'authored-flat-training-water',height:0,normal:{x:0,y:1,z:0}});
 assert.equal(basin.surface(28,0),undefined);
});
