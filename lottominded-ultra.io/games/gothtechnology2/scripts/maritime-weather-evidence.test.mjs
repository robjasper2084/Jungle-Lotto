import test from 'node:test';
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {readFile} from 'node:fs/promises';
import {loadMaritimeArrivalTargets,MARITIME_REVIEW_SCRIPTS,maritimeArrivalGate,maritimeCandidateGate,maritimeWindowGate} from './maritime-weather-evidence.mjs';

const sourceFiles=[{path:'src/belle/source.ts',sha256:'a'.repeat(64)}];
function valid(device='desktop'){
 const settings={quality:device==='phone'?'smooth':'high',effectiveQuality:device==='phone'?'smooth':'high',cap:device==='phone'?30:60,pixelRatio:1,adaptiveScale:1,vehicle:'onewheel'};
 return{
  expectedMode:'storm',device,
  profile:{activeSeconds:90.1,frames:5400,sampledFrames:5400,droppedFrameSamples:0,invalidMetricSamples:0,visibilityInterruptions:0,hiddenSeconds:0,frameMs:{p95:50,max:250},stallsOver250ms:0,
   drawCalls:{max:1400},triangles:{max:4500000},settingsAtStart:{...settings},settings:{...settings},viewport:device==='phone'?[390,844,1]:[1440,900,1]},
  motion:{completed:true,wallDurationMs:119999,cycles:[{nativeInput:{maxObservedDirectionChangeRadians:.2}}],browserCadence:{dropped:0,transitions:[{visible:'visible',focused:true}]}},
  weatherBefore:{state:{mode:'storm',running:true,reducedMotion:false,visualTime:12},render:{draws:3,maxDraws:3,reflectionTargets:0}},
  weatherAfter:{state:{mode:'storm',running:true,reducedMotion:false,visualTime:102},render:{draws:2,maxDraws:3,reflectionTargets:0}},
  arrival:{expected:{x:100,z:200},camera:{position:[100,3.55,200]},selection:'Source normal Guide view',sourceFiles},
 };
}
for(const device of ['desktop','phone'])test('accepts complete '+device+' weather evidence at the original inclusive thresholds',()=>assert.deepEqual(maritimeWindowGate(valid(device)).failures,[]));

for(const [label,change]of [
 ['short eligible duration',v=>v.profile.activeSeconds=89.999],['wall deadline',v=>v.motion.wallDurationMs=120001],
 ['slow p95',v=>v.profile.frameMs.p95=50.001],['one long eligible interval',v=>v.profile.stallsOver250ms=1],
 ['omitted long interval counter',v=>delete v.profile.stallsOver250ms],['dropped samples',v=>v.profile.droppedFrameSamples=1],
 ['mismatched samples',v=>v.profile.sampledFrames--],['invalid metrics',v=>v.profile.invalidMetricSamples=1],
 ['visibility interruption',v=>v.profile.visibilityInterruptions=1],['hidden time',v=>v.profile.hiddenSeconds=.001],
 ['no camera motion',v=>v.motion.cycles=[]],['unfinished input',v=>v.motion.completed=false],
 ['lost independent intervals',v=>v.motion.browserCadence.dropped=1],['lost focus',v=>v.motion.browserCadence.transitions[0].focused=false],
 ['weather changed away',v=>v.weatherAfter.state.mode='clear'],['reduced workload',v=>v.weatherAfter.state.reducedMotion=true],
 ['paused weather',v=>v.weatherAfter.state.running=false],['frozen weather clock',v=>v.weatherAfter.state.visualTime=12],
 ['missing render counts',v=>delete v.weatherBefore.render],['excess weather draws',v=>v.weatherAfter.render.draws=4],
 ['unaccounted reflection targets',v=>v.weatherAfter.render.reflectionTargets=1],
 ['invalid draw counts',v=>v.weatherAfter.render.draws=.5],['missing requested weather',v=>delete v.expectedMode],
 ['empty submitted workload',v=>v.profile.triangles.max=0],['missing draw workload',v=>delete v.profile.drawCalls],
 ['missing requested native profile',v=>delete v.device],['wrong viewport',v=>v.profile.viewport[0]=390],
 ['wrong device DPR',v=>v.profile.viewport[2]=2],['missing start settings',v=>delete v.profile.settingsAtStart],
 ['reduced requested quality',v=>v.profile.settingsAtStart.quality='smooth'],['adaptive effective quality reduction',v=>v.profile.settings.effectiveQuality='smooth'],
 ['wrong frame cap',v=>v.profile.settingsAtStart.cap=30],['lower render DPR',v=>v.profile.settings.pixelRatio=.75],
 ['adaptive render scale',v=>v.profile.settingsAtStart.adaptiveScale=.75],['wrong active vehicle',v=>v.profile.settings.vehicle='boat'],
 ['missing arrival',v=>delete v.arrival],['wrong Guide arrival',v=>v.arrival.camera.position[0]+=5.01],
 ['missing source identity',v=>v.arrival.sourceFiles=[]],['invalid camera coordinates',v=>v.arrival.camera.position[2]=NaN],
])test('rejects '+label,()=>{const evidence=valid();change(evidence);assert.equal(maritimeWindowGate(evidence).passed,false);});

