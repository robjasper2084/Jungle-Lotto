import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createShorelineMask,buildSurveyRiverbed} from '../src/belle/seabreacherZGeography.mjs';
import {validateSurveyReceipts} from './seabreacher-survey-evidence.mjs';
function fixture(){
 const ring=(x,z)=>[[x,z],[x+1,z],[x+1,z+1],[x,z+1]],origin=[-83.00175,42.3468],packHash='a'.repeat(64),mapHash='b'.repeat(64),commit='c'.repeat(40);
 const sources=[['H13618','a071c27659463a9a38aa9fe0e6d9516b55b8a7868ba500a6d73bea600af5fa20'],['H13619','26200ce6a2527895978e990abb9d7e8e5f2c8adef718a8be9b1892d236866769']].map(([id,sha256])=>({id,sha256,horizontalEpsg:6346,horizontalTransformAccuracyM:2,registrationPadM:5,horizontalOperation:'synthetic test only'}));
 const pack={schema:1,coordinateFrame:'belle-map-xz-metres',verticalFrame:'depth-below-local-game-water',mapOrigin:origin,originX:400,originZ:400,cols:120,rows:100,cellSize:5,sources,cells:Array.from({length:12000},()=>({minDepth:8,uncertainty:.25,source:0}))};
 const map={origin,island:ring(-1000,-1000),mainland:ring(-2000,-2000),outerIslets:[],landPolygons:[],buildings:[],water:[],bridge:{a:[-500,-500],b:[-400,-500],width:2}};
 const q=createShorelineMask(pack,map),report={status:'review-only',packSha256:packHash,gameMapSha256:mapHash,coveredCells:q.receipt.surveyed,totalCells:q.receipt.total};
 const coverage={...q.receipt,packSha256:packHash,gameMapSha256:mapHash,reviewOnly:true,approvedDiveCells:0,triangles:buildSurveyRiverbed(pack,q).reduce((s,c)=>s+c.indices.length/3,0)};
 const metadata=Object.fromEntries(sources.map(s=>[s.id,{sha256:s.sha256,driver:'BAG',count:2,crsWkt:'synthetic test only',bands:['elevation','uncertainty']}]));
 return {pack,map,report,coverage,metadata,commit,expectedCommit:commit,packHash,mapHash};
}
test('receipt consistency fixture does not grant dive approval',()=>{const v=validateSurveyReceipts(fixture());assert.equal(v.approvedDiveCells,0);assert.ok(v.triangles>0);});
test('different commit or pack hash rejects',()=>{const f=fixture();assert.throws(()=>validateSurveyReceipts({...f,commit:'d'.repeat(40)}));assert.throws(()=>validateSurveyReceipts({...f,packHash:'e'.repeat(64)}));});
test('changed original or absent CRS metadata rejects',()=>{const f=fixture();f.pack.sources[0].sha256='f'.repeat(64);assert.throws(()=>validateSurveyReceipts(f));const g=fixture();delete g.metadata.H13618.crsWkt;assert.throws(()=>validateSurveyReceipts(g));});
test('smaller uncertainty reserve or fabricated counts reject',()=>{const f=fixture();f.pack.sources[0].registrationPadM=3;assert.throws(()=>validateSurveyReceipts(f));const g=fixture();g.coverage.wetCandidates++;assert.throws(()=>validateSurveyReceipts(g));});
test('claimed approval or differing rendered mesh receipt rejects',()=>{const f=fixture();f.coverage.approvedDiveCells=1;assert.throws(()=>validateSurveyReceipts(f));const g=fixture();g.coverage.triangles--;assert.throws(()=>validateSurveyReceipts(g));});
