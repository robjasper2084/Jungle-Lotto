import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import * as T from 'three';
import {LocationPresentation} from './locationPresentation.ts';
import {roadContactPresentation} from './roadContactPresentation.ts';
import {sceneFrameCap,rideFrameSlot} from './frameBudget.ts';
import {pauseSoftwareStartupScene} from './startupRenderPolicy.ts';
import {RideProfileStats} from './rideProfileStats.ts';
import {createOpenDialogState} from './openDialogState.ts';
import {createPose,type RidePose} from '../../runtime/ride-core/src/controller.ts';
import {RideCore} from '../../runtime/ride-core/src/ridecore.ts';
import type {TerrainSampler} from '../../runtime/ride-core/src/terrain.ts';

const source=readFileSync(new URL('./main.ts',import.meta.url),'utf8');
const ast=ts.createSourceFile('main.ts',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TS);
function call(name:string){
 const matches:ts.CallExpression[]=[];
 const visit=(node:ts.Node)=>{if(ts.isCallExpression(node)&&node.expression.getText(ast)===name)matches.push(node);ts.forEachChild(node,visit);};
 visit(ast);assert.equal(matches.length,1,'Expected one '+name+' integration');return matches[0];
}
function property(object:ts.Expression,key:string){
 assert.ok(ts.isObjectLiteralExpression(object));
 const field=object.properties.find(p=>ts.isPropertyAssignment(p)&&p.name.getText(ast)===key);
 assert.ok(field&&ts.isPropertyAssignment(field));return field.initializer.getText(ast);
}
function declaration(name:string){
 const found=ast.statements.flatMap(function collect(n:ts.Node):ts.FunctionDeclaration[]{return ts.isFunctionDeclaration(n)&&n.name?.text===name?[n]:n.getChildren(ast).flatMap(collect);})[0];
 assert.ok(found?.body,'Missing function '+name);return found;
}
function locationTransition(){
 const changes:ts.NewExpression[]=[];
 const visit=(n:ts.Node)=>{if(ts.isNewExpression(n)&&n.expression.getText(ast)==='RealLocationPanel')changes.push(n);ts.forEachChild(n,visit);};visit(ast);
 assert.equal(changes.length,1);
 return property(changes[0].arguments![0],'onFollowChanged');
}