function boatState(kind,device,{x=0,z=0,speed=0,emitted=0,active=0}={}){
 const pose={x,y:.03,z,heading:0,speed,pitch:0,roll:0},points=['centre','bow','stern','positive-side','negative-side'].map((name,i)=>({name,x:x+(i===3?1:i===4?-1:0),z:z+(i===1?3:i===2?-3:0),height:0,dx:0,dz:0,normalX:0,normalY:1,normalZ:0,datum:0,inland:false,wet:true}));
 return{kind,riding:true,pose,velocity:{x:0,y:0,z:speed},collision:false,telemetry:{throttle:speed?1:0},
  renderPose:{x,y:.08,z,pitch:0,roll:0},modelWaterlineOffset:.05,
  contact:{height:0,pitch:0,roll:0,datum:0,targetHeight:0,suspensionError:.03,heaveError:.03,points},
  water:{sequence:1,time:12,centreX:0,centreZ:0,flat:device==='phone',running:true,reducedMotion:false},
  wake:{triangles:speed?200:0,capacity:8192,omittedTriangles:0,samples:speed?40:0,capacitySamples:128,contactOffset:.012,visible:speed>0},
  spray:{active,capacity:256,emitted,visible:active>0,lastEmission:{x,y:.08,z,waterHeight:0,datum:0}},
 };
}
function boatEvidence(kind='offshore',device='desktop'){
 const value=valid(device),start=boatState(kind,device),throttle=boatState(kind,device,{x:10,speed:12,emitted:100,active:24}),brake=boatState(kind,device,{x:16,emitted:140});
 value.profile.settingsAtStart.vehicle=value.profile.settings.vehicle='boat';value.profile.movingSeconds=25;value.profile.distanceMetres=120;
 value.arrival={expected:{x:0,z:0},camera:{position:[0,4,-10]},selection:'CLUB_BERTHS.'+kind,sourceFiles,boatView:'chase',boat:structuredClone(start)};
 value.maritimeBefore={boat:start};value.maritimeAfter={boat:structuredClone(brake)};
 value.boat={kind,viewBefore:'chase',viewAfter:'chase',events:['KeyW','KeyA','Space'].flatMap(code=>[{code,down:true},{code,down:false}]),
  observations:[['start',start],['throttle',throttle],['brake',brake],['released',brake]].map(([phase,observation],i)=>({phase,activeFrames:100+i*45,observedAtMs:1000+i*1500,boatView:'chase',observation:structuredClone(observation)}))};
 return value;
}
for(const kind of ['offshore','hydroplane'])for(const device of ['desktop','phone'])test('accepts measured '+kind+' throttle, contact and effect workload on '+device,()=>assert.deepEqual(maritimeWindowGate(boatEvidence(kind,device)).failures,[]));

