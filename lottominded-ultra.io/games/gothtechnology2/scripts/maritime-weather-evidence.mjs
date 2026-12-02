/** Acceptance uses the game's unmodified eligible-frame report. Independent
 * browser cadence remains supporting evidence and never substitutes for it. */
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const finite=Number.isFinite,sha256=value=>createHash('sha256').update(value).digest('hex');
const hashString=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const xyDistance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const point=value=>value&&finite(value.x)&&finite(value.z);
const cameraPoint=view=>Array.isArray(view?.position)&&view.position.length===3&&view.position.every(finite)?{x:view.position[0],z:view.position[2]}:null;
export const MARITIME_REVIEW_SCRIPTS=Object.freeze(['scripts/maritime-weather-review.mjs','scripts/maritime-weather-evidence.mjs']);

/** The receipt covers the game and built files. These parent-level reviewers
 * are outside that inventory, so native acceptance also binds both to HEAD. */
export function maritimeCandidateGate({picturesOnly,gitHead,dirtyPaths,scripts}){
 const failures=[];
 if(typeof gitHead!=='string'||!/^[a-f0-9]{40}$/.test(gitHead))failures.push('Exact candidate commit missing');
 if(!Array.isArray(dirtyPaths))failures.push('Repository cleanliness was not observed');
 if(!picturesOnly&&dirtyPaths?.length)failures.push('Native acceptance requires a clean candidate checkout');
 if(!Array.isArray(scripts)||scripts.length!==MARITIME_REVIEW_SCRIPTS.length)failures.push('Both reviewer script identities are required');
 for(const path of MARITIME_REVIEW_SCRIPTS){
  const matches=scripts?.filter(script=>script.path===path)??[],script=matches[0];
  if(matches.length!==1||!hashString(script?.sha256))failures.push('Missing reviewer hash: '+path);
  if(!picturesOnly&&(!hashString(script?.committedSha256)||script.sha256!==script.committedSha256))failures.push('Reviewer differs from exact candidate: '+path);
 }
 return{passed:failures.length===0,failures,nativeCandidateVerified:!picturesOnly&&failures.length===0};
}

/** Read the normal Guide and berth source, never coordinates from a capture.
 * Imports contain only definitions until their map preparation functions are
 * explicitly invoked on this independent copy. No rendered scene is created. */
export async function loadMaritimeArrivalTargets(gameDirectory,{aspect}){
 if(!(finite(aspect)&&aspect>0))throw Error('Arrival planning needs the actual viewport aspect');
 const source=path=>import(pathToFileURL(resolve(gameDirectory,path)).href);
 const [{ParkTerrain},{alignScottMap},{prepareCoastGuardMap},{prepareWaterfrontMap},
  {planJeffersonBuildings,registerJeffersonBuildingSolids},{createJeffersonSidewalkSurface},
  {selectJeffersonTravelView},{YACHT,yachtWorld},{CLUB_BERTHS}]=await Promise.all([
  source('src/belle/terrain.ts'),source('src/belle/fountainLayout.ts'),source('src/belle/coastGuard.ts'),source('src/belle/waterfrontPlan.ts'),
  source('src/belle/jeffersonBuildings.ts'),source('src/belle/jeffersonSidewalks.ts'),source('src/belle/jeffersonTravel.ts'),source('src/belle/yachtClub.ts'),source('src/belle/boatClubPlan.ts'),
 ]);
 const paths=['public/belle/map.json','src/belle/jeffersonSidewalks.json','src/belle/canalEcologyPlacements.json',
  'src/belle/jeffersonTravel.ts','src/belle/yachtClub.ts','src/belle/boatClubPlan.ts'];
 const bytes=await Promise.all(paths.map(path=>readFile(resolve(gameDirectory,path))));
 const sources=Object.fromEntries(paths.map((path,i)=>[path,{path,sha256:sha256(bytes[i])}]));
 const map=JSON.parse(bytes[0]);alignScottMap(map);prepareCoastGuardMap(map);prepareWaterfrontMap(map);
 const terrain=new ParkTerrain(map,true);
 registerJeffersonBuildingSolids(terrain,planJeffersonBuildings(map,(x,z)=>terrain.height(x,z)));
 const sidewalks=createJeffersonSidewalkSurface(JSON.parse(bytes[1]),(x,z)=>terrain.height(x,z));
 terrain.registerPedestrianSupport(sidewalks);
 const stearns=selectJeffersonTravelView(terrain,'jefferson-detroit-89989',{aspect,verticalFov:60});
 const nashua=JSON.parse(bytes[2]).views.find(view=>view.id==='ecology-nashua-canal');
 if(!point(stearns)||!point(nashua))throw Error('Normal source-derived Guide arrival is missing');
 const target=(value,selection,paths)=>({expected:{x:value.x,z:value.z},selection,sourceFiles:paths.map(path=>sources[path])});
 return{
  'harbor-fog':target(yachtWorld(...YACHT.harborView),'yachtWorld(...YACHT.harborView)',['src/belle/yachtClub.ts']),
  'jefferson-storm':target(stearns,'selectJeffersonTravelView: jefferson-detroit-89989, connected mainland, pedestrian support, aspect '+aspect,['src/belle/jeffersonTravel.ts','public/belle/map.json','src/belle/jeffersonSidewalks.json']),
  'nashua-storm':target(nashua,'canalEcologyPlacements.views: ecology-nashua-canal',['src/belle/canalEcologyPlacements.json']),
  'offshore-rain':target(CLUB_BERTHS.offshore,'CLUB_BERTHS.offshore',['src/belle/boatClubPlan.ts']),
  'hydroplane-storm':target(CLUB_BERTHS.hydroplane,'CLUB_BERTHS.hydroplane',['src/belle/boatClubPlan.ts']),
 };
}

