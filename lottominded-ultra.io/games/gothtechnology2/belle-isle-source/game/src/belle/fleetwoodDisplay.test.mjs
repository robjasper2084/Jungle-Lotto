import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {FleetwoodDisplay} from './fleetwoodDisplay.ts';

function installation(){
 const body=new T.Group(),lid=new T.Group();
 lid.position.set(0,1.0225,-1.5695);body.add(lid);
 const display=new FleetwoodDisplay(body,lid,true);
 return {body,lid,display};
}

test('the silver trunk blocks sightlines through the axle, quarter panels and bumper',()=>{
 const {body,lid,display}=installation();
 const well=body.getObjectByName('Fleetwood | Sterling trunk well');
 assert(!well.visible);
 lid.rotation.x=1.25;display.setOpen(1);body.updateMatrixWorld(true);
 assert(well.visible);
 const {speakerCount,pumps,meshes,triangles}=display.diagnostics();
 assert.equal(speakerCount,6);assert.equal(pumps,3);
 assert(meshes<=7&&triangles<11000);

 // Cast through the open GLB rim from the inspection camera, without any
 // exterior bodywork, tyres or terrain to mask holes in the installation.
 const camera=new T.Vector3(-.172,2.35,-4.263),ray=new T.Raycaster();
 for(const x of [-.717,-.68,-.64,-.59,-.39,-.2,0,.2,.39,.59,.64,.68,.717]){
  for(const d of [1.591,1.642,1.69,1.74,1.9,2.14,2.36,2.53,2.62,2.69,2.722]){
   const y=d<2.63 ? .962-(d-1.59)*.125 : d<2.7 ? .8 : .66;
   ray.set(camera,new T.Vector3(x,y,-d).sub(camera).normalize());
   const hit=ray.intersectObject(body)[0];
   assert(hit&&hit.point.y>.51,`unlined opening near x=${x}, z=-${d}`);
  }
 }
 display.setOpen(0);assert(!well.visible);
 display.dispose();assert.equal(well.parent,null);
});

test('the closed speaker lining and tub fit inside the shipped silver body',async()=>{
 const file=readFileSync('public/belle/vehicles/silver-cadillac.glb');
 // Replace material references in memory for headless GLTFLoader.
 const chunk=file.subarray(20,20+file.readUInt32LE(12)),json=JSON.parse(chunk.toString());
 json.materials=json.materials.map(({name})=>({name}));
 chunk.fill(32);Buffer.from(JSON.stringify(json)).copy(chunk);
 const source=await new GLTFLoader().parseAsync(Uint8Array.from(file).buffer,'');
 const shell=source.scene.getObjectByName('SprungBody');
 shell.updateMatrixWorld(true);
 const {body,display}=installation();
 display.setOpen(1);body.updateMatrixWorld(true);
 const ray=new T.Raycaster(),down=new T.Vector3(0,-1,0);
 for(const x of [0,.305,.595,.62,.63,.633,.66,.68,.69,.72]){
  for(const depth of [1.592,1.62,1.68,1.705,1.88,2.04,2.26,2.48,2.55,2.569,2.578,2.62,2.704]){
   ray.set(new T.Vector3(x,1.32,-depth),down);
   const skin=ray.intersectObject(shell)[0],interior=ray.intersectObject(body)[0];
   assert(skin&&interior&&skin.distance<interior.distance,`lining above the deck at x=${x}, z=-${depth}`);
  }
 }
 display.dispose();
});
