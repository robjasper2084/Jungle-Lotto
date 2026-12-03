/** Compare actual controllers with a pinned baseline; deterministic simulation, not hardware FPS acceptance. */
import fs from 'node:fs/promises';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {build} from 'esbuild';

const game=path.resolve(import.meta.dirname,'..');
const root=execFileSync('git',['rev-parse','--show-toplevel'],{cwd:game,encoding:'utf8'}).trim();
const out=path.resolve(process.env.CONTROL_COMPARISON_OUTPUT??path.join(game,'output/control-comparison'));
const base=process.env.CONTROL_COMPARISON_BASE??'cf47a5e04e8951dcab4fd6d33de8517922234bb2';
await fs.mkdir(out,{recursive:true});
const entry=`export {HoverController,flightAxis} from ${JSON.stringify(game+'/src/belle/hoverController.ts')};
export {RideCore} from ${JSON.stringify(game+'/runtime/ride-core/src/ridecore.ts')};
export {gentleSteering} from ${JSON.stringify(game+'/runtime/ride-core/src/rideComfort.ts')};
export {stickAxes} from ${JSON.stringify(game+'/src/belle/mobileInput.ts')};`;
await fs.writeFile(path.join(out,'entry.ts'),entry);
const baselinePlugin={name:'verified-baseline',setup(b){b.onLoad({filter:/\.(?:ts|mjs|js|json)$/},args=>{
  if(!args.path.startsWith(root+'/')||args.path.startsWith(out+path.sep)||args.path.includes('/node_modules/'))return;
  const file=path.relative(root,args.path);
  const contents=execFileSync('git',['show',base+':'+file],{cwd:root,encoding:'utf8',maxBuffer:32*1024*1024});
  return {contents,loader:args.path.endsWith('.json')?'json':args.path.endsWith('.ts')?'ts':'js',resolveDir:path.dirname(args.path)};
});}};
for(const label of ['baseline','candidate'])await build({entryPoints:[out+'/entry.ts'],bundle:true,platform:'node',format:'esm',outfile:out+'/'+label+'.mjs',tsconfig:game+'/tsconfig.json',logLevel:'warning',plugins:label==='baseline'?[baselinePlugin]:[]});
const baseline=await import(pathToFileURL(out+'/baseline.mjs'));
const candidate=await import(pathToFileURL(out+'/candidate.mjs'));