export function maritimeArrivalGate(arrival,boatKind){
 const failures=[],view=cameraPoint(arrival?.camera);
 if(!point(arrival?.expected)||!arrival?.selection||!arrival.sourceFiles?.length||!arrival.sourceFiles.every(file=>file.path&&hashString(file.sha256)))failures.push('Arrival source identity is missing');
 if(!view)failures.push('Actual arrival camera is missing');
 if(boatKind){
  const boat=arrival?.boat;
  if(!['offshore','hydroplane'].includes(boatKind)||boat?.kind!==boatKind||boat.riding!==true||!point(boat.pose))failures.push('Requested boat was not boarded');
  if(point(boat?.pose)&&point(arrival?.expected)&&xyDistance(boat.pose,arrival.expected)>1)failures.push('Boat did not arrive at its source berth');
  if(view&&point(boat?.pose)&&xyDistance(view,boat.pose)>16)failures.push('Boat camera is not following the boarded hull');
  if(arrival?.boatView!=='chase')failures.push('Exterior chase view was not selected through normal controls');
 }else if(view&&point(arrival?.expected)&&xyDistance(view,arrival.expected)>5)failures.push('Guide camera did not reach its source-derived arrival');
 return{passed:failures.length===0,failures,cameraDistanceMetres:view&&point(arrival?.expected)?xyDistance(view,arrival.expected):null,
  boatDistanceMetres:boatKind&&point(arrival?.boat?.pose)&&point(arrival?.expected)?xyDistance(arrival.boat.pose,arrival.expected):null};
}

function checkSettings(failures,profile,device,boatKind){
 const expected=device==='desktop'?{quality:'high',cap:60,viewport:[1440,900,1]}:device==='phone'?{quality:'smooth',cap:30,viewport:[390,844,1]}:null;
 if(!expected){failures.push('Native viewport profile missing');return;}
 if(!Array.isArray(profile?.viewport)||profile.viewport.length!==3||profile.viewport.some((value,i)=>value!==expected.viewport[i]))failures.push('Actual viewport or device DPR differs from native profile');
 for(const [label,value]of [['start',profile?.settingsAtStart],['finish',profile?.settings]]){
  if(value?.quality!==expected.quality||value?.effectiveQuality!==expected.quality)failures.push('Requested/effective quality changed at '+label);
  if(value?.cap!==expected.cap)failures.push('Frame cap differs at '+label);
  if(value?.pixelRatio!==1||value?.adaptiveScale!==1)failures.push('Render DPR or adaptive scale differs at '+label);
  if(value?.vehicle!==(boatKind?'boat':'onewheel'))failures.push('Observed vehicle differs at '+label);
 }
}