for(const [label,change]of [
 ['missing boat observations',v=>v.boat.observations=[]],
 ['unchanged rendered-frame observations',v=>v.boat.observations.forEach(row=>row.activeFrames=100)],
 ['wrong boarded boat',v=>v.maritimeBefore.boat.kind='hydroplane'],
 ['missing riding state',v=>v.maritimeAfter.boat.riding=false],
 ['cockpit inherited from prior Guide',v=>v.arrival.boatView='cockpit'],
 ['cockpit during the driving workload',v=>v.boat.observations[1].boatView='cockpit'],
 ['wrong source berth',v=>v.arrival.boat.pose.x=1.01],
 ['camera left at prior Guide',v=>v.arrival.camera.position[0]=2000],
 ['no moving seconds',v=>v.profile.movingSeconds=0],
 ['no travelled distance',v=>v.profile.distanceMetres=0],
 ['no actual displacement',v=>v.boat.observations.forEach(row=>row.observation.pose.x=0)],
 ['runaway route',v=>v.maritimeAfter.boat.pose.x=201],
 ['missing throttle input',v=>v.boat.events=v.boat.events.filter(event=>event.code!=='KeyW')],
 ['missing steering input',v=>v.boat.events=v.boat.events.filter(event=>event.code!=='KeyA')],
 ['unreleased brake',v=>v.boat.events.at(-1).down=true],
 ['observations only after braking',v=>v.boat.observations[1].phase='brake'],
 ['no actual throttle response',v=>v.boat.observations[1].observation.telemetry.throttle=0],
 ['no acceleration',v=>v.boat.observations[1].observation.pose.speed=0],
 ['collision during observation',v=>v.boat.observations[1].observation.collision=true],
 ['nonfinite water contact',v=>v.boat.observations[1].observation.contact.height=NaN],
 ['canal datum applied to river boat',v=>v.boat.observations[1].observation.contact.datum=1.05],
 ['lost water suspension',v=>v.boat.observations[1].observation.contact.suspensionError=.36],
 ['rendered hull detached from controller',v=>v.boat.observations[1].observation.renderPose.y+=1],
 ['missing water sample point',v=>v.boat.observations[1].observation.contact.points.pop()],
 ['duplicate water sample point',v=>v.boat.observations[1].observation.contact.points[1].name='centre'],
 ['dry hull sample',v=>v.boat.observations[1].observation.contact.points[2].wet=false],
 ['water normal invalid',v=>v.boat.observations[1].observation.contact.points[2].normalY=2],
 ['wrong quality water surface',v=>v.boat.observations[1].observation.water.flat=true],
 ['hidden moving wake',v=>v.boat.observations[1].observation.wake.visible=false],
 ['zero wake triangles',v=>v.boat.observations[1].observation.wake.triangles=0],
 ['wake clipping overflow',v=>v.boat.observations[1].observation.wake.omittedTriangles=1],
 ['wake lifted above contact',v=>v.boat.observations[1].observation.wake.contactOffset=.24],
 ['unbounded wake capacity',v=>v.boat.observations[1].observation.wake.capacity=16384],
 ['hidden hull spray',v=>v.boat.observations[1].observation.spray.visible=false],
 ['empty hull spray',v=>v.boat.observations[1].observation.spray.active=0],
 ['unbounded spray capacity',v=>v.boat.observations[1].observation.spray.capacity=512],
 ['spray spawning at wrong waterline',v=>v.boat.observations[1].observation.spray.lastEmission.y=.6],
 ['no spray emissions',v=>v.maritimeAfter.boat.spray.emitted=0],
])test('rejects boat evidence with '+label,()=>{const value=boatEvidence();change(value);assert.equal(maritimeWindowGate(value).passed,false);});

