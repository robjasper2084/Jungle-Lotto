/** Continuous fleet route diagnostics over actual surveyed map, no dive approval. */
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import * as T from 'three';
import {vesselModel} from '../src/belle/riverVessels.ts';
import {makeRiverTraffic,vesselPose} from '../src/belle/riverTrafficPlan.ts';
import {DisplayedWaterSurface,sampleWaterPose} from '../src/belle/displayedWater.ts';
import {createShorelineMask} from '../src/belle/seabreacherZGeography.mjs';
import {createSurveyDepthAdapter} from '../src/belle/seabreacherZSurveyDepth.mjs';
import {encloseFleetInterval} from '../src/belle/seabreacherZFleetInterval.mjs';
import {createObstacleInterval} from '../src/belle/seabreacherZObstacleInterval.mjs';
import {readSurveyArtifact} from './seabreacher-survey-evidence.mjs';
const game=resolve(import.meta.dirname,'..'),out=resolve(game,'output/seabreacher-fleet-interval-evidence');
await mkdir(out,{recursive:true});
const report={passed:false,reviewOnly:true,approvedDiveCells:0,commit:process.env.Z_SHA,surveyCommit:process.env.Z_SURVEY_SHA,surveyRun:process.env.Z_SURVEY_RUN,intervals:0,poseChecks:0,wrapChecks:0,pilotOverlappingIntervals:0,blockedAtReviewedColumn:0,errors:[],limitations:'Continuous bounds of the deterministic game fleet route contract and displayed-water pose only. Not a complete world collision inventory, native rendering, or real navigation assessment. Diagnostic 90 seconds of simulated routes, not native frame performance.'};
const models=[];
try{
 assert.ok(process.env.Z_SURVEY_DIR);
 const folder=resolve(process.env.Z_SURVEY_DIR),mapPath=resolve(game,'public/belle/map.json');
 report.survey=await readSurveyArtifact(folder,mapPath,process.env.Z_SURVEY_SHA);
 const pack=JSON.parse(await readFile(resolve(folder,'depth-pack.json'),'utf8')),map=JSON.parse(await readFile(mapPath,'utf8')),mask=createShorelineMask(pack,map);
 const {cols,rows,cellSize:s,originX:x,originZ:z}=pack,coverage={min:[x,-20,z],max:[x+cols*s,50,z+rows*s]};
 const staticEnv=createSurveyDepthAdapter(pack,{mapOrigin:map.origin,wetArea:mask.wetArea,clearVolume:()=>true});
 let best=null;
 for(let row=0;row<rows;row++)for(let col=0;col<cols;col++){
  const p={x:x+(col+.5)*s,z:z+(row+.5)*s,heading:0,depth:0},q=staticEnv.sample(p.x,p.z);
  if(q&&staticEnv.sweep(p,p)&&(!best||q.bottomDepth>best.bottomDepth))best={...p,bottomDepth:q.bottomDepth};
 }
 assert.ok(best&&best.bottomDepth>5);
 report.column={...best,centerLimit:best.bottomDepth-1.5};
 const fleet=makeRiverTraffic(map),ids=fleet.map(v=>v.id);
 assert.ok(fleet.length>=4&&new Set(ids).size===ids.length);
 for(const v of fleet){
  const model=vesselModel(v.kind,v.length,v.width,true,true);models.push({v,model,localBounds:{min:model.localBounds.min.toArray(),max:model.localBounds.max.toArray()}});
  assert.equal(model.realism.enabled,true);
 }
 report.vessels=ids;
 const surface=new DisplayedWaterSurface(map),pos=new T.Vector3(),quat=new T.Quaternion(),scale=new T.Vector3(1,1,1),mat=new T.Matrix4(),euler=new T.Euler(0,0,0,'YXZ');
 const asBox=o=>new T.Box3(new T.Vector3(...o.min),new T.Vector3(...o.max));
 function checkPose(entry,envelope,t,view){
  const {v,model}=entry,p=vesselPose(v,t,best.x,best.z,{x:0,z:0,heading:0,speed:0,visible:false,fade:0});
  // Exercise actual displayed-water field both centred on the vessel and
  // centred on the review column. Rendering fade never removes a collider.
  const cx=view===0?p.x:best.x,cz=view===0?p.z:best.z;
  surface.prepare(t,cx,cz,t,true,false);
  const water=sampleWaterPose(surface,p.x,p.z,p.heading,v.length,v.width);
  pos.set(p.x,water.height,p.z);quat.setFromEuler(euler.set(water.pitch,p.heading,water.roll,'YXZ'));
  mat.compose(pos,quat,scale);
  const actual=model.localBounds.clone().applyMatrix4(mat);
  assert.ok(asBox(envelope).containsBox(actual),v.id+' at '+t+' escaped interval '+JSON.stringify({actual:{min:actual.min.toArray(),max:actual.max.toArray()},envelope}));
  report.poseChecks++;
 }
 for(let second=0;second<90;second++){
  const bounds=models.map(m=>encloseFleetInterval(m.v,m.localBounds,second,second+1));
  const frame=createObstacleInterval({startMs:second*1000,endMs:(second+1)*1000,expectedIds:ids,obstacles:bounds,coverage});
  assert.equal(frame.obstacleCount,fleet.length);
  report.intervals++;
  if(bounds.some(b=>b.min[0]<=coverage.max[0]&&b.max[0]>=coverage.min[0]&&b.min[2]<=coverage.max[2]&&b.max[2]>=coverage.min[2]))report.pilotOverlappingIntervals++;
  const volume={minX:best.x-3,maxX:best.x+3,minZ:best.z-3,maxZ:best.z+3,minDepth:-1.5,maxDepth:best.bottomDepth};
  if(!frame.query(volume,second*1000,(second+1)*1000).clear)report.blockedAtReviewedColumn++;
  for(let i=0;i<models.length;i++)for(let k=0;k<=8;k++)for(let view=0;view<2;view++)checkPose(models[i],bounds[i],second+k/8,view);
 }
 // Verify wraps using the actual sample() implementation, including the
 // discontinuity of non-closed routes. Do not treat fade as clearance.
 for(const entry of models){
  const {v}=entry;if(!v.speed)continue;
  const wrap=(1-v.phase)*v.route.length/v.speed,a=Math.max(0,wrap-.4),b=wrap+.4,env=encloseFleetInterval(v,entry.localBounds,a,b);
  for(let k=0;k<=16;k++)checkPose(entry,env,a+(b-a)*k/16,0);
  report.wrapChecks++;
 }
 assert.equal(report.intervals,90);assert.ok(report.poseChecks>=fleet.length*90*18);
 report.passed=true;
}catch(e){report.errors.push(e.stack||String(e));}
finally{for(const m of models)m.model.dispose();await writeFile(resolve(out,'report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));if(!report.passed)process.exitCode=1;}
