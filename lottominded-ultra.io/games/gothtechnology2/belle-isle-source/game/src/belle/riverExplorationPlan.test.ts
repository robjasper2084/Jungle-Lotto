import test from 'node:test';
import assert from 'node:assert/strict';
import {validateRiverBedField,sampleRiverBedHeight,conservativeRiverBedDepth,type RiverBedField} from './riverExplorationPlan.ts';

const field=():RiverBedField=>({version:1,baseHeight:-5.52,step:2,tiles:[{id:'valley',name:'Authored valley',originX:0,originZ:0,cols:4,rows:4,heights:[
 -5.52,-5.52,-5.52,-5.52,
 -5.52,-9,-11,-5.52,
 -5.52,-12,-14,-5.52,
 -5.52,-5.52,-5.52,-5.52]}]});

test('Blender grid uses exact b-d triangle heights, including edges and exterior',()=>{
 const f=validateRiverBedField(field());
 assert.equal(sampleRiverBedHeight(f,2,2),-9);
 assert.equal(sampleRiverBedHeight(f,4,4),-14);
 assert.equal(sampleRiverBedHeight(f,2.5,2.5),-10.25);
 assert.equal(sampleRiverBedHeight(f,3.5,3.5),-12.75);
 assert.equal(sampleRiverBedHeight(f,6,2),-5.52);
 assert.equal(sampleRiverBedHeight(f,-.01,2),-5.52);
 assert(Number.isNaN(sampleRiverBedHeight(f,NaN,2)));
 // Non-planar control: bilinear would be -11.75, triangle height is -11.5.
 const heights=[...f.tiles[0].heights];heights[10]=-15;
 assert.equal(sampleRiverBedHeight({...f,tiles:[{...f.tiles[0],heights}]},3,3),-11.5);
});

test('swept hull rectangle never claims more clearance than the rendered floor',()=>{
 const f=field();
 assert.equal(conservativeRiverBedDepth(f,{minX:-20,maxX:-10,minZ:0,maxZ:2}),5.489999999999999);
 assert.equal(conservativeRiverBedDepth(f,{minX:2.2,maxX:3.8,minZ:2.2,maxZ:3.8}),8.97);
 assert.equal(conservativeRiverBedDepth(f,{minX:-2,maxX:4,minZ:2,maxZ:4}),5.489999999999999);
 for(let minX=-.5;minX<6;minX+=.7)for(let minZ=-.5;minZ<6;minZ+=.9){
  const b={minX,maxX:minX+1.2,minZ,maxZ:minZ+1.4},d=conservativeRiverBedDepth(f,b)!;
  for(let i=0;i<=5;i++)for(let j=0;j<=5;j++)assert(d<=-sampleRiverBedHeight(f,minX+1.2*i/5,minZ+1.4*j/5)-.029999);
 }
 assert.equal(conservativeRiverBedDepth(f,{minX:3,maxX:2,minZ:0,maxZ:2}),null);
 assert.equal(conservativeRiverBedDepth(f,{minX:0,maxX:2,minZ:NaN,maxZ:2}),null);
});

test('malformed, raised, overlapping or open-boundary tiles fail before rendering',()=>{
 const f=field();assert.doesNotThrow(()=>validateRiverBedField(f));
 assert.throws(()=>validateRiverBedField({...f,step:0}),/Invalid/);
 assert.throws(()=>validateRiverBedField({...f,tiles:[{...f.tiles[0],cols:99}]}),/Invalid/);
 assert.throws(()=>validateRiverBedField({...f,tiles:[{...f.tiles[0],originX:1}]}),/aligned/);
 const bad=field(),badHeights=[...bad.tiles[0].heights];badHeights[0]=-8;assert.throws(()=>validateRiverBedField({...bad,tiles:[{...bad.tiles[0],heights:badHeights}]}),/boundary/);
 const raised=field(),raisedHeights=[...raised.tiles[0].heights];raisedHeights[5]=1;assert.throws(()=>validateRiverBedField({...raised,tiles:[{...raised.tiles[0],heights:raisedHeights}]}),/elevation/);
 const overlap=field();assert.throws(()=>validateRiverBedField({...overlap,tiles:[overlap.tiles[0],{...overlap.tiles[0],id:'overlap',originX:2}]}),/overlap/);
 const edge=field();assert.doesNotThrow(()=>validateRiverBedField({...edge,tiles:[edge.tiles[0],{...edge.tiles[0],id:'adjacent',originX:6}]}));
});
