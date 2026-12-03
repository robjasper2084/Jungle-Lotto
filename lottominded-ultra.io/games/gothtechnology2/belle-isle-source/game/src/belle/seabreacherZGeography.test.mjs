import {test} from 'node:test';
import assert from 'node:assert/strict';
import {surveyCellDepth,polygonTouchesRect,createShorelineMask,createGeographicClearance,buildSurveyRiverbed} from './seabreacherZGeography.mjs';
function cases(){
 const a=(v,m)=>{if(!v)throw Error(m);},rect=(x,z,w=1,h=1)=>({minX:x,maxX:x+w,minZ:z,maxZ:z+h}),ring=(x,z,w,h)=>[[x,z],[x+w,z],[x+w,z+h],[x,z+h]];
 const pack=()=>({schema:1,coordinateFrame:'belle-map-xz-metres',verticalFrame:'depth-below-local-game-water',mapOrigin:[-83.00175,42.3468],originX:0,originZ:0,cellSize:5,cols:8,rows:8,cells:Array.from({length:64},()=>({minDepth:8,uncertainty:.25}))});
 const map=()=>({origin:[-83.00175,42.3468],island:ring(50,50,20,20),mainland:ring(-30,-30,10,10),outerIslets:[],landPolygons:[],buildings:[],water:[],bridge:{a:[60,60],b:[80,60],width:3}});
 return [
 ['exact polygon crossing, containment and boundary contact',()=>{a(polygonTouchesRect([[-1,2],[6,2],[6,2.1],[-1,2.1]],rect(0,0,5,5)),'thin crossing');a(polygonTouchesRect(ring(-5,-5,20,20),rect(0,0,5,5)),'contained');a(polygonTouchesRect(ring(5,0,1,1),rect(0,0,5,5)),'touch');a(!polygonTouchesRect(ring(7,0,1,1),rect(0,0,5,5)),'disjoint');}],
 ['mapped island blocks covered survey cells',()=>{const m=map();m.island=ring(10,10,10,10);const k=createShorelineMask(pack(),m);a(k.isExcluded(2*8+2)&&!k.wetArea(rect(12,12)),'land');a(k.wetArea(rect(27,27)),'open water');}],
 ['inland water and small islets are excluded',()=>{const m=map();m.water=[{points:ring(11,11,1,1)}];m.outerIslets=[{points:ring(26,26,1,1)}];const k=createShorelineMask(pack(),m);a(!k.wetArea(rect(12,12))&&!k.wetArea(rect(27,27)),'exclusions');}],
 ['thin bridge and reef polygon cannot be crossed',()=>{const m=map();m.bridge={a:[1,15],b:[39,15],width:1};const k=createShorelineMask(pack(),m,[ring(21,26,1,1)]);a(!k.wetArea(rect(12,12,2,10))&&!k.wetArea(rect(22,27)),'bridge/reef');}],
 ['unknown data and out-of-grid hull envelopes fail closed',()=>{const p=pack();p.cells[18]=null;const k=createShorelineMask(p,map());a(!k.wetArea(rect(12,12))&&!k.wetArea(rect(-1,5))&&!k.wetArea(rect(39,39,2,2)),'unknown');}],
 ['map coordinate mismatch rejects review',()=>{const m=map();m.origin=[0,0];let threw=false;try{createShorelineMask(pack(),m)}catch{threw=true}a(threw,'origin');}],
 ['clearance is not inferred from survey and map',()=>{const k=createShorelineMask(pack(),map()),b={...rect(12,12),minDepth:0,maxDepth:4};a(!createGeographicClearance(k)(b),'unapproved');a(!createGeographicClearance(k,[18],()=>false)(b),'obstruction');a(createGeographicClearance(k,[18],()=>true)(b),'explicit reviewed clearance');a(!createGeographicClearance(k,[18],()=>true)({...b,maxX:17}),'unapproved neighbor');}],
 ['mesh matches conservative bed and leaves missing cells open',()=>{const p=pack();p.cells.fill(null);p.cells[18]={minDepth:8,uncertainty:.25};p.cells[20]={minDepth:6,uncertainty:.5};const k=createShorelineMask(p,map()),g=buildSurveyRiverbed(p,k);a(g.length===1&&g[0].cells===2&&g[0].indices.length===12,'no bridge');a(Math.abs(g[0].positions[1]+surveyCellDepth(p.cells[18]))<.001,'same floor');}],
 ['adjacent observed depths get one joining riser',()=>{const p=pack();p.cells.fill(null);p.cells[18]={minDepth:8,uncertainty:.25};p.cells[19]={minDepth:6,uncertainty:.5};const g=buildSurveyRiverbed(p,createShorelineMask(p,map()));a(g[0].indices.length===18,'two top quads + riser');}],
 ['mapped land cells never emit riverbed geometry',()=>{const p=pack(),m=map();p.cells.fill(null);p.cells[18]={minDepth:8,uncertainty:.25};m.island=ring(11,11,1,1);a(buildSurveyRiverbed(p,createShorelineMask(p,m)).length===0,'land excluded');}]
 ];
}
for(const [name,fn] of cases())test(name,fn);

import {readFileSync} from 'node:fs';
test('actual Belle Isle map rejects bridge and Boat Club on a synthetic coverage control',()=>{
 const map=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8'));
 const pack={schema:1,coordinateFrame:'belle-map-xz-metres',verticalFrame:'depth-below-local-game-water',mapOrigin:map.origin,originX:400,originZ:400,cols:120,rows:100,cellSize:5,cells:Array.from({length:12000},()=>({minDepth:8,uncertainty:.25}))};
 const mask=createShorelineMask(pack,map);
 assert.equal(mask.receipt.total,12000);assert.equal(mask.receipt.surveyed,12000);
 assert.ok(mask.receipt.excluded>0&&mask.receipt.wetCandidates>0);
 assert.equal(mask.wetArea({minX:656,maxX:658,minZ:737,maxZ:739}),false);
 assert.equal(mask.wetArea({minX:419,maxX:422,minZ:749,maxZ:752}),false);
});
