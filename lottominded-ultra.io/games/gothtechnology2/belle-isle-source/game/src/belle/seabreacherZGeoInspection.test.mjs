import {test} from 'node:test';
import {chooseSurveyInspection} from './seabreacherZGeoInspection.mjs';
import {surveyCellDepth} from './seabreacherZGeography.mjs';
function cases(){
 const pack=()=>({schema:1,coordinateFrame:'belle-map-xz-metres',verticalFrame:'depth-below-local-game-water',mapOrigin:[-83.00175,42.3468],originX:400,originZ:500,cols:7,rows:7,cellSize:5,cells:Array.from({length:49},()=>({minDepth:8,uncertainty:.25}))});
 const mask=p=>({isCovered:i=>p.cells[i]!==null});
 const ok=(v,m)=>{if(!v)throw Error(m);};
 return [
 ['read-only submerged camera stays inside surveyed water above conservative bed',()=>{const p=pack(),s=chooseSurveyInspection(p,mask(p));ok(s.reviewOnly&&s.ids.length===9&&s.position.y<0&&s.target.y<0,'submerged');ok(s.position.y>-s.minimumDepth&&s.target.y>-s.minimumDepth,'above bed');ok(s.minimumDepth===surveyCellDepth(p.cells[s.cell]),'same depth');}],
 ['deterministic tie chooses central covered patch',()=>{const p=pack(),s=chooseSurveyInspection(p,mask(p));ok(s.cell===24,'centre');}],
 ['no-data and exclusions never become inspection coverage',()=>{const p=pack();p.cells[24]=null;const s=chooseSurveyInspection(p,mask(p));ok(s&&!s.ids.includes(24),'gap');const blocked=chooseSurveyInspection(p,{isCovered:()=>false});ok(blocked===null,'no patch');}],
 ['shallow or isolated cells cannot produce submerged camera',()=>{const p=pack();p.cells=p.cells.map(()=>({minDepth:1.9,uncertainty:.25}));ok(chooseSurveyInspection(p,mask(p))===null,'shallow');p.cells.fill(null);p.cells[24]={minDepth:8,uncertainty:.25};ok(chooseSurveyInspection(p,mask(p))===null,'isolated');}],
 ['relief selection preserves actual source depth and uncertainty',()=>{const p=pack();p.cells[8]={minDepth:12,uncertainty:.5};const s=chooseSurveyInspection(p,mask(p));ok(s.ids.includes(8)&&s.relief>3,'relief');ok(s.minimumDepth===Math.min(...s.ids.map(i=>surveyCellDepth(p.cells[i]))),'minimum');}],
 ['world origin and cell spacing are retained',()=>{const p=pack(),a=chooseSurveyInspection(p,mask(p));p.originX+=700;p.originZ-=300;const b=chooseSurveyInspection(p,mask(p));ok(b.position.x-a.position.x===700&&b.position.z-a.position.z===-300,'alignment');}]
 ];
}
for(const [name,fn] of cases())test(name,fn);
