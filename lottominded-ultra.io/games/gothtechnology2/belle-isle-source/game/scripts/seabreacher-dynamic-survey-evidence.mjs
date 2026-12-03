/** Actual NOAA depth pack + existing game fleet geometry, controlled collision scenarios.
 * No runtime world clearance, movement approval, render or performance claim. */
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import * as T from 'three';
import {vesselModel} from '../src/belle/riverVessels.ts';
import {makeRiverTraffic,vesselPose} from '../src/belle/riverTrafficPlan.ts';
import {createShorelineMask} from '../src/belle/seabreacherZGeography.mjs';
import {createSurveyDepthAdapter} from '../src/belle/seabreacherZSurveyDepth.mjs';
import {SeabreacherZController} from '../src/belle/seabreacherZController.mjs';
import {linearOriginPath,encloseObstacle,createObstacleInterval} from '../src/belle/seabreacherZObstacleInterval.mjs';
import {readSurveyArtifact} from './seabreacher-survey-evidence.mjs';
const game=resolve(import.meta.dirname,'..'),out=resolve(game,'output/seabreacher-dynamic-evidence');
await mkdir(out,{recursive:true});
const report={passed:false,reviewOnly:true,approvedDiveCells:0,commit:process.env.Z_SHA,surveyRun:process.env.Z_SURVEY_RUN,surveyCommit:process.env.Z_SURVEY_SHA,checks:[],models:[],errors:[],limitations:'Real NOAA cells and existing Three.js fleet geometry in an offline controlled game-logic scenario. Linear test trajectory and fixed attitude are authored, not the live fleet. Route samples are diagnostic only. No production authorization, native browser/GPU, physical iPad or real navigation claim.'};
const models=[];
try{
 assert.ok(process.env.Z_SURVEY_DIR,'Verified NOAA artifact required');
 const folder=resolve(process.env.Z_SURVEY_DIR),mapPath=resolve(game,'public/belle/map.json');
 report.survey=await readSurveyArtifact(folder,mapPath,process.env.Z_SURVEY_SHA);
 const pack=JSON.parse(await readFile(resolve(folder,'depth-pack.json'),'utf8')),map=JSON.parse(await readFile(mapPath,'utf8')),mask=createShorelineMask(pack,map);
 const {cols,rows,cellSize:s,originX:x,originZ:z}=pack,coverage={min:[x,-20,z],max:[x+cols*s,50,z+rows*s]};
 const identity=[1,0,0,0,1,0,0,0,1];
 const staticEnv=createSurveyDepthAdapter(pack,{mapOrigin:map.origin,wetArea:mask.wetArea,clearVolume:()=>true});
 const deniedEnv=createSurveyDepthAdapter(pack,{mapOrigin:map.origin,wetArea:mask.wetArea,clearVolume:()=>false});
 let best=null;
 for(let row=0;row<rows;row++)for(let col=0;col<cols;col++){
  const p={x:x+(col+.5)*s,z:z+(row+.5)*s,depth:0,heading:0},sample=staticEnv.sample(p.x,p.z);
  if(!sample||!staticEnv.sweep(p,p))continue;
  if(!best||sample.bottomDepth>best.bottomDepth)best={...p,bottomDepth:sample.bottomDepth};
 }
 assert.ok(best&&best.bottomDepth>5,'No suitable real-data depth column');
 const start={x:best.x,z:best.z,depth:0,heading:0};
 assert.equal(deniedEnv.sweep(start,start),false);
 report.depthColumn={...best,centerLimit:best.bottomDepth-1.5};
 report.checks.push('Actual data column selected; same column rejects movement with unapproved host');
 const fleet=makeRiverTraffic(map);assert.ok(fleet.length>=4);
 const cases=[...fleet.map(v=>({id:v.id,kind:v.kind,length:v.length,width:v.width})),{id:'controlled-fishing',kind:'fishing',length:6.5,width:2.5}];
 let controlled;
 for(const v of cases){
  const m=vesselModel(v.kind,v.length,v.width,true,true);models.push(m);
  assert.equal(m.realism.enabled,true,v.id+' detail rejected');
  const localBounds={min:m.localBounds.min.toArray(),max:m.localBounds.max.toArray()};
  const p=new T.Vector3(best.x,.1,best.z),q=new T.Quaternion().setFromEuler(new T.Euler(.04,.75,-.03,'YXZ'));
  m.group.position.copy(p);m.group.quaternion.copy(q);m.group.updateMatrixWorld(true);
  const e=new T.Matrix4().makeRotationFromQuaternion(q).elements,rotation=[e[0],e[4],e[8],e[1],e[5],e[9],e[2],e[6],e[10]];
  const fixed=encloseObstacle({id:v.id,localBounds,originPath:linearOriginPath(p.toArray(),p.toArray()),attitude:'fixed',rotation});
  const arbitrary=encloseObstacle({id:v.id,localBounds,originPath:linearOriginPath(p.toArray(),p.toArray()),attitude:'any'});
  const oldWorld=m.localBounds.clone().applyMatrix4(m.group.matrixWorld),actual=new T.Box3().setFromObject(m.group);
  const asBox=o=>new T.Box3(new T.Vector3(...o.min),new T.Vector3(...o.max));
  assert.ok(asBox(fixed).containsBox(oldWorld)&&asBox(fixed).containsBox(actual),v.id+' fixed enclosure');
  assert.ok(asBox(arbitrary).containsBox(actual),v.id+' rotation-independent enclosure');
  report.models.push({id:v.id,kind:v.kind,localBounds,verifiedModelEnvelope:true});
  if(v.id==='controlled-fishing')controlled={id:v.id,localBounds};
 }
 report.checks.push('Actual fleet mesh and historical collision bounds contained under rotated model poses');
 // Actual fleet route snapshots, not a guarantee about motion between samples.
 // Do not omit a hull because it fades out of the camera.
 report.routeSamples={seconds:90,samplesPerVessel:91,intersections:0,minimumCenterDistanceM:null};
 for(const v of fleet)for(let t=0;t<=90;t++){
  const pose=vesselPose(v,t,best.x,best.z,{x:0,z:0,heading:0,speed:0,visible:false,fade:0});
  const d=Math.hypot(pose.x-best.x,pose.z-best.z);
  const old=report.routeSamples.minimumCenterDistanceM;
  report.routeSamples.minimumCenterDistanceM=old===null?d:Math.min(old,d);
  if(pose.x>=x&&pose.x<=x+cols*s&&pose.z>=z&&pose.z<=z+rows*s)report.routeSamples.intersections++;
 }
 assert.ok(controlled);
 const c=controlled.localBounds,reach=Math.max(Math.abs(c.min[0]),Math.abs(c.max[0]))+3+2;
 const left=[best.x-reach,.1,best.z],right=[best.x+reach,.1,best.z];
 const make=(a,b,t0,t1)=>createObstacleInterval({startMs:t0,endMs:t1,expectedIds:[controlled.id],obstacles:[encloseObstacle({...controlled,originPath:linearOriginPath(a,b),attitude:'fixed',rotation:identity})],coverage});
 let now=0,end=1000,interval=make(left,left,now,end);
 const env=createSurveyDepthAdapter(pack,{mapOrigin:map.origin,wetArea:mask.wetArea,clearVolume:v=>interval.query(v,now,end).clear});
 assert.ok(env.sweep(start,start),'left endpoint clearance');
 interval=make(right,right,now,end);assert.ok(env.sweep(start,start),'right endpoint clearance');
 interval=make(left,right,now,end);assert.equal(env.sweep(start,start),false,'crossing hull must block surface');
 report.checks.push('Actual model moving across a surveyed column rejects a full-interval sweep despite clear endpoints');
 const target=Math.max(3,-(.1+c.min[1])+1.5+.25);
 assert.ok(target<best.bottomDepth-1.5,'Insufficient real depth below test hull');
 const sub=new SeabreacherZController(best.x,best.z,0),dt=1/60;
 function step(input,a,b){end=now+dt*1000;interval=make(a,b,now,end);const snap=sub.advance(dt,input,env);now=end;return snap;}
 for(let i=0;i<Math.ceil(target/.8*60);i++)step({dive:1},left,left);
 let snap;for(let i=0;i<180;i++)snap=step({},left,left);
 assert.ok(snap.pose.depth>target-.1&&snap.pose.depth<=best.bottomDepth-1.5&&snap.mode==='hover'&&!snap.emergency);
 const overhead=[best.x,.1,best.z],lerp=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
 // The tunneling negative control above is adversarial. This ascent scenario
 // instead moves a scripted surface model at 0.8 m/s, with a new bound each step.
 const travelFrames=Math.ceil(reach/.8*60);
 for(let i=0;i<travelFrames;i++){
  snap=step({},lerp(left,overhead,i/travelFrames),lerp(left,overhead,(i+1)/travelFrames));
  assert.equal(snap.mode,'hover');assert.equal(snap.collision,false);assert.equal(snap.emergency,null);
 }
 const before=snap.pose.depth;
 snap=step({emergency:true},overhead,overhead);
 assert.equal(snap.mode,'emergency-hold');assert.equal(snap.pose.depth,before);
 report.blockedAscent={before,after:snap.pose.depth,mode:snap.mode,scriptedBoatSpeedMps:reach/(travelFrames*dt)};
 let heldSteps=1;
 for(let i=0;i<travelFrames;i++){
  const previous=snap.pose.depth;
  snap=step({emergency:true},lerp(overhead,right,i/travelFrames),lerp(overhead,right,(i+1)/travelFrames));
  if(snap.mode==='emergency-hold'){assert.equal(snap.pose.depth,previous);heldSteps++;}
 }
 report.blockedAscent.heldSteps=heldSteps;
 for(let i=0;i<60*20;i++){snap=step({emergency:true},right,right);if(snap.mode==='emergency-surface')break;}
 assert.equal(snap.mode,'emergency-surface');assert.ok(snap.pose.depth<=.008);
 report.clearAscent={depth:snap.pose.depth,mode:snap.mode};
 report.checks.push('Actual controller holds under crossing hull and resumes ascent only after the test obstacle leaves');
 const bad={...start,depth:best.bottomDepth-1.5+.01};
 assert.equal(staticEnv.sweep(bad,bad),false);assert.equal(deniedEnv.sweep(start,start),false);
 report.checks.push('Measured bed limit rejects over-depth sweep; production approval remains absent');
 report.passed=true;
}catch(e){report.errors.push(e.stack||String(e));}
finally{for(const m of models)m.dispose();await writeFile(resolve(out,'report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));if(!report.passed)process.exitCode=1;}