function frameClockFixture(){
 const frameStatements=declaration('frame').body!.statements;
 const end=frameStatements.findIndex(statement=>ts.isExpressionStatement(statement)&&
  ts.isCallExpression(statement.expression)&&statement.expression.expression.getText(ast)==='world.sky.tick');
 assert.ok(end>=0,'The actual frame prefix must include elapsed time and the sky tick');
 const prefix=frameStatements.slice(0,end+1).map(statement=>statement.getText(ast)).join('\n');
 let boundary:ts.VariableDeclaration|undefined;
 const visit=(node:ts.Node)=>{if(ts.isVariableDeclaration(node)&&node.name.getText(ast)==='breakMeasurementInterval')boundary=node;ts.forEachChild(node,visit);};
 visit(ast);assert.ok(boundary?.initializer,'Missing actual measurement boundary');
 let wallNow=132,associationsBroken=0;
 // The extracted production frame now calls the real production dialog-state checker.
 // This fixture models the same empty document as the previous querySelector stub.
 const hasOpenDialog=createOpenDialogState({querySelector:()=>null} as unknown as Document).hasOpenDialog;
 const interiorFrames:number[]=[];const reviewFrames:number[]=[];
 const context={hasOpenDialog,mirrors:{dispose(){}},recordArea:()=>{},startup:{presented:()=>{}},canvas:{},swimmer:undefined,gameGl:{},graphicsGuard:{check:()=>true},locationPerformance:undefined,pauseSoftwareStartupScene,softwareStartup:false,prepared:true,
  wintergarden:{active:false,frame(_renderer:unknown,dt:number){interiorFrames.push(dt);}},
  seabreacherReview:{active:false,frame(_renderer:unknown,dt:number,_reduced:boolean){reviewFrames.push(dt);}},seabreacherLoading:false,renderer:{},lastInteriorFrame:0,
  cadillac:{riding:true},first:true,blocked:()=>false,photo:{active:false},
  dashboardRadio:{sync(_car:unknown,_inside:boolean){}},
  core:{current:{x:18,z:37}},natureAudio:{update(..._args:unknown[]){}},
  radio:{setTrunkSpeaker(frame:unknown){assert.equal(frame,null);},update(..._args:unknown[]){}},
  active:true,document:{hidden:false,querySelector:()=>null,getElementById:(_id:string):unknown=>null},vr:undefined,scenePreparing:false,ultraTexturePreparing:false,
  riverGallery:undefined,gyroGameplay:false,gyro:undefined,
  resetFrameClock:false,previous:100,lastRender:100,lastMeasurementEligible:true,
  rideProfile:{breakFrameAssociation(){associationsBroken++;}},paused:false,renderFocused:true,sceneFrameCap,rideFrameSlot,cap:60,
  performance:{now:()=>wallNow},clock:0,world:{sky:{hour:8,nightAmount:{value:0},observeFrame(){},tick(){}}},coop:undefined,
  graphics:{value:'high'},frameBudget:undefined,online:undefined,reduced:true};
 const sandbox=vm.createContext(context);
 const js=ts.transpileModule(`({boundary:${boundary.initializer.getText(ast)},frame(now:number){${prefix}\nreturn {elapsed,dt,eligibleFrame};}})`,
  {compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
 const run=vm.runInContext(js,sandbox) as {boundary:()=>void;frame:(now:number)=>{elapsed:number;dt:number;eligibleFrame:boolean}|undefined};
 return {context,run,interiorFrames,reviewFrames,wall(value:number){wallNow=value;},get associationsBroken(){return associationsBroken;}};
}

test('tuning keeps the driver clock running and yields the dashboard to other views',()=>{
 const f=frameClockFixture(),inside:boolean[]=[];
 f.context.dashboardRadio.sync=(car,visible)=>{assert.equal(car,f.context.cadillac);inside.push(visible);};
 const start=f.run.frame(125)!;
 assert.equal(start.eligibleFrame,true);
 assert.ok(start.dt>0);
 f.context.first=false;f.run.frame(150);
 f.context.first=true;f.context.photo.active=true;f.run.frame(175);
 f.context.photo.active=false;f.context.blocked=()=>true;f.run.frame(200);
 f.context.blocked=()=>false;f.run.frame(225);
 assert.deepEqual(inside,[true,false,false,false,true]);
});

test('the river pilot hosts the tuner and suspends it on focus loss and nested dialogs',()=>{
 const f=frameClockFixture(),states:unknown[][]=[];
 let modal=false;
 const pilot={querySelector:(s:string)=>s==='dialog[open]'&&modal?{}:null};
 f.context.document.getElementById=id=>id==='river-pilot'?pilot:null;
 f.context.radio.update=(...args)=>{states.push(args);};
 f.context.seabreacherReview.active=true;
 f.run.frame(125);f.context.renderFocused=false;f.run.frame(160);
 f.context.renderFocused=true;modal=true;f.run.frame(185);
 modal=false;f.run.frame(210);
 assert.deepEqual(states,[false,true,true,false].map(paused=>[true,paused,false,false,true,pilot]));
});

test('the pilot blocks birds at the surface, underwater and without the optional river simulation',()=>{
 for(const underwater of [undefined,false,true]){
  const f=frameClockFixture(),mixes:unknown[][]=[];
  f.context.natureAudio.update=(...args)=>{mixes.push(args);};
  f.context.document.getElementById=id=>id==='river-pilot'?{querySelector:()=>null}:null;
  f.context.seabreacherReview.active=true;
  if(underwater!==undefined)Object.assign(f.context.world,{riverExploration:{
   audioFrame:()=>({x:2,z:4,underwater,playing:true})
  }});
  f.run.frame(125);
  assert.deepEqual(mixes,[[underwater===undefined?18:2,underwater===undefined?37:4,false,true,8,true]]);
 }
});

test('Z pilot honors reduced motion, suspends regular riding and reanchors on return',()=>{
 const f=frameClockFixture(),frames:number[]=[];
 const pilot={active:true,frame(_renderer:unknown,dt:number,reduced:boolean){
  assert.equal(reduced,true);frames.push(dt);
 }};
 Object.assign(f.context,{seabreacherReview:pilot});
 f.run.frame(125);f.run.frame(130);
 assert.deepEqual(frames,[.025]);assert.equal(f.context.clock,0);
 f.context.renderFocused=false;f.run.frame(900);
 f.context.renderFocused=true;f.run.frame(920);
 assert.deepEqual(frames,[.025,.02]);
 pilot.active=false;f.context.resetFrameClock=true;
 const outside=f.run.frame(960)!;
 assert.equal(outside.dt,0);assert.equal(outside.eligibleFrame,false);
});

test('Wintergarden frames respect focus and the frame cap and suspend the outdoor clock',()=>{
 const f=frameClockFixture();
 f.context.wintergarden.active=true;
 f.run.frame(125);f.run.frame(130);
 assert.deepEqual(f.interiorFrames,[.025]);
 assert.equal(f.context.lastInteriorFrame,125);
 assert.equal(f.context.clock,0);
 assert.equal(f.context.lastMeasurementEligible,false);
 f.context.renderFocused=false;f.run.frame(300);
 assert.equal(f.context.previous,300);
 assert.equal(f.interiorFrames.length,1);
 f.context.renderFocused=true;f.run.frame(320);
 assert.deepEqual(f.interiorFrames,[.025,.02]);
 f.context.wintergarden.active=false;f.context.resetFrameClock=true;
 const outside=f.run.frame(355)!;
 assert.equal(outside.dt,0);assert.equal(outside.eligibleFrame,false);
});

test('Seabreacher review frames preserve focus, frame cap and ordinary riding clock boundary',()=>{
 const f=frameClockFixture();
 f.context.seabreacherReview.active=true;
 f.run.frame(125);f.run.frame(130);
 assert.deepEqual(f.reviewFrames,[.025]);
 assert.equal(f.context.clock,0);
 assert.equal(f.context.lastMeasurementEligible,false);
 f.context.renderFocused=false;f.run.frame(300);
 assert.equal(f.context.previous,300);assert.equal(f.reviewFrames.length,1);
 f.context.renderFocused=true;f.run.frame(320);
 assert.deepEqual(f.reviewFrames,[.025,.02]);
 f.context.seabreacherReview.active=false;f.context.resetFrameClock=true;
 const outside=f.run.frame(355)!;
 assert.equal(outside.dt,0);assert.equal(outside.eligibleFrame,false);
});

test('an asynchronous Seabreacher launch suspends the island from the click through module readiness',()=>{
 const f=frameClockFixture();f.context.seabreacherLoading=true;
 for(const now of [125,500,1500,3000])assert.equal(f.run.frame(now),undefined);
 assert.equal(f.context.clock,0);assert.equal(f.context.previous,3000);
 assert.equal(f.context.lastMeasurementEligible,false);assert.equal(f.associationsBroken,4);
 assert.equal(f.interiorFrames.length,0);assert.equal(f.reviewFrames.length,0);
 // A cancelled or failed import returns to the island without replaying the
 // suspended elapsed time. A successful import uses the review branch above.
 f.context.seabreacherLoading=false;f.context.resetFrameClock=true;
 const resumed=f.run.frame(3100)!;assert.equal(resumed.dt,0);assert.equal(resumed.eligibleFrame,false);
 assert.equal(f.run.frame(3120)!.dt,.02);
});

test('both actual Seabreacher launch handlers pause before awaiting a module and release on failure or cancellation',async()=>{
 for(const moduleName of ['openSeabreacherReview','openSeabreacherGeographicReview'])for(const outcome of ['open','cancel','fail']){
  let handler:ts.ArrowFunction|undefined;
  const find=(node:ts.Node)=>{
   if(ts.isBinaryExpression(node)&&node.left.getText(ast).endsWith('.onclick')&&ts.isArrowFunction(node.right)&&node.right.getText(ast).includes('const {'+moduleName+'}=await '))handler=node.right;
   ts.forEachChild(node,find);
  };find(ast);assert(handler,'Actual '+moduleName+' click handler');
  const events:string[]=[];let finish!:(value:unknown)=>void,reject!:(reason:unknown)=>void,allowed=true;
  const pending=new Promise((yes,no)=>{finish=yes;reject=no;});
  const state={SEABREACHER_PREVIEW:true,seabreacherLoading:false,seabreacherReview:undefined as unknown,entry:{disabled:false,textContent:''},geographic:{disabled:false,textContent:''},
   el:()=>({close(){events.push('menu-close');}}),allowed:()=>allowed,clear(){events.push('clear');},release(){events.push('release');},resetFrameClock:false,
   realLocation:undefined,snap:false,canvas:{focus(){}},console:{error(){events.push('error');}},loadReview(){events.push('load');return pending;}};
  const script=handler.getText(ast).replace(/await (?:import\('[^']+'\)|loadSeabreacherReview\(\))/,'await loadReview()');
  const click=vm.runInNewContext(ts.transpileModule('('+script+')',{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,state) as ()=>Promise<void>;
  const running=click();assert(state.seabreacherLoading);assert(state.resetFrameClock);
  assert(events.indexOf('clear')>=0&&events.indexOf('clear')<events.indexOf('load'),'Click-time state is held before network latency');
  if(outcome==='fail')reject(Error('Fixture module unavailable'));
  else{allowed=outcome!=='cancel';finish({[moduleName]:()=>{events.push('open');assert(state.seabreacherLoading);return{active:true};}});}
  await running;assert.equal(state.seabreacherLoading,false);assert.equal(state.entry.disabled,false);assert.equal(state.geographic.disabled,false);
  assert.equal(events.includes('open'),outcome==='open');assert.equal(events.includes('error'),outcome==='fail');assert.equal(events.at(-1),'clear');
 }
});

test('a later modal or focus boundary reanchors on RAF time for GPS and ordinary riding',()=>{
 const f=frameClockFixture(),display=new LocationPresentation();display.begin(createPose());
 const ground:TerrainSampler={sampleGround(_x,_z,out){out.height=2;out.normal={x:0,y:1,z:0};out.surface='pavement';out.offCourse=false;return out;},
  raycast(){return null;},raycastObstacle(){return null;}};
 const core=new RideCore(ground,{spawn:{position:{x:0,y:2,z:0},headingY:0}});
 const point={x:0,z:0,headingY:null,speedMps:0};
 // A follow transition already requests a reset; its first callback stays safe.
 assert.match(locationTransition(),/resetFrameClock=true/);f.context.resetFrameClock=true;
 const first=f.run.frame(130)!;assert.equal(first.dt,0);assert.equal(first.eligibleFrame,false);
 assert.ok(display.update(point,2,first.dt));assert.equal(f.context.resetFrameClock,false);
 const ordinary=f.run.frame(150)!;assert.equal(ordinary.dt,.02);assert.equal(ordinary.eligibleFrame,true);

 // A new boundary after that reset has been consumed may run after the browser
 // has already assigned the next callback's timestamp. Execute the source hook.
 f.wall(182);const previous=f.context.previous,broken=f.associationsBroken;f.run.boundary();
 assert.equal(f.context.previous,previous,'Event wall time must not replace the animation anchor');
 assert.equal(f.context.lastMeasurementEligible,false);assert.equal(f.associationsBroken,broken+1);
 const resumed=f.run.frame(180)!;assert.equal(resumed.dt,0);assert.equal(resumed.eligibleFrame,false);
 assert.ok(display.update(point,2,resumed.dt),'Fresh valid GPS coordinates remain presentable');
 assert.doesNotThrow(()=>core.advance(resumed.dt,{throttle:1}),'Ordinary riding must not throw on a resumed callback');
 const next=f.run.frame(200)!;assert.equal(next.elapsed,.02);assert.equal(next.eligibleFrame,true);
 assert.doesNotThrow(()=>core.advance(next.dt,{throttle:1}));assert.ok(core.current.speed>0,'Ordinary movement continues after the boundary');
});

test('an uninterrupted 300 ms frame stays eligible and reaches the existing stall statistics unchanged',()=>{
 const f=frameClockFixture();f.wall(402);
 const sample=f.run.frame(400)!;
 assert.equal(sample.elapsed,.3);assert.equal(sample.dt,.05);assert.equal(sample.eligibleFrame,true);
 assert.equal(call('rideProfile?.sample').arguments[0].getText(ast),'elapsed','Profiling keeps raw elapsed time, not bounded simulation dt');
 const stats=new RideProfileStats();
 stats.sample({dt:sample.elapsed,times:[0,0,0,0,0],draws:1,triangles:1,textures:1,geometries:1,
  x:0,z:0,speed:1,place:'clock regression',eligible:sample.eligibleFrame,hidden:false});
 const report=stats.report();assert.equal(report.frames,1);assert.equal(report.over250ms,1);assert.equal(report.maxFrameMs,300);
});

test('network, activity progress and saved diagnostics consume only parked simulation coordinates',()=>{
 const network=call('online.update').arguments[0];
 assert.equal(property(network,'pose'),'manualPose');
 assert.equal(property(network,'active'),'active&&!locationFollowing');
 for(const key of ['vehicle','pilot','livery'])assert.ok(property(network,key),'Existing vehicle protocol field '+key);
 assert.match(network.getText(ast),/hover\.vehicleTelemetry/,'Existing telemetry is preserved beside the private pose boundary');
 const activity=call('activities?.update').arguments[1];
 for(const name of ['x','y','z'])assert.equal(property(activity,name),'manualPose.'+name);
 assert.equal(property(activity,'speedMps'),'manualPose.speed');
 const profile=call('rideProfile?.sample').arguments;
 assert.deepEqual(profile.slice(6,9).map(a=>a.getText(ast)),['manualPose.x','manualPose.z','manualPose.speed']);
 assert.equal(profile[9].getText(ast),'profilePlace');
 assert.match(profile[10].getText(ast),/!locationFollowing/);
 assert.equal(profile[11].getText(ast),'renderProbe?.finishFrame()');
 assert.equal(profile[12].getText(ast),'submissionFrame');
 const firstRide=call('firstRide.update').arguments;
 assert.deepEqual(firstRide.slice(0,2).map(a=>a.getText(ast)),['manualPose.x','manualPose.z']);
 assert.match(firstRide[3].getText(ast),/!locationFollowing/,'GPS does not complete the saved first-ride objective');
 assert.match(source,/if\(!locationFollowing\)profilePlace=/,'GPS-derived landmark names do not persist in a later diagnostic frame');
 assert.ok(source.indexOf('const manualPose=pose')<source.indexOf('locationPresentation.update('));
 assert.ok(source.indexOf('trials?.update(')<source.indexOf('locationPresentation.update('));
 assert.ok(source.indexOf('const manualPose=pose')>source.indexOf('const p=cadillac.sim.pose'),'Manual pose includes the actual Cadillac before display override');
});

test('follow guard rejects every conflicting mode, pending room joins and non-walkable fixes',()=>{
 const body=declaration('canFollowLocation').body!.getText(ast);
 const context:Record<string,unknown>={locationMapMatches:true,active:true,paused:false,scenePreparing:false,
  online:{online:false,sessionActive:false},locationGroundAvailable:()=>true};
 const modes=['cadillac','vr','coop','race','trials','activities','fishing','golf','slide','hover','boat','photo'];
 for(const mode of modes)context[mode]={active:false,riding:false};
 const run=vm.runInNewContext('(function(fix)'+body+')',context) as (fix:{x:number;z:number})=>string|null;
 const fix={x:1200,z:400};assert.equal(run(fix),null);
 for(const mode of modes){context[mode]={active:true,riding:true};assert.equal(typeof run(fix),'string',mode);context[mode]={active:false,riding:false};}
 context.cadillac={riding:false,exiting:true};assert.equal(typeof run(fix),'string','Cadillac exit transition');context.cadillac={riding:false,exiting:false};
 context.online={online:false,sessionActive:true};assert.match(run(fix)!,/multiplayer/);context.online={sessionActive:false};
 for(const mode of ['paused','scenePreparing']){context[mode]=true;assert.equal(typeof run(fix),'string');context[mode]=false;}
 context.active=false;assert.equal(typeof run(fix),'string');context.active=true;
 context.locationGroundAvailable=()=>false;assert.match(run(fix)!,/ground/);context.locationGroundAvailable=()=>true;
 context.locationMapMatches=false;assert.match(run(fix)!,/coordinate/);
});

test('GPS follow excludes located render probes and breaks diagnostic associations on transitions',()=>{
 for(const name of ['renderProbe?.beginFrame','submissionProbe?.beginFrame'])assert.match(call(name).arguments[0].getText(ast),/!locationFollowing/);
 const transition=locationTransition();
 assert.match(transition,/rideProfile\?\.breakFrameAssociation\(\)/);
 assert.match(transition,/renderProbe\?\.cancelFrame\(\)/);
 assert.match(transition,/submissionProbe\?\.cancelFrame\(\)/);
});

test('the default local map HUD receives only the active local fix and the real GPS drawing callback',()=>{
 const overlay=call('createReferenceHud').arguments[1];
 const fixture:{realLocation:any}={realLocation:{snapshot:{status:'tracking',fix:{x:900,z:600,accuracy:5}},drawMap:(...args:unknown[])=>args}};
 const position=vm.runInNewContext('('+property(overlay,'position')+')',fixture);
 const draw=vm.runInNewContext('('+property(overlay,'draw')+')',fixture);
 assert.equal(position(),fixture.realLocation.snapshot.fix);
 const canvas={},mapX=(x:number)=>x,mapZ=(z:number)=>z;
 assert.deepEqual(Array.from(draw(canvas,mapX,mapZ)),[canvas,mapX,mapZ]);
 fixture.realLocation.snapshot.status='off';assert.equal(position(),undefined);
 fixture.realLocation=undefined;assert.equal(position(),undefined);assert.equal(draw(canvas,mapX,mapZ),undefined);
});

for(const roadRise of [0,.08])for(const firstPerson of [false,true])test('stopping GPS restores the '+(firstPerson?'first':'third')+'-person hero and camera with '+roadRise+' m road rise without another animation frame',()=>{
 const core={
  current:Object.assign(createPose(),{x:12,y:2.3,z:24,airHeight:.3,headingY:.7,footBlend:.25,parkX:8,parkY:2,parkZ:20}),
  renderPose:Object.assign(createPose(),{x:11.8,y:2.3,z:23.9,airHeight:.3,headingY:.68,footBlend:.25,parkX:8,parkY:2,parkZ:20}),
 };
 const parked=structuredClone(core);
 const expectedPose={...core.renderPose,y:core.renderPose.y+roadRise*.75,parkY:core.renderPose.parkY+roadRise};
 const root=new T.Group(),rider=new T.Group(),vehicle=new T.Group();root.add(rider,vehicle);
 root.visible=rider.visible=!firstPerson;vehicle.visible=firstPerson;
 const applied:RidePose[]=[];
 const hero={root,rider,vehicle,apply(pose:RidePose){
  applied.push(pose);root.position.set(pose.x,pose.y,pose.z);
  // Applying a pose may change visibility; the saved view must be restored last.
  root.visible=rider.visible=vehicle.visible=true;
 }};
 const camera=new T.PerspectiveCamera(63,1.7,.1,10000);
 camera.position.set(10,4,20);camera.lookAt(15,2,30);camera.updateProjectionMatrix();
 const saved={position:camera.position.toArray(),quaternion:camera.quaternion.toArray(),projection:camera.projectionMatrix.toArray(),fov:camera.fov,
  rootVisible:root.visible,riderVisible:rider.visible,vehicleVisible:vehicle.visible};
 const presentation=new LocationPresentation();
 let following=false,restoredBeforeFollowOff=false;
 const context:Record<string,unknown>={
  first:firstPerson,cameraYaw:.6,cameraPitch:-.2,camera,hero,core,locationPresentation:presentation,locationSavedView:null,
  roadContactPresentation,terrain:{roadContact:{height:(_x:number,_z:number,groundY:number)=>groundY+roadRise}},
  rideProfile:{breakFrameAssociation(){}},renderProbe:{cancelFrame(){}},submissionProbe:{cancelFrame(){}},
  document:{body:{classList:{toggle(){}}}},clear(){},release(){},syncViewLabel(){},syncTrialControls(){},
  zone:{hidden:false},active:true,touch:{checked:true},snap:false,resetFrameClock:false,
 };
 Object.defineProperty(context,'locationFollowing',{get:()=>following,set:(value:boolean)=>{
  if(!value){
   assert.deepEqual(applied.at(-1),expectedPose,'The road-aligned parked presentation is applied before follow is exposed as off');
   if(roadRise)assert.notEqual(applied.at(-1),core.renderPose,'Road alignment uses a copy, never the simulation object');
   else assert.equal(applied.at(-1),core.renderPose,'Unchanged road contact reuses the original pose');
   assert.deepEqual(root.position.toArray(),[expectedPose.x,expectedPose.y,expectedPose.z]);
   assert.deepEqual(camera.position.toArray(),saved.position);
   assert.deepEqual(camera.quaternion.toArray(),saved.quaternion);
   assert.equal(root.visible,saved.rootVisible);assert.equal(rider.visible,saved.riderVisible);assert.equal(vehicle.visible,saved.vehicleVisible);
   restoredBeforeFollowOff=true;
  }
  following=value;
 }});
 const transition=vm.runInNewContext('('+locationTransition()+')',context) as (following:boolean)=>void;
 transition(true);assert.equal(following,true);
 const gps=presentation.update({x:1200,z:400,headingY:2.2,speedMps:1.8},3,.05)!;
 hero.apply(gps);vehicle.visible=false;
 camera.position.set(1195,5,399);camera.lookAt(1200,4,400);camera.fov=90;camera.updateProjectionMatrix();

 // Do not run a frame: pagehide or shader preparation can stop the render loop here.
 transition(false);

 assert.equal(following,false);assert.equal(restoredBeforeFollowOff,true);
 assert.deepEqual(core,parked,'Neither entering nor leaving GPS changes simulation state');
 assert.equal(context.first,firstPerson);assert.equal(context.cameraYaw,.6);assert.equal(context.cameraPitch,-.2);
 assert.equal(camera.fov,saved.fov);assert.deepEqual(camera.projectionMatrix.toArray(),saved.projection);
 const cleared=(presentation as unknown as {pose:RidePose}).pose;
 assert.equal(cleared.x,0);assert.equal(cleared.z,0);assert.equal(cleared.footTime,0);assert.equal(cleared.footCycle,0);
 assert.equal(cleared.headingY,core.current.headingY);assert.equal(cleared.parkX,core.current.x);assert.equal(cleared.parkZ,core.current.z);
 assert.equal(context.snap,true);assert.equal(context.resetFrameClock,true);
});

test('road presentation preserves GPS walking height while aligning only the parked wheel',()=>{
 const gps=Object.freeze(Object.assign(createPose(),{x:1200,y:3,z:400,footBlend:1,parkX:12,parkY:2,parkZ:24}));
 const aligned=roadContactPresentation(gps,{height:(x,_z,groundY)=>x===12?groundY+.06:groundY+100});
 assert.equal(aligned.x,gps.x);assert.equal(aligned.y,3);assert.equal(aligned.z,gps.z);assert.equal(aligned.parkY,2.06);
 assert.equal(gps.parkY,2);assert.equal(gps.y,3);assert.notEqual(aligned,gps);
 // Exercise the actual presentation branch. A seated driver and a paddler
 // now own their own rig, while fishing on foot layers over road contact.
 const blocks:ts.IfStatement[]=[];
 function collect(node:ts.Node){
  if(ts.isIfStatement(node)&&ts.isBlock(node.thenStatement)&&node.thenStatement.statements.some(s=>
    ts.isExpressionStatement(s)&&ts.isCallExpression(s.expression)&&s.expression.expression.getText(ast)==='hero.apply'
    &&s.expression.arguments[0]?.getText(ast).includes('fishing.pose')))blocks.push(node);
  ts.forEachChild(node,collect);
 }
 collect(ast);assert.equal(blocks.length,1);
 const branch=new vm.Script(blocks[0].getText(ast));
 const present=(mode:Record<string,unknown>)=>{
  const calls:string[]=[];
  branch.runInNewContext({
   pose:gps,swimmingView:false,cadillac:null,paddling:null,hover:null,boat:null,slide:null,race:null,
   terrain:{roadContact:'street'},fishing:null,...mode,
   roadContactPresentation:(pose:unknown,contact:unknown)=>{
    assert.equal(pose,gps);assert.equal(contact,'street');calls.push('align');return aligned;
   },
   hero:{apply:(pose:unknown)=>calls.push(pose===gps?'original':pose===aligned?'aligned':'unexpected')},
  });
  return calls;
 };
 assert.deepEqual(present({}),['align','aligned']);
 for(const mode of [{hover:{riding:true}},{boat:{riding:true}},{slide:{active:true}},{race:{active:true}},{swimmingView:true}])
  assert.deepEqual(present(mode),['original']);
 assert.deepEqual(present({cadillac:{riding:true}}),[]);
 assert.deepEqual(present({paddling:{}}),[]);
 let applied=false;
 assert.deepEqual(present({fishing:{active:true,pose:(p:unknown)=>{applied=true;assert.equal(p,aligned);return p;}}}),['align','aligned']);
 assert.ok(applied);
});

test('GPS extent changes invalidate the existing minimap cache while ordinary jitter reuses it',()=>{
 let backgroundRenders=0;
 const ctx=Object.fromEntries(['clearRect','drawImage','save','translate','rotate','beginPath','moveTo','lineTo','fill','restore','fillText'].map(name=>[name,()=>{}]));
 const context:Record<string,any>={nativeZoom:0,navigation:{hidden:false},minimap:{hidden:false},opacity:{value:'.8'},cityMap:false,
  mapFrame:{minX:-600,maxX:4100,minZ:-700,maxZ:2000},mapLayerOpacity:-1,mapLayer:{},ctx,data:{landmarks:[]},districtDestinations:[],destination:undefined,
  online:undefined,race:undefined,activities:undefined,realLocation:{snapshot:{status:'off'},drawMap:()=>{}}};
 context.px=(x:number)=>(x-context.mapFrame.minX)/(context.mapFrame.maxX-context.mapFrame.minX)*420;
 context.pz=(z:number)=>(z-context.mapFrame.minZ)/(context.mapFrame.maxZ-context.mapFrame.minZ)*290;
 context.drawMapLayer=(alpha:number)=>{backgroundRenders++;context.mapLayerOpacity=alpha;};
 const js=ts.transpileModule('('+declaration('drawMap').getText(ast)+')',{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
 const draw=vm.runInNewContext(js,context) as (x:number,z:number,heading:number)=>void;
 draw(0,0,0);draw(0,0,0);assert.equal(backgroundRenders,1,'Ordinary map background is reused');
 context.realLocation.snapshot={status:'tracking',fix:{x:3900,z:2100,accuracy:10}};
 draw(0,0,0);assert.equal(backgroundRenders,2);assert.equal(context.mapFrame.maxZ,2200);
 context.realLocation.snapshot.fix.z=2101;draw(0,0,0);assert.equal(backgroundRenders,2,'Small GPS jitter keeps the same expanded tile');
 context.realLocation.snapshot.fix.z=2300;draw(0,0,0);assert.equal(backgroundRenders,3);assert.equal(context.mapFrame.maxZ,2400);
 context.realLocation.snapshot={status:'off'};draw(0,0,0);assert.equal(backgroundRenders,4);assert.equal(context.mapFrame.maxZ,2000,'Stopping location restores the ordinary map viewport');
});

test('online session guard includes in-flight joins and reconnecting channels',()=>{
 const online=readFileSync(new URL('./onlineRooms.ts',import.meta.url),'utf8');
 const body=online.match(/get sessionActive\(\)\{([^}]+)\}/)?.[1];assert.ok(body);
 const getter=Function(body);
 assert.equal(getter.call({connected:false,connecting:false}),false);
 assert.equal(getter.call({connected:false,connecting:true}),true);
 assert.equal(getter.call({connected:false,connecting:false,channel:{}}),true);
 assert.equal(getter.call({connected:true,connecting:false}),true);
});

test('camera capture is withheld while following and restored synchronously on stop',()=>{
 assert.match(source,/if\(locationFollowing\)return \{unavailable:/);
 const restore=source.indexOf('camera.position.copy(locationSavedView.position)');
 assert.ok(restore>0&&restore<source.indexOf('locationFollowing=following;'));
 assert.match(source,/camera\.quaternion\.copy\(locationSavedView\.quaternion\)/);
 assert.match(source,/camera\.fov=locationSavedView\.fov/);
});

test('wildlife evidence stops reading coordinates during GPS follow and for the rest of that session',()=>{
 let hook:ts.Expression|undefined;
 const visit=(node:ts.Node)=>{
  if(ts.isCallExpression(node)&&node.expression.getText(ast)==='Object.defineProperty'&&
   ts.isStringLiteral(node.arguments[1])&&node.arguments[1].text==='__belleWildlifeEvidence'){
   const fields=node.arguments[2];assert.ok(ts.isObjectLiteralExpression(fields));
   const value=fields.properties.find(p=>ts.isPropertyAssignment(p)&&p.name.getText(ast)==='value');
   assert.ok(value&&ts.isPropertyAssignment(value));hook=value.initializer;
  }
  ts.forEachChild(node,visit);
 };visit(ast);assert.ok(hook);
 let coordinateReads=0;
 const context={locationFollowing:false,wildlifeLocationPrivate:false,reduced:false,graphics:{value:'high'},cap:60,
  core:{get current(){coordinateReads++;return{x:10,y:2,z:20,headingY:0};}},
  heroWater:{snapshot(){coordinateReads++;return{position:{x:10,y:2,z:20}};}},
  heroOptics:undefined,seabreacherReview:undefined,
  companion:{snapshot(){coordinateReads++;return{position:{x:12,y:2,z:21}};}},
  world:{wildlifeEvidence(){coordinateReads++;return{deer:[]};}},
  renderer:{info:{render:{calls:1,triangles:100}}},canvas:{width:2560,height:1440}};
 const script=ts.transpileModule('('+hook.getText(ast)+')',{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
 const read=vm.runInNewContext(script,context) as ()=>Record<string,unknown>;
 assert.equal(read().enabled,true);assert.ok(coordinateReads>0);
 for(const [following,history] of [[true,false],[true,true],[false,true]]){
  context.locationFollowing=following;context.wildlifeLocationPrivate=history;coordinateReads=0;
  const result=read();assert.deepEqual(Object.keys(result),['unavailable']);
  assert.equal(coordinateReads,0,'Withheld evidence must not call any position provider');
 }
 const sticky=source.indexOf('if(locationFollowing)wildlifeLocationPrivate=true;');
 assert.ok(sticky>0&&sticky<source.indexOf('companion.update(companionPose'),'Privacy is sticky before GPS affects the companion');
 assert.equal((source.match(/wildlifeLocationPrivate=false/g)||[]).length,1,'Only a reload resets the evidence privacy guard');
});

test('optional Ultra texture preparation preserves the following foreground stall',()=>{
 const f=frameClockFixture();f.context.ultraTexturePreparing=true;
 assert.equal(f.run.frame(1000),undefined);assert.equal(f.context.previous,1000);assert.equal(f.context.lastMeasurementEligible,false);assert.equal(f.context.clock,0);
 f.context.ultraTexturePreparing=false;f.context.resetFrameClock=true;
 const resumed=f.run.frame(2000)!;assert.equal(resumed.dt,0);assert.equal(resumed.eligibleFrame,false);
 const ordinary=f.run.frame(2020)!;assert.equal(ordinary.eligibleFrame,true);assert.equal(ordinary.elapsed,.02);
 const stall=f.run.frame(2320)!;assert.equal(stall.elapsed,.3);assert.equal(stall.eligibleFrame,true);
 const stats=new RideProfileStats();stats.sample({dt:stall.elapsed,times:[0,0,0,0,0],draws:1,triangles:1,textures:1,geometries:1,x:0,z:0,speed:1,place:'Ultra resume',eligible:stall.eligibleFrame,hidden:false});
 assert.equal(stats.report().over250ms,1);assert.equal(stats.report().maxFrameMs,300);
});
