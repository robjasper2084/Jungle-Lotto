import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {fitHydraulicCadillacCabin} from './hydraulicCadillacCabin.ts';
import {fitHydraulicWheelWells} from './cadillacWireWheels.ts';
import {HydraulicTrunk} from './hydraulicTrunk.ts';

async function load(name){
  // Preserve the shipped buffers verbatim. Headless Node needs no texture decoding.
  const glb=readFileSync('public/belle/vehicles/'+name+'-cadillac.glb');
  const chunk=glb.subarray(20,20+glb.readUInt32LE(12));
  const json=JSON.parse(chunk.toString());
  json.materials=json.materials.map(({name})=>({name}));
  const fixture=Buffer.from(JSON.stringify(json));
  assert(fixture.length<=chunk.length);
  chunk.fill(32);fixture.copy(chunk);
  return (await new GLTFLoader().parseAsync(Uint8Array.from(glb).buffer,'')).scene;
}

const [red,silver]=await Promise.all([load('hydraulics'),load('silver')]);
fitHydraulicCadillacCabin(red,silver);
function makeBody(){
  const body=red.getObjectByName('ChassisGeometry').clone(true);
  fitHydraulicWheelWells(body);
  return body;
}

const deckTriangles={
  Cadillac_ClearLens:1090,Cadillac_Plate:18,Cadillac_BlueDetail:3850,
  Cadillac_Chrome:2290,Cadillac_Ivory:98,Cadillac_RedLens:202,
  Cadillac_Trim:18,Cadillac_AmberLens:386,Cadillac_WinePaint:727,
};

test('the hydraulic lid moves whole islands and preserves all fitted indices, trim and glazing',()=>{
  const body=makeBody(),shell=body.getObjectByName('Cadillac_Body');
  const originals=new Map(shell.children.map(mesh=>[mesh,mesh.geometry]));
  const trunk=new HydraulicTrunk(body);
  assert(!trunk.bay.visible);
  for(const [mesh,original] of originals)assert.equal(mesh.geometry,original);
  trunk.setOpen(.5);
  const moving=new Map();
  trunk.trunkLid.traverse(mesh=>{
    if(mesh.isMesh&&mesh.material.name.startsWith('Cadillac_'))moving.set(mesh.material.name,mesh);
  });
  assert.equal(moving.size,Object.keys(deckTriangles).length);
  for(const [mesh,original] of originals){
    const name=mesh.material.name,panel=moving.get(name);
    if(name==='Cadillac_Glass'){
      assert(!panel);assert.equal(mesh.geometry,original);continue;
    }
    const fixed=mesh.geometry,lifted=panel.geometry;
    assert.equal(panel.material,mesh.material);
    assert.equal(lifted.index.count,deckTriangles[name]*3);
    assert.equal(lifted.index.count+fixed.index.count,original.index.count);
    for(const [attribute,buffer] of Object.entries(original.attributes)){
      assert.equal(lifted.attributes[attribute],buffer);assert.equal(fixed.attributes[attribute],buffer);
    }
    const carried=new Set(lifted.index.array);
    let a=0,b=0;
    for(const i of original.index.array){
      assert.equal(i,carried.has(i)?lifted.index.array[a++]:fixed.index.array[b++]);
    }
    assert.equal(a,lifted.index.count);assert.equal(b,fixed.index.count);
    const {min,max}=lifted.boundingBox;
    assert(min.x>-.74&&max.x<.74&&min.y>.594&&max.y<1.039&&min.z>-3.049&&max.z<-1.821);
    if(name!=='Cadillac_WinePaint')assert(min.x>-.181&&max.x<.181&&max.z<-2.95);
  }
  assert(moving.get('Cadillac_Plate').geometry.boundingBox.max.z<-3);
  trunk.setOpen(0);
  for(const [mesh,original] of originals)assert.equal(mesh.geometry,original);
  trunk.dispose();
});

test('the lid and plate lift clear of the recessed display while the bay follows the sprung chassis',()=>{
  const body=makeBody(),trunk=new HydraulicTrunk(body);
  const rack=new T.Object3D(),plate=new T.Object3D();
  rack.position.set(0,.514,-2.443);trunk.bay.add(rack);
  plate.position.set(0,.663,-3.032).sub(trunk.trunkLid.position);trunk.trunkLid.add(plate);
  assert.equal(trunk.bay.parent,body);
  assert(trunk.bay.matrix.equals(new T.Matrix4()));
  assert(trunk.trunkLid.visible);
  assert(plate.getWorldPosition(new T.Vector3()).distanceTo(new T.Vector3(0,.663,-3.032))<1e-6);
  trunk.setOpen(.5);
  assert.equal(trunk.trunkLid.rotation.x,.569);
  assert(trunk.bay.visible);
  trunk.setOpen(1);
  body.updateMatrixWorld(true);
  const tag=plate.getWorldPosition(new T.Vector3());
  assert(tag.y>1.93&&tag.z>-2.67);
  const origin=new T.Vector3(0,1.6,-4.12);
  for(const x of [-.53,0,.53]){
    for(const z of [-2.05,-2.44,-2.76]){
      const target=new T.Vector3(x,.49,z);
      const hit=new T.Raycaster(origin,target.clone().sub(origin).normalize()).intersectObject(body)[0];
      assert.equal(hit.object.parent,trunk.bay);
      assert(hit.point.distanceTo(target)<1e-5);
    }
  }
  body.rotation.set(.11,.7,-.1);body.position.set(4,.23,5);
  assert(rack.getWorldPosition(new T.Vector3()).distanceTo(body.localToWorld(rack.position.clone()))<1e-6);
  const fixed=body.getObjectByName('Cadillac_Body_Mesh_8').geometry;
  trunk.setOpen(-1);
  assert(!trunk.bay.visible&&trunk.trunkLid.visible);
  assert.equal(trunk.trunkLid.rotation.x,0);
  assert.notEqual(body.getObjectByName('Cadillac_Body_Mesh_8').geometry,fixed);
  trunk.setOpen(1);
  assert.equal(body.getObjectByName('Cadillac_Body_Mesh_8').geometry,fixed);
  let released=0;fixed.addEventListener('dispose',()=>released++);
  trunk.dispose();trunk.dispose();
  assert.equal(released,1);
  assert.equal(trunk.bay.parent,null);assert.equal(trunk.trunkLid.parent,null);
  assert.notEqual(body.getObjectByName('Cadillac_Body_Mesh_8').geometry,fixed);
});

test('the pad clears all three gauges without breaking through the outer skin',()=>{
  const body=makeBody(),trunk=new HydraulicTrunk(body);
  // Activate the split geometry in its latched pose.
  trunk.setOpen(Number.EPSILON);
  body.updateMatrixWorld(true);
  for(const x of [-.253,0,.253]){
    const probe=new T.Raycaster(new T.Vector3(x,.856,-2.46),new T.Vector3(0,1,0));
    const hit=probe.intersectObject(trunk.trunkLid)[0];
    assert.equal(hit.object.material.name,'Fleetwood carpet');
    assert(hit.distance>.004&&hit.distance<.01);
  }
  for(const x of [-.68,0,.68]){
    for(const z of [-2.2,-2.65,-2.88,-2.91]){
      const probe=new T.Raycaster(new T.Vector3(x,1.2,z),new T.Vector3(0,-1,0));
      const hit=probe.intersectObject(body)[0];
      assert.equal(hit.object.material.name,'Cadillac_WinePaint');
    }
  }
  trunk.dispose();
});