function checkContact(boat,device){
 if(!boat||!['offshore','hydroplane'].includes(boat.kind)||boat.riding!==true||boat.collision!==false)return false;
 if(!boat.pose||!['x','y','z','speed','heading','pitch','roll'].every(key=>finite(boat.pose[key])))return false;
 if(!boat.velocity||!['x','y','z'].every(key=>finite(boat.velocity[key])))return false;
 const {contact,water,renderPose}=boat;
 if(!contact||!['height','pitch','roll','targetHeight','suspensionError','heaveError'].every(key=>finite(contact[key]))||contact.datum!==0)return false;
 // The original suspension and 7 cm planing lift are retained. This bound
 // detects a lost water datum without demanding rigid, zero-lag buoyancy.
 if(Math.abs(contact.suspensionError)>.35||Math.abs(boat.pose.y-contact.targetHeight-contact.suspensionError)>1e-6)return false;
 if(!renderPose||!['x','y','z','pitch','roll'].every(key=>finite(renderPose[key]))||!finite(boat.modelWaterlineOffset))return false;
 if(Math.abs(renderPose.y-boat.pose.y-boat.modelWaterlineOffset)>1e-6||xyDistance(renderPose,boat.pose)>1e-6)return false;
 if(!water||!['sequence','time','centreX','centreZ'].every(key=>finite(water[key]))||water.running!==true||water.reducedMotion!==false||water.flat!==(device==='phone'))return false;
 const names=['centre','bow','stern','positive-side','negative-side'];
 if(!Array.isArray(contact.points)||contact.points.length!==names.length||!names.every(name=>contact.points.filter(p=>p.name===name).length===1))return false;
 if(!contact.points.every(p=>p.wet===true&&p.inland===false&&p.datum===0&&['x','z','height','dx','dz','normalX','normalY','normalZ'].every(key=>finite(p[key]))&&p.normalY>0&&Math.abs(Math.hypot(p.normalX,p.normalY,p.normalZ)-1)<1e-5&&Math.abs(p.height)<.5&&(!water.flat||p.height===0)))return false;
 return Math.abs(contact.points.find(p=>p.name==='centre').height-contact.height)<1e-6;
}

function checkBoat(failures,{boat,profile,device,arrival,maritimeBefore,maritimeAfter}){
 if(!boat)return;
 const observations=boat.observations??[],start=maritimeBefore?.boat,end=maritimeAfter?.boat;
 const values=[start,...observations.map(row=>row.observation),end];
 if(!['offshore','hydroplane'].includes(boat.kind)||values.some(value=>value?.kind!==boat.kind||!checkContact(value,device)))failures.push('Boat contact, collision state, water datum or rendered pose is invalid');
 if(boat.viewBefore!=='chase'||boat.viewAfter!=='chase'||observations.some(row=>row.boatView!=='chase'))failures.push('Boat workload did not retain exterior chase view');
 if(!(finite(profile?.movingSeconds)&&profile.movingSeconds>=20&&finite(profile?.distanceMetres)&&profile.distanceMetres>20))failures.push('Boat workload lacks observed moving time or distance');
 if(observations.length<4||!observations.every(row=>finite(row.activeFrames)&&finite(row.observedAtMs))||!observations.some(row=>row.activeFrames>observations[0]?.activeFrames))failures.push('Boat observations lack distinct rendered frames');
 if(!observations.some(row=>point(row.observation?.pose)&&point(start?.pose)&&xyDistance(row.observation.pose,start.pose)>8))failures.push('Boat did not move from its observed starting position');
 if(point(arrival?.expected)&&values.some(value=>point(value?.pose)&&xyDistance(value.pose,arrival.expected)>200))failures.push('Boat left the bounded control workload');
 const events=boat.events??[];
 if(!['KeyW','KeyA','Space'].every(code=>events.some(event=>event.code===code&&event.down===true)&&events.filter(event=>event.code===code).at(-1)?.down===false))failures.push('Required throttle, steering, brake or release inputs are missing');
 const accelerating=observations.filter(row=>row.phase==='throttle'&&row.observation?.telemetry?.throttle>.25&&row.observation.pose?.speed>4);
 if(!accelerating.length)failures.push('No throttle observation shows the requested boat accelerating');
 for(const value of values){
  const wake=value?.wake,spray=value?.spray;
  if(!wake||!Number.isInteger(wake.triangles)||wake.triangles<0||wake.capacity!==8192||wake.triangles>wake.capacity||wake.omittedTriangles!==0||!Number.isInteger(wake.samples)||wake.samples<0||wake.capacitySamples!==128||wake.samples>wake.capacitySamples||wake.contactOffset!==.012){failures.push('Persistent wake pool, coverage or water offset is invalid');break;}
  if(!spray||!Number.isInteger(spray.active)||spray.active<0||spray.capacity!==256||spray.active>spray.capacity||!Number.isInteger(spray.emitted)||spray.emitted<0){failures.push('Hull spray pool or emission count is invalid');break;}
 }
 if(!accelerating.some(row=>row.observation.wake?.visible===true&&row.observation.wake.triangles>0&&row.observation.wake.samples>0))failures.push('No moving hull wake was observed under throttle');
 const initialEmitted=start?.spray?.emitted;
 if(!accelerating.some(row=>{const spray=row.observation.spray,e=spray?.lastEmission;return spray?.visible===true&&spray.active>0&&spray.emitted>initialEmitted&&e?.datum===0&&['x','y','z','waterHeight'].every(key=>finite(e[key]))&&Math.abs(e.y-e.waterHeight-.08)<1e-6;}))failures.push('No water-contact spray was observed under throttle');
 if(!(end?.spray?.emitted>initialEmitted))failures.push('Hull spray emission counter did not advance');
}

