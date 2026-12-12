import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {addIslandUtilityAccess} from './livingIsland.ts';
import {batchStaticArchitecture} from './staticArchitectureBatch.ts';
import type {ParkMap,ParkTerrain} from './terrain.ts';

test('one pavement submission retains the tiled triangle order and each source attribute',()=>{
 const roads=[0,300,600].map((x,i)=>({id:String(i),points:[[x,0],[x+90,0]],width:8,foot:i===1,bridge:false,
  surface:i===1?'concrete':'asphalt',highway:i===1?'footway':'residential'}));
 const map={roads,island:[[-100,-100],[800,-100],[800,100],[-100,100]],traffic:[]} as unknown as ParkMap;
 const terrain={roadContact:{height:(x:number)=>1+x*.001},height:()=>0,land:()=>true,bridge:()=>({active:false}),obstructed:()=>false} as unknown as ParkTerrain;
 const tiled=new T.Scene(),combined=new T.Scene();
 combined.userData.batchOpaqueLandmarks=true;
 assert.deepEqual(addIslandUtilityAccess(combined,map,terrain),addIslandUtilityAccess(tiled,map,terrain));
 assert.equal(tiled.children.length,3);
 assert.equal(combined.children.length,1);
 function attributes(scene:T.Scene){
  const values:Record<string,number[]>={};
  for(const o of scene.children){
   assert(o instanceof T.Mesh&&o.receiveShadow);
   const g:T.BufferGeometry=o.geometry;
   for(const [key,a] of Object.entries(g.attributes)){
    const list=values[key]??=[];
    for(let i=0;i<(g.index?.count??a.count);i++){
     const start=(g.index?.getX(i)??i)*a.itemSize;
     for(let n=0;n<a.itemSize;n++)list.push(a.array[start+n]);
    }
   }
  }
  return values;
 }
 assert.deepEqual(attributes(combined),attributes(tiled));
});

test('Metal architecture retains material identity, model coordinates, visibility and changed geometry',()=>{
 const scene=new T.Scene(),root=new T.Group();scene.add(root);
 const material=new T.MeshStandardMaterial({side:T.DoubleSide});
 material.userData.realisticProfile='marble|triplanar';
 material.userData.realisticBaseIsStandard=false;
 material.onBeforeCompile=()=>{};
 const sources=[1,2,3,4,5].map(i=>{
  const mesh=new T.Mesh(new T.BoxGeometry(1,1,1,15,15,15),material);
  mesh.position.x=i;root.add(mesh);return mesh;
 });
 sources[3].scale.x=-1;
 sources[4].geometry.setDrawRange(0,3);
 const renderer={extensions:{has:()=>true}} as unknown as T.WebGLRenderer;
 scene.userData.batchOpaqueLandmarks=true;
 const palette=batchStaticArchitecture(scene,renderer,[root],()=>false)!;
 assert.equal(palette.stats.sourceDraws,3);
 const batch=palette.root.children[0] as T.BatchedMesh;
 assert.equal(batch.material,material);
 for(let i=0;i<3;i++)assert(batch.getMatrixAt(i,new T.Matrix4()).equals(sources[i].matrixWorld));
 const old=sources[0].geometry;
 sources[0].geometry=new T.BoxGeometry();
 palette.beginView(false);
 assert.deepEqual(sources.map(s=>s.visible),[true,false,false,true,true]);
 assert.equal(batch.getVisibleAt(0),false);
 palette.endView();
 sources[0].geometry=old;
 sources[1].visible=false;
 palette.beginView(false);
 assert.equal(batch.getVisibleAt(1),false);
 palette.endView();
 assert.deepEqual(sources.map(s=>s.visible),[true,false,true,true,true]);
 palette.dispose();
});
