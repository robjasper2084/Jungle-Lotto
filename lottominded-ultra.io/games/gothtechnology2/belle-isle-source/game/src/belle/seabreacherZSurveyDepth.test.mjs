import {test} from 'node:test';
import {createSurveyDepthAdapter} from './seabreacherZSurveyDepth.mjs';
function cases(){
 const origin=[-83,42],fixture=()=>({schema:1,coordinateFrame:'belle-map-xz-metres',verticalFrame:'depth-below-local-game-water',mapOrigin:[...origin],cellSize:2,originX:-10,originZ:-10,cols:10,rows:10,sources:[{id:'synthetic-test-only',url:'https://example.invalid/fixture',sha256:'a'.repeat(64),horizontalDatum:'fixture',verticalDatum:'fixture',transform:'fixture'}],cells:Array.from({length:100},()=>({minDepth:10,uncertainty:.3,source:0}))});
 const host=(extra={})=>({mapOrigin:[...origin],wetArea:()=>true,clearVolume:()=>true,...extra}),p=(x,z,d=0)=>({x,z,depth:d,heading:0}),ok=(v,m)=>{if(!v)throw Error(m);},reject=f=>{try{f();}catch{return true;}return false;};
 return [
 ['provenance and matching map origin required',()=>{const a=fixture();a.sources[0].sha256='unknown';ok(reject(()=>createSurveyDepthAdapter(a,host())),'hash');ok(reject(()=>createSurveyDepthAdapter(fixture(),host({mapOrigin:[0,0]}))),'origin');}],
 ['conservative uncertainty-adjusted minimum',()=>{const a=fixture();a.cells[44].minDepth=6;const r=createSurveyDepthAdapter(a,host()).sample(0,0);ok(r.bottomDepth<5.7&&r.bottomDepth>5.69,'minimum');}],
 ['missing depth cell blocks complete hull footprint',()=>{const a=fixture();a.cells[44]=null;ok(!createSurveyDepthAdapter(a,host()).sample(0,0),'coverage');}],
 ['swept envelope rejects traversing unknown cells',()=>{const a=fixture();a.cells[44]=null;const e=createSurveyDepthAdapter(a,host());ok(!e.sweep(p(-6,0),p(6,0)),'crossing');}],
 ['depth rejects bed intersection and accepts clear corridor',()=>{const e=createSurveyDepthAdapter(fixture(),host());ok(e.sweep(p(-3,0,5),p(3,0,5))&&!e.sweep(p(0,0,8.3),p(0,0,8.3)),'bed');}],
 ['water and obstruction predicates must affirm clearance',()=>{const a=fixture();ok(!createSurveyDepthAdapter(a,host({wetArea:()=>undefined})).sample(0,0),'water');const e=createSurveyDepthAdapter(a,host({clearVolume:()=>false}));ok(e.sample(0,0).surfaceClear===false&&!e.sweep(p(0,0),p(1,0)),'solid');}],
 ['coverage boundary rejects partial footprint',()=>{const e=createSurveyDepthAdapter(fixture(),host());ok(!e.sample(8,0)&&!e.sweep(p(0,0),p(8,0)),'edge');}],
 ['invalid coordinates and tampered source indices fail closed',()=>{const a=fixture();a.cells[0].source=8;ok(reject(()=>createSurveyDepthAdapter(a,host())),'index');const e=createSurveyDepthAdapter(fixture(),host());ok(!e.sample(NaN,0)&&!e.sweep(p(0,0),p(0,0,Infinity)),'finite');}],
 ['source pack copied into immutable runtime depth grid',()=>{const a=fixture(),e=createSurveyDepthAdapter(a,host());const d=e.sample(0,0).bottomDepth;a.cells[44].minDepth=100;ok(e.sample(0,0).bottomDepth===d,'mutation');}]
 ];
}
for(const [name,fn] of cases())test(name,fn);