function checkMarina(failures,before,after){
 const values=[before,after].map(value=>value?.vessels?.models?.filter(model=>model.kind==='marina')??[]);
 for(const [i,models]of values.entries()){
  const value=models[0];
  if(models.length!==1||value.visible!==true||value.boats!==32||value.batches!==8||!Array.isArray(value.ownedVertices)||value.ownedVertices.length!==32||!value.ownedVertices.every(count=>Number.isInteger(count)&&count>0)||!value.surfaces?.length||!value.surfaces.every(surface=>surface.compilations>0)||!(Number.isInteger(value.submissions)&&value.submissions>0&&Number.isInteger(value.lastSubmittedFrame)&&value.lastSubmittedFrame>=0))failures.push('Visible submitted marina geometry missing '+(i?'after':'before')+' window');
 }
 if(!(values[1][0]?.submissions>values[0][0]?.submissions&&values[1][0]?.lastSubmittedFrame>values[0][0]?.lastSubmittedFrame))failures.push('Marina draw submissions did not advance');
}

export function maritimeWindowGate({profile,motion,weatherBefore,weatherAfter,expectedMode,device,arrival,maritimeBefore,maritimeAfter,boat,marina=false}){
 const failures=[];
 if(!['clear','rain','storm','fog'].includes(expectedMode))failures.push('Requested weather mode missing or invalid');
 if(!motion?.completed)failures.push('Input window incomplete');
 if(!(profile?.activeSeconds>=90))failures.push('Fewer than 90 eligible seconds');
 if(!(finite(motion?.wallDurationMs)&&motion.wallDurationMs<=120000))failures.push('120-second wall deadline exceeded or missing');
 if(!(finite(profile?.frameMs?.p95)&&profile.frameMs.p95<=50))failures.push('p95 exceeds 50 ms or is missing');
 if(profile?.stallsOver250ms!==0)failures.push('An eligible interval exceeds 250 ms or the count is missing');
 if(!(profile?.frames>=8&&profile.sampledFrames===profile.frames&&profile.droppedFrameSamples===0))failures.push('Eligible samples incomplete');
 if(profile?.invalidMetricSamples!==0)failures.push('Invalid metric samples');
 if(profile?.visibilityInterruptions!==0||profile?.hiddenSeconds!==0)failures.push('Capture hidden or interrupted');
 if(!motion?.cycles?.some(cycle=>cycle.nativeInput?.maxObservedDirectionChangeRadians>.05))failures.push('No observed camera movement');
 if(motion?.browserCadence?.dropped!==0)failures.push('Independent interval log incomplete');
 if(!motion?.browserCadence?.transitions?.length||!motion.browserCadence.transitions.every(event=>event.visible==='visible'&&event.focused))failures.push('Window lost foreground visibility or focus');
 if(!(finite(profile?.drawCalls?.max)&&profile.drawCalls.max>0&&finite(profile?.triangles?.max)&&profile.triangles.max>0))failures.push('Rendered draw and triangle workload is missing');
 checkSettings(failures,profile,device,boat?.kind);
 const arrivalResult=maritimeArrivalGate(arrival,boat?.kind);failures.push(...arrivalResult.failures);
 for(const [label,value]of [['before',weatherBefore],['after',weatherAfter]]){
  if(value?.state?.mode!==expectedMode)failures.push('Requested weather missing '+label+' window');
  if(value?.state?.reducedMotion!==false||value?.state?.running!==true)failures.push('Weather animation inactive '+label+' window');
  if(!(Number.isInteger(value?.render?.draws)&&value.render.draws>=0&&Number.isInteger(value.render.maxDraws)&&value.render.maxDraws>=1&&value.render.draws<=value.render.maxDraws&&value.render.reflectionTargets===0))failures.push('Weather render budget missing or exceeded '+label+' window');
 }
 if(!(weatherAfter?.state?.visualTime>weatherBefore?.state?.visualTime))failures.push('Weather clock did not advance');
 checkBoat(failures,{boat,profile,device,arrival,maritimeBefore,maritimeAfter});
 if(marina)checkMarina(failures,maritimeBefore,maritimeAfter);
 return{passed:failures.length===0,failures,minimumEligibleSeconds:90,wallDeadlineMs:120000,p95LimitMs:50,maximumIntervalsOver250ms:0,
  activeSeconds:profile?.activeSeconds,wallDurationMs:motion?.wallDurationMs,p95Ms:profile?.frameMs?.p95,maxFrameMs:profile?.frameMs?.max,
  eligibleIntervalsOver250ms:profile?.stallsOver250ms,arrival:arrivalResult,
  scope:boat?'Full-scene maritime/weather camera and real-input boat workload; physical phones and the original handling tests remain separate.':'Full-scene maritime/weather camera workload at a source-derived Guide arrival; physical phones and the original riding tests remain separate.'};
}
