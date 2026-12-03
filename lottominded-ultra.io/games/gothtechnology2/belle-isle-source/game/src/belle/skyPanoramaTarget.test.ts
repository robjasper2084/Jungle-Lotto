import test from 'node:test';
import assert from 'node:assert/strict';
import type * as T from 'three';
import {renderSkyPanoramaRows,renderSkyTarget} from './skyPanoramaTarget.ts';

type Rect=[number,number,number,number];
function target(width:number,height:number){
 const rectangle=()=>({values:[0,0,0,0] as Rect,set(x:number,y:number,w:number,h:number){this.values=[x,y,w,h];return this;}});
 return {width,height,viewport:rectangle(),scissor:rectangle(),scissorTest:false};
}
type FakeTarget=ReturnType<typeof target>;
function harness(dpr:number){
 const draws:{target:FakeTarget;viewport:Rect;scissor:Rect;scissorTest:boolean}[]=[];
 let bound:FakeTarget;
 const logicalViewport=[0,0,1180,820],logicalScissor=[4,5,20,30];
 const renderer={
  getPixelRatio:()=>dpr,
  setViewport:()=>{throw Error('renderer viewport would multiply by DPR');},
  setScissor:()=>{throw Error('renderer scissor would multiply by DPR');},
  setScissorTest:()=>{throw Error('renderer scissor test would mutate canvas state');},
  setPixelRatio:()=>{throw Error('display resolution must not change');},
  setRenderTarget:(value:FakeTarget)=>{bound=value;},
  render:()=>draws.push({target:bound,viewport:[...bound.viewport.values],scissor:[...bound.scissor.values],scissorTest:bound.scissorTest})
 };
 return {renderer:renderer as unknown as T.WebGLRenderer,draws,logicalViewport,logicalScissor};
}
const scene={} as T.Scene,camera={} as T.Camera;
for(const width of [1024,2048])for(const dpr of [0.75,1,1.125,1.25,1.5,2,3]){
 test(width+' panorama covers every native texel row exactly once at canvas DPR '+dpr,()=>{
  const h=harness(dpr),panorama=target(width,width/2);
  const asTarget=panorama as unknown as T.WebGLRenderTarget;
  for(let row=0;row<width/4;row++)renderSkyPanoramaRows(h.renderer,asTarget,scene,camera,row);
  assert.equal(h.draws.length,width/2);
  const rows=new Set<number>();
  for(let i=0;i<h.draws.length;i++){
   const draw=h.draws[i],expectedRow=Math.floor(i/2)+(i%2)*width/4;
   assert.equal(draw.target,panorama);
   assert.deepEqual(draw.viewport,[0,0,width,width/2]);
   assert.deepEqual(draw.scissor,[0,expectedRow,width,1]);
   assert.equal(draw.scissorTest,true);
   assert.ok(!rows.has(expectedRow));rows.add(expectedRow);
  }
  assert.equal(rows.size,width/2);
  const probe=target(512,256);
  renderSkyTarget(h.renderer,probe as unknown as T.WebGLRenderTarget,scene,camera);
  assert.deepEqual(h.draws.at(-1),{target:probe,viewport:[0,0,512,256],scissor:[0,0,512,256],scissorTest:false});
  assert.deepEqual(h.logicalViewport,[0,0,1180,820]);
  assert.deepEqual(h.logicalScissor,[4,5,20,30]);
 });
}
