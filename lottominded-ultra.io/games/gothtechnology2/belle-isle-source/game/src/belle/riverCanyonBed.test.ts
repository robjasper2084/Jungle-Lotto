import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import fieldData from './riverExploration/detroit-river-canyons.json' with {type:'json'};
import {registerRiverCanyonBed,unregisterRiverCanyonBed} from './riverCanyonBed.ts';
import {createRiverBottom} from './swimShelf.ts';
import {createAuthoredRiverBed} from './authoredRiverBed.ts';
import {conservativeRiverBedDepth,sampleRiverBedHeight,type RiverBedField} from './riverExplorationPlan.ts';
const field=fieldData as RiverBedField;

test('one visible bed replaces the old floor; exiting water retires the canyon mesh',()=>{
 const scene=new T.Scene(),material=new T.MeshStandardMaterial();
 registerRiverCanyonBed(scene,{field,material,clock:{value:0}});
 const bed=createRiverBottom(scene,false),eye=new T.Vector3(1200,-8,1670);
 bed.update(eye,0);
 const old=scene.getObjectByName('Swimming riverbed') as T.Mesh,newBed=scene.getObjectByName('Detroit River canyon and valley bed') as T.Mesh;
 assert.equal(old.visible,false);assert.equal(newBed.visible,true);
 const positions=newBed.geometry.getAttribute('position') as T.BufferAttribute;
 for(let i=0;i<positions.count;i++)assert(Math.abs(positions.getY(i)-sampleRiverBedHeight(field,positions.getX(i)+newBed.position.x,positions.getZ(i)+newBed.position.z))<1e-6);
 scene.updateMatrixWorld(true);
 const ray=new T.Raycaster(new T.Vector3(1204.7,0,1672.8),new T.Vector3(0,-1,0));
 const hit=ray.intersectObject(newBed)[0];assert(hit,'Top faces must be wound upward');
 assert(Math.abs(hit.point.y-sampleRiverBedHeight(field,hit.point.x,hit.point.z))<1e-5);
 const version=positions.version;bed.update(eye,1);assert.equal(positions.version,version,'No per-frame geometry rebuild');
 eye.y=2;bed.update(eye,2);assert.equal(old.visible,false);assert.equal(newBed.visible,false);
 eye.set(-1000,-2,2500);bed.update(eye,3);assert.equal(old.visible,true);assert.equal(newBed.visible,false);
 assert.equal(old.position.y,-5.52);assert.equal(old.geometry.index!.count,6,'Original offshore quad remains unchanged');
 unregisterRiverCanyonBed(scene);assert.equal(newBed.parent,null);
});

test('canyon hull bounds agree with the deeper visible floor while unchanged beach shelves still win',()=>{
 const b={minX:1199,maxX:1206,minZ:1664,maxZ:1671};
 const empty={beaches:[]},legacy=createAuthoredRiverBed(empty),enhanced=createAuthoredRiverBed(empty,bounds=>conservativeRiverBedDepth(field,bounds));
 assert.equal(legacy(b),5.49);assert(enhanced(b)!>10);
 for(let x=b.minX;x<=b.maxX;x+=.5)for(let z=b.minZ;z<=b.maxZ;z+=.5)assert(enhanced(b)!<=-sampleRiverBedHeight(field,x,z));
 const beach={beaches:[{minX:1190,maxX:1210,minZ:1660,maxZ:1680,waterside:[{a:[1190,1660],b:[1210,1680]}]}]};
 assert.equal(createAuthoredRiverBed(beach as never)(b),createAuthoredRiverBed(beach as never,bounds=>conservativeRiverBedDepth(field,bounds))(b));
 assert.equal(enhanced({minX:Infinity,maxX:Infinity,minZ:0,maxZ:0}),null);
});