const flat={land:()=>true,height:()=>2,raycastFlight:()=>null,obstructed:()=>false};
const wheelTerrain={sampleGround(_x,_z,out){out.height=0;out.normal={x:0,y:1,z:0};out.surface='pavement';out.offCourse=false;return out;},raycast:()=>null,raycastObstacle:()=>null};
const idle={throttle:0,steer:0,lift:0,brake:false,boost:false};
const dt=1/120;
function flight(lib,mode='classic'){
 const c=new lib.HoverController(flat,{x:0,z:0,heading:0});c.setMode(mode);assert(c.startFlight({x:0,y:10,z:0,heading:0}));return c;
}
function wheel(lib){return new lib.RideCore(wheelTerrain,{spawn:{position:{x:0,y:0,z:0},headingY:0}});}
function advance(c,seconds,input,hz=120){for(let i=0;i<Math.round(seconds*hz);i++)c.advance(1/hz,input);}
function sampleHover(c,input,seconds=1){
 const samples=[];let previousSpeed=c.pose.speed,previousHeading=c.pose.heading,previousYaw=0,previousAcceleration=0;
 for(let i=1;i<=Math.round(seconds/dt);i++){
  c.advance(dt,input);const speed=c.pose.speed,yaw=(c.pose.heading-previousHeading)/dt,acceleration=(speed-previousSpeed)/dt;
  samples.push({t:i*dt,speed,yaw,acceleration,yawChange:yaw-previousYaw,jerk:(acceleration-previousAcceleration)/dt});
  previousSpeed=speed;previousHeading=c.pose.heading;previousYaw=yaw;previousAcceleration=acceleration;
 }
 return samples;
}
function indexed(rows,t){return rows[Math.round(t/dt)-1];}
function response(lib){
 const h=flight(lib),hOnset=sampleHover(h,{...idle,throttle:1,steer:1},1);
 const releaseHeading=h.pose.heading;
 const hRelease=sampleHover(h,idle,1);
 const hBeforeReverse=flight(lib);advance(hBeforeReverse,1,{...idle,steer:1});
 const hReverse=sampleHover(hBeforeReverse,{...idle,steer:-1},.5);
 const drone=flight(lib,'drone');advance(drone,3,{...idle,throttle:1,strafe:.5});const droneStart=drone.pose.speed;
 const droneRelease=sampleHover(drone,idle,3);
 const brake=flight(lib,'classic');advance(brake,3,{...idle,throttle:1});const brakeSpeed=brake.pose.speed;advance(brake,.1,{...idle,brake:true});
 const droneBrake=flight(lib,'drone');advance(droneBrake,3,{...idle,throttle:1,strafe:1});const beforeDroneBrake={...droneBrake.pose};droneBrake.advance(dt,{...idle,brake:true});
 const droneCruise=flight(lib,'drone');advance(droneCruise,3,{...idle,throttle:1});assert(droneCruise.toggleCruise());droneCruise.adjustCruise(40);advance(droneCruise,7.5,idle);const cruiseBefore=droneCruise.pose.speed;droneCruise.cancelCruise();droneCruise.advance(dt,{...idle,throttle:.5});
 const w=wheel(lib),wRows=[];let prev=0,prevAcc=0;
 for(let n=1;n<=120;n++){w.advance(dt,{throttle:1});const acceleration=(w.current.speed-prev)/dt;wRows.push({t:n*dt,speed:w.current.speed,acceleration,jerk:(acceleration-prevAcc)/dt,motor:w.controller.captureState().fields.motor});prev=w.current.speed;prevAcc=acceleration;}
 const wRelease=[];for(let n=1;n<=120;n++){const before=w.current.speed;w.advance(dt,{});wRelease.push({t:n*dt,speed:w.current.speed,acceleration:(w.current.speed-before)/dt,motor:w.controller.captureState().fields.motor});}
 const wb=wheel(lib);advance(wb,3,{throttle:1});const wheelBrakeStart=wb.current.speed;advance(wb,.1,{throttle:-1});const wheelBrake100ms=wb.current.speed;advance(wb,8,{throttle:-1});const heldReverseSpeed=wb.current.speed;advance(wb,.25,{});advance(wb,1,{throttle:-1});
 return {
  summary:{
   hoverFirstFrameAcceleration:hOnset[0].acceleration,hoverFirstFrameYaw:hOnset[0].yaw,hoverYaw100ms:indexed(hOnset,.1).yaw,hoverSpeed100ms:indexed(hOnset,.1).speed,
   hoverYawPeakStep:Math.max(...hOnset.map(x=>Math.abs(x.yawChange))),hoverYawReleaseRadians:Math.abs(h.pose.heading-releaseHeading),hoverYawAtRelease250ms:indexed(hRelease,.25).yaw,
   hoverReverseFirstFrameYaw:hReverse[0].yaw,hoverReversalCrossingSeconds:hReverse.find(x=>x.yaw>0)?.t??null,
   droneReleaseStartSpeed:droneStart,droneReleaseFirstFrameDeceleration:-droneRelease[0].acceleration,droneSettleBelowPointOneSeconds:droneRelease.find(x=>x.speed<.1)?.t??null,
   classicBrakeLoss100ms:brakeSpeed-brake.pose.speed,droneBrakeSpeed:droneBrake.pose.speed,droneBrakeDistance:Math.hypot(droneBrake.pose.x-beforeDroneBrake.x,droneBrake.pose.z-beforeDroneBrake.z),droneCruiseBeforeCancel:cruiseBefore,droneCruiseAfterCancel:droneCruise.pose.speed,droneCruiseFirstFrameSpeedDrop:cruiseBefore-droneCruise.pose.speed,
   wheelFirstFrameAcceleration:wRows[0].acceleration,wheelAcceleration100ms:indexed(wRows,.1).acceleration,wheelSpeed100ms:indexed(wRows,.1).speed,wheelSpeed1s:wRows.at(-1).speed,wheelPeakLaunchJerk:Math.max(...wRows.map(x=>Math.abs(x.jerk))),
   wheelReleaseMotorFirstFrame:wRelease[0].motor,wheelMotorReleaseTime:wRelease.find(x=>Math.abs(x.motor)<.001)?.t??null,wheelReleaseMotorImpulse:wRelease.reduce((sum,x)=>sum+x.motor*dt,0),wheelReleasePeakSpeedGain:Math.max(...wRelease.map(x=>x.speed))-wRows.at(-1).speed,wheelBrakeLoss100ms:wheelBrakeStart-wheelBrake100ms,heldReverseSpeed,reverseAfterRearm:wb.current.speed,
   wheelSteeringAtPoint2:lib.gentleSteering(.2),wheelSteeringAtPoint5:lib.gentleSteering(.5),wheelSteeringAtFull:lib.gentleSteering(1),touchAtPoint2:lib.stickAxes(9,0,45).steer,touchAtPoint5:lib.stickAxes(22.5,0,45).steer,
  },series:{hoverOnset:hOnset,hoverRelease:hRelease,hoverReverse:hReverse,droneRelease,wheelOnset:wRows,wheelRelease:wRelease}
 };
}
function checks(lib){
 const results=[];const check=(name,fn)=>{try{fn();results.push({name,pass:true});}catch(e){results.push({name,pass:false,error:e.message});}};
 for(const mode of ['classic','drone']){
  check(mode+' 30/60/120 Hz trajectory agreement',()=>{
   const simulate=hz=>{const c=flight(lib,mode);advance(c,.5,{...idle,throttle:1,steer:1},hz);advance(c,1,{...idle,throttle:.65,steer:-.4},hz);advance(c,.5,idle,hz);return c.pose;};
   const p=simulate(120);for(const hz of [30,60]){const q=simulate(hz);for(const k of ['x','y','z','heading','speed'])assert(Math.abs(p[k]-q[k])<1e-8,k+' differs at '+hz);}
  });
  check(mode+' stop/reset clears all delayed movement',()=>{
   const c=flight(lib,mode);advance(c,.2,{...idle,throttle:1,steer:1,strafe:1});c.stop();const p={...c.pose};advance(c,.5,idle);assert.equal(c.pose.heading,p.heading);assert.equal(c.pose.x,p.x);assert.equal(c.pose.z,p.z);assert.equal(c.pose.speed,0);
   c.reset(0,0,0);c.startFlight({x:0,y:10,z:0,heading:0});advance(c,.5,idle);assert.equal(c.pose.x,0);assert.equal(c.pose.z,0);assert.equal(c.pose.heading,0);
  });
  check(mode+' zero dt does not move',()=>{const c=flight(lib,mode);const p={...c.pose};c.advance(0,{...idle,throttle:1,steer:1,lift:1});assert.deepEqual(c.pose,p);});
 }
 check('drone cruise cancellation eases from current momentum',()=>{const c=flight(lib,'drone');advance(c,3,{...idle,throttle:1});assert(c.toggleCruise());c.adjustCruise(40);advance(c,7.5,idle);const speed=c.pose.speed;c.cancelCruise();c.advance(dt,{...idle,throttle:.5});assert(speed>35);assert(Math.abs(speed-c.pose.speed)<=14*dt+1e-8);});
 check('wheel 30/60/120 Hz trajectory agreement',()=>{
  const simulate=hz=>{const c=wheel(lib);advance(c,1,{throttle:1,steer:.35},hz);advance(c,.5,{throttle:.6,steer:-.5},hz);advance(c,.5,{},hz);return c.current;};
  const p=simulate(120);for(const hz of [30,60]){const q=simulate(hz);for(const k of ['x','y','z','headingY','speed'])assert(Math.abs(p[k]-q[k])<1e-8,k+' differs at '+hz);}
 });
 check('wheel reset clears delayed movement',()=>{const c=wheel(lib);advance(c,.2,{throttle:1,steer:1});c.reset();advance(c,.5,{});assert.equal(c.current.speed,0);assert.equal(c.current.headingY,0);assert.equal(c.current.x,0);assert.equal(c.current.z,0);});
 check('wheel snapshot replay deterministic',()=>{
  const a=wheel(lib),b=wheel(lib);advance(a,.6,{throttle:1,steer:.4});b.controller.restoreState(a.controller.captureState());
  // CaptureState covers controller physics; compare stepping both underlying controllers.
  for(let n=0;n<120;n++){const input={throttle:n<30?-.5:0,steer:n<60?-.3:0,crouch:false,hop:false,hopHeld:false,reset:false,trick:0};a.controller.step(dt,input);b.controller.step(dt,input);}
  assert.deepEqual(a.controller.captureState(),b.controller.captureState());
 });
 check('wheel old snapshot restores finite response',()=>{const old=wheel(baseline);advance(old,.5,{throttle:1,steer:.3});const c=wheel(lib);c.controller.restoreState(old.controller.captureState());advance(c,1,{});assert(Object.values(c.current).every(Number.isFinite));});
 check('wheel paused command cannot relaunch',()=>{const c=wheel(lib);advance(c,.1,{throttle:1,steer:.3});c.clearPendingActions();assert.equal(c.controller.captureState().fields.motor,0);const speed=c.current.speed;advance(c,dt,{});assert(c.current.speed<=speed);});
 return results;
}
function matchedWheel(lib,throttle){
 const initial=wheel(baseline);advance(initial,1,{throttle:1});const state=initial.controller.captureState(),c=wheel(lib);
 c.controller.restoreState(state);const p={};c.controller.writePose(p);const startSpeed=p.speed;
 const rows=[];let integral=0;
 for(let i=1;i<=120;i++){
  c.controller.step(dt,{throttle,steer:0,crouch:false,hop:false,hopHeld:false,reset:false,trick:0});c.controller.writePose(p);
  const motor=c.controller.captureState().fields.motor;integral+=Math.max(0,motor)*dt;
  rows.push({t:i*dt,speed:p.speed,motor});
 }
 return {initialSpeed:startSpeed,positiveMotorImpulse:integral,firstFrameMotor:rows[0].motor,speedChange100ms:indexed(rows,.1).speed-startSpeed,speedChange1s:rows.at(-1).speed-startSpeed,peakSpeedGain:Math.max(...rows.map(x=>x.speed))-startSpeed,motorAt100ms:indexed(rows,.1).motor,motorAt250ms:indexed(rows,.25).motor,motorAt350ms:indexed(rows,.35).motor,motorBelowPointOneSeconds:rows.find(x=>Math.abs(x.motor)<.1)?.t??null,series:rows};
}
const result={base,method:'Deterministic CPU simulation using compiled real controllers on clear flat terrain. No rendered, physical-device, native-input or performance-release claim.',baseline:response(baseline),candidate:response(candidate),matchedInitialWheel:{baseline:{release:matchedWheel(baseline,0),brake:matchedWheel(baseline,-1)},candidate:{release:matchedWheel(candidate,0),brake:matchedWheel(candidate,-1)}},checks:{baseline:checks(baseline),candidate:checks(candidate)}};
result.sourceDigests={};
for(const file of ['src/belle/hoverController.ts','src/belle/mobileInput.ts','runtime/ride-core/src/controller.ts','runtime/ride-core/src/ridecore.ts','runtime/ride-core/src/rideDynamics.ts','runtime/ride-core/src/rideComfort.ts','runtime/ride-core/src/balanceEngine.ts'])result.sourceDigests[file]=createHash('sha256').update(await fs.readFile(game+'/'+file)).digest('hex');
await fs.writeFile(out+'/control-comparison.json',JSON.stringify(result,null,2));
console.log(JSON.stringify({baseline:result.baseline.summary,candidate:result.candidate.summary,matchedInitialWheel:Object.fromEntries(Object.entries(result.matchedInitialWheel).map(([k,v])=>[k,Object.fromEntries(Object.entries(v).map(([kind,{series,...s}])=>[kind,s]))])),checks:result.checks},null,2));
if(result.checks.candidate.some(check=>!check.pass))process.exitCode=1;