function marinaEvidence(){
 const value=valid(),model={kind:'marina',visible:true,boats:32,batches:8,ownedVertices:Array(32).fill(100),surfaces:[{compilations:1}],submissions:120,lastSubmittedFrame:30};
 value.marina=true;value.maritimeBefore={vessels:{models:[structuredClone(model)]}};value.maritimeAfter={vessels:{models:[{...structuredClone(model),submissions:180,lastSubmittedFrame:45}]}};
 return value;
}
test('accepts the visible marina with actual advancing submissions',()=>assert.deepEqual(maritimeWindowGate(marinaEvidence()).failures,[]));
for(const [label,change]of [
 ['global ownership without a visible marina',v=>v.maritimeBefore.vessels.models[0].visible=false],
 ['missing marina observer',v=>v.maritimeBefore.vessels.models=[]],
 ['duplicated marina observer',v=>v.maritimeAfter.vessels.models.push(structuredClone(v.maritimeAfter.vessels.models[0]))],
 ['lost craft ownership',v=>v.maritimeAfter.vessels.models[0].ownedVertices[4]=0],
 ['missing shader compilation',v=>v.maritimeAfter.vessels.models[0].surfaces[0].compilations=0],
 ['no submitted marina draws',v=>v.maritimeBefore.vessels.models[0].submissions=0],
 ['frozen marina submissions',v=>v.maritimeAfter.vessels.models[0].submissions=120],
 ['stale submitted frame',v=>v.maritimeAfter.vessels.models[0].lastSubmittedFrame=30],
])test('rejects '+label,()=>{const value=marinaEvidence();change(value);assert.equal(maritimeWindowGate(value).passed,false);});

function candidate(){return{picturesOnly:false,gitHead:'a'.repeat(40),dirtyPaths:[],scripts:MARITIME_REVIEW_SCRIPTS.map(path=>({path,sha256:'b'.repeat(64),committedSha256:'b'.repeat(64)}))};}
test('native reviewer identity binds a clean candidate and both scripts',()=>assert.deepEqual(maritimeCandidateGate(candidate()),{passed:true,failures:[],nativeCandidateVerified:true}));
for(const [label,change]of [
 ['dirty tracked source',v=>v.dirtyPaths=[' M src/belle/water.ts']],
 ['untracked source',v=>v.dirtyPaths=['?? src/belle/new.ts']],
 ['unobserved cleanliness',v=>delete v.dirtyPaths],
 ['missing commit',v=>delete v.gitHead],
 ['missing evidence script hash',v=>v.scripts.pop()],
 ['duplicate reviewer identity',v=>v.scripts[1].path=v.scripts[0].path],
 ['modified reviewer script',v=>v.scripts[0].sha256='c'.repeat(64)],
 ['modified evidence gate script',v=>v.scripts[1].sha256='c'.repeat(64)],
 ['uncommitted reviewer',v=>v.scripts[0].committedSha256=null],
])test('rejects native acceptance for '+label,()=>{const value=candidate();change(value);assert.equal(maritimeCandidateGate(value).passed,false);});
test('pictures-only can review dirty source but cannot establish native candidate acceptance',()=>{
 const value=candidate();value.picturesOnly=true;value.dirtyPaths=['?? scripts/maritime-weather-review.mjs'];value.scripts[0].committedSha256=null;
 const gate=maritimeCandidateGate(value);assert.equal(gate.passed,true);assert.equal(gate.nativeCandidateVerified,false);
});
test('normal source Guide and berth targets resolve in the QA Node runtime',async()=>{
 const game=resolve(import.meta.dirname,'../belle-isle-source/game'),targets=await loadMaritimeArrivalTargets(game,{aspect:1440/900});
 assert.deepEqual(Object.keys(targets),['harbor-fog','jefferson-storm','nashua-storm','offshore-rain','hydroplane-storm']);
 for(const value of Object.values(targets))assert.equal(maritimeArrivalGate({...value,camera:{position:[value.expected.x,3.55,value.expected.z]}}).passed,true);
 const canal=JSON.parse(await readFile(resolve(game,'src/belle/canalEcologyPlacements.json'),'utf8')).views.find(view=>view.id==='ecology-nashua-canal');
 assert.deepEqual(targets['nashua-storm'].expected,{x:canal.x,z:canal.z});
 assert.notDeepEqual(targets['offshore-rain'].expected,targets['hydroplane-storm'].expected);
 const phone=await loadMaritimeArrivalTargets(game,{aspect:390/844});
 assert.notDeepEqual(phone['jefferson-storm'].expected,targets['jefferson-storm'].expected,'Stearns uses the same aspect-dependent normal Guide framing');
 assert.deepEqual(phone['harbor-fog'].expected,targets['harbor-fog'].expected);
});
