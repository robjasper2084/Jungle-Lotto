import test from 'node:test';
import a from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DETROIT_CANDIDATE,DETROIT_FIT,auditDetroitCourse,TRAINING_COURSE} from './hydrofestDetroitCourse.mjs';
import {HydrofestPreviewRace} from './hydrofestPreviewRace.mjs';
function detroitTests(test,a,map){
 const c=DETROIT_CANDIDATE;
 test('actual game map clears the entire 140 m provisional corridor',()=>{const r=auditDetroitCourse(map);a.equal(r.passed,true);a.equal(r.samples,876);a.ok(r.landCorridorLowerBoundM>=25);a.ok(r.bridgeCorridorLowerBoundM>=25);a.equal(r.surveyedBuoys,false);a.equal(r.bathymetryVerified,false);});
 test('map projection, missing geometry and inserted land fail closed',()=>{a.throws(()=>auditDetroitCourse({...map,origin:[0,0]}));a.throws(()=>auditDetroitCourse({...map,landPolygons:[]}));const p=c.coursePoint(100);const land=[[p.x-10,p.z-10],[p.x+10,p.z-10],[p.x+10,p.z+10],[p.x-10,p.z+10]];a.equal(auditDetroitCourse({...map,outerIslets:[...map.outerIslets,{points:land}]}).passed,false);});
 test('bridge overlap invalidates the candidate',()=>{const g=c.gates[0];a.equal(auditDetroitCourse({...map,bridge:{a:[g.a.x,g.a.z],b:[g.b.x,g.b.z],width:26}}).passed,false);});
 test('fitted geometry is in map units, with circular distance and swept boundaries',()=>{a.equal(c.lengthM,2.72*1609.344);a.equal(c.radiusM,210);a.equal(c.gates.length,8);a.equal(DETROIT_FIT.surveyedBuoys,false);for(let i=0;i<360;i++){const d=i*c.lengthM/360,p=c.coursePoint(d,20),q=c.toLocal(p),w=c.toWorld(q.x,q.z);a.ok(Math.hypot(w.x-p.x,w.z-p.z)<1e-8);const diff=Math.abs(c.courseDistance(p)-d);a.ok(Math.min(diff,Math.abs(diff-c.lengthM))<1e-7);a.ok(c.sweepAllowed(p,p));}const p=c.coursePoint(150,69);a.equal(c.sweepAllowed(p,p),false);a.equal(TRAINING_COURSE.synthetic,true);});
 test('Detroit racing is unavailable until compatible map audit succeeds',()=>{a.throws(()=>new HydrofestPreviewRace({courseId:c.id}));a.throws(()=>new HydrofestPreviewRace({courseId:'unknown'}));const race=new HydrofestPreviewRace({courseId:c.id,map});a.equal(race.snapshot().courseId,c.id);});
 function run(laps,opponents,maxSeconds){const r=new HydrofestPreviewRace({courseId:c.id,map,laps,opponents});r.setPaused(false);let s;for(let i=0;i<maxSeconds*30;i++){s=r.advance(1/30,{throttle:0,steer:0},true);if(s.session.state!=='open')break;}return s;}
 test('all six boats complete one lap on the fitted Detroit course',()=>{const s=run(1,5,160);a.equal(s.session.state,'closed');a.equal(s.results.length,6);a.ok(s.results.every(r=>r.status==='finished'&&r.laps===1&&r.extraLaps===0&&r.bestLapMs>80000&&r.bestLapMs<100000));});
 test('all four boats complete three laps on the fitted Detroit course',()=>{const s=run(3,3,350);a.equal(s.session.state,'closed');a.equal(s.results.length,4);a.ok(s.results.every(r=>r.status==='finished'&&r.laps===3&&r.extraLaps===0));});
}
detroitTests(test,a,JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8')));
