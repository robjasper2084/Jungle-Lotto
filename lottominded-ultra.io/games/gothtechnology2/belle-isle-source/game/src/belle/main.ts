import {IslandController} from './islandController.ts';
import './gamepad.css';
import {nativeMapPaint} from './nativeMapPaint.ts';
import {UnicycleLook,unicycleLookWeight,LOOK_FULL} from './unicycleLook.ts';
import {preparationEpoch} from './gpuPreparationEpoch.ts';
import {forestClearings} from './forestDeer.ts';
import {installSettingsPanel} from './settingsPanel.ts';
import {cameraFraming,cameraViewLabels,nextCameraView,cameraViews,type CameraView,type ThirdView} from './precisionCamera.ts';
import {createGyroControls} from './gyroControls.ts';
import {installBerthLampView,reserveBerthLights} from './berthLampView.ts';
import {cacheIdleVehicleMatrices} from './idleVehicleMatrices.ts';
import {installGardenPackets,stageGardenPackets} from './gardenPackets.ts';
import {installOrderedPanes} from './orderedPanes.ts';
import {skipEmptyColourDraws} from './emptyColourDraws.ts';
import {releaseRiverPassStorage} from './detroitRiverTargets.ts';
import {installApproachScissor} from './detroitRiverApproach.ts';
import {waterfowlWarmupBody} from './waterfowl.ts';
import {queueBridgeGull} from './gulls.ts';
import {needsBridgePreflight,prepareCoveredLaunchPrograms} from './softwareLaunchPrograms.ts';
import {stagePictureBalustrade} from './macArthurPictureBalustrade.ts';
import {cinematicRider,glowVehicle} from './referenceActors.ts';
import {Golf} from './golf.ts';
import {RealLocationPanel} from './realLocationPanel.ts';
import {REAL_LOCATION_ORIGIN,REAL_LOCATION_AXES,type RealLocationFix} from './realLocation.ts';
import {LocationPresentation} from './locationPresentation.ts';
import {roadContactPresentation} from './roadContactPresentation.ts';
import {jeffersonAssetSnapshot} from './detroitAssets.ts';
import {createLocationPerformancePanel} from './locationPerformance.ts';
import {observeModalMeasurementBoundaries} from './modalMeasurementBoundary.ts';
import {documentDialogState} from './openDialogState.ts';
import './rideMedia.css';
import {includeShorelineFlex} from './aquaticDetail.ts';
import {yieldStartupTask,warmObjectTextures} from './startupWork.ts';
import {prepareLoadingRider,prepareOnFootRider} from '../../runtime/ride-core/src/onFootRider.ts';
import {StartupTelemetry} from './startupTelemetry.ts';
import {CoopSession} from './coop/session.ts';
import {createBelleAudio} from './belleAudio.ts';
import {SceneWarmup,warmTrafficPrograms} from './sceneWarmup.ts';
import {prelinkBridgeActors,primeMetalIsland} from './metalIslandPrime.ts';
import {prelinkSpanMirror} from './spanMirror.mjs';
import {primeTabletSky} from './tabletSky.ts';
import {enablePatrolSeatBatches,preloadBridgePatrol} from './autonomousJetsonPatrol.ts';
import {preloadBridgeCadillac} from './roadTraffic.mjs';
import {bridgeChryslerExteriors,bridgeGameplayDraws,bridgePatrolPrograms,bridgeMooredDraws,bridgeRoadDraws,bridgeTrafficDraws} from './bridgeTrafficDraws.ts';
import {riderQueries} from './riderQueries.ts';
import {queuePatrolDraw,stagePatrolForView} from './stagePatrol.ts';
import {NATURE_VIEW_REFRESH_METRES} from './natureViewSelection.ts';
import {primeMetalPipelines,queueLaunchPrelink,rideShadowWarmupReceipts,warmRideShadows} from './rideShadowWarmup.ts';
import {tabletBridgeWarmupPlan,bridgeMetalPrelude,bridgeGameplayWarmupPlan,stageBridgeWarmupRider,stageBridgeWarmupCarriedCamera} from './bridgeGameplayWarmupPlan.ts';
import {preloadBridgeUnicyclist,stageBridgeUnicyclist} from './autonomousUnicyclist.ts';
import {verticalFlightPreview} from './verticalFlightController.ts';
import {VehicleHeadlamp} from './vehicles/headlamp.ts';
import {VehicleMirrors} from './liveMirrors.ts';
import {BoatRide} from './boatRide.ts';
import {prepareDisplayedWaterFrame,getDisplayedWater,withDisplayedWaterView} from './displayedWater.ts';
import {RideRadio} from './rideRadio.ts';
import {DashboardRadio} from './dashboardRadio.ts';
import {speedMph} from './speedUnits.ts';
import {flightHudBackdropFactor} from './flightHudBackdrop.ts';

import {IslandRace} from './racing.ts';
import {IslandTrials} from './islandTrials.ts';
import {createSkyEnvironment,type SkyEnvironment} from './skyEnvironment.ts';
import type {TrialPose} from './trialRules.ts';
import {IslandActivities} from './islandActivities.ts';
import {Swimmer} from './swimmer.ts';
import {beachStart} from './swimMotion.ts';
import {FrameBudget,rideFrameSlot,sceneFrameCap} from './frameBudget.ts';
import {softwareWebGLRenderer} from './worldPerformancePolicy.ts';
import {pauseSoftwareStartupScene} from './startupRenderPolicy.ts';
import {installGpuFramePacing,nativeAppleMetalRenderer} from './gpuFramePacing.ts';
import {installShadowMatrixCache} from './shadowMatrixCache.ts';
import {bindMacArthurDeckDepth} from './macArthurDeckDepth.ts';
import {cacheStaticLocalTransform} from './staticLocalTransform.ts';
import {batchedIndirectUpdateDiagnostics} from './batchedIndirectUpdates.ts';
import {guidePoints} from './placementQuery.ts';
import {prepareDisplayGeometry} from './displayGeometry.ts';
import {SharedGeometryValidationProbe} from './sharedGeometryValidationDiagnostics.ts';
import {readAntiAliasingMode,enableHardwareAntialiasing} from './antiAliasingPolicy.ts';
import {canvasSamples,configureSurfaceFiltering,nativePixelLimit,resolutionScale,textureFiltering,watchDisplayChanges} from './displayClarity.ts';
import {prepareWaterfrontMap} from './waterfrontPlan.ts';
import {southDeck,southPier} from './southPier.ts';
import {prepareCoastGuardMap} from './coastGuard.ts';
import coastGuardLayout from './coastGuardLayout.json' with {type:'json'};
import {Fishing} from './fishing.ts';
import {createReferenceHud} from './referenceHud.ts';
import {SUNSET_REFERENCE,REFERENCE_STYLE,prepareReferencePreferences,referenceSpawn} from './sunsetReferencePolicy.ts';
import {createSunsetPreview} from './sunsetPreview.ts';
import {alignScottMap} from './fountainLayout.ts';
import {prepareIslandRecovery} from './recovery.ts';
import {CadillacRide,cadillacModel} from './cadillacRide.ts';
import {isCadillacVariant} from './rideChoice.ts';
import {setWheelProfile} from './wheelProfile.ts';
import {hydraulicHoldKeys} from './cadillacHydraulics.ts';
import {createCadillacDriveHud} from './cadillacDriveHud.ts';
import {cadillacOccupants} from './cadillacActors.ts';
import {CadillacControls} from './cadillacControls.ts';
import type {TrunkSpeakerFrame} from './cadillacAudio.ts';
import {RideProfile,installRideProfileLauncher} from './rideProfile.ts';
import {createNatureRenderProbe} from './renderDiagnostics.ts';
import {setNaturePreviewReplacements} from './nature.ts';
import {installRenderSubmissionProbe} from './renderSubmissionDiagnostics.ts';
import {createRideProfileBuildReader} from './rideProfileBuild.ts';
import {gpuFramePacingDiagnostics,attachGpuFramePacingProbe} from './gpuFramePacing.ts';
import {ManualLoopProbe} from './loopDiagnostics.ts';
import type {BelleOnlineRooms} from './onlineRooms.ts';
import {OnlineRiders} from './onlineRiders.ts';
import {PLAYER_COLORS} from './onlineProtocol.ts';
import {activityLandmarks,activityVisit,clockWorld,floralClock} from './activitiesPlan.ts';
import {GiantSlideRide} from './giantSlideRide.ts';
import {GIANT_SLIDE,SLIDE_ENTRY,SLIDE_HEADING} from './giantSlide.ts';
import {configureAssetDelivery} from './assetDelivery.ts';
import {applyRealisticMaterials} from './realisticMaterials.ts';
import {preloadIslandAssets} from './islandPreload.ts';
import {automaticOpening,waitForIslandAssembly} from './loadingFilm.ts';
import {connectSkySettings} from './skySettings.ts';
import {BRIDGE_PICTURE_VIEW_ID,BRIDGE_PICTURE_VIEW_NAME,bridgePictureView} from './bridgePictureView.ts';
import {setSharedSolarCalibration} from './skyModel.ts';
import {Photography,mixGameAudio} from './photography.ts';
import {ParkCompanion} from './parkCompanion.ts';
import {planDogRockGuideArrival} from './dogRockInspection.ts';
import {bridgeOverlook} from './bridgeLighting.ts';
import {resolveShowcaseStops} from './showcaseStops.ts';
import {resolveEnvironmentZones} from './environmentZones.ts';
import {playgrounds,playgroundLandmarks,playgroundRay} from './playgrounds.ts';
import referenceArchitecture from './referenceArchitecture.json' with {type:'json'};
import {appendLandmarkSources} from './landmarkSourceLinks.ts';
import {YACHT,yachtWorld,yachtInside,yachtRoom,yachtRay} from './yachtClub.ts';
import golfCenter from './golfCenterLayout.json' with {type:'json'};
import {NatureAudio} from './natureAudio.ts';
import {fountains,TEMPERANCE_VIEW} from './waterFeatures.ts';
import {dossinWorld,dossinInside,dossinRoom,dossinRay} from './dossin.ts';
import {HoverRide} from './hover.ts';
import {createHeroSwimming} from './heroSwimmingIntegration.ts';
import {clearMirrorStatus,drawMirrors,disposeMirrors,installMirrorSetting} from './liveMirrors.ts';
import {createHeroWaterOptics} from './heroWaterOptics.ts';
import {DETROIT_RIVER_REALISM_ENABLED,updateDetroitRiverPresentation} from './detroitRiverEnvironment.ts';
import {riverPreparationOnce,prepareDetroitRiverPost} from './detroitRiverPreparation.ts';
import {BelleVR} from './vr.ts';
import {aquariumWorld,aquariumInside,aquariumRoom,aquariumRay} from './aquarium.ts';
import {guardGraphics} from './graphicsGuard.ts';
import {startupScreen} from './startup.ts';
import {createRidePreview} from './ridePreview.ts';
import {createFirstRideObjective} from './firstRideObjective.ts';
import {localPerformanceProbe} from './performanceProbe.ts';
import {planCasinoWayViews,CASINO_WAY_REFERENCE} from './casinoBridgeView.ts';
import {planShallowWaterInspection} from './shallowWaterInspection.ts';
import './firstRideObjective.css';
import {greenhouseWorld,greenhouseInside,greenhouseRoom} from './conservatory.ts';
import * as T from 'three';import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';import {RideCore} from '../../runtime/ride-core/src/ridecore.ts';import {HUMAN_PROFILE} from '../../runtime/ride-core/src/profiles.ts';import {ThreeRiderView} from '../../runtime/elmwood-source/src/detroit/riding/threeRiderView.ts';import {createWorld} from './world.ts';import {ParkTerrain,inside,type Landmark,type ParkMap} from './terrain.ts';import './style.css';
import {createBeachLocator} from './beachLocation.ts';
import {createMobileHud} from './mobileHud.ts';
import {brakeThrottle} from './mobileInput.ts';
import {batchWheelDisplay} from './wheelDisplay.ts';
import {initiallyCollapsedMap} from './visualPolishPolicy.ts';
import './visualPolish.css';
setSharedSolarCalibration(new URLSearchParams(location.search).has('gds-photo'));
prepareReferencePreferences();
configureAssetDelivery();
const el=<E extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as E;
const {hasOpenDialog}=documentDialogState(document);
const WILDLIFE_PREVIEW=import.meta.env.VITE_BELLE_WILDLIFE_PREVIEW==='1';
const canvas=el<HTMLCanvasElement>('game'),start=el<HTMLButtonElement>('start');const startup=startupScreen();const graphicsGuard=guardGraphics(canvas,startup.status);const startupMetrics=new StartupTelemetry();
// Opt-in local startup breakdown. The timing rows are independent of the
// in-game frame recorder and the readiness gates. No timers run per frame.
const startupDetail=new URLSearchParams(location.search).has('profile')?{
 startMs:0,viewsMs:0,weatherMs:0
}:undefined;
let readWarmups:(()=>ReturnType<typeof rideShadowWarmupReceipts>)|undefined;
Object.defineProperty(window,'__belleStartupProfile',{value:()=>({
 ...startupMetrics.snapshot(),
 ...(startupDetail?{riderPreparation:{...startupDetail,warmups:readWarmups?.()??[]}}:{})
}),configurable:true});
window.addEventListener('pagehide',()=>startupMetrics.dispose(),{once:true});
const status=(s:string)=>{startupMetrics.stage(s);startup.status(s);};const belleAudio=createBelleAudio();
let renderFocused=document.hasFocus();window.addEventListener('focus',()=>{renderFocused=true;trials?.suspend();});window.addEventListener('blur',()=>{renderFocused=false;});
el('profile').hidden=!new URLSearchParams(location.search).has('profile');
if(localPerformanceProbe()){const diagnostic=document.createElement('div');diagnostic.id='performance-probe-warning';diagnostic.textContent='REDUCED SCENE DIAGNOSTIC — NOT RELEASE QUALITY';diagnostic.style.cssText='position:fixed;z-index:10000;left:8px;bottom:8px;font:700 11px system-ui;padding:8px;background:#1a1614ee;color:#ffce92;border:1px solid #e4b573;pointer-events:none';document.body.append(diagnostic);}
let scenePreparing=false,resetFrameClock=false,ultraTexturePreparing=false;
let active=false,paused=false,first=startup.choice.camera==='fpp',cap=60,reduced=matchMedia('(prefers-reduced-motion:reduce)').matches;const keys=new Set<string>();let throttle=0,steer=0,hop=false,recover=false,mount=false;let cameraYaw=0,cameraPitch=.1;
let thirdView:ThirdView='chase',gyroGameplay=false;
let gyro:ReturnType<typeof createGyroControls>|undefined;
function expandedViews(){return !online?.sessionActive&&!trials?.active&&!race?.active&&!coop?.active&&!vr?.active&&!locationFollowing&&!slide?.active&&!photo?.active&&!fishing?.active&&!golf?.active&&!cadillac?.trunkView;}
function activeThirdView():ThirdView{return thirdView==='chase'||!expandedViews()?'chase':thirdView;}
function chooseView(value:boolean){cadillac?.setTrunkView(false);first=value;thirdView='chase';cameraYaw=0;gyro?.reset();startup.setCamera(first?'fpp':'tpp');syncViewLabel();}
function selectCameraView(next:CameraView){chooseView(next==='fpp');if(next!=='fpp')thirdView=next;syncViewLabel();}
// Preserve the original one-press cockpit/chase contract. Expanded viewpoints
// are explicitly selected in Settings or by holding Shift while pressing V.
function cycleView(advanced=false){if(!active||paused||hasOpenDialog()||photo?.active||vr?.active||race?.active||coop?.active||golf?.active||fishing?.active||locationFollowing)return;selectCameraView(nextCameraView(first?'fpp':activeThirdView(),advanced&&expandedViews()));}
function syncViewLabel(){const view=el<HTMLButtonElement>('view'),current=first?'fpp':activeThirdView();view.textContent=cameraViewLabels[current]+' · V';view.setAttribute('aria-label','Current camera: '+cameraViewLabels[current]+'. Switch FPP/TPP (V)');view.setAttribute('aria-pressed',String(first));const preset=el<HTMLSelectElement>('camera-preset');preset.value=current;preset.disabled=!active||!expandedViews();}syncViewLabel();
let hud:ReturnType<typeof createMobileHud>|undefined;let clearSimulationInput=()=>{},clearSwimmingInput=()=>{},swimmingWet=()=>false;
let heroWater:ReturnType<typeof createHeroSwimming>|undefined;
let pauseCompanionClock=()=>{};
function clear(){islandPad?.clear();clearSwimmingInput();gyro?.reset();gyroGameplay=false;coop?.clear();belleAudio.silence();trials?.suspend();race?.clear();fishing?.clear();heroWater?.clear();pauseCompanionClock();keys.clear();throttle=steer=0;hop=recover=mount=false;hover?.clear();boat?.clear();hud?.clear();cadillacDriveHud.clear();clearSimulationInput();}
let coop:CoopSession|undefined;
let online:BelleOnlineRooms|undefined;let race:IslandRace|undefined;let trials:IslandTrials|undefined;

let slide:GiantSlideRide|undefined;
let fishing:Fishing|undefined;
let photo:Photography|undefined;
let golf:Golf|undefined;let boat:BoatRide|undefined;let activities:IslandActivities|undefined;
let cadillac:CadillacRide|undefined;
const cadillacDiagnostic=isCadillacVariant(new URLSearchParams(location.search).get('ride'));
const cadillacDriveHud=createCadillacDriveHud(() => cadillac,blocked,belleAudio,{
 inside:()=>first,
 enter:()=>{chooseView(true);cameraPitch=.1;canvas.focus();}
});
let vr:BelleVR|undefined;let hover:HoverRide|undefined;
let realLocation:RealLocationPanel|undefined;let locationFollowing=false;
let wildlifeLocationPrivate=false;
const islandPad=new IslandController({
 action(action){
  if(action==='pause'){el('pause').click();return;}
  if(action==='menu'){el('tools-toggle').click();return;}
  if(blocked()||photo?.active)return;
  if(action==='guide'){el('map-open').click();return;}
  if(action==='view'||action==='advancedView'){cycleView(action==='advancedView');return;}
  if(action==='center'){cameraYaw=0;cameraPitch=.1;gyro?.reset();return;}
  if(action==='recover'&&trials?.active){trials.restart();return;}
  if(action==='mount'&&trials?.active)return;
  if(hover?.riding){hover.padAction(action);return;}
  if(boat?.riding){if(action!=='primary')boat.padAction(action);return;}
  if(action==='primary'){
   if(heroWater?.active)heroWater.command('surface');
   else if(!cadillac?.riding)hop=true;
  }else el(action).click();
 },
 look(yaw,pitch){cameraYaw+=yaw;cameraPitch=T.MathUtils.clamp(cameraPitch+pitch,-1.25,1.1);}
});
window.addEventListener('pagehide',event=>{if(event.persisted)islandPad.clear();else islandPad.dispose();});
function baseBlocked(){return locationFollowing||!!golf?.active||!!coop?.active||scenePreparing||ultraTexturePreparing||!!race?.active||!!fishing?.active||!!vr?.active||!active||paused||!!online?.inputBlocked||hasOpenDialog()||!!trials?.active&&(!renderFocused||document.hidden);}
function blocked(){return baseBlocked()||!!trials?.inputLocked;}
// Capture fresh held controls during the countdown; only simulation remains locked.
function inputCaptureBlocked(){return baseBlocked()||!!trials?.inputCaptureLocked;}
gyro=createGyroControls(()=>!gyroGameplay||!renderFocused||document.hidden||inputCaptureBlocked()||!expandedViews(),delta=>{cameraYaw+=delta.yaw;cameraPitch=Math.max(-1.25,Math.min(1.1,cameraPitch+delta.pitch));});
window.addEventListener('pagehide',event=>{gyro?.reset();gyroGameplay=false;if(!event.persisted)gyro?.dispose();});
let cadillacTrunkReturnView=false;
function clearCadillacInput(){islandPad?.clear();keys.clear();throttle=steer=0;hop=recover=mount=false;hud?.clear();cadillacDriveHud.clear();}
const cadillacControls=new CadillacControls(el<HTMLDialogElement>('ride-menu'),canvas,{
 state:()=>{const access=cadillac?.accessSnapshot(),sport=cadillac?.road?.panels;return{
  sport:!!sport,pumps:cadillac?.variant==='hydraulic-cadillac',driver:cadillac?.frontOpen,passenger:sport?.controls.frontRight.open,roof:sport?.controls.roof.open,
  visible:active&&!!cadillac?.riding&&!!access,parked:!!cadillac?.riding&&Math.abs(cadillac.sim.pose.speed)<.25&&!cadillac.exiting,
  trunk:access?.trunk.open??false,rearLeft:access?.rearLeft.open??false,rearRight:access?.rearRight.open??false,
  trunkView:cadillac?.trunkView??false,sounds:belleAudio.effectsEnabled,
 };},
 request:(action,event)=>{
  if(!cadillac?.riding||blocked())return{accepted:false,reason:'unavailable',message:paused?'Resume the ride before using Cadillac controls.':'Return to the Cadillac to use these controls.'};
  if(action==='trunk-view'){
   const enabled=!cadillac.trunkView;
   if(!cadillac.setTrunkView(enabled))return{accepted:false,reason:'moving'};
   clearCadillacInput();if(enabled){cadillacTrunkReturnView=first;first=false;}else first=cadillacTrunkReturnView;
   cameraYaw=0;cameraPitch=.1;syncViewLabel();
   return{accepted:true,message:enabled?'Trunk view · drag to look around.':'Driving view restored.'};
  }
  if(action==='driver'||action==='frontRight'||action==='roof'||action==='show'){
   const result=cadillac.toggleChrysler(action);
   if(!result.accepted)return result;
   if(action!=='roof')clearCadillacInput();
   if(action==='show'&&result.opening)void belleAudio.trunkOpened(event);
   const label={driver:'Driver door',frontRight:'Passenger door',roof:'Sunroof',show:'Doors, trunk and roof'}[action];
   return {...result,message:label+(result.opening?' opening.':' closing.')};
  }
  const result=action==='trunk'?cadillac.toggleTrunk():cadillac.toggleRearDoor(action==='rear-left'?'left':'right');
  if(!result.accepted)return result;
  clearCadillacInput();
  if(action==='trunk'&&result.opening){
   void belleAudio.trunkOpened(event);
   return{...result,message:belleAudio.effectsEnabled&&belleAudio.effectsVolume>0?'Trunk opening · C for trunk view.':'Trunk opening · Vehicle sounds are muted. Enable them in Menu → Cadillac.'};
  }
  return{...result,message:action==='trunk'?'Trunk closing.':(action==='rear-left'?'Rear left':'Rear right')+' door '+(result.opening?'opening.':'closing.')};
 },
 sounds:(enabled,event)=>belleAudio.setVehicleEffects(enabled,event),
});
window.addEventListener('pagehide',event=>{if(!event.persisted)cadillacControls.dispose();});
window.addEventListener('keydown',e=>{if(golf?.active){if(!paused)golf.key(e);return;}if(e.code==='KeyG'&&!cadillac?.riding&&!hover?.riding&&!blocked()&&golf?.nearby){golf.begin();return;}if((e.target as HTMLElement)?.closest('input,select,textarea,[contenteditable=true]'))return;if(trials?.active&&!hasOpenDialog()&&trials.key(e))return;const control=(e.target as HTMLElement)?.closest('button,a,summary');
 if(control&&!(cadillac?.riding&&control.closest('#dashboard-radio,#ride-radio.in-dash')&&
  !e.ctrlKey&&!e.metaKey&&!e.altKey&&['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowLeft','ArrowDown','ArrowRight'].includes(e.code)))return;
 if(trials?.active&&e.repeat){e.preventDefault();return;}if(fishing?.active){if(!paused&&!hasOpenDialog())fishing.key(e);return;}if(inputCaptureBlocked())return;if(heroWater?.key(e))return;if(cadillac?.riding){if(e.code==='KeyI'&&!e.ctrlKey&&!e.altKey&&!e.metaKey){e.preventDefault();if(!e.repeat&&!photo?.active)cadillacDriveHud.cycleSeat(e.shiftKey);return;}if(e.code==='KeyH'&&!e.ctrlKey&&!e.altKey&&!e.metaKey){if(!blocked()&&!e.repeat)belleAudio.horn(!cadillac.road);e.preventDefault();return;}if(cadillac.road&&['KeyB','KeyN','KeyY','BracketLeft','BracketRight','Backslash'].includes(e.code)){if(!blocked()&&!e.repeat)cadillac.road.action(e.code);e.preventDefault();return}if(cadillacControls.key(e))return;if(cadillac.hydraulics){if(cadillac.hydraulics.key(e.code,keys.has('ShiftRight'),e.repeat,cadillac.sim.pose.speed)){cadillacDriveHud.refreshSelection();e.preventDefault();return;}if(!blocked()&&hydraulicHoldKeys.includes(e.code)){keys.add(e.code);if(e.code!=='ShiftRight')e.preventDefault();return;}}if(!['KeyW','KeyS','KeyA','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space','KeyE','KeyF','KeyR','KeyV'].includes(e.code))return;e.preventDefault();keys.add(e.code);if(e.repeat)return;cadillac.road?.action(e.code);if(e.code==='KeyE')cadillac.toggleDoor();if(e.code==='KeyF')cadillac.requestExit();if(e.code==='KeyR')recover=true;if(e.code==='KeyV')cycleView(e.shiftKey);return;}if(e.code==='KeyJ'&&hover?.riding&&hover.vehicle==='corleo'&&hover.key(e))return;if(swimmingWet()&&['KeyQ','KeyE'].includes(e.code)){e.preventDefault();keys.add(e.code);return;}if(e.code==='KeyJ'&&boat?.riding&&boat.key(e))return;if(activities?.key(e))return;if(slide?.active&&e.code==='KeyR'){e.preventDefault();slide.cancel();return;}if(e.code==='KeyE'&&!e.repeat&&!hover?.riding&&!photo?.active){e.preventDefault();slide?.interact();return;}if(photo?.key(e))return;if(boat?.key(e))return;if(hover?.key(e))return;
 if((e.code==='PageDown'||e.code==='PageUp')&&!e.altKey&&!e.ctrlKey&&!e.metaKey&&!hover?.riding&&!boat?.riding&&!photo?.active&&!slide?.active&&!vr?.active&&!coop?.active&&!locationFollowing&&!race?.active&&!blocked()){
  e.preventDefault();keys.add(e.code);return;
 }
 if(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space','KeyR','KeyF','KeyV'].includes(e.code))e.preventDefault();keys.add(e.code);if(e.repeat)return;if(e.code==='Space'&&!blocked())hop=true;if(e.code==='KeyR')recover=true;if(e.code==='KeyF')mount=true;if(e.code==='KeyV')cycleView(e.shiftKey);});window.addEventListener('keyup',e=>{keys.delete(e.code);trials?.keyUp(e.code);fishing?.keyUp(e.code);hover?.keyUp(e.code);boat?.keyUp(e.code);});window.addEventListener('blur',clear);document.addEventListener('visibilitychange',clear);
el('mount').onclick=()=>{if(heroWater?.active)return;if(!blocked()&&!trials?.active){if(cadillac?.riding)cadillac.requestExit();else mount=true;}};el('recover').onclick=()=>{if(trials?.active){trials.restart();return;}if(blocked())return;if(heroWater?.active){heroWater.command('exit');return;}clear();if(slide?.active)slide.cancel();else recover=true;};el('view').onclick=()=>cycleView();el<HTMLSelectElement>('camera-preset').onchange=e=>{const next=(e.target as HTMLSelectElement).value as CameraView;if(active&&expandedViews()&&cameraViews.includes(next))selectCameraView(next);else syncViewLabel();};el('pause').onclick=()=>{paused=!paused;el('pause').textContent=paused?'Resume':'Pause';clear();};
for(const [button,dialog]of[['map-open','guide'],['settings-open','settings'],['welcome-settings','settings']])el(button).onclick=()=>{clear();el<HTMLDialogElement>(dialog).showModal();};document.querySelectorAll<HTMLButtonElement>('[data-close]').forEach(b=>b.onclick=()=>{el<HTMLDialogElement>(b.dataset.close!).close();if(!active&&b.dataset.close==='settings')el('welcome-settings').focus();else canvas.focus();});
installMirrorSetting(el<HTMLDialogElement>('settings'));
installSettingsPanel(el<HTMLDialogElement>('settings'));
canvas.addEventListener('pointerdown',()=>{if(!blocked())canvas.focus({preventScroll:true});});

document.addEventListener('click',e=>{if((e.target as HTMLElement).closest('button')&&!blocked())canvas.focus();});
const zone=el('touch-zone'),touch=el<HTMLInputElement>('touch');
hud=createMobileHud({blocked:()=>locationFollowing?(!active||paused||hasOpenDialog()):inputCaptureBlocked(),movementBlocked:()=>locationFollowing||!!photo?.active||!!hover?.riding||!!slide?.active,clear,move:(x,y)=>{steer=x;throttle=y;},look:(x,y)=>{const speed=boat?.riding?2.6:1;cameraYaw-=x*.003*speed;cameraPitch=Math.max(-1.25,Math.min(1.1,cameraPitch+y*.002*speed));},hop:()=>{if(!blocked()){if(heroWater?.active){heroWater.command('surface');return;}if(cadillac?.hydraulics&&cadillac.riding){cadillacDriveHud.togglePanel();}else if(cadillac?.riding)cadillac.toggleDoor();else hop=true;}}});
const release=()=>hud?.clear();
el<HTMLInputElement>('motion').checked=reduced;el<HTMLInputElement>('motion').onchange=e=>reduced=(e.target as HTMLInputElement).checked;
const graphics=el<HTMLSelectElement>('quality'),frameLimit=el<HTMLSelectElement>('fps'),aaSelect=el<HTMLSelectElement>('anti-aliasing');
const resolution=el<HTMLSelectElement>('resolution-scale'),filtering=el<HTMLSelectElement>('texture-filtering');
const resolutionStatus=el('resolution-status');
graphics.value='automatic';aaSelect.value='automatic';
try{
 const saved=JSON.parse(localStorage.getItem('belle-graphics-v1')||'null');
 if(saved&&['automatic','smooth','high','ultra'].includes(saved.quality))graphics.value=saved.quality;
 if(saved&&(saved.cap===30||saved.cap===60||saved.cap===90)){cap=saved.cap;frameLimit.value=String(cap);}
 aaSelect.value=readAntiAliasingMode(saved?.antiAliasing);
 resolution.value=resolutionScale(saved?.resolutionScale);
 filtering.value=textureFiltering(saved?.textureFiltering);
}catch{/* Keep the default settings when storage is unavailable. */}
let appliedAaMode=readAntiAliasingMode(aaSelect.value);
const appliedFilter=textureFiltering(filtering.value);
const aaDevice={coarsePointer:matchMedia('(pointer:coarse)').matches,deviceMemoryGB:(navigator as Navigator&{deviceMemory?:number}).deviceMemory,logicalCores:navigator.hardwareConcurrency};
const ipad=navigator.maxTouchPoints>1&&(/iPad/i.test(navigator.userAgent)||navigator.platform==='MacIntel');
const requestedMsaa=enableHardwareAntialiasing(appliedAaMode,aaDevice);
let msaaSamples:number|undefined,surfaceFilter:number|undefined;
const aaStatus=el<HTMLElement>('aa-status'),aaApply=el<HTMLButtonElement>('aa-apply');
function saveGraphics(antiAliasing=appliedAaMode,filter=appliedFilter){
 try{
  localStorage.setItem('belle-graphics-v1',JSON.stringify({quality:graphics.value,cap,antiAliasing,
   resolutionScale:resolutionScale(resolution.value),textureFiltering:filter}));
  return true;
 }catch{return false;}
}
function pendingDisplay(){
 const selected=readAntiAliasingMode(aaSelect.value),filter=textureFiltering(filtering.value);
 const reload=enableHardwareAntialiasing(selected,aaDevice)!==requestedMsaa||filter!==appliedFilter;
 return {selected,filter,reload};
}
const syncAaStatus=()=>{
 const {selected,filter,reload}=pendingDisplay();
 aaApply.hidden=selected===appliedAaMode&&filter===appliedFilter;
 aaApply.textContent=reload?'Apply and reload ride':'Apply display settings';
 const edges=msaaSamples===undefined?'Checking edge smoothing':msaaSamples?msaaSamples+'× MSAA':requestedMsaa?'MSAA unavailable':'MSAA off';
 const textures=surfaceFilter===undefined?'':surfaceFilter>1?' · '+surfaceFilter+'× surface filtering':' · Anisotropic filtering unavailable';
 aaStatus.textContent=edges+textures+'.'+(!aaApply.hidden&&reload?' Applying changes restarts the ride.':'');
};
aaSelect.onchange=filtering.onchange=syncAaStatus;
aaApply.onclick=()=>{
 const {selected,filter,reload}=pendingDisplay();
 if(!saveGraphics(selected,filter)){
  aaStatus.textContent='Unable to save display settings. Allow site storage and try again.';
  return;
 }
 if(reload){location.reload();return;}
 appliedAaMode=selected;syncAaStatus();
};
syncAaStatus();
graphics.onchange=resolution.onchange=()=>{saveGraphics();};
frameLimit.onchange=()=>{cap=Number(frameLimit.value);saveGraphics();};
const opacity=el<HTMLInputElement>('opacity');
try{opacity.value=localStorage.getItem('belle-map-opacity')||'.8';}catch{opacity.value='.8';}
const mapAlpha=()=>el('navigation').style.setProperty('--map-alpha',opacity.value);
opacity.oninput=()=>{mapAlpha();try{localStorage.setItem('belle-map-opacity',opacity.value);}catch{}};mapAlpha();
let savedMapChoice:string|null=null;try{savedMapChoice=localStorage.getItem('belle-map-collapsed');}catch{}
let mapCollapsed=initiallyCollapsedMap(savedMapChoice,touch.checked,innerWidth);
const syncMap=()=>{el('minimap').hidden=mapCollapsed;el('navigation').classList.toggle('is-collapsed',mapCollapsed);el('minimap-hide').textContent=mapCollapsed?'Show map':'Hide map';el('minimap-hide').setAttribute('aria-expanded',String(!mapCollapsed));};
el('minimap-hide').onclick=()=>{mapCollapsed=!mapCollapsed;syncMap();try{localStorage.setItem('belle-map-collapsed',String(mapCollapsed));}catch{}};syncMap();
import {portalStates} from '../../../../greater-detroit-world/src/connectionMath.ts';
import {districts,districtDestinations,districtName} from './detroitGround.ts';
import {jeffersonDestinations} from './jeffersonBuildings.ts';
import {selectJeffersonTravelView,jeffersonStreetDestinations} from './jeffersonTravel.ts';
import {nearWintergardenDoor,WINTERGARDEN_DOOR,WINTERGARDEN_NAME,wintergardenArrival,wintergardenExteriorCollision} from './wintergardenLayout.ts';
import {createWintergardenExterior} from './wintergardenExterior.ts';
import type {createWintergarden} from './wintergarden.ts';
import './wintergarden.css';
import {SERENGETI_ARRIVAL,SERENGETI_DOOR,nearSerengeti,setSerengetiDoors} from './serengetiExterior.ts';
import {installSerengetiBlock,SERENGETI_VISIT} from './serengetiBlock.ts';
import {installGalleryDoor} from './serengetiVenue.ts';
import './serengeti.css';
import {installJeffersonWalkers} from './jeffersonWalkers.ts';
import {districtStops,installJeffersonBlocks,preloadJeffersonAssets} from './jeffersonBlocks.ts';
const loadingSpan=new AbortController();
async function boot(){const response=await fetch('./belle/map.json');if(!response.ok)throw Error('Map unavailable');const data=await response.json() as ParkMap;alignScottMap(data);prepareCoastGuardMap(data);prepareWaterfrontMap(data);if(SUNSET_REFERENCE)data.spawn=referenceSpawn(data);const beachPlace=createBeachLocator(data.areas);for(const p of activityLandmarks())if(!data.landmarks.some(l=>l.id===p.id))data.landmarks.push(p);for(const p of playgroundLandmarks)if(!data.landmarks.some(l=>l.id===p.id))data.landmarks.push(p);status('Preparing terrain and canal crossings');await yieldStartupTask();const terrain=new ParkTerrain(data,true);await yieldStartupTask();const natureAudio=new NatureAudio(fountains(data),text=>el('nature-audio-status').textContent=text,[data.island,...data.water.map(w=>w.points)]);const natureToggle=el<HTMLInputElement>('nature-sound'),natureVolume=el<HTMLInputElement>('nature-volume'),birdVolume=el<HTMLInputElement>('bird-volume');natureToggle.checked=natureAudio.enabled;natureVolume.value=String(natureAudio.volume);birdVolume.value=String(natureAudio.birdVolume);const audioSettings=()=>natureAudio.configure(natureToggle.checked,Number(natureVolume.value),Number(birdVolume.value));natureToggle.onchange=audioSettings;natureVolume.oninput=audioSettings;birdVolume.oninput=audioSettings;el('nature-preview').onclick=()=>natureAudio.preview();const scene=new T.Scene(),camera=new T.PerspectiveCamera(60,innerWidth/innerHeight,.08,22000);
 // The island scene stays at the world origin. Leave children on Three's normal
 // update path so animated riders and moving scenery keep their own transforms.
 cacheStaticLocalTransform(scene);
 scene.userData.compactSkyPanorama=ipad;
let wintergarden:ReturnType<typeof createWintergarden>|undefined;
let lastInteriorFrame=0;
if(new URLSearchParams(location.search).has('gds-capture')){
 Object.defineProperty(window,'__gdsCamera',{value:()=>{
  if(locationFollowing)return {unavailable:'Real location follow is private.'};
  const inside=!!wintergarden?.active;
  const view=inside&&wintergarden?wintergarden.camera:camera;
  const heading=view.getWorldDirection(new T.Vector3());
  return {position:view.position.toArray(),direction:heading.toArray(),fovDegrees:view.fov,
   scene:inside?'wintergarden':'exterior',lastInteriorFrame};
 },configurable:false});
}
// Decode the original models while the media compositor owns the screen.
// Let Automatic assemble under the coastline while High waits for its first shot.
const loader=new GLTFLoader();
const modelTasks=[
 './exports/rigged-heroes/DS_Armored_Rider_01.glb',
 './exports/glb/DS_EUC_01/DS_EUC_01_LOD1.glb',
 './belle/vehicles/speedboat.glb',
 ...(DETROIT_RIVER_REALISM_ENABLED?[new URL('./jet-ski.glb',import.meta.url).href]:[])
].map(url=>{const job=loader.loadAsync(url);void job.catch(()=>{});return job});
if(ipad)primeTabletSky();
startup.status('Loading island models');
const filmVideo=document.querySelector<HTMLVideoElement>('video.loading-film');
const stopIslandPreload=preloadIslandAssets(filmVideo);
const filmReady=startup.prepareGraphics();
// The default muted master hands off at a chapter boundary once the island
// is assembled. Explicit cuts and the separate High decoder path still wait.
const overlapOpening=automaticOpening(new URLSearchParams(location.search))&&
 (!ipad||(aaDevice.coarsePointer&&(graphics.value==='automatic'||graphics.value==='ultra')));
try{
 if(overlapOpening)await waitForIslandAssembly(filmVideo,filmReady,true);
 else if(ipad&&aaDevice.coarsePointer&&graphics.value==='high')await waitForIslandAssembly(filmVideo,filmReady);
 else await filmReady;
}finally{stopIslandPreload();}
await graphicsGuard.acquire();
if(ipad)await graphicsGuard.checkTabletPrecision(requestedMsaa);
const rendererOutput={type:T.UnsignedByteType,nodes:false} as const;
const renderer=new T.WebGLRenderer({canvas,antialias:requestedMsaa,powerPreference:'high-performance',outputBufferType:rendererOutput.type});
if(startupDetail)readWarmups=()=>rideShadowWarmupReceipts(renderer);
 // The renderer's ACTUAL WebGL backend, not a user-agent/viewport guess,
 // governs whether decorative preview canvases should consume a second GPU.
 const gameGl=renderer.getContext(),gpuDebug=gameGl.getExtension('WEBGL_debug_renderer_info');
 const gpuName=String(gameGl.getParameter(gpuDebug?.UNMASKED_RENDERER_WEBGL??gameGl.RENDERER));
 const softwareStartup=softwareWebGLRenderer(gpuName);
 const stagedArchitecture=(import.meta as ImportMeta & {env?:Record<string,string|undefined>}).env?.VITE_STAGED_BELLE_ARCHITECTURE==='1';
 const appleMetal=nativeAppleMetalRenderer(gpuName);
 const desktopMetal=appleMetal&&!aaDevice.coarsePointer;
 if(appleMetal)graphicsGuard.releaseOnExit(renderer);
 const appleTouchGpu=aaDevice.coarsePointer&&gpuName==='Apple GPU';
 // Reuse identical uniform uploads on native D3D11 as well as Metal.
 // Shadow draws, the mirror pass, and the water simulation stay unchanged.
 const desktopD3D11=!aaDevice.coarsePointer&&!softwareStartup&&/Direct3D11/i.test(gpuName)&&!/Basic Render Driver|\bWARP\b/i.test(gpuName);
 if(desktopMetal||(stagedArchitecture&&appleMetal)||appleTouchGpu||desktopD3D11)installShadowMatrixCache(renderer);
 startup.setSoftwarePreview(softwareStartup);
 // Reserve the next desktop Metal or iPad frame before drawing. WebXR
 // stays on Three's scheduler and both native paths retain browser pacing.
 if(softwareStartup || /\bApple\b/i.test(gpuName))installGpuFramePacing(renderer,{mode:appleMetal||(ipad&&appleTouchGpu)?'browser':'fence',earlyWindow:desktopMetal||(ipad&&appleTouchGpu)?window:undefined,desktopXRHandoff:desktopMetal});
 msaaSamples=canvasSamples(gameGl);
 surfaceFilter=configureSurfaceFiltering(renderer,appliedFilter);
 syncAaStatus();
 renderer.setSize(innerWidth,innerHeight);renderer.setPixelRatio(Math.min(devicePixelRatio,1.25));renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=.85;renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap;
 const probes=desktopMetal||(ipad&&appleTouchGpu)?riderQueries(terrain):undefined;
 const core=new RideCore(probes?.sampler??terrain,{framePosesOnly:!!probes,spawn:{position:{x:data.spawn.x,y:2,z:data.spawn.z},headingY:data.spawn.heading}});clearSimulationInput=()=>core.clearPendingActions();const renderProbe=createNatureRenderProbe(location.search,undefined,['localhost','127.0.0.1','[::1]'].includes(location.hostname));
 // Optional ecology is orchestrated around the unchanged world constructor.
 // The ordinary build never imports its model/placement modules.
 const ecologyModule=import.meta.env.VITE_JEFFERSON_ECOLOGY_PREVIEW==='1'?await import('./jeffersonEcology.ts'):undefined;
 const weatherModule=ecologyModule?await import('./worldWeather.ts'):undefined;
 const liveEarthWeather=!SUNSET_REFERENCE&&!new URLSearchParams(location.search).has('gds-photo')&&new URLSearchParams(location.search).get('liveEarth')==='1';
 const liveWeatherModule=liveEarthWeather&&!weatherModule?await import('./worldWeather.ts'):undefined;
 const weather=weatherModule?.installWorldWeather(scene,terrain,liveEarthWeather)??liveWeatherModule?.installWorldWeather(scene,terrain,true);
 const maritimeDiagnostics=weather?(await import('./maritimePresentation.ts')).getMaritimeDiagnostics:undefined;
 const weatherControls=weather?(await import('./weatherSettings.ts')).connectWeatherSettings(weather,()=>natureAudio.unlock()):undefined;
 if(weather){
  natureAudio.setWeather(weather);
  if(new URLSearchParams(location.search).has('gds-capture'))Object.defineProperty(window,'__belleWeather',{value:()=>({settings:weather.getSettings(),state:weather.getSnapshot(),render:weather.getDiagnostics(),audio:natureAudio.getWeatherDiagnostics()}),writable:false,configurable:true});
  if(maritimeDiagnostics&&new URLSearchParams(location.search).has('gds-capture'))Object.defineProperty(window,'__belleMaritime',{value:()=>({vessels:maritimeDiagnostics(scene),boat:boat?.diagnostics()??null,water:getDisplayedWater(scene)?.snapshot()??null}),writable:false,configurable:true});
  window.addEventListener('pagehide',event=>{if(event.persisted)return;weatherControls?.dispose();weather.dispose();Reflect.deleteProperty(window,'__belleWeather');Reflect.deleteProperty(window,'__belleMaritime');});
 }
 if(ecologyModule)setNaturePreviewReplacements(scene,ecologyModule.jeffersonEcologyReplacements);
 // Select the static display layout before world construction. The asset
 // loaders and the map, wildlife and collision data stay independent of it.
 const appleTablet=ipad&&appleTouchGpu;
 // Use the same exact-material groups on WebKit when it exposes native
 // multi-draw. Per-piece visibility and shadow eligibility remain live.
 if(desktopMetal||(appleTablet&&graphics.value==='ultra'&&renderer.extensions.has('WEBGL_multi_draw')))
  scene.userData.batchOpaqueLandmarks=true;
 if(appleTablet){
  window.addEventListener('pagehide',()=>graphicsGuard.pageHidden(renderer));
  window.addEventListener('pageshow',event=>graphicsGuard.pageShown(event.persisted));
 }
 // Request the required district alongside world creation. Decode and install in the original order.
 const jeffersonAssets=appleTablet||(desktopMetal&&!ipad)?preloadJeffersonAssets():undefined;
 if(desktopMetal&&!ipad)enablePatrolSeatBatches(scene,renderer);
 const world=await createWorld(scene,renderer,data,terrain,status,renderProbe,appleTablet,graphics.value==='ultra',!!startup.choice.water);
 if(appleTablet||desktopMetal||desktopD3D11)bindMacArthurDeckDepth(renderer,scene,data.bridge,desktopMetal,
  ()=>!ipad&&world.quality.effective==='high');
 const galleryBlock=installSerengetiBlock(scene,terrain);
 status('Setting up East Jefferson');
 const blockProbe=new URLSearchParams(location.search).get('profile')==='manual';
 const jeffersonDistrict=await installJeffersonBlocks(scene,terrain,camera,blockProbe,jeffersonAssets);
 const districtPeople=installJeffersonWalkers(scene,terrain,undefined,desktopMetal&&!ipad);
 window.addEventListener('pagehide',e=>{if(!e.persisted)districtPeople.dispose();});
 if(blockProbe)Object.defineProperty(window,'__belleBlocksProof',{value:jeffersonDistrict.proof,configurable:true});
 if(blockProbe)Object.defineProperty(window,"__belleStudioWarmups",{value:()=>rideShadowWarmupReceipts(renderer),configurable:true});
 natureAudio.setRiverExploration(world.riverExploration);
 if(world.riverExploration)window.addEventListener('pagehide',event=>{world.riverExploration?.silence();if(!event.persisted)world.riverExploration?.dispose();});
 if(overlapOpening)startup.islandAssembled();
 await filmReady;
 const riverGallery=import.meta.env.VITE_BELLE_RIVER_GALLERY==='1'&&['localhost','127.0.0.1','[::1]'].includes(location.hostname)&&new URLSearchParams(location.search).get('riverGallery')==='1'
  ?(await import('./riverFleetGallery.ts')).installRiverFleetGallery(scene,camera):undefined;
 if(riverGallery)window.addEventListener('pagehide',event=>{if(!event.persisted)riverGallery.dispose();});
 // Audio only: use the already-present Living Island instance, never duplicate its geometry.
 const spatialEnabled=import.meta.env.VITE_BELLE_SPATIAL_AUDIO_PREVIEW==='1'||(import.meta.env.VITE_BELLE_LIVING_ISLAND_PREVIEW==='1'&&new URLSearchParams(location.search).get('spatialAudio')==='preview');
 const spatialField=spatialEnabled?(await import('./livingIsland.ts')).getLivingIslandSoundField(scene):undefined;
 if(spatialField)natureAudio.setSpatialField(spatialField);
 const removeSpatialOutput=spatialField?(await import('./spatialAudioSettings.ts')).installAudioOutputSettings(natureAudio):undefined;
 const audioForward=new T.Vector3(),audioUp=new T.Vector3(),audioRotation=new T.Quaternion();
 const audioSeason=spatialField?document.getElementById('season-month') as HTMLSelectElement|null:null;
 const updateSpatialListener=(enabled:boolean)=>{
  if(!spatialField)return;
  if(!enabled){natureAudio.setSpatialListener(undefined);return;}
  camera.getWorldDirection(audioForward);camera.getWorldQuaternion(audioRotation);audioUp.set(0,1,0).applyQuaternion(audioRotation);
  natureAudio.setSpatialListener({x:camera.position.x,y:camera.position.y,z:camera.position.z,forward:audioForward,up:audioUp},Number(audioSeason?.value)||7);
 };
 if(spatialField&&new URLSearchParams(location.search).has('gds-capture'))Object.defineProperty(window,'__belleSpatialAudio',{value:()=>natureAudio.getSpatialDiagnostics(),configurable:true});
 if(spatialField)window.addEventListener('pagehide',event=>{if(event.persisted)return;natureAudio.setSpatialListener(undefined);removeSpatialOutput?.();Reflect.deleteProperty(window,'__belleSpatialAudio');});
 world.update=withDisplayedWaterView(scene,world,()=>!!coop?.active||!!race?.active).update;
 const jeffersonEcology=ecologyModule?await ecologyModule.addJeffersonEcology(scene,terrain):undefined;
 const jeffersonEcologyViews=Object.freeze(jeffersonEcology?.views??[]);
 if(jeffersonEcology){
  let appliedQuality='',disposed=false;
  const updateWorld=world.update,setWorldQuality=world.setQuality,setWorldBudget=world.setBudget;
  const syncEcologyQuality=()=>{const effective=world.quality.effective;if(effective!==appliedQuality){appliedQuality=effective;jeffersonEcology.setQuality(effective);}};
  const updateWithEcology:typeof world.update=(...args)=>{syncEcologyQuality();updateWorld.apply(world,args);jeffersonEcology.update(args[0],args[1],args[2],args[4]??true);};
  const qualityWithEcology:typeof world.setQuality=value=>{setWorldQuality.call(world,value);syncEcologyQuality();};
  const budgetWithEcology:typeof world.setBudget=value=>{setWorldBudget.call(world,value);syncEcologyQuality();};
  world.update=updateWithEcology;world.setQuality=qualityWithEcology;world.setBudget=budgetWithEcology;
  Object.defineProperty(world.stats.jefferson,'ecology',{value:jeffersonEcology.stats,enumerable:true});
  syncEcologyQuality();
  window.addEventListener('pagehide',event=>{
   if(event.persisted||disposed)return;disposed=true;
   if(world.update===updateWithEcology)world.update=updateWorld;
   if(world.setQuality===qualityWithEcology)world.setQuality=setWorldQuality;
   if(world.setBudget===budgetWithEcology)world.setBudget=setWorldBudget;
   jeffersonEcology.dispose();
  });
 }
 el('profile').dataset.jeffersonBuildings=String(world.stats.jefferson.buildings.buildings);el('profile').dataset.jeffersonPhotoFacades=String(world.stats.jefferson.buildings.photoFacades);el('profile').dataset.jeffersonSignalIntersections=String(world.stats.jefferson.signals.renderedIntersections);el('profile').dataset.jeffersonSidewalkSurfaces=String(world.stats.jefferson.sidewalks.surfaces);el('profile').dataset.jeffersonSidewalkRamps=String(world.stats.jefferson.sidewalks.ramps);el('profile').dataset.jeffersonSidewalkTriangles=String(world.stats.jefferson.sidewalks.topTriangles);el('profile').dataset.macarthurRailMeshes=String(world.stats.bridgeRailFinish.meshes);el('profile').dataset.macarthurRailMaterials=String(world.stats.bridgeRailFinish.newMaterials);world.sky.preview(!SUNSET_REFERENCE);const refreshSkySettings=connectSkySettings(world.sky);
 // Apply the optional visual style after the original world has finished construction.
 let bridgePictureStudy:ReturnType<typeof stagePictureBalustrade>|undefined;
 function setPictureBridgeEnabled(enabled:boolean){
  if(enabled===Boolean(bridgePictureStudy))return enabled;
  if(enabled){
   const study=stagePictureBalustrade(scene,data.bridge,scene);
   bridgePictureStudy=study;return true;
  }
  bridgePictureStudy?.rollback();bridgePictureStudy=undefined;return false;
 }
 let savedStoneBridge=false;
 try{savedStoneBridge=localStorage.getItem('belle-cinematic-stone-bridge-v1')==='true';}catch{/* Storage may be disabled. */}
 const previewStoneBridge=(import.meta as ImportMeta & {env?:Record<string,string|undefined>}).env?.VITE_BRIDGE_BALUSTRADE_PREVIEW==='1';
 if(previewStoneBridge||savedStoneBridge)setPictureBridgeEnabled(true);
 if(new URLSearchParams(location.search).has('gds-capture'))
  Object.defineProperty(window,'__bridgePictureStatus',{value:()=>({
   active:!!bridgePictureStudy,legacyVisible:bridgePictureStudy?.legacy.visible??true,
   legacyMarkedReplaced:bridgePictureStudy?.legacy.userData.staticSprayReplaced===true,
   newVisible:!!bridgePictureStudy?.group.visible&&bridgePictureStudy.group.parent===scene,
   instancedMeshes:bridgePictureStudy?.meshes??0,stonePanels:bridgePictureStudy?.panels??0,
   collisionChanged:false,asBuiltVerified:false
  }),configurable:false});
 const bridgeStyleToggle=el<HTMLInputElement>('bridge-stone-style');
 bridgeStyleToggle.checked=!!bridgePictureStudy;
 bridgeStyleToggle.onchange=()=>{
  try{
   const enabled=setPictureBridgeEnabled(bridgeStyleToggle.checked);
   bridgeStyleToggle.checked=enabled;
   try{localStorage.setItem('belle-cinematic-stone-bridge-v1',String(enabled));}catch{/* Session works without persistence. */}
  }catch(error){
   bridgeStyleToggle.checked=!!bridgePictureStudy;
   console.warn('Cinematic stone bridge could not be applied; existing railings retained',error);
  }
 };
 const sunsetPreview=SUNSET_REFERENCE?createSunsetPreview(camera,()=>hover,()=>active&&!trials?.active&&!race?.active&&!coop?.active&&!photo?.active,()=>{clear();cameraYaw=0;cameraPitch=.1;snap=true;},data.spawn,data):undefined;
 // A query-gated observer for real-input visual review. It cannot reposition a
 // rider or camera, and refuses to expose a real location-following session.
 if(new URLSearchParams(location.search).has('jefferson-gallery'))Object.defineProperty(window,'__jeffersonGalleryState',{value:()=>{
  if(locationFollowing)return {unavailable:'Real location follow is private.'};
  const p=core.current,heading=camera.getWorldDirection(new T.Vector3());
  return {pose:{x:p.x,y:p.y,z:p.z,headingY:p.headingY,speed:p.speed,footBlend:p.footBlend},poseSource:'core.current',
   camera:{position:camera.position.toArray(),direction:heading.toArray(),fovDegrees:camera.fov},paused,active,renderer:gpuName,assetStats:jeffersonAssetSnapshot(scene)};
 },configurable:false});
 // Read-only local gallery evidence; never reposition a rider or modify quality.
 if(new URLSearchParams(location.search).has('gds-capture'))Object.defineProperty(window,'__gdsUltraQuality',{value:()=>{
  if(locationFollowing)return {unavailable:'Real location follow is private.'};
  return {requested:world.quality.requested,effective:world.quality.effective,ultraActive:world.quality.ultraActive,
   texturePreparing:ultraTexturePreparing,architecture:world.ultraTextureStats(),pixelRatio:renderer.getPixelRatio(),
   skyHour:world.sky.hour,skyCycle:world.sky.settings.cycle,artStyle:world.sky.artStyle,textureCount:renderer.info.memory.textures};
 },configurable:false});
 const frameBudget=new FrameBudget(softwareStartup);
 let ultraSelection=0;
 const prepareUltraSelection=async()=>{
  const selection=++ultraSelection;
  if(!world.quality.ultraActive){ultraTexturePreparing=false;resetFrameClock=true;const note=document.getElementById('ultra-quality-note');if(note)note.textContent='Ultra is optional; 4K architectural colors require supported GPU compression.';return;}
  ultraTexturePreparing=true;if(active)clear();
  const note=document.getElementById('ultra-quality-note');
  if(note)note.textContent='Preparing GPU-compressed 4K architectural colors…';
  try{await world.prepareUltraTextures();if(selection===ultraSelection&&note)note.textContent=world.ultraTextureStats().resident.length===3?'Ultra 4K architectural colors ready.':'Ultra uses the original architectural colors on this device.';}
  catch(error){console.warn('Optional Ultra textures unavailable; original colors retained',error);if(selection===ultraSelection&&note)note.textContent='4K textures unavailable; original architectural colors retained.';}
  finally{if(selection===ultraSelection){ultraTexturePreparing=false;resetFrameClock=true;}}
 };
 const viewportLimits=gameGl.getParameter(gameGl.MAX_VIEWPORT_DIMS) as Int32Array;
 const maxDimension=Math.min(gameGl.getParameter(gameGl.MAX_RENDERBUFFER_SIZE),renderer.capabilities.maxTextureSize,viewportLimits[0],viewportLimits[1]);
 const syncResolutionStatus=()=>{
  const w=gameGl.drawingBufferWidth,h=gameGl.drawingBufferHeight;
  const percent=Math.round(100*w/Math.max(1,innerWidth*devicePixelRatio));
  const limited=resolution.value==='native'&&percent<100;
  resolutionStatus.textContent=w+' × '+h+' · '+percent+'% of display resolution.'+
   (limited?' Limited by the device or frame budget.':'');
 };
 const updateScale=()=>world.quality.setDisplayScale(resolutionScale(resolution.value),nativePixelLimit(innerWidth,innerHeight,maxDimension),appleTablet);
 let renderedPausedRevision:number|undefined;
 const refreshDisplay=()=>{
  if(renderer.xr.isPresenting||vr?.active)return;
  camera.aspect=innerWidth/Math.max(1,innerHeight);camera.updateProjectionMatrix();
  const resized=canvas.style.width!==innerWidth+'px'||canvas.style.height!==innerHeight+'px';
  // When a window shrinks on a denser screen, discard the larger viewport
  // before raising DPR. Growing windows need the reverse order.
  const shrinkFirst=resized&&innerWidth*innerHeight<parseFloat(canvas.style.width)*parseFloat(canvas.style.height);
  if(shrinkFirst)renderer.setSize(innerWidth,innerHeight);
  updateScale();
  if(resized&&!shrinkFirst)renderer.setSize(innerWidth,innerHeight);
  renderedPausedRevision=undefined;
  syncResolutionStatus();
 };
 resolution.onchange=()=>{refreshDisplay();saveGraphics();};
 graphics.onchange=()=>{frameBudget.reset();world.setQuality(graphics.value);renderedPausedRevision=undefined;syncResolutionStatus();saveGraphics();void prepareUltraSelection();};
 updateScale();
 world.setQuality(graphics.value);
 refreshDisplay();
 const stopWatchingDisplay=watchDisplayChanges(refreshDisplay);
 window.addEventListener('pagehide',event=>{if(!event.persisted)stopWatchingDisplay();});
 el('settings').addEventListener('toggle',syncResolutionStatus);
 if(world.quality.ultraActive)await prepareUltraSelection();
 const sceneWarmup=new SceneWarmup(renderer,scene,camera,value=>{scenePreparing=value;resetFrameClock=true;if(value)clear();});
 let clock=0;
 let authoredUnicyclistWarmRoot:T.Object3D|undefined;
 let jetsonBridgeWarmup:{quality:string;view:string;elapsedMs:number;stations:{x:number;z:number;wallMs:number}[]}|null=null;
 const paneLaunchViews=new WeakSet<T.Camera>();
 async function prepareRideShadows(rider:T.Object3D,x:number,z:number,{warmCrossing=false,primeGameplay=false,aerialCrossing=false,forceFlightRoot=false}={}){
  const wasPreparing=scenePreparing;
  scenePreparing=true;
  try{
   const view=new T.PerspectiveCamera(60,camera.aspect,.08,22000);
   if(desktopMetal&&primeGameplay)stageGardenPackets(view);
   if(desktopMetal&&!ipad&&primeGameplay)paneLaunchViews.add(view);
   const boatClubWarmup=primeGameplay&&!softwareStartup&&/Direct3D11/i.test(gpuName)&&!/Basic Render Driver|\bWARP\b/i.test(gpuName)?{x:472,z:871}:undefined;
   let trafficDraws:T.Mesh[]|undefined,stagedJetson:T.Object3D|undefined;
   let primeMetalStation=false;
   const prepareView=async(x:number,y:number,z:number,heading:number,selectDrawPools=primeGameplay,fullLaunchDraw=false,stageBoatClub=false)=>{
    const sin=Math.sin(heading),cos=Math.cos(heading);
    if(startup.choice.camera==='fpp'){
     view.position.set(x,y+1.8,z);
     view.lookAt(x+15*sin,y+.3,z+15*cos);
    }else{
     view.position.set(x-4.8*sin,y+3.1,z-4.8*cos);
     view.lookAt(x,y+1.4,z);
    }
    // These are view choices only; mutate the shared rider after acquiring the GPU lane.
    const touchBerth=warmCrossing&&ipad&&appleTouchGpu&&fullLaunchDraw&&rider===hero.root&&x===399&&z===708;
    const touchLanding=warmCrossing&&ipad&&appleTouchGpu&&fullLaunchDraw&&rider===hero.root&&x===505&&z===912;
    const softwareLaunch=softwareStartup&&!fullLaunchDraw&&!active&&(warmCrossing||rider!==hero.root);
    selectDrawPools ||= softwareLaunch;
    if(selectDrawPools){
     // These loaders use the same preparation lane. Complete them before
     // acquiring it, so no nested queue acquisition can hold up the view.
     if(primeGameplay&&appleMetal)await (await import('./zHost.mjs')).prepareBridgeDocks(scene,x,z,view);
     else await world.prepareNearbyBerths(x,z,view);
     await world.prepareDetroitArt(x,z,view);
    }
    await world.prepareScene(async()=>{
     // Native key evidence: the five-spotlight scene was prepared, but the
     // actual rider's headlamp, fasteners, grip and helmet decal only saw one
     // spotlight. The camera moved to the bridge while the rider stayed at spawn.
     let restoreUnicyclist:(()=>void)|undefined;
     let restoreWalkers:(()=>void)|undefined;
     const riderVisible=rider.visible;
     const restoreRider=touchLanding||touchBerth||(primeGameplay&&appleMetal&&fullLaunchDraw)||stageBoatClub?stageBridgeWarmupRider(rider,x,y,z,heading):undefined;
     let restoreCarried:(()=>void)|undefined;
     try{
      if(stageBoatClub)rider.visible=true;
      // The carried camera is a separate scene root, not a child of the staged rider.
      // Use the real gameplay hand attachment and the loaded camera, not a clone.
      if(restoreRider&&rider===hero.root&&photo&&!photo.active)restoreCarried=stageBridgeWarmupCarriedCamera(photo.carried,hero.rider);
     if(selectDrawPools){
      // Use the draw pools for this camera and location so screen warmup
      // exercises the pipeline the player will actually see.
      // Select the displayed-water field for gameplay preparation views,
      // without advancing the simulation or changing the chosen quality.
      if(primeGameplay)prepareDisplayedWaterFrame(scene,view,clock);
      world.update(clock,x,z,view,false,false);
      if(boatClubWarmup&&x===boatClubWarmup.x&&z===boatClubWarmup.z){
       sceneWarmup.primeIsland();
       const [jetson,cadillac,hoodie]=await Promise.all([
        preloadBridgePatrol(scene,clock),preloadBridgeCadillac(scene),world.preloadUnicyclist()
       ]);
       stagedJetson=jetson;
       trafficDraws=[...bridgeTrafficDraws(jetson,cadillac,hoodie),...bridgeChryslerExteriors(scene)];
      }
      // Moving traffic can be outside the covered camera even when its
      // materials will be needed a few frames into the same lighting zone.
      if(desktopMetal&&primeGameplay&&fullLaunchDraw){
       const [car,aircraft]=await Promise.all([preloadBridgeCadillac(scene),preloadBridgePatrol(scene,clock)]);
       const traffic=bridgeGameplayDraws(scene,aircraft,car);
       if(view.userData.stageLaunchWalkers){
        delete view.userData.stageLaunchWalkers;
        const walkers=districtPeople.stageLaunch(x,y,z,heading);
        restoreWalkers=walkers.restore;
        for(const mesh of walkers.meshes)await warmObjectTextures(renderer,mesh);
        traffic.push(...walkers.meshes);
       }
       await warmTrafficPrograms(renderer,traffic,view,scene);
      }
      // The final D3D11 view is scissored. Link the two off-camera skins
      // explicitly so the first Jefferson draw never has to wait for them.
      if(!desktopMetal&&view.userData.stageLaunchWalkers){
       delete view.userData.stageLaunchWalkers;
       const walkers=districtPeople.stageLaunch(x,y,z,heading);
       restoreWalkers=walkers.restore;
       for(const mesh of walkers.meshes)await warmObjectTextures(renderer,mesh);
       if(trafficDraws)trafficDraws.push(...walkers.meshes);
       else if(walkers.meshes.length)await warmTrafficPrograms(renderer,walkers.meshes,view,scene);
      }
      if(primeGameplay&&ipad&&appleTouchGpu&&rider===hero.root&&!fullLaunchDraw&&!view.userData.tabletCrossing){
       // Use the already requested ambient model. Preparing its open-body
       // indices and exercising clearance here leaves the live parking
       // schedule intact. The toggle still tests every moving sample.
       const car=scene.userData.roadFleetVehicles?.find((v:{kind:string})=>v.kind==='cadillac');
       if(scene.userData.roadFleetEnabled&&(car?.actor||car?.actorLoading))await preloadBridgeCadillac(scene);
       // The welcome preview may run on Automatic. After the player picks
       // High or Ultra, compile the live Chrysler and Mach-E exteriors with
       // the launch lights even when neither is in the camera frustum.
       const traffic=bridgeGameplayDraws(scene);
       const walkers=districtPeople.stageLaunch(x,y,z,heading);
       restoreWalkers=walkers.restore;
       traffic.push(...walkers.meshes);
       for(const mesh of traffic)await warmObjectTextures(renderer,mesh);
       if(traffic.length)await warmTrafficPrograms(renderer,traffic,view,scene,true);
      }
      // Preserve the current patrol and tablet coverage under the same GPU owner.
      if(primeMetalStation||(warmCrossing&&ipad&&appleTouchGpu&&((x===223&&z===406)||touchBerth))){
       const aircraft=await preloadBridgePatrol(scene,clock);
       if(aircraft)await warmTrafficPrograms(renderer,bridgeTrafficDraws(aircraft),view,scene);
       if(primeMetalStation)stagedJetson=aircraft;
       // Prepare the patrol's vertex bindings and color draw during the
       // covered approach. Leave the pilot's culling and depth order to
       // the first animated flight, as they were without this warmup.
       else if(aircraft&&fullLaunchDraw&&x===223&&z===406)queuePatrolDraw(view,aircraft,{restorePilotBounds:true,primeMotors:true});
      }
      // The road patrol first loads at the five-spotlight berth. Prepare it
      // there and again when restoring the one-spotlight launch camera.
      if(warmCrossing&&ipad&&appleTouchGpu&&(touchBerth||!fullLaunchDraw)&&graphics.value==='high'){
       const patrol=bridgePatrolPrograms(scene);
       if(patrol.length)await warmTrafficPrograms(renderer,patrol,view,scene);
      }
      if(stagedJetson&&(primeMetalStation||(boatClubWarmup&&!fullLaunchDraw)))queuePatrolDraw(view,stagedJetson);
      // Native preparation keeps its original single absolute GPU deadline.
      // The covered batch helper has a longer software-only preparation budget.
      if(softwareLaunch)await prepareCoveredLaunchPrograms(renderer,scene,rider,view);
      if(trafficDraws){
       const crossingDraws=new Set<T.Object3D>(trafficDraws);
       scene.traverseVisible(object=>{
        if('material' in object&&view.layers.test(object.layers))crossingDraws.add(object);

    });
      // The mapped-shadow path already primes the entire island with these
      // lights. On Smooth, include the pools that are still empty at this view.
      if(!renderer.shadowMap.enabled){
       for(const name of ['Canal and riparian exposed root systems','Dry fallen branches along wooded canals']){
        const pool=scene.getObjectByName(name);
        if(pool instanceof T.InstancedMesh&&pool.instanceMatrix.count&&view.layers.test(pool.layers))crossingDraws.add(pool);
       }
      }
      await warmTrafficPrograms(renderer,[...crossingDraws],view,scene);
     }
     if(touchBerth||(primeMetalStation&&fullLaunchDraw))await warmTrafficPrograms(renderer,[waterfowlWarmupBody(scene)],view,scene);
     // Use the actual preloaded hoodie/wheel in the existing one- and
     // five-light gameplay views. No extra view or simulation step.
     if(touchLanding||(primeGameplay&&appleMetal&&fullLaunchDraw))restoreUnicyclist=stageBridgeUnicyclist(scene,x,z,heading);
    }
    await warmRideShadows(renderer,scene,rider,x,z,view,fullLaunchDraw,forceFlightRoot,softwareStartup,desktopMetal);
    }finally{
     try{restoreWalkers?.();}
     finally{try{restoreUnicyclist?.();}finally{try{restoreCarried?.();}finally{try{restoreRider?.();}finally{if(stageBoatClub)rider.visible=riderVisible;}}}}
    }
    });
   };
   const warmApproach=warmCrossing&&appleMetal;
   if(warmApproach){
    const {a,b}=data.bridge;
    const dx=b[0]-a[0],dz=b[1]-a[1],heading=Math.atan2(dx,dz);
    // Warm the color programs from the middle spans, then submit the full
    // screen at the late crossing and landing where the scenery changes.
    const stations=[
     {fraction:.34,fullScreen:false},{fraction:.46,fullScreen:false},{fraction:.5,fullScreen:false},
     {fraction:.8,fullScreen:true},{fraction:.94,fullScreen:true},{fraction:1+55/Math.hypot(dx,dz),fullScreen:true},
     // Warm the dense park-facing scenery beyond the landing on High.
     ...(graphics.value==='high'?[{fraction:1+285/Math.hypot(dx,dz),fullScreen:true}]:[]),
    ];
    for(const {fraction,fullScreen} of stations){
     const stationX=a[0]+dx*fraction,stationZ=a[1]+dz*fraction;
     // The first bridge view and the first full Boat Club light layout
     // each encountered a cold GPU timeout on native ANGLE Metal.
     primeMetalStation=needsBridgePreflight(fraction);
     // These stations share a frozen simulation clock. The 125 ms gull
     // update skips this view even though it is inside the near-bird radius.
     if(desktopMetal&&!ipad&&fraction===.46&&!primeMetalStation&&!fullScreen&&
        world.quality.effective==='high'&&graphics.value===(world.quality.ultraActive?'ultra':'high'))
      queueBridgeGull(scene,view);
     await prepareView(stationX,terrain.height(stationX,stationZ),stationZ,heading,true,fullScreen);
     primeMetalStation=false;
    }
    // The first moving tree selection adds the nearby birch trunk and crown.
    // Submit them while the selector covers the screen, then restore spawn.
    const approachX=x+12*Math.sin(core.current.headingY),approachZ=z+12*Math.cos(core.current.headingY);
    await prepareView(approachX,terrain.height(approachX,approachZ),approachZ,core.current.headingY,true);
   }
   const {y,headingY}=core.current;
   if(warmCrossing&&(appleMetal||appleTouchGpu)&&!SUNSET_REFERENCE){
    const {a,b}=data.bridge,heading=Math.atan2(b[0]-a[0],b[1]-a[1]);
    world.sky.preview(false);
    try{
     world.sky.tick(0,false,reduced);
     const stations=[[223,406],[399,708],[472,871],[483,879]];
     if(ipad&&appleTouchGpu&&graphics.value==='high')stations.push([505,912]);
     for(const [sx,sz] of stations){
      // The first rider pass encounters cold materials before the selector.
      // Prelink only objects submitted by this station's depth traversal.
      if(appleTablet)queueLaunchPrelink(view,sx===stations[0][0]&&sz===stations[0][1]);
      await prepareView(sx,terrain.height(sx,sz),sz,heading,true,true);
     }
     if(authoredUnicyclistWarmRoot){
      const authoredRoot=authoredUnicyclistWarmRoot;
      await world.prepareScene(async()=>{
       const restore=stageBridgeUnicyclist(scene,483,879,heading);
       try{await warmRideShadows(renderer,scene,authoredRoot,483,879,view,false,true,false,desktopMetal);}
       finally{restore?.();}
      });
     }
    }finally{
     world.sky.preview(!SUNSET_REFERENCE);world.sky.tick(0,false,reduced);
     if(!gameGl.isContextLost())await prepareView(x,y,z,headingY,true,false);
    }
    // The restored spawn above already warmed this view, including draw
    // pools. No distinct vehicle or flight preparation follows for the hero.
    if(appleTablet&&rider===hero.root&&!primeGameplay&&!aerialCrossing&&!gameGl.isContextLost())return;
   }
   if(appleTablet&&rider===cadillac?.model){
    // Prime the actual cabin and bridge draws with the four moored lamps.
    // A covered scissor keeps the finite lamps in the light list even if the
    // selector camera faces away. Restore the launch pools before handoff.
    const {a,b}=data.bridge,heading=Math.atan2(b[0]-a[0],b[1]-a[1]);
    if(startup.choice.camera==='fpp'){view.fov=82;view.updateProjectionMatrix();}
    world.sky.preview(false);
    try{
     world.sky.tick(0,false,reduced);
     // Compile the approaching road traffic before selecting the moored
     // lamps, then prepare the same live meshes under the club layout.
     const roadDraws=bridgeRoadDraws(scene);
     if(roadDraws.length)await world.prepareScene(()=>warmTrafficPrograms(renderer,roadDraws,view,scene,true));
     queueLaunchPrelink(view,true,[...bridgeMooredDraws(scene),...roadDraws]);
     await prepareView(399,terrain.height(399,708),708,heading,true,false,true);
    }finally{
     world.sky.preview(!SUNSET_REFERENCE);world.sky.tick(0,false,reduced);
     if(!gameGl.isContextLost())await prepareView(x,y,z,headingY,true,false);
    }
    return;
   }
   if(aerialCrossing&&appleMetal&&!SUNSET_REFERENCE){
    // The elevated approach and overlook expose different draw pools from
    // the ground warmup. Native V3 reports place first-use stalls along this
    // corridor. Submit the full screen at the selected ride quality while
    // the ordinary launch lock is held, without moving the actor or clock.
    const started=performance.now();
    const stations:{x:number;z:number;wallMs:number}[]=[];
    jetsonBridgeWarmup=null;
    status('Preparing Jetson bridge flight views');
    const arrival={x:421,z:628};
    const heading=Math.atan2(arrival.x-data.spawn.x,arrival.z-data.spawn.z);
    const sx=Math.sin(heading),sz=Math.cos(heading),fp=startup.choice.camera==='fpp';
    const flightView=new T.PerspectiveCamera(fp?72:63,camera.aspect,.08,22000);
    world.sky.preview(false);
    try{
     // Apply gameplay lighting while retaining the same clock and quality.
     world.sky.tick(0,false,reduced);
     for(const offset of [-28,0,14,32,190,250]){
      const stationX=arrival.x+offset*sx,stationZ=arrival.z+offset*sz;
      const stationY=Math.max(25,terrain.height(stationX,stationZ)+20);
      if(fp){
       flightView.position.set(stationX-.4*sx,stationY+1.58,stationZ-.4*sz);
       flightView.lookAt(stationX+11.6*sx,stationY+1.58-12*Math.tan(.22),stationZ+11.6*sz);
      }else{
       flightView.position.set(stationX-5.4*sx,stationY+3.65,stationZ-5.4*sz);
       flightView.lookAt(stationX,stationY+1.15,stationZ);
      }
      await world.prepareNearbyBerths(stationX,stationZ,flightView);
      await world.prepareDetroitArt(stationX,stationZ,flightView);
      await world.prepareScene(async()=>{
       world.update(clock,stationX,stationZ,flightView,false,false);
       const submitted=performance.now();
       await warmRideShadows(renderer,scene,rider,stationX,stationZ,flightView,true,forceFlightRoot);
       stations.push({x:stationX,z:stationZ,wallMs:performance.now()-submitted});
      });
     }
    }finally{
     world.sky.preview(!SUNSET_REFERENCE);
     world.sky.tick(0,false,reduced);
     // Restore the spawn's draw pools and the welcome lighting even on error.
     await prepareView(x,y,z,headingY,true,false);
    }
    jetsonBridgeWarmup={quality:graphics.value,view:startup.choice.camera,elapsedMs:performance.now()-started,stations};
   }
   if(primeGameplay&&aaDevice.coarsePointer&&!softwareStartup&&graphics.value==='smooth'){
    // The meadow reuses its tiles as the rider moves, but their first draw
    // allocates GPU buffers. Submit those roadside pools under the ride selector.
    const {a}=data.bridge;
    const approachX=a[0]-x,approachZ=a[1]-z;
    for(const fraction of [.12,.24,.40,.57,.75,.93]){
     const stationX=x+approachX*fraction,stationZ=z+approachZ*fraction;
     await prepareView(stationX,terrain.height(stationX,stationZ,y),stationZ,headingY);
    }
   }
   if(boatClubWarmup&&(x!==boatClubWarmup.x||z!==boatClubWarmup.z)){
    // Compile the Boat Club's five-light layout before the first bridge crossing.
    const {a,b}=data.bridge,heading=Math.atan2(b[0]-a[0],b[1]-a[1]);
    const {x:sx,z:sz}=boatClubWarmup,sy=terrain.height(sx,sz);
    try{
     await prepareView(sx,sy,sz,heading,true,false,true);
     // This branch returns immediately after restoring the launch camera.
     // Stage the walkers there, under the road lights, never at the marina.
     if(desktopD3D11&&rider===hero.root)view.userData.stageLaunchWalkers=true;
    }finally{
     if(!gameGl.isContextLost())await prepareView(x,y,z,headingY,true,false);
    }
    return;
   }
   if(primeGameplay&&appleMetal){
    // Prime the same rider and light combinations as gameplay. The touch
    // Metal path also needs the airborne patrol at the mid-bridge station.
    for(const station of bridgeMetalPrelude(data.bridge.a,data.bridge.b,[x,z],data.bridge.width,aaDevice.coarsePointer)){
     primeMetalStation=aaDevice.coarsePointer;
     try{
      await prepareView(station.x,terrain.height(station.x,station.z),station.z,station.heading,true,true);
     }finally{primeMetalStation=false;}
    }
    // The title flyover primes different lighting and visible pools.
    // Exercise the late spans and island landing with selected gameplay
    // lighting, full screen rasterization and original shadow policy
    // before returning to the spawn view and releasing player input.
    for(const station of bridgeGameplayWarmupPlan(data.bridge.a,data.bridge.b,[x,z],data.bridge.width)){
     await prepareView(station.x,terrain.height(station.x,station.z),station.z,station.heading,true,true);
    }
   }
   if(primeGameplay&&appleTablet&&rider===hero.root&&world.quality.effective==='high'&&!SUNSET_REFERENCE){
    // The welcome preview can use Automatic. Bind the actual bird instances,
    // bridge shadow casters and first garden rows after selecting High/Ultra.
    // This camera is private. Only the covered one-pixel views use this FOV.
    const fov=view.fov;
    stageGardenPackets(view);
    try{
     view.userData.tabletCrossing=true;view.fov=62;view.updateProjectionMatrix();
     for(const station of tabletBridgeWarmupPlan(data.bridge.a,data.bridge.b,[x,z],data.bridge.width)){
      await prepareView(station.x,terrain.height(station.x,station.z),station.z,station.heading,true,false);
     }
    }finally{delete view.userData.tabletCrossing;view.fov=fov;view.updateProjectionMatrix();}
   }
   // Only the final covered desktop view needs the two Jefferson skins.
   // This private camera is scoped to this one preparation.
   if((desktopMetal||desktopD3D11)&&primeGameplay&&rider===hero.root)view.userData.stageLaunchWalkers=true;
   if(desktopMetal&&primeGameplay&&rider===hero.root)view.userData.prepareMeadowPool=true;
   if(primeGameplay&&appleMetal&&aaDevice.coarsePointer){
    // A species can first enter the near draw pool on the first view refresh.
    // Cross that refresh under the welcome screen, then restore the launch view.
    const distance=NATURE_VIEW_REFRESH_METRES+1;
    const aheadX=x+Math.sin(headingY)*distance,aheadZ=z+Math.cos(headingY)*distance;
    await prepareView(aheadX,terrain.height(aheadX,aheadZ,y),aheadZ,headingY);
   }
   await prepareView(x,y,z,headingY,primeGameplay||warmApproach,primeGameplay&&appleMetal);
  }
  finally{scenePreparing=wasPreparing;resetFrameClock=true;}
 }
 // The permanent vehicle spotlight contributes to the shader light count,
 // including while its intensity is zero and no ride has been selected.
 const headlamp=new VehicleHeadlamp(scene);
 if(appleTablet&&graphics.value==='automatic'&&!startup.choice.water&&isCadillacVariant(startup.choice.vehicle))reserveBerthLights(scene);
 status('Preparing stable sky reflections');await world.sky.prepareReflections(camera,core.current.x,core.current.z);
 status('Preparing your rider');
 const [rider,wheel]=await Promise.all([
  modelTasks[0],modelTasks[1],
  // Software GL can queue every cold program behind one unfinished link.
  // Reuse the bounded submission queue and still verify the entire inventory.
  Promise.resolve().then(()=>appleMetal?primeMetalIsland(renderer,scene,camera,epoch=>{
   if(desktopMetal&&!ipad&&!softwareStartup&&world.quality.effective==='high'&&graphics.value===(world.quality.ultraActive?'ultra':'high'))
    prelinkSpanMirror(scene,renderer,camera,world.quality.ultraActive,epoch,loadingSpan.signal);
  }):sceneWarmup.primeIsland(appleTablet||softwareStartup,appleTablet))
 ]);
 const hero=new ThreeRiderView(rider,wheel,terrain,{...HUMAN_PROFILE,id:'DS_Armored_Rider_01'});scene.add(hero.root);applyRealisticMaterials(hero.vehicle,'actor',world.sky.prepareMaterial);applyRealisticMaterials(hero.root,'actor');if(REFERENCE_STYLE){cinematicRider(hero.rider,renderer,desktopMetal);glowVehicle(hero.vehicle,'wheel');}hero.apply(core.current);
 // The first acceleration uses the fitted riding rig, including its skinned
 // boot soles. Prepare it once while the loading screen owns the frame.
 status('Fitting your rider');await yieldStartupTask();
 if(appleTablet)await prepareLoadingRider(hero,()=>sceneWarmup.yieldForRiderFit());else prepareOnFootRider(hero);
 if(appleTablet)await yieldStartupTask();
 batchWheelDisplay(hero.vehicle,hero.root,wheel.animations);
 const wheelLook=new UnicycleLook(hero);
 const remoteRiders=new OnlineRiders(scene,terrain,rider,wheel,async model=>{await warmObjectTextures(renderer,model);await renderer.compileAsync(model,camera,scene);});
 let savedSoloSky:typeof world.sky.settings|undefined;
 let sharedEnvironment:SkyEnvironment|null=null;
 const roomEnvironment=()=>{
  if(!sharedEnvironment){let seed=2084;for(const c of online?.hostId??'belle-isle')seed=Math.imul(seed^c.charCodeAt(0),16777619);sharedEnvironment=createSkyEnvironment(seed>>>0,world.sky.settings);}
  if(online?.isHost){sharedEnvironment={...sharedEnvironment,settings:world.sky.settings,cloudClock:world.sky.cloudClock%86400};world.sky.synchronizeEnvironment(sharedEnvironment);boat?.setSharedEnvironment(sharedEnvironment);}
  return sharedEnvironment;
 };
 void import('./onlineRooms.ts').then(({BelleOnlineRooms})=>{online=new BelleOnlineRooms({race:(sender,message)=>race?.receive(sender,message),raceOpen:()=>race?.open(),circuit:(sender,message)=>trials?.receiveCircuit(sender,message),environment:roomEnvironment,syncEnvironment:environment=>{savedSoloSky??=world.sky.settings;sharedEnvironment=environment;world.sky.synchronizeEnvironment(environment);boat?.setSharedEnvironment(environment);},localEnvironment:()=>{sharedEnvironment=null;world.sky.synchronizeEnvironment(null);world.sky.setCircuitCloudDensity(0);boat?.setSharedEnvironment(null);},clear:()=>{realLocation?.stopFollow('Avatar follow stopped before multiplayer.');clear();release();core.clearPendingActions();},ride:()=>{if(!active)start.click();},sky:()=>world.sky.settings,syncSky:s=>{savedSoloSky??=world.sky.settings;world.sky.synchronize(s);},localSky:()=>{if(savedSoloSky){world.sky.configure(savedSoloSky);savedSoloSky=undefined;}},skyHost:host=>{document.querySelectorAll<HTMLInputElement|HTMLSelectElement>('.sky-settings input,.sky-settings select').forEach(e=>e.disabled=!host);el('sky-room-note').textContent=online?.online?(host?'You control the shared room sky.':'Time and clouds follow the room host.'):'Time pauses with solo play. Online rooms share the host’s sky.';},follow:p=>{for(const d of [4,7,11,18])for(let a=0;a<Math.PI*2;a+=Math.PI/4){const x=p.x+Math.sin(a)*d,z=p.z+Math.cos(a)*d;if(terrain.land(x,z)&&!terrain.obstructed(x,z,1.5)){jump(x,z,Math.atan2(p.x-x,p.z-z));return;}}}});}).catch(error=>{console.warn('Multiplayer unavailable',error);for(const id of ['friends-open','welcome-friends'])el(id).textContent='Multiplayer unavailable · reload';});
 const crossings=portalStates({routes:districts.routes,terrain,pavementReady:!!scene.getObjectByName('Greater Detroit pavement')});
 const openPlaces=districtDestinations.filter(l=>crossings[l.id==='greater-detroit-elmwood'?1:0].connected);
 const destinations=[...jeffersonEcologyViews,...openPlaces,...jeffersonDestinations(data),...jeffersonStreetDestinations,...data.landmarks,...data.pois.filter(p=>!data.landmarks.some(l=>l.id===p.id))];
 const galleryStop={id:'serengeti-jefferson',name:'Serengeti Galleries',kind:'attraction',
  x:SERENGETI_ARRIVAL.x,z:SERENGETI_ARRIVAL.z,viewDistance:0,description:'6470 East Jefferson'};
 const galleryAccessible=terrain.land(galleryStop.x,galleryStop.z)&&!terrain.obstructed(galleryStop.x,galleryStop.z,1.2);
  const galleryEligible=()=>{
   const p=core.current;
   return nearSerengeti(p.x,p.z)&&!blocked()&&expandedViews()&&!activities?.active&&!cadillac?.riding&&!cadillac?.exiting&&
    !hover?.riding&&!boat?.riding&&!photo?.active&&!online?.online&&!heroWater?.active&&!wintergarden?.active;
  };
  // Read only on demand after the ride. No sampling on the gameplay path.
  if(blockProbe)Object.defineProperty(window,'__belleGalleryApproach',{configurable:true,value:()=>{
   const p=core.current,dx=p.x-SERENGETI_DOOR.x,dz=p.z-SERENGETI_DOOR.z;
   const c=Math.cos(SERENGETI_ARRIVAL.yaw),s=Math.sin(SERENGETI_ARRIVAL.yaw);
   return {x:p.x,z:p.z,depth:-dx*s-dz*c,across:dx*c-dz*s,heading:p.headingY,
    footMode:p.footMode,footBlend:p.footBlend,speed:p.speed,near:nearSerengeti(p.x,p.z),
    eligible:galleryEligible(),active,paused,blocked:blocked(),expanded:expandedViews(),
    scenePreparing,ultraTexturePreparing,focus:document.activeElement===canvas,
    forwardHeld:keys.has('ArrowUp')||keys.has('KeyW')||throttle>0,
    frame:jeffersonDistrict.proof().frame,obstructed:terrain.obstructed(p.x,p.z,.27)};
  }});
  const gallery=installGalleryDoor(galleryEligible,()=>core.current,()=>{
   clear();release();gyroGameplay=false;updateSpatialListener(false);
   const {x,z}=core.current;
   natureAudio.update(x,z,true,false,world.sky.hour);
   radio.update(false,true,false,false,false);
  },()=>{
   clear();release();snap=true;resetFrameClock=true;canvas.focus({preventScroll:true});
  },amount=>setSerengetiDoors(galleryBlock,amount));
  const wintergardenBase=terrain.height(WINTERGARDEN_DOOR.x,WINTERGARDEN_DOOR.z);
  terrain.boxes.push(...wintergardenExteriorCollision(wintergardenBase));
  const wintergardenExterior=createWintergardenExterior(wintergardenBase);
  wintergardenExterior.visible=false;
  scene.add(wintergardenExterior);
  let wintergardenPending=false,wintergardenFailed=false;
  const wintergardenEntry=document.createElement('button');
  wintergardenEntry.type='button';wintergardenEntry.className='wintergarden-entry';wintergardenEntry.hidden=true;
  document.body.append(wintergardenEntry);
  function atWintergarden(){
   const pose=core.current;
   return nearWintergardenDoor(pose.x,pose.z)&&!blocked()&&!trials?.active&&!cadillac?.riding&&!hover?.riding&&!boat?.riding&&
    !slide?.active&&!photo?.active&&!online?.online;
  }
  function wintergardenCanEnter(){
   return atWintergarden()&&core.current.footBlend>.95&&Math.abs(core.current.speed)<.8;
  }
  function updateWintergardenEntry(){
   const hidden=!atWintergarden();
   if(wintergardenEntry.hidden!==hidden)wintergardenEntry.hidden=hidden;
   if(hidden)return;
   const walking=core.current.footBlend>.95;
   wintergardenEntry.disabled=wintergardenPending||!walking||Math.abs(core.current.speed)>=.8;
   const label=wintergardenPending?'Opening Wintergarden…':!walking?'Dismount to enter Wintergarden':wintergardenFailed?'Retry Wintergarden entry':'Enter Wintergarden · E';
   if(wintergardenEntry.textContent!==label)wintergardenEntry.textContent=label;
  }
  async function enterWintergarden(){
   if(wintergardenPending||!wintergardenCanEnter())return;
   wintergardenPending=true;wintergardenFailed=false;updateWintergardenEntry();
   try{
    const {createWintergarden}=await import('./wintergarden.ts');
    if(!wintergardenCanEnter())return;
    wintergarden??=createWintergarden(new URL('./belle/skins/',location.href).href,()=>{
     clear();snap=true;resetFrameClock=true;canvas.focus({preventScroll:true});
    });
    clear();
    const {x,z}=core.current;
    updateSpatialListener(false);natureAudio.update(x,z,true,false,world.sky.hour);
    wintergardenEntry.hidden=true;
    wintergarden.enter();
   }catch(error){
    wintergardenFailed=true;
    console.warn('Wintergarden could not open',error);
   }finally{
    wintergardenPending=false;updateWintergardenEntry();
   }
  }
  wintergardenEntry.onclick=()=>{void enterWintergarden();};
  window.addEventListener('keydown',event=>{
   if(event.code!=='KeyE'||event.repeat||!wintergardenCanEnter()||
    (event.target as HTMLElement)?.closest('button,a,input,textarea,select,summary,[contenteditable]'))return;
   event.preventDefault();event.stopImmediatePropagation();void enterWintergarden();
  },true);
 const pictureView=bridgePictureView(data);
 destinations.push({id:BRIDGE_PICTURE_VIEW_ID,name:BRIDGE_PICTURE_VIEW_NAME,x:pictureView.x,z:pictureView.z,kind:'attraction',viewDistance:0,description:'Real island-side MacArthur Bridge view for comparing the four cinematic styles, using the original playable roadway.'});let destination:ParkMap['landmarks'][number]|undefined;const routepoints=guidePoints(data.roads,terrain);let snap=true;const vrPlaces:{label:string;go:()=>void}[]=[];
 function jump(x:number,z:number,headingY:number,keepCadillac=false){realLocation?.stopFollow('Avatar follow stopped for game travel.');heroWater?.reset();golf?.stop();trials?.interrupt();activities?.relocated();fishing?.stop();slide?.cancel();photo?.close();if(!keepCadillac)cadillac?.leave();hover?.leaveForTravel();boat?.leave();clear();core.reset({position:{x,y:terrain.height(x,z),z},headingY});if(WILDLIFE_PREVIEW)companion.relocate(core.current);cameraYaw=0;cameraPitch=.1;snap=true;vr?.relocated();}
 hover=new HoverRide(scene,terrain,{compactDashboard:ipad,nightAmount:()=>world.sky.nightAmount.value,prepareScene:async(model,signal)=>{
  // The two bike projectors and the underglow change the light counts for
  // every lit surface. Prime the actual view, including the surrounding scene.
  if(appleMetal&&!active&&hover?.vehicle==='hoverbike'&&!signal?.aborted){
   await world.prepareScene(async()=>{
    if(active||signal?.aborted)return;
    const {x,y,z,headingY:heading}=core.current;
    const view=new T.PerspectiveCamera(60,camera.aspect,.08,22000);
    // Match prepareView's launch pose before the visible vehicle is mounted.
    const sin=Math.sin(heading),cos=Math.cos(heading);
    if(startup.choice.camera==='fpp'){
     view.position.set(x,y+1.8,z);
     view.lookAt(x+15*sin,y+.3,z+15*cos);
    }else{
     view.position.set(x-4.8*sin,y+3.1,z-4.8*cos);
     view.lookAt(x,y+1.4,z);
    }
    primeMetalPipelines(renderer,scene,view,model);
   });
  }
  await sceneWarmup.prepare(model,signal);
  if(!active&&!signal?.aborted)await prepareRideShadows(model,core.current.x,core.current.z,{aerialCrossing:hover?.vehicle==='jetson',forceFlightRoot:verticalFlightPreview(window.location.search)&&(hover?.vehicle==='jetson'||hover?.vehicle==='hoverbike')});},obstacle:(origin,direction,distance,radius)=>{const traffic=world.trafficRay(origin,direction,distance,radius),peer=trials?.peerObstacle(origin,direction,distance,radius)??null;return traffic===null?peer:peer===null?traffic:Math.min(traffic,peer);},vehicleLocked:()=>!!trials?.active,verticalAllowed:()=>!online?.sessionActive&&!coop?.active&&!race?.active&&!trials?.active&&!vr?.active&&!locationFollowing,restartTrial:()=>trials?.restart(),pose:()=>core.current,blocked:()=>!!cadillac?.riding||inputCaptureBlocked()||!!photo?.active||!!slide?.active||!!boat?.riding,touch:()=>touch.checked,entered:()=>{realLocation?.stopFollow('Avatar follow stopped for a vehicle.');clear();release();cameraYaw=0;cameraPitch=.1;snap=true;zone.hidden=true;canvas.focus();},exited:p=>{clear();core.reset({position:{x:p.x,y:p.y,z:p.z},headingY:p.heading});core.advance(1/60,{dismount:true});cameraYaw=0;snap=true;zone.hidden=!touch.checked;canvas.focus();}},headlamp);
  startup.bindVehicles(wheel.scene,async()=>{const vehicle=await hover!.preparePreview(scene);if(!vehicle)throw new Error('Hoverbike preview unavailable');return vehicle;},createRidePreview);
 const home=document.createElement('button');home.type='button';home.id='main-menu-return';home.textContent='Main menu';document.querySelector('#ride-menu nav')!.append(home);
 home.onclick=()=>{realLocation?.stop();photo?.close();trials?.interrupt();activities?.interrupt('Returned to the main menu. Saved records are kept.');coop?.stop();race?.stop();fishing?.stop();golf?.stop();slide?.cancel();cadillac?.leave();hover?.leaveForTravel();boat?.leave();void online?.leave();clear();document.querySelectorAll<HTMLDialogElement>('dialog[open]').forEach(d=>d.close());active=false;paused=false;world.sky.preview(!SUNSET_REFERENCE);el('ridehud').hidden=true;el('navigation').hidden=true;zone.hidden=true;startup.show();};
 slide=new GiantSlideRide(core,hero,scene,()=>{realLocation?.stopFollow('Avatar follow stopped for the slide.');clear();release();first=false;cameraYaw=0;cameraPitch=.1;snap=true;canvas.focus();});
 const swimmer=WILDLIFE_PREVIEW?undefined:new Swimmer(scene,terrain);
 if(swimmer){clearSwimmingInput=()=>swimmer.clearVertical();swimmingWet=()=>swimmer.wet;}
 const canSwim=()=>!WILDLIFE_PREVIEW&&active&&!locationFollowing&&!online?.sessionActive&&!online?.online&&!vr?.active
  &&!wintergarden?.active&&!trials?.active&&!activities?.active&&!coop?.active&&!race?.active
  &&!cadillac?.riding&&!hover?.riding&&!boat?.riding&&!slide?.active;
 let seabreacherReview:import('./seabreacherZReview.mjs').SeabreacherReview|undefined;
 const subHost=(view=first)=>({scene,world,terrain,first:view,
  mainMenu(){exitSub();home.click();},
  boat:DETROIT_RIVER_REALISM_ENABLED?boat:undefined,
  riverOptics:DETROIT_RIVER_REALISM_ENABLED?heroOptics:undefined,
  time(dt:number){
   clock+=dt;
   // This ride owns its render loop and returns before the island clock tick.
   if(DETROIT_RIVER_REALISM_ENABLED&&dt>0){
    updateDetroitRiverPresentation(scene,clock,reduced,true);
    weather?.update(dt,{running:true,reducedMotion:reduced,quality:world.quality.effective,xr:renderer.xr.isPresenting,night:world.sky.nightAmount.value});
   }
   return clock;
  }});
 async function prepareSub(){
  await ensureRiverOptics();
  await world.riverExploration?.prepareTextures();
  fleetHost??=await import('./zHost.mjs');
  await fleetHost.ready();
 }
 function exitSub(){
  seabreacherReview=undefined;clear();gyro?.refreshSettings();release();resetFrameClock=true;snap=true;
  canvas.focus({preventScroll:true});
 }
 if(swimmer)swimmer.board.onclick=async()=>{
  const allowed=()=>canSwim()&&!blocked()&&!seabreacherReview?.active&&!photo?.active&&!swimmer.tray.hidden&&!swimmer.board.hidden;
  if(!allowed()||waterBusy)return;
  waterBusy=true;swimmer.board.disabled=true;swimmer.board.textContent='Calling…';
  try{
   await prepareSub();
   const {launchPoint,riverPilot}=await import('./riverPilot.mjs');
   if(!allowed())return;
   const {x,z,headingY:heading}=core.current;
   const home={x,z,heading,swimmer:true},point=launchPoint(terrain,home,'red');
   if(!point||Math.hypot(x-point.x,z-point.z)>.01){swimmer.report('Move to open water');return}
   clear();release();resetFrameClock=true;
   seabreacherReview=riverPilot(subHost(),point,home,exitSub);
  }catch(error){console.warn('Unable to board',error);swimmer.report('Try boarding again')}
  finally{waterBusy=false;swimmer.board.disabled=false;swimmer.board.textContent='Board Sea Creature'}
 };
 if(appleTablet)await yieldStartupTask();
 const companion=new ParkCompanion(scene,terrain,WILDLIFE_PREVIEW);
 pauseCompanionClock=()=>companion.pauseClock();
 let companionLocationFollowing=false;
 let openSeabreacher=()=>{};
 const mirrors=new VehicleMirrors();
 const heroOptics=WILDLIFE_PREVIEW||DETROIT_RIVER_REALISM_ENABLED?createHeroWaterOptics(scene,{inlandOptics:WILDLIFE_PREVIEW}):undefined;
 if(DETROIT_RIVER_REALISM_ENABLED)updateDetroitRiverPresentation(scene,clock,reduced,true);
 if(WILDLIFE_PREVIEW)heroWater=createHeroSwimming(scene,terrain,core,hero,{
  allowed:()=>active&&!blocked()&&!photo?.active&&!hover?.riding&&!cadillac?.riding&&!boat?.riding&&!slide?.active&&!vr?.active&&!locationFollowing,
  visible:()=>active&&!paused&&!hasOpenDialog()&&!photo?.active&&!hover?.riding&&!cadillac?.riding&&!boat?.riding&&!slide?.active&&!vr?.active&&!locationFollowing,
  reduced:()=>reduced,focus:()=>canvas.focus({preventScroll:true}),openSeabreacher:()=>openSeabreacher(),
 });
 window.addEventListener('pagehide',event=>{if(!event.persisted){mirrors.dispose();disposeMirrors(renderer);heroWater?.dispose();heroOptics?.dispose();companion.dispose();}});
 world.setWildlifeCompanion(()=>companion.presence);
 companion.setTargets(()=>world.wildlifeTargets());
 if(WILDLIFE_PREVIEW&&new URLSearchParams(location.search).get('wildlife-evidence')==='1'){
  Object.defineProperty(window,'__belleWildlifeEvidence',{value:()=>{
   if(locationFollowing||wildlifeLocationPrivate)return {unavailable:'Real location follow is private. Reload before recording wildlife evidence.'};
   return {version:1,enabled:true,reducedMotion:reduced,quality:graphics.value,cap,player:{x:core.current.x,y:core.current.y,z:core.current.z,heading:core.current.headingY,speed:core.current.speed},heroWater:heroWater?.snapshot(),heroOptics:heroOptics?.snapshot(),seabreacher:seabreacherReview?.evidenceSnapshot?.()??null,dog:companion.snapshot(),...world.wildlifeEvidence(),render:{calls:renderer.info.render.calls,triangles:renderer.info.render.triangles,width:canvas.width,height:canvas.height}};
  },configurable:false});
 }
let photoSaved={first:false,yaw:0,pitch:.1};let photoWasActive=false;
 let boatReturn={x:data.spawn.x,z:data.spawn.z,headingY:data.spawn.heading};
 let waterBusy=false;
 let fleetHost:typeof import('./zHost.mjs')|undefined;
 // Surface rides leave both subs at the dock. A piloted sub leaves just
 // one. Cache those lighting layouts separately under the same deadlines.
 const riverLaunchWarmup=DETROIT_RIVER_REALISM_ENABLED?new SceneWarmup(renderer,scene,camera,()=>{}):undefined;
 const clubLaunchWarmup=riverLaunchWarmup?new SceneWarmup(renderer,scene,camera,()=>{}):undefined;
 async function prepareWater(kind:string,team?:string){
  if(kind==='race')await boat?.prepareRace(team);
  const sub=kind==='red'||kind==='silver';
  const warmup=sub?riverLaunchWarmup:clubLaunchWarmup;
  if(!sub&&(!warmup||!['race','speed','jetski'].includes(kind)))return;
  await prepareSub();
  if(!warmup)return;
  status('Preparing river lighting');
  const wasPreparing=scenePreparing;
  scenePreparing=true;
  try{
   await fleetHost!.prepareRiverLaunch(scene,sub?kind:'club',camera,()=>world.prepareScene(()=>warmup.prepare()));
  }finally{scenePreparing=wasPreparing;resetFrameClock=true;}
 }
 function rideWater(kind:string,fp:boolean){
  if(!active||!boat||!['jetski','speed','race','red','silver'].includes(kind))return;
  el<HTMLDialogElement>('ride-menu').close();clear();release();paused=false;
  realLocation?.stopFollow('Avatar follow stopped for river navigation.');
  cadillac?.leave();hover?.leaveForTravel();
  if(boat.riding)jump(boatReturn.x,boatReturn.z,boatReturn.headingY);
  boat.leave();resetFrameClock=true;chooseView(fp);snap=true;
  if(kind==='jetski'||kind==='speed'){boat.board(kind==='speed'?'offshore':kind);return}
  if(kind==='race'){boat.boardRace();return}
  seabreacherReview=fleetHost!.boardExplorerSub(data,subHost(fp),kind,()=>{
   seabreacherReview=undefined;clear();release();resetFrameClock=true;snap=true;
   canvas.focus({preventScroll:true});el('tools-toggle').click();
  });
 }
 let seabreacherLoading=false;
 const SEABREACHER_PREVIEW=!DETROIT_RIVER_REALISM_ENABLED&&(WILDLIFE_PREVIEW||new URLSearchParams(location.search).get('seabreacher-review')==='1');
 const loadSeabreacherReview=()=>import('./seabreacherZPreviewReview.mjs');
 {
  const entry=document.createElement('button');entry.type='button';entry.id=SEABREACHER_PREVIEW?'seabreacher-review-enter':'seabreacher-live-enter';entry.textContent=SEABREACHER_PREVIEW?'Sea Creature · QA reference':'Sea Creature · Dive & explore';
  const allowed=()=>active&&!blocked()&&!locationFollowing&&!online?.sessionActive&&!online?.online&&!wintergarden?.active&&!trials?.active&&!activities?.active&&!cadillac?.riding&&!cadillac?.exiting&&!hover?.riding&&!boat?.riding&&!slide?.active&&!photo?.active;
  entry.onclick=async()=>{
   if(seabreacherLoading||seabreacherReview?.active)return;
   // Close only the ride menu that contains this entry before checking modal blocking.
   el<HTMLDialogElement>('ride-menu').close();
   if(!allowed()){entry.textContent='Z · Exit other vehicles and activities first';return;}
   seabreacherLoading=true;entry.disabled=true;clear();release();resetFrameClock=true;
   try{
    if(!SEABREACHER_PREVIEW){await prepareWater('red');if(allowed())rideWater('red',first);entry.textContent='Sea Creature · Dive & explore';return;}
    const {openSeabreacherReview}=await loadSeabreacherReview();
    if(!allowed())return;
    clear();release();realLocation?.stopFollow('Avatar follow stopped for the Z dive lab.');resetFrameClock=true;
    seabreacherReview=openSeabreacherReview({closed:()=>{seabreacherReview=undefined;clear();release();resetFrameClock=true;snap=true;canvas.focus({preventScroll:true});}});
    entry.textContent='Sea Creature · QA reference';
   }catch(error){console.error('Sea Creature unavailable',error);entry.textContent='Sea Creature unavailable · Retry';}
   finally{seabreacherLoading=false;entry.disabled=false;clear();resetFrameClock=true;}
  };
  if(!SEABREACHER_PREVIEW&&document.getElementById('ride-silver'))el('ride-silver').after(entry);else document.querySelector('header nav')!.append(entry);
  openSeabreacher=()=>entry.click();
  for(const [i,name] of ['Detroit Yacht Club','Detroit Boat Club'].entries()){
   const dock=document.createElement('button');dock.id='z-port-'+i;dock.type='button';dock.textContent=name+' · Board sub or Z';
   dock.onclick=async()=>{
    if(seabreacherLoading||seabreacherReview?.active)return;
    el<HTMLDialogElement>('ride-menu').close();
    if(!allowed()){dock.textContent=name+' · Exit other activities first';return}
    seabreacherLoading=true;clear();release();resetFrameClock=true;
    try{
     const open=await (await import('./zHost.mjs')).review(data,subHost(false));
     if(!allowed())return;
     clear();release();resetFrameClock=true;
     seabreacherReview=open(i===1,()=>{seabreacherReview=undefined;clear();release();resetFrameClock=true;snap=true;canvas.focus({preventScroll:true})});
     dock.textContent=name+' · Board sub or Z';
    }catch(e){console.error(e);dock.textContent=name+' · Retry'}
    finally{seabreacherLoading=false;clear();resetFrameClock=true;}
   };
   document.querySelector('header nav')!.append(dock);
  }
  if(SEABREACHER_PREVIEW){
  const geographic=document.createElement('button');geographic.type='button';geographic.id='seabreacher-geographic-enter';geographic.textContent='Sea Creature · Detroit River survey';
  geographic.onclick=async()=>{
   if(seabreacherLoading||seabreacherReview?.active)return;
   el<HTMLDialogElement>('ride-menu').close();
   if(!allowed()){geographic.textContent='Z survey · Exit other vehicles and activities first';return;}
   seabreacherLoading=true;geographic.disabled=true;clear();release();resetFrameClock=true;
   try{
    const {openSeabreacherGeographicReview}=await import('./seabreacherZGeoReview.mjs');
    if(!allowed())return;
    clear();release();realLocation?.stopFollow('Avatar follow stopped for the Z geographic survey.');resetFrameClock=true;
    // Intentionally no geographic pilot approval: review real data before authorizing cells.
    seabreacherReview=openSeabreacherGeographicReview({closed:()=>{seabreacherReview=undefined;clear();release();resetFrameClock=true;snap=true;canvas.focus({preventScroll:true});}});
    geographic.textContent='Sea Creature · Detroit River survey';
   }catch(error){console.error('Sea Creature geographic review unavailable',error);geographic.textContent='Z survey unavailable · Retry';}
   finally{seabreacherLoading=false;geographic.disabled=false;clear();resetFrameClock=true;}
  };
  document.querySelector('header nav')!.append(geographic);
  }
 }
 if(appleTablet)await yieldStartupTask();
 const [offshore,jetski]=await Promise.all(modelTasks.slice(2));
 boat=new BoatRide(scene,terrain,hero.rider,{mainMenu:()=>home.click(),pilotClips:rider.animations,companion:()=>companion.canBoardBoat,view:view=>{
  if(view!=='center'&&(expandedViews()||view==='fpp'||view==='chase'))selectCameraView(view);
  cameraYaw=0;cameraPitch=.1;snap=true;gyro?.reset();
  canvas.focus({preventScroll:true});
 },prepareMaterial:world.sky.prepareMaterial,allowed:()=>!cadillac?.riding&&!blocked()&&!photo?.active,night:()=>world.sky.nightAmount.value,enter:()=>{realLocation?.stopFollow('Avatar follow stopped for a boat.');boatReturn={x:core.current.x,z:core.current.z,headingY:core.current.headingY};cadillac?.leave();hover?.leaveForTravel();clear();release();cameraYaw=0;cameraPitch=.1;snap=true;},exit:()=>{jump(boatReturn.x,boatReturn.z,boatReturn.headingY);canvas.focus();}},{offshore:offshore.scene,jetski:jetski?.scene},world.trafficRay);
 const radio=new RideRadio(canvas);hover.setRadio(radio,canvas);
 const dashboardRadio=new DashboardRadio(canvas,camera,radio);
 const trunkSource=new T.Vector3(),trunkListener=new T.Vector3(),trunkForward=new T.Vector3(),trunkUp=new T.Vector3(),trunkRotation=new T.Quaternion();
 const trunkAudioFrame:TrunkSpeakerFrame={source:trunkSource,listener:trunkListener,forward:trunkForward,up:trunkUp,open:0};
 function syncCadillacSound(dt:number){
  radio.receiver(cadillac?.riding?(cadillac.road?(cadillac.variant.startsWith('chrysler')?'chrysler':'car'):cadillac.variant):
   hover?.riding?hover.vehicle:boat?.riding?(boat.sim.kind==='hydroplane'?'hydroplane':'boat'):'island');
  cadillac?.road?.audio(cadillac.riding&&!cadillac.exiting&&active&&!blocked()&&renderFocused);
  let frame:TrunkSpeakerFrame|null=null;
  const inside=first&&!cadillac?.trunkView&&!cadillac?.springCamera;
  trunkAudioFrame.lidOpen=undefined;
  if(cadillac?.riding&&cadillac.trunkSpeakerAnchor){
   cadillac.trunkSpeakerAnchor.getWorldPosition(trunkSource);camera.getWorldPosition(trunkListener);camera.getWorldDirection(trunkForward);
   camera.getWorldQuaternion(trunkRotation);trunkUp.set(0,1,0).applyQuaternion(trunkRotation);
   trunkAudioFrame.open=cadillac.access?.trunkProgress??cadillac.road?.panels?.trunkProgress??0;frame=trunkAudioFrame;
   trunkAudioFrame.lidOpen=trunkAudioFrame.open;
  }
  belleAudio.setTrunkSpeaker(frame);
  dashboardRadio.update(performance.now());
  if((radio.playing||radio.broadcast?.state==='Paused')&&(cadillac?.riding||hover?.riding||boat?.riding)&&(!frame||inside)){
   if(cadillac?.riding){
    trunkSource.set(0,.9,.56);cadillac.model.localToWorld(trunkSource);
   }else{
    const vehicle=boat?.riding?boat.sim.pose:hover!.sim.pose;
    trunkSource.set(vehicle.x,vehicle.y+1,vehicle.z);
   }
   camera.getWorldPosition(trunkListener);camera.getWorldDirection(trunkForward);
   camera.getWorldQuaternion(trunkRotation);trunkUp.set(0,1,0).applyQuaternion(trunkRotation);
   trunkAudioFrame.open=first?1:.32;frame=trunkAudioFrame;
  }
  radio.setTrunkSpeaker(frame);
  const bassOn=!!(cadillac?.riding&&!cadillac.road&&!cadillac.exiting&&active&&renderFocused&&!blocked()&&!photo?.active);
  const bass=belleAudio.trunkBass(radio,bassOn,inside);
  cadillac?.setTrunkBass(reduced?0:bass,dt);
 }
 if(appleTablet)await yieldStartupTask();
 photo=new Photography(scene,canvas,hero.rider,()=>{if(photo?.active){realLocation?.stopFollow('Avatar follow stopped for photography.');trials?.interrupt();}clear();release();if(photo?.active&&!photoWasActive){photoSaved={first,yaw:cameraYaw,pitch:cameraPitch};first=true;}else if(!photo?.active&&photoWasActive){first=photoSaved.first;cameraYaw=photoSaved.yaw;cameraPitch=photoSaved.pitch;}photoWasActive=!!photo?.active;snap=true;},()=>mixGameAudio([natureAudio.capture(),hover?.captureAudio(),trials?.captureAudio(),radio.capture()]));
 let fishingSaved={first,yaw:cameraYaw,pitch:cameraPitch};
 fishing=new Fishing(scene,data,{allowed:()=>!locationFollowing&&active&&!paused&&!vr?.active&&!online?.inputBlocked&&!hasOpenDialog(),travel:spot=>{activities?.interrupt('Activity ended when fishing started. Your saved records are kept.');fishingSaved={first,yaw:cameraYaw,pitch:cameraPitch};jump(...spot.stand,Math.atan2(spot.cast[0]-spot.stand[0],spot.cast[1]-spot.stand[1]));core.advance(1/60,{dismount:true});first=true;cameraPitch=.10;snap=true;},leave:()=>{first=fishingSaved.first;cameraYaw=fishingSaved.yaw;cameraPitch=fishingSaved.pitch;snap=true;clear();}});
 let golfSaved={first,yaw:cameraYaw,pitch:cameraPitch};
 golf=new Golf(scene,{playable:(x,z)=>terrain.land(x,z)&&!terrain.obstructed(x,z,.1),allowed:()=>!locationFollowing&&active&&!paused&&!vr?.active&&!race?.active&&!fishing?.active&&!online?.inputBlocked&&!hasOpenDialog(),travel:hole=>{destination=data.landmarks.find(l=>l.id===golfCenter.id);if(!golf?.active){golfSaved={first,yaw:cameraYaw,pitch:cameraPitch};slide?.cancel();photo?.close();cadillac?.leave();hover?.leaveForTravel();boat?.leave();clear();release();}core.reset({position:{x:hole.tee[0],y:terrain.height(...hole.tee),z:hole.tee[1]},headingY:Math.atan2(hole.cup[0]-hole.tee[0],hole.cup[1]-hole.tee[1])});core.advance(1/60,{dismount:true});snap=true;},leave:()=>{first=golfSaved.first;cameraYaw=golfSaved.yaw;cameraPitch=golfSaved.pitch;snap=true;clear();}});
 // Guide callbacks are installed before the island and river are warm.
 // Even a failed or cancelled boot must leave these states readable.
 let prepared=false,starting=false;
 race=new IslandRace(scene,terrain,data,core,hero,rider,wheel,{online:()=>online,clear,blocked:()=>locationFollowing||paused||document.hidden||!!online?.inputBlocked||hasOpenDialog(),activate:()=>{realLocation?.stopFollow('Avatar follow stopped for a race.');trials?.interrupt();activities?.interrupt('Activity ended when the race started. Your saved records are kept.');fishing?.stop();slide?.cancel();photo?.close();cadillac?.leave();hover?.leaveForTravel();boat?.leave();clear();document.querySelectorAll<HTMLDialogElement>('dialog[open]').forEach(d=>d.close());startup.leave(()=>{});active=true;paused=false;world.sky.preview(false);el('ridehud').hidden=false;el('navigation').hidden=false;zone.hidden=!touch.checked;first=false;cameraYaw=0;cameraPitch=.1;snap=true;},leave:()=>{clear();snap=true;cameraYaw=0;cameraPitch=.1;canvas.focus();}});
 photo.rig.userData.photoQuestIgnore=true;photo.carried.userData.photoQuestIgnore=true;hero.root.userData.photoQuestIgnore=true;
 if(appleTablet)await yieldStartupTask();
 activities=new IslandActivities(scene,data,terrain,camera,canvas,photo.capture,{
  clear,ready:()=>active||!start.disabled,
  available:()=>!locationFollowing&&!trials?.active&&!vr?.active&&!race?.active&&!fishing?.active&&!slide?.active,
  running:()=>!locationFollowing&&active&&!paused&&!document.hidden&&!trials?.active&&!vr?.active&&!race?.active&&!fishing?.active&&!slide?.active&&!online?.inputBlocked&&!hasOpenDialog(),
  start:()=>{realLocation?.stopFollow('Avatar follow stopped for an activity.');if(!active)start.click();if(paused){paused=false;el('pause').textContent='Pause';}clear();canvas.focus();},
  openCamera:()=>photo?.capture.setActive(true),closeCamera:()=>photo?.close(),
  navigate:point=>{destination=point;}
 });
 function syncTrialControls(){
  const inTrial=!!trials?.active,recovery=el<HTMLButtonElement>('recover');
  recovery.querySelector('span')!.textContent=inTrial?'Restart':'Recover';
  recovery.setAttribute('aria-label',inTrial?'Restart time trial (R)':'Recover rider (R)');
  el('hint').textContent=locationFollowing?'Following your real location · Drag to look · Stop to resume play':inTrial?'WASD / arrows · R restart · V view · Follow numbered checkpoints':'WASD / arrows · F ride or walk · V view · R recover';
  el<HTMLButtonElement>('mount').disabled=locationFollowing||!!heroWater?.active||inTrial||!!slide?.active;
  el<HTMLButtonElement>('hover-enter').disabled=locationFollowing||inTrial||!!slide?.active;
 }
 if(appleTablet)await yieldStartupTask();
 trials=new IslandTrials(scene,data,terrain,canvas,{
  renderer,
  ready:()=>active||!start.disabled,
  available:()=>!locationFollowing&&!coop?.active&&!vr?.active&&!race?.active&&!fishing?.active&&!slide?.active,
  running:()=>!locationFollowing&&active&&!paused&&!document.hidden&&renderFocused&&!vr?.active&&!race?.active&&!fishing?.active&&!slide?.active&&!online?.inputBlocked&&!hasOpenDialog(),
  reducedMotion:()=>reduced,
  online:()=>online,
  flight:()=>hover!.circuitFlight,
  environment:()=>online?.online?(sharedEnvironment??roomEnvironment()):null,
  assistance:(boost,wind,teammate,density=0)=>{hover?.setCircuitAssistance(boost,wind,teammate);world.sky.setCircuitCloudDensity(density);},
  clear,
  prepare:async(course,signal,room)=>{
   if(signal.aborted||vr?.active||starting||locationFollowing)return false;
   activities?.interrupt('Activity ended when the time trial started. Your records are saved.');
   race?.stop();fishing?.stop();slide?.cancel();photo?.close();cadillac?.leave();hover?.leaveForTravel();boat?.leave();clear();
   document.querySelectorAll<HTMLDialogElement>('dialog[open]').forEach(d=>d.close());
   if(!room)await online?.leave();if(signal.aborted)return false;
   if(course.vehicle==='hoverbike'){await hover!.selectVehicle({vehicle:'hoverbike',camera:'tpp'},scene,signal);await hover!.prepare(scene,true,signal);if(signal.aborted)return false;}
   startup.leave(()=>{});active=true;paused=false;el('pause').textContent='Pause';world.sky.preview(false);
   destination=undefined;chooseView(false);cameraYaw=0;cameraPitch=.1;snap=true;
   const grid=room?.spawn??course.start;
   // Timed courses and their records use the classic wheel for every rider.
   setWheelProfile(core);
   core.reset({position:{x:grid.x,y:terrain.height(grid.x,grid.z),z:grid.z},headingY:grid.heading});
   el('speed').innerHTML='0 <small>KM/H</small>';hud?.mode(false);
   el('ridehud').hidden=false;el('navigation').hidden=false;zone.hidden=!touch.checked;
   const placed=course.vehicle==='onewheel'||hover!.beginTrial(grid);
   syncTrialControls();canvas.focus();return placed;
  },
  leave:()=>{clear();hover?.endTrial();setWheelProfile(core,startup.choice.wheelModel);syncTrialControls();snap=true;canvas.focus();}
 });
 if(appleTablet)await yieldStartupTask();
 coop=new CoopSession(scene,terrain,wheel,{
  available:()=>!locationFollowing&&!vr?.active&&!scenePreparing&&(active||!start.disabled),
  anchor:()=>({x:core.current.x,y:core.current.y,z:core.current.z,heading:core.current.headingY}),
  blocked:()=>paused||document.hidden||!renderFocused||!!online?.inputBlocked||!!document.querySelector('dialog[open]:not(#coop-setup)'),
  prepare:async(root,signal)=>{const shadows=renderer.shadowMap.enabled;if(root.children.length>=3)renderer.shadowMap.enabled=false;try{await world.prepareSplitDetail();const batchRoot=world.splitBatchRoot();if(batchRoot)await sceneWarmup.prepare(batchRoot,signal);await sceneWarmup.prepare(root,signal);}finally{renderer.shadowMap.enabled=shadows;}},
  activate:async()=>{
   realLocation?.stopFollow('Avatar follow stopped for local co-op.');await online?.leave();trials?.interrupt();race?.stop();activities?.interrupt('Solo activity paused for local co-op. Saved records are unchanged.');fishing?.stop();slide?.cancel();photo?.close();cadillac?.leave();hover?.leaveForTravel();boat?.leave();clear();
   document.querySelectorAll<HTMLDialogElement>('dialog[open]:not(#coop-setup)').forEach(d=>d.close());
   startup.leave(()=>{});active=true;paused=false;el('pause').textContent='Pause';world.sky.preview(false);world.sky.protectStartup();startupMetrics.begin('coop');hero.root.visible=false;first=false;snap=true;
  },
  leave:()=>{hero.root.visible=true;el('ridehud').hidden=false;el('navigation').hidden=false;zone.hidden=!touch.checked;paused=false;el('pause').textContent='Pause';clear();snap=true;cameraYaw=0;cameraPitch=.1;world.sky.protectStartup();startupMetrics.begin('solo');canvas.focus();}
 });

 hud?.collectTools();
 // Mapped Guide views only: camera locations are derived from existing dry
 // bank/paths, never synthetic bridge geometry or rewritten collision data.
 const scenicRoute=(x:number,z:number)=>{
  const candidates=routepoints.map(p=>({p,d:Math.hypot(p[0]-x,p[1]-z)}))
   .filter(v=>v.d>=13&&v.d<=48&&!terrain.obstructed(v.p[0],v.p[1],1.2))
   .sort((a,b)=>Math.abs(a.d-23)-Math.abs(b.d-23));
  return candidates[0]?.p;
 };
 const scenicCard=(name:string,description:string,x:number,z:number,buttonName:string,view?:{x:number;z:number;pitch?:number})=>{
  const p=view?[view.x,view.z] as [number,number]:scenicRoute(x,z);if(!p)return;
  const card=document.createElement('article');card.className='landmark';card.dataset.kind='trail';card.dataset.search=name.toLowerCase();
  const title=document.createElement('h3');title.textContent=name;
  const note=document.createElement('p');note.textContent=description;
  const visit=document.createElement('button');visit.type='button';visit.textContent=buttonName;
  visit.onclick=()=>{
   if(!terrain.land(p[0],p[1])||terrain.obstructed(p[0],p[1],1.2))return;
   if(!active&&!prepared)return;
   if(starting||!active){
    pendingJeffersonTravel=()=>visit.click();
    el<HTMLDialogElement>('guide').close();
    if(!starting)start.click();
    return;
   }
   destination=undefined;
   jump(p[0],p[1],Math.atan2(x-p[0],z-p[1]));
   core.advance(1/60,{dismount:true,instantDismount:true});
   chooseView(true);cameraPitch=view?.pitch??.035;el<HTMLDialogElement>('guide').close();canvas.focus();
  };
  card.append(title,note,visit);el('landmarks').append(card);
  return visit;
 };
 const bank=beachStart(terrain);
 const swimVisit=bank&&scenicCard('Belle Isle · Swimming beach',
  'Walk forward into the river. In deeper water press Space or tap Dive to dive and surface. Call the Sea Creature from open water.',
  bank.x+10*bank.dx,bank.z+10*bank.dz,'Visit swimming beach',{...bank,pitch:.13});
 // Preview owns a different preserve; its existing Guide button below also
 // handles ?visit=meadow, so travel never targets the inactive production herd.
 let meadowVisit=WILDLIFE_PREVIEW?undefined:scenicCard('Nature Center · Deer meadow','Watch six white-tailed deer, including an ivory buck and fawn, from the meadow gate.',3078,13.5,'Visit deer meadow',{x:3078,z:9.45,pitch:.175});
 const forestVisits=new Map<string,()=>void>();
 if(!WILDLIFE_PREVIEW)for(const site of forestClearings){
  const visit=scenicCard(site.name+' · Woodland deer',site.description,site.x,site.z,'Visit '+site.name,{x:site.x,z:site.z-7,pitch:.115});
  if(visit)forestVisits.set(site.id,()=>visit.click());
 }
 {
  const {x,z,yaw}=terrain.land(SERENGETI_VISIT.x,SERENGETI_VISIT.z)&&!terrain.obstructed(SERENGETI_VISIT.x,SERENGETI_VISIT.z,1.2)
   ?SERENGETI_VISIT:SERENGETI_ARRIVAL;
  if(galleryAccessible){
   const card=document.createElement('article');card.className='landmark';card.dataset.kind='attraction';
   card.dataset.search='explore detroit serengeti galleries gallery 6470 east jefferson 6470 e jefferson meldrum beaufait station c studios food drinks bar menu film';
   const heading=document.createElement('h3');heading.textContent='Serengeti Galleries · 6470 E Jefferson';
   const description=document.createElement('p');
   description.textContent='Explore the six buildings along the block and the courtyard. Walk straight through either pair of arched gallery doors to enter.';
   const navigate=document.createElement('button');navigate.type='button';navigate.textContent='Navigate';
   navigate.onclick=()=>{
    if(!active&&!prepared)return;
    pendingJeffersonTravel=undefined;destination=galleryStop;
    el<HTMLDialogElement>('guide').close();canvas.focus();
   };
   const visit=document.createElement('button');visit.type='button';visit.textContent='Visit Jefferson storefront';
   visit.onclick=()=>{
    if(!active&&!prepared)return;
    if(starting||!active){
     pendingJeffersonTravel=()=>visit.click();
     el<HTMLDialogElement>('guide').close();if(!starting)start.click();
     return;
    }
    pendingJeffersonTravel=undefined;destination=undefined;
    jump(x,z,yaw);core.advance(1/60,{dismount:true,instantDismount:true});
    chooseView(true);cameraPitch=.03;el<HTMLDialogElement>('guide').close();canvas.focus();
   };
   card.append(heading,description,navigate,visit);el('landmarks').prepend(card);
  }
 }
 for(const stop of districtStops){
  const visit=scenicCard(stop.name,stop.description,stop.lookX,stop.lookZ,'Walk this block',stop);
  const card=visit?.parentElement;
  if(card){
   card.dataset.kind='attraction';
   card.dataset.search='explore detroit east jefferson belle isle neighborhood blender '+stop.name.toLowerCase();
   if(stop===districtStops[0]||stop===districtStops[1]){
    const tour=document.createElement('button');tour.textContent='Open Blender scene';
    tour.onclick=()=>location.assign('./blender.html?view='+(stop===districtStops[0]?'coffee':'mural'));
    card.append(tour);
   }
  }
 }
 const casinoViews=planCasinoWayViews(data,terrain);
  if(terrain.land(wintergardenArrival.x,wintergardenArrival.z)&&!terrain.obstructed(wintergardenArrival.x,wintergardenArrival.z,1.2)){
   const card=document.createElement('article');card.className='landmark';card.dataset.kind='attraction';
   card.dataset.search='rencen renaissance center wintergarden atwater detroit riverwalk';
   const heading=document.createElement('h3');heading.textContent=WINTERGARDEN_NAME;
   const description=document.createElement('p');description.textContent='Enter the glass atrium on foot from the Detroit Riverwalk.';
   const visit=document.createElement('button');visit.type='button';visit.textContent='Visit Riverwalk entrance';
   visit.onclick=()=>{
    destination=undefined;jump(wintergardenArrival.x,wintergardenArrival.z,WINTERGARDEN_DOOR.yaw+Math.PI);
    core.advance(1/60,{dismount:true,instantDismount:true});first=true;cameraPitch=.03;
    el<HTMLDialogElement>('guide').close();if(!active)start.click();
   };
   card.append(heading,description,visit);el('landmarks').append(card);
  }
 if(casinoViews?.side){const v=casinoViews.side;
  scenicCard('Casino Way Bridge · bank side','Historic red bridge railing from a dry bank. Source: '+CASINO_WAY_REFERENCE.source,v.lookX,v.lookZ,'Visit red bridge',v);
 }
 if(casinoViews?.context){const v=casinoViews.context;
  scenicCard('Casino Way Bridge · Casino context','Separate wider mapped bridge and Casino context view.',v.lookX,v.lookZ,'Visit Casino context',v);
 }
 const sylvanCanal=data.pois.find(p=>p.name==='Sylvan Canal');
 if(sylvanCanal)scenicCard('Sylvan Canal · wooded banks','Real mapped wooded canal and water edge.',sylvanCanal.x,sylvanCanal.z,'Visit canal view');
 if(WILDLIFE_PREVIEW){
  const card=document.createElement('article'),title=document.createElement('h3'),note=document.createElement('p');title.textContent='Island wildlife';note.textContent='Watch native fish at the beach and white-tailed deer in the authored Nature Center preserve. Enable your Boerboel in Settings to swim from a shallow beach entry.';card.append(title,note);
  for(const [id,label,view] of [['wildlife-shore-visit','Visit wildlife shoreline',companion.swimInspection()],['wildlife-preserve-visit','Visit Nature Center deer preserve',world.wildlifeInspection],['wildlife-bird-visit','Watch native birds',world.wildlifeBirdInspection]] as const){
   if(!view)continue;const button=document.createElement('button');button.id=id;button.textContent=label;button.style.minHeight='44px';
   if(id==='wildlife-preserve-visit')meadowVisit=button;
   button.onclick=()=>{if(!terrain.land(view.x,view.z)||terrain.obstructed(view.x,view.z,.6))return;jump(view.x,view.z,view.heading);core.advance(1/60,{dismount:true,instantDismount:true});chooseView(false);cameraPitch=id==='wildlife-shore-visit'?.24:id==='wildlife-bird-visit'?-.10:.05;el<HTMLDialogElement>('guide').close();if(!active)start.click();};card.append(button);
  }
  const rockNote=document.createElement('p');rockNote.textContent='Visit the shoreline rock with your dog. Choose Stay, visit the far side, then choose Come to recall your dog over the stone.';card.append(rockNote);
  for(const [id,label,farSide]of [['wildlife-rock-visit','Visit shoreline rock',false],['wildlife-rock-recall-visit','Visit far side of rock',true]] as const){
   const button=document.createElement('button');button.id=id;button.textContent=label;button.style.minHeight='44px';
   button.onclick=()=>{
    // Resolve the exact current artwork on use; asynchronous High-detail
    // imports and later quality choices must not retain a stale rock route.
    const inspection=companion.rockInspection(),view=farSide?inspection?.recall:inspection;
    if(!inspection||!view||!terrain.land(view.x,view.z)||terrain.obstructed(view.x,view.z,.6)){rockNote.textContent='A clear rock inspection route is not available at the current location.';return;}
    const arrival=planDogRockGuideArrival(terrain,view,core.profile);
    if(!arrival){rockNote.textContent='A clear on-foot arrival beside this rock is not available.';return;}
    button.dataset.rockInspection=JSON.stringify(inspection);rockNote.textContent=inspection.instructions;
    jump(arrival.position.x,arrival.position.z,arrival.headingY);core.advance(1/60,{dismount:true,instantDismount:true});companion.relocate(core.current);chooseView(false);cameraYaw=view.cameraYaw;cameraPitch=.22;
    el<HTMLDialogElement>('guide').close();if(!active)start.click();
   };card.append(button);
  }
  el('landmarks').append(card);
 }
 const shallowView=planShallowWaterInspection(data,terrain);
 if(shallowView)scenicCard('Lagoon · submerged stone bed',
  'Look down from the mapped dry bank at submerged limestone, lagoon sediment and shallow-water transparency.',
  shallowView.lookX,shallowView.lookZ,'Inspect shallow water',shallowView);
 if(appleTablet)await yieldStartupTask();
 const bridgeCard=document.createElement('article');bridgeCard.className='landmark';bridgeCard.dataset.kind='attraction';bridgeCard.dataset.search='ambassador bridge sunset point photography overlook';bridgeCard.innerHTML='<h3>Ambassador Bridge overlook</h3><p>Look downriver from Sunset Point. Try the 85 mm or 135 mm lens, then switch to dusk for the bridge lights.</p><button type="button">Visit bridge overlook</button>';bridgeCard.querySelector('button')!.onclick=()=>{jump(bridgeOverlook.x,bridgeOverlook.z,bridgeOverlook.heading);core.advance(1/60,{dismount:true});first=true;cameraPitch=-.012;el<HTMLDialogElement>('guide').close();if(!active)start.click();};el('landmarks').append(bridgeCard);
 el('restart').onclick=()=>{destination=undefined;first=false;jump(data.spawn.x,data.spawn.z,data.spawn.heading);el<HTMLDialogElement>('settings').close();};
 async function visitYachtClub(landmark:Landmark,button:HTMLButtonElement){
  const guide=el<HTMLDialogElement>('guide');
  const pending=new AbortController();
  guide.addEventListener('close',()=>pending.abort(),{once:true,signal:pending.signal});
  button.disabled=true;
  button.textContent='Loading Yacht Club…';
  try{
   await world.prepareYachtClub(camera);
   if(pending.signal.aborted||!guide.open)return;
   const approach=yachtWorld(...YACHT.approach as [number,number]);
   const entry=yachtWorld(...YACHT.entry as [number,number]);
   destination=landmark;
   jump(approach.x,approach.z,Math.atan2(entry.x-approach.x,entry.z-approach.z));
   first=false;
   guide.close();
   if(!active)start.click();
  }catch(error){
   button.textContent='Retry Yacht Club';
   console.warn('Yacht Club travel unavailable',error);
  }finally{
   pending.abort();
   button.disabled=false;
   if(button.textContent==='Loading Yacht Club…')button.textContent='Travel to path';
  }
 }
 const showcaseTravel=new Map<string,HTMLButtonElement>();
 const enterMeadow=()=>meadowVisit?.click(),enterSwim=()=>swimVisit?.click();
 const visitArea=new URLSearchParams(location.search).get('visit');
 const enterForest=forestVisits.get(visitArea??'');
 let pendingJeffersonTravel:(()=>void)|undefined=visitArea==='meadow'?enterMeadow:visitArea==='swim'?enterSwim:enterForest;
 for(const lm of destinations){const c=document.createElement('article');c.className='landmark';c.dataset.kind=['659605208','107208288'].includes(lm.id)?'monument':lm.kind;c.dataset.search=lm.name.toLowerCase();const h=document.createElement('h3');h.textContent=lm.name;const go=document.createElement('button');go.textContent='Navigate';go.onclick=()=>{pendingJeffersonTravel=undefined;destination=lm;el<HTMLDialogElement>('guide').close();};const travel=document.createElement('button');travel.textContent=lm.id.startsWith('jefferson-')?'Travel to street view':data.facilities?.sites.some(s=>s.id===lm.id)?'Travel nearby':'Travel to path';travel.onclick=()=>{pendingJeffersonTravel=undefined;const ecologyView=jeffersonEcologyViews.find(v=>v.id===lm.id);if(ecologyView){if(!terrain.land(ecologyView.x,ecologyView.z)||terrain.obstructed(ecologyView.x,ecologyView.z,1.25))return;const visit=()=>{destination=lm;jump(ecologyView.x,ecologyView.z,ecologyView.heading);core.advance(1/60,{dismount:true,instantDismount:true});chooseView(true);cameraPitch=ecologyView.pitch;zone.hidden=!touch.checked;el<HTMLDialogElement>('guide').close();canvas.focus();};if(active)visit();else{pendingJeffersonTravel=visit;el<HTMLDialogElement>('guide').close();start.click();}return;}if(lm.id.startsWith('jefferson-')){const view=selectJeffersonTravelView(terrain,lm.id,{aspect:innerWidth/innerHeight,verticalFov:60});if(!view)return;const visit=()=>{destination=lm;jump(view.x,view.z,view.heading);core.advance(1/60,{dismount:true,instantDismount:true});chooseView(true);cameraPitch=view.pitch;zone.hidden=!touch.checked;el<HTMLDialogElement>('guide').close();canvas.focus();};if(active)visit();else{pendingJeffersonTravel=visit;el<HTMLDialogElement>('guide').close();start.click();}return;}if(lm.id===BRIDGE_PICTURE_VIEW_ID){destination=lm;jump(pictureView.x,pictureView.z,pictureView.heading);first=false;cameraPitch=.08;el<HTMLDialogElement>('guide').close();if(!active)start.click();return;}if(lm.name==='Nashua Canal'){
 // Approach on the mapped Nashua Trail footbridge from the retained profiling route.
 const x=2152.81,z=694.94;
 if(terrain.land(x,z)&&!terrain.obstructed(x,z,.55)){destination=lm;jump(x,z,Math.atan2(8.15,-1.24));el<HTMLDialogElement>('guide').close();if(!active)start.click();return;}
 }if(districtDestinations.includes(lm)){destination=lm;jump(lm.x,lm.z,lm.id==='greater-detroit-elmwood'?-2.71:2.1);el<HTMLDialogElement>('guide').close();if(!active)start.click();return;}if(lm.id===coastGuardLayout.id){const p=coastGuardLayout.view,q=coastGuardLayout.look;destination=lm;jump(p[0],p[1],Math.atan2(q[0]-p[0],q[1]-p[1]));first=true;cameraPitch=.02;el<HTMLDialogElement>('guide').close();if(!active)start.click();return;}if(lm.id==='belle-floral-clock'){const p=clockWorld(0,-23);if(terrain.land(...p)&&!terrain.obstructed(...p,1)){destination=lm;jump(...p,floralClock.heading);first=true;cameraPitch=.04;el<HTMLDialogElement>('guide').close();if(!active)start.click();return;}}
 if(lm.id==='368859182'&&cadillac?.riding&&cadillac.variant==='cadillac'){
   if(!cadillac.travelToNatureCenter())return;
   const {x,z,heading}=cadillac.sim.pose;
   destination=lm;jump(x,z,heading,true);
   el<HTMLDialogElement>('guide').close();canvas.focus();return;
 }
 if(lm.id===southPier.id||lm.id==='368859182'){const [a,b]=lm.id===southPier.id?southDeck:[[3092.48,-23.50],[3114.1,-10.5]];destination=lm;jump(a[0],a[1],Math.atan2(b[0]-a[0],b[1]-a[1]));first=false;cameraPitch=-.08;el<HTMLDialogElement>('guide').close();if(!active)start.click();return;}if(lm.id===GIANT_SLIDE.id){destination=lm;jump(SLIDE_ENTRY.x,SLIDE_ENTRY.z,SLIDE_HEADING+Math.PI);first=false;el<HTMLDialogElement>('guide').close();if(!active)start.click();return;}const play=playgrounds.find(p=>p.id===lm.id);if(play&&!terrain.obstructed(play.view[0],play.view[1],1)&&terrain.land(play.view[0],play.view[1])){destination=lm;jump(play.view[0],play.view[1],Math.atan2(play.look[0]-play.view[0],play.look[1]-play.view[1]));first=false;cameraPitch=-.12;el<HTMLDialogElement>('guide').close();if(!active)start.click();return;}const architecture=referenceArchitecture.find(a=>a.id===lm.id&&a.view);if(architecture?.view&&architecture.look&&!terrain.obstructed(architecture.view[0],architecture.view[1],2)&&terrain.land(architecture.view[0],architecture.view[1])){destination=lm;jump(architecture.view[0],architecture.view[1],Math.atan2(architecture.look[0]-architecture.view[0],architecture.look[1]-architecture.view[1]));first=false;cameraPitch=-.3;el<HTMLDialogElement>('guide').close();if(!active)start.click();return;}if(lm.id===golfCenter.id){const [x,z]=golfCenter.approach,[tx,tz]=golfCenter.entry;if(!terrain.land(x,z)||terrain.obstructed(x,z,1))return;destination=lm;jump(x,z,Math.atan2(tx-x,tz-z));first=false;el<HTMLDialogElement>('guide').close();if(!active)start.click();return;}if(lm.id===YACHT.id){void visitYachtClub(lm,travel);return;}if(lm.id==='762688416'&&terrain.land(1337,1156)&&!terrain.obstructed(1337,1156,.6)){destination=lm;jump(1337,1156,Math.PI);first=true;cameraPitch=.55;el<HTMLDialogElement>('guide').close();if(!active)start.click();return;}const lake=[data.lakeHabitat,data.lagoonHabitat].find(l=>l?.id===lm.id);if(lake&&terrain.land(...lake.view)&&!terrain.obstructed(...lake.view,1)){destination=lm;jump(...lake.view,Math.atan2(lake.look[0]-lake.view[0],lake.look[1]-lake.view[1]));el<HTMLDialogElement>('guide').close();if(!active)start.click();return;}const house=data.historicHouses?.find(h=>h.id===lm.id);if(house&&!terrain.obstructed(...house.view,1)){destination=lm;jump(...house.view,Math.atan2(house.look[0]-house.view[0],house.look[1]-house.view[1]));el<HTMLDialogElement>('guide').close();if(!active)start.click();return;}const facility=data.facilities?.sites.find(s=>s.id===lm.id);if(facility){const near=routepoints.reduce((a,b)=>Math.hypot(a[0]-lm.x,a[1]-lm.z)<Math.hypot(b[0]-lm.x,b[1]-lm.z)?a:b),angle=Math.atan2(near[0]-lm.x,near[1]-lm.z);let point:[number,number]|undefined;for(let r=13;r<=45&&!point;r+=4)for(const da of [0,.35,-.35,.7,-.7,1.3,-1.3,Math.PI]){const p:[number,number]=[lm.x+Math.sin(angle+da)*r,lm.z+Math.cos(angle+da)*r];if(terrain.land(...p)&&!terrain.obstructed(...p,2.4)&&!inside(p[0],p[1],facility.points)){point=p;break;}}if(point){destination=lm;jump(point[0],point[1],Math.atan2(lm.x-point[0],lm.z-point[1]));el<HTMLDialogElement>('guide').close();if(!active)start.click();return;}}if(data.dossin&&lm.id===data.dossin.id){const cfg=data.dossin,p=dossinWorld(cfg,...cfg.approach as [number,number]),q=dossinWorld(cfg,...cfg.entry as [number,number]);destination=lm;jump(p.x,p.z,Math.atan2(q.x-p.x,q.z-p.z));el<HTMLDialogElement>('guide').close();if(!active)start.click();return;}if(data.aquarium&&lm.id===data.aquarium.id){const cfg=data.aquarium,p=aquariumWorld(cfg,...cfg.approach as [number,number]),q=aquariumWorld(cfg,0,0);destination=lm;jump(p.x,p.z,Math.atan2(q.x-p.x,q.z-p.z));el<HTMLDialogElement>('guide').close();if(!active)start.click();return;}if(data.conservatory&&lm.id===data.conservatory.id){const c=data.conservatory,p=greenhouseWorld(c,c.approach[0],c.approach[1]),q=greenhouseWorld(c,0,0);destination=lm;jump(p.x,p.z,Math.atan2(q.x-p.x,q.z-p.z));el<HTMLDialogElement>('guide').close();if(!active)start.click();return;}const skylineView=lm.name==='Sunset Point',bridgeView=lm.id==='macarthur-overlook';const viewDistance=lm.viewDistance??(lm.kind==='entrance'?16:lm.kind==='water'?14:bridgeView?0:skylineView||lm.kind==='landscape'?20:lm.id==='107192915'?100:65);const facing=lm.model?[Math.sin(lm.yaw||0),Math.cos(lm.yaw||0)]:lm.kind==='entrance'?[.819,-.574]:lm.id==='107227742'?[-.288,-.958]:lm.id==='107310050'?[-.999,-.035]:lm.id==='107205459'?[-.334,-.943]:lm.id==='106948123'?[.223,-.975]:lm.id==='107192915'?[-.75,-.66]:lm.id==='106966327'?[0,-1]:lm.id==='264321737'?[-.8,.6]:lm.id==='368859182'?[-.7,.7]:null;const score=(p:[number,number])=>{const dx=p[0]-lm.x,dz=p[1]-lm.z,d=Math.hypot(dx,dz);return Math.abs(d-viewDistance)+(facing?(1-(dx*facing[0]+dz*facing[1])/Math.max(1,d))*45:0);};const candidates=routepoints.slice().sort((a,b)=>score(a)-score(b)).slice(0,80);const p=candidates.find(p=>!data.buildings.some(b=>b.id!==lm.id&&Array.from({length:12},(_,i)=>(i+1)/13).some(t=>inside(p[0]+(lm.x-p[0])*t,p[1]+(lm.z-p[1])*t,b.points))))||candidates[0];destination=lm;jump(p[0],p[1],Math.atan2((bridgeView?(data.bridge.a[0]+data.bridge.b[0])*.5:skylineView?-3127:lm.x)-p[0],(bridgeView?(data.bridge.a[1]+data.bridge.b[1])*.5:skylineView?1983:lm.z)-p[1]));el<HTMLDialogElement>('guide').close();if(!active)start.click();};c.append(h);if(lm.description){const note=document.createElement('p');note.textContent=lm.description;c.append(note);}if(lm.reference){const ref=document.createElement('a');ref.href=lm.reference;ref.textContent='Landmark reference ↗';ref.target='_blank';ref.rel='noopener noreferrer';c.append(ref);}if(lm.indoor){travel.textContent='Travel to exterior path';}if(lm.id==='368859182'){const note=document.createElement('p');note.textContent='Nature play: eagle-nest sandbox, pebble harp and hollow-log exploration.';const source=document.createElement('a');source.href='https://belleislenaturecenter.org/attraction/nature-play-area/';source.textContent='Official Nature Play Area guide';source.target='_blank';source.rel='noopener noreferrer';c.append(note,source);}if(lm.id===GIANT_SLIDE.id){travel.textContent='Go to slide stairs';const note=document.createElement('p');note.textContent='Stop at the right-hand stairs and select Climb Giant Slide (E). Your wheel stays below. At the top, choose Slide down. Recover (R) returns you safely.';c.append(note);}c.append(go,travel);const sportVisit=activityVisit(lm.id);if(sportVisit){const walk=document.createElement('button');walk.textContent=sportVisit.label;walk.onclick=()=>{const p=sportVisit.point;if(!terrain.land(...p)||terrain.obstructed(...p,.5))return;destination=lm;jump(...p,sportVisit.heading);core.advance(1/60,{dismount:true});first=true;cameraPitch=.12;el<HTMLDialogElement>('guide').close();if(!active)start.click();};c.append(walk);}appendLandmarkSources(c,lm.id);if(lm.id===golfCenter.id){travel.textContent='Travel to clubhouse';const note=document.createElement('p');note.textContent='Low clubhouse and open driving range with 30 hitting stations. Reconstructed from the mapped footprint and official aerial photos; fine facade details are approximate.';const ref=document.createElement('a');ref.href=golfCenter.source;ref.target='_blank';ref.rel='noopener noreferrer';ref.textContent='Official Golf Center reference ↗';c.append(note,ref);}if(lm.id===YACHT.id){travel.textContent='Travel to club entrance';const note=document.createElement('p');note.textContent='Photo-guided Mediterranean clubhouse: tiled harbor passage, grand stairs, timber hall and marina. Interior layout is an interpretation of public photographs.';c.append(note);for(const mode of ['inside','marina'] as const){const enter=document.createElement('button');enter.textContent=mode==='inside'?'Explore Yacht Club on foot':'Visit marina';enter.onclick=()=>{const p=yachtWorld(...(mode==='inside'?[-7.5,0]:YACHT.harborView) as [number,number]),q=yachtWorld(mode==='inside'?-29:-7,mode==='inside'?0:-65);destination=lm;jump(p.x,p.z,Math.atan2(q.x-p.x,q.z-p.z));core.advance(1/60,{dismount:true});first=true;cameraPitch=.05;el<HTMLDialogElement>('guide').close();if(!active)start.click();};c.append(enter);vrPlaces.unshift({label:'Yacht Club · '+mode,go:()=>enter.click()});}}if(lm.id==='6179290151'){const enter=document.createElement('button');enter.textContent='Visit fountain on foot';enter.onclick=()=>{const [x,z]=TEMPERANCE_VIEW;if(!terrain.land(x,z)||terrain.obstructed(x,z,.5))return;destination=lm;jump(x,z,Math.atan2(lm.x-x,lm.z-z));core.advance(1/60,{dismount:true});first=true;cameraPitch=.25;el<HTMLDialogElement>('guide').close();if(!active)start.click();};c.append(enter);}if(data.dossin&&lm.id===data.dossin.id){travel.textContent='Travel to entrance';const enter=document.createElement('button');enter.textContent='Explore museum on foot';enter.onclick=()=>{const cfg=data.dossin!,p=dossinWorld(cfg,...cfg.entry as [number,number]),q=dossinWorld(cfg,-5,0);destination=lm;jump(p.x,p.z,Math.atan2(q.x-p.x,q.z-p.z));core.advance(1/60,{dismount:true});first=true;el<HTMLDialogElement>('guide').close();if(!active)start.click();};c.append(enter);vrPlaces.unshift({label:'Dossin Museum · explore inside on foot',go:()=>enter.click()});}if(data.aquarium&&lm.id===data.aquarium.id){travel.textContent='Travel to entrance';const enter=document.createElement('button');enter.textContent='Explore aquarium on foot';enter.onclick=()=>{const cfg=data.aquarium!,p=aquariumWorld(cfg,0,-33),q=aquariumWorld(cfg,0,-20);destination=lm;jump(p.x,p.z,Math.atan2(q.x-p.x,q.z-p.z));core.advance(1/60,{dismount:true,instantDismount:true});first=true;el<HTMLDialogElement>('guide').close();if(!active)start.click();};c.append(enter);}if(lm.id==='368854132'){const enter=document.createElement('button');enter.textContent='Walk onto the beach';enter.onclick=()=>{destination=lm;jump(1949,184,Math.atan2(-3127-1949,1983-184));core.advance(1/60,{dismount:true,instantDismount:true});chooseView(true);el<HTMLDialogElement>('guide').close();if(!active)start.click();};c.append(enter);}if(data.conservatory&&lm.id===data.conservatory.id){const enter=document.createElement('button');enter.textContent='Explore Palm House on foot';enter.onclick=()=>{const cfg=data.conservatory!,p=greenhouseWorld(cfg,-8.5,0),q=greenhouseWorld(cfg,0,0);destination=lm;jump(p.x,p.z,Math.atan2(q.x-p.x,q.z-p.z));core.advance(1/60,{dismount:true});el<HTMLDialogElement>('guide').close();if(!active)start.click();};c.append(enter);}vrPlaces.push({label:lm.name,go:()=>travel.click()});if(data.aquarium&&lm.id===data.aquarium.id)vrPlaces.unshift({label:'Aquarium · explore inside on foot',go:()=>c.querySelectorAll<HTMLButtonElement>('button')[2].click()});if(data.conservatory&&lm.id===data.conservatory.id)vrPlaces.unshift({label:'Conservatory · explore inside on foot',go:()=>c.querySelectorAll<HTMLButtonElement>('button')[2].click()});showcaseTravel.set(lm.id,travel);el('landmarks').append(c);}
 // The storefront has a custom on-foot visit, so keep it out of the generic travel card loop.
 if(galleryAccessible)destinations.push(galleryStop);
 const showcaseList=el<HTMLOListElement>('showcase-stops');
 for(const stop of resolveShowcaseStops(data)){
  const item=document.createElement('li');
  const label=document.createElement('strong');label.textContent=stop.name;
  const desc=document.createElement('p');desc.textContent=stop.focus;
  const visit=document.createElement('button');visit.type='button';visit.dataset.showcaseStop=stop.id;
  visit.textContent='Travel to '+stop.name;
  visit.onclick=()=>showcaseTravel.get(stop.destinationId)?.click();
  item.append(label,desc,visit);showcaseList.append(item);
 }
 const environmentZoneList=el<HTMLDivElement>('environment-zones');
 for(const zone of resolveEnvironmentZones(data)){
  const group=document.createElement('section');group.className='environment-zone';group.dataset.zone=zone.id;
  const heading=document.createElement('h4');heading.textContent=zone.name;
  const description=document.createElement('p');description.textContent=zone.theme;
  const stops=document.createElement('ol');
  for(const stop of zone.stops){
   const entry=document.createElement('li'),button=document.createElement('button');
   button.type='button';button.dataset.zoneStop=stop.id;button.textContent='Travel to '+stop.destinationName;
   button.onclick=()=>showcaseTravel.get(stop.destinationId)?.click();
   const detail=document.createElement('small');detail.textContent=stop.focus;
   entry.append(button,detail);stops.append(entry);
  }
  group.append(heading,description,stops);environmentZoneList.append(group);
 }
 for(const [value,label]of [['sports','Courts & ballfields'],['trail','Trails']]){const option=document.createElement('option');option.value=value;option.textContent=label;el('guide-category').append(option);}
 const filterGuide=()=>{const query=el<HTMLInputElement>('guide-search').value.trim().toLowerCase(),kind=el<HTMLSelectElement>('guide-category').value;let shown=0;document.querySelectorAll<HTMLElement>('#landmarks .landmark').forEach(c=>{c.hidden=!(c.dataset.search!.includes(query)&&(kind==='all'||c.dataset.kind===kind));if(!c.hidden)shown++;});el('guide-count').textContent=shown+' places';};el('guide-search').oninput=filterGuide;el('guide-category').onchange=filterGuide;filterGuide();
 const firstRide=createFirstRideObjective(destinations,data.spawn,target=>{if(destination===target)destination=undefined;});
 const referenceHud=REFERENCE_STYLE?createReferenceHud(data,{
  emptyWithoutPosition:true,
  position:()=>{const state=realLocation?.snapshot;return state?.status==='tracking'?state.fix:undefined;},
  draw:(mapContext,mapX,mapZ)=>realLocation?.drawMap(mapContext,mapX,mapZ),
 },{land:districts.land,roads:districts.roads}):undefined;
 const minimap=el<HTMLCanvasElement>('minimap'),navigation=el('navigation'),ctx=minimap.getContext('2d')!;
 let cityMap=false;
 let mapFrame={minX:-600,maxX:4100,minZ:-700,maxZ:2000};
 const overviewScale=()=>420/Math.max(mapFrame.maxX-mapFrame.minX,mapFrame.maxZ-mapFrame.minZ);
 const px=(x:number)=>210+(x-(mapFrame.minX+mapFrame.maxX)/2)*overviewScale(),pz=(z:number)=>210+(z-(mapFrame.minZ+mapFrame.maxZ)/2)*overviewScale();
 const nativeRanges=[0,1400,700,350,180,80];let nativeZoom=0;
 const zoomIn=el<HTMLButtonElement>('native-map-in'),zoomOut=el<HTMLButtonElement>('native-map-out');
 function zoomNative(step:number){
  nativeZoom=Math.max(0,Math.min(nativeRanges.length-1,nativeZoom+step));
  zoomOut.disabled=nativeZoom===0;zoomIn.disabled=nativeZoom===nativeRanges.length-1;
 }
 zoomNative(0);zoomIn.onclick=()=>zoomNative(1);zoomOut.onclick=()=>zoomNative(-1);
 minimap.addEventListener('wheel',e=>{if(e.deltaY){e.preventDefault();zoomNative(-Math.sign(e.deltaY));}},{passive:false});
 const paintOverview=nativeMapPaint(minimap,drawMap);
 const mapLayer=document.createElement('canvas');mapLayer.width=minimap.width;mapLayer.height=minimap.height;
 const baseCtx=mapLayer.getContext('2d')!;
 let mapLayerOpacity=-1;
 function drawMapLayer(alpha:number){
  baseCtx.clearRect(0,0,mapLayer.width,mapLayer.height);baseCtx.globalAlpha=alpha;
  baseCtx.fillStyle='#143f47';baseCtx.fillRect(0,0,420,420);
  function path(points:[number,number][]){
   baseCtx.beginPath();points.forEach((p,i)=>i?baseCtx.lineTo(px(p[0]),pz(p[1])):baseCtx.moveTo(px(p[0]),pz(p[1])));
  }
  function polygon(points:[number,number][],color:string){
   path(points);baseCtx.closePath();baseCtx.fillStyle=color;baseCtx.fill();
  }
  if(cityMap){for(const [ring] of districts.land)polygon(ring,'#405044');baseCtx.strokeStyle='#bdc6b5';baseCtx.lineWidth=.8;for(const r of districts.roads){baseCtx.beginPath();r.points.forEach((p,i)=>i?baseCtx.lineTo(px(p[0]),pz(p[1])):baseCtx.moveTo(px(p[0]),pz(p[1])));baseCtx.stroke();}baseCtx.lineWidth=2;baseCtx.strokeStyle='#88be79';baseCtx.beginPath();districts.greenway.forEach(([a,b],i)=>i?baseCtx.lineTo(px(a),pz(b)):baseCtx.moveTo(px(a),pz(b)));baseCtx.stroke();for(const [key,line] of Object.entries(districts.routes)){baseCtx.strokeStyle=(key==='elmwood'?'#edba75':'#9ce1cd');baseCtx.beginPath();line.forEach(([a,b],i)=>i?baseCtx.lineTo(px(a),pz(b)):baseCtx.moveTo(px(a),pz(b)));baseCtx.stroke();}baseCtx.fillStyle='#fff0c4';baseCtx.font='12px system-ui';for(const [label,p] of [['Elmwood',districts.gate],['Swoop Detroit',districts.cut]] as const)baseCtx.fillText(label,px(p[0])+5,pz(p[1])-4);}
  polygon(data.mainland,'#747968');polygon(data.island,'#506b4b');
  const areaColors:Record<string,string>={garden:'#899965',wood:'#425e48',forest:'#425e48',beach:'#d4bf8d',pitch:'#809675'};
  for(const a of data.areas)if(a.kind in areaColors)polygon(a.points,areaColors[a.kind]);
  for(const i of data.outerIslets||[])polygon(i.points,'#506b4b');
  for(const w of data.water){polygon(w.points,'#214951');for(const h of w.holes)polygon(h,'#506b4b');}
  if(nativeZoom>=2)for(const b of data.buildings)polygon(b.points,'#b9b2a0');
  baseCtx.strokeStyle='#b8c3a3';baseCtx.lineWidth=1;
  for(const r of data.roads){if(!r.foot){path(r.points);baseCtx.stroke();}}
  baseCtx.strokeStyle='#c3c98e';baseCtx.lineWidth=.65;baseCtx.setLineDash([2,2]);
  for(const r of data.roads){if(r.foot&&['path','track','cycleway'].includes(r.highway||'')){path(r.points);baseCtx.stroke();}}
  baseCtx.setLineDash([]);mapLayerOpacity=alpha;
 }
 function drawMap(x:number,z:number,heading:number){
  if(navigation.hidden||minimap.hidden)return;
  const alpha=Number(opacity.value);
  const locationState=realLocation?.snapshot,gpsFix=locationState?.status==='tracking'?locationState.fix:undefined;
  const nextCity=(destination===galleryStop&&x<=600)||x< -300||(gpsFix?.x??0)< -300||!!destination&&districtDestinations.includes(destination);
  const downtownMap=x< -2400||(destination?.x??0)< -2400;
  const nextFrame=nextCity?(downtownMap?{minX:-3850,maxX:700,minZ:-1000,maxZ:2350}:{minX:-2800,maxX:700,minZ:-1000,maxZ:1800}):{minX:-600,maxX:4100,minZ:-700,maxZ:2000};
  if(nativeZoom>0){
   const radius=nativeRanges[nativeZoom],grid=Math.max(4,radius/16),cx=Math.round(x/grid)*grid,cz=Math.round(z/grid)*grid;
   Object.assign(nextFrame,{minX:cx-radius,maxX:cx+radius,minZ:cz-radius,maxZ:cz+radius});
  }
  // Keep the device and game rider visible. Round only expanded viewport edges
  // so normal GPS jitter does not repeatedly rebuild the cached map.
  if(gpsFix){const margin=Math.max(40,gpsFix.accuracy);for(const [pointX,pointZ]of [[gpsFix.x,gpsFix.z],[x,z]]){
   nextFrame.minX=Math.min(nextFrame.minX,Math.floor((pointX-margin)/100)*100);nextFrame.maxX=Math.max(nextFrame.maxX,Math.ceil((pointX+margin)/100)*100);
   nextFrame.minZ=Math.min(nextFrame.minZ,Math.floor((pointZ-margin)/100)*100);nextFrame.maxZ=Math.max(nextFrame.maxZ,Math.ceil((pointZ+margin)/100)*100);
  }}
  if(cityMap!==nextCity||nextFrame.minX!==mapFrame.minX||nextFrame.maxX!==mapFrame.maxX||nextFrame.minZ!==mapFrame.minZ||nextFrame.maxZ!==mapFrame.maxZ)mapLayerOpacity=-1;
  cityMap=nextCity;mapFrame=nextFrame;
  if(mapLayerOpacity!==alpha)drawMapLayer(alpha);
  ctx.clearRect(0,0,420,420);ctx.drawImage(mapLayer,0,0);
  ctx.strokeStyle='#c3c98e';ctx.lineWidth=.65;
  if(galleryAccessible&&(cityMap||destination===galleryStop)){
   const selected=destination===galleryStop;
   const gx=px(galleryStop.x),gz=pz(galleryStop.z);
   ctx.save();ctx.fillStyle=selected?'#ffd98b':'#96e7dc';ctx.strokeStyle='#10252c';ctx.lineWidth=2;
   ctx.beginPath();ctx.arc(gx,gz,selected?6:4,0,Math.PI*2);ctx.fill();ctx.stroke();
   if(selected){
    ctx.font='bold 13px system-ui';ctx.lineWidth=3;ctx.lineJoin='round';
    const labelX=Math.max(5,Math.min(285,gx-56));
    ctx.strokeText(galleryStop.name,labelX,gz-11);ctx.fillText(galleryStop.name,labelX,gz-11);
   }
   ctx.restore();
  }
  for(const l of data.landmarks){ctx.fillStyle=l===destination?'#ffd98b':l.kind==='monument'?'#96e7dc':'#e8deaa';ctx.beginPath();ctx.arc(px(l.x),pz(l.z),l===destination?4:2,0,Math.PI*2);ctx.fill();}for(const [i,m]of (online?.members??[]).entries()){if(m.id===online?.self)continue;const p=online?.buffers.get(m.id)?.sample(performance.now());if(!p)continue;ctx.fillStyle=PLAYER_COLORS[i];ctx.strokeStyle='#10252c';ctx.lineWidth=1.5;ctx.beginPath();ctx.arc(px(p.pose.x),pz(p.pose.z),4,0,Math.PI*2);ctx.fill();ctx.stroke();}race?.drawMap(ctx,px,pz);activities?.drawMap(ctx,px,pz);ctx.save();ctx.translate(px(x),pz(z));ctx.rotate(-heading);ctx.fillStyle='#a5fff0';ctx.beginPath();ctx.moveTo(0,7);ctx.lineTo(-4,-4);ctx.lineTo(4,-4);ctx.fill();ctx.restore();ctx.fillStyle='#f2f4e6';ctx.font='12px system-ui';ctx.fillText('N ↑',10,18);realLocation?.drawMap(ctx,px,pz);}
 if(appleMetal||appleTouchGpu){status('Preparing the original Detroit unicyclist');authoredUnicyclistWarmRoot=await world.preloadUnicyclist();}
 // Keep the land selector independent of the second, linear underwater
 // pipeline. A water launch (or a switch away from the car in the picker)
 // owns the same full capture and post checks before taking control.
 const warmRiver=riverPreparationOnce(async started=>{
  if(!heroOptics?.preparationRoot)return;
  await world.prepareScene(async()=>{
   const wasPreparing=scenePreparing;
   scenePreparing=true;resetFrameClock=true;clear();
   // The linear capture reuses the same scene. Keep its tablet scheduling
   // and hidden-water upload policy consistent with the display warmup.
   const land=world.quality.ultraActive&&!startup.choice.water;
   const tablet=appleTablet?{releaseLandCapture:land,deferEmpty:land?world.aquaticPools:undefined,
    submerged:land?world.riverExploration?.submergedMaterials:undefined}:softwareStartup?{}:undefined;
   try{await prepareDetroitRiverPost(renderer,heroOptics,scene,camera,()=>{},started,tablet);}
   finally{scenePreparing=wasPreparing;resetFrameClock=true;}
  });
 });
 const ensureRiverOptics=(started=performance.now())=>warmRiver(preparationEpoch(renderer),started);
 const deferRiver=appleTablet&&graphics.value==='automatic'&&!startup.choice.water&&isCadillacVariant(startup.choice.vehicle);
 installBerthLampView(renderer,scene);
 // A touch layout can still use native ANGLE Metal. Its High reload needs
 // the same early pipeline submission before the first covered view.
 if(appleMetal&&!softwareStartup){
  status('Preparing bridge materials');
  await world.prepareScene(async()=>{
   const {a,b}=data.bridge,dx=b[0]-a[0],dz=b[1]-a[1],heading=Math.atan2(dx,dz);
   const x=a[0]+dx*.34,z=a[1]+dz*.34,y=terrain.height(x,z);
   const bridgeView=new T.PerspectiveCamera(60,camera.aspect,.08,22000);
   bridgeView.position.set(x-4.8*Math.sin(heading),y+3.1,z-4.8*Math.cos(heading));
   bridgeView.lookAt(x,y+1.4,z);
   world.update(clock,x,z,bridgeView,false,false);
   const patrol=await preloadBridgePatrol(scene,clock);
   const restorePatrol=stagePatrolForView(patrol,bridgeView);
   try{
    const restoreCyclist=stageBridgeUnicyclist(scene,x,z,heading);
    try{
     if(desktopMetal&&!ipad&&world.quality.effective==='high'&&graphics.value===(world.quality.ultraActive?'ultra':'high'))
      prelinkBridgeActors(renderer,scene,bridgeView,[restorePatrol?patrol:undefined,restoreCyclist?authoredUnicyclistWarmRoot:undefined]);
     primeMetalPipelines(renderer,scene,bridgeView);
    }
    finally{restoreCyclist?.();}
   }finally{restorePatrol?.();}
  });
 }
 const riverWarmupStarted=performance.now();
 status('Warming up island lighting');
 if(desktopMetal&&!ipad&&!softwareStartup&&world.quality.effective==='high'&&graphics.value===(world.quality.ultraActive?'ultra':'high'))
  includeShorelineFlex(scene);
 // The two water launch warmups below still upload every map. Leave land
 // launches free of hidden fish/plant uploads during peak shader linking.
 if(appleTablet&&world.quality.ultraActive&&!startup.choice.water)
  await sceneWarmup.prepare(undefined,undefined,world.aquaticPools,world.riverExploration?.submergedMaterials);
 else await sceneWarmup.prepare();
 if(!deferRiver){if(heroOptics?.preparationRoot)status('Preparing river reflections');await ensureRiverOptics(riverWarmupStarted);}
 // Pack immutable display buffers at this preparation boundary. Meshes keep
 // their authored materials, transforms and draw order; later assets fall back.
 const sharedValidation=renderProbe?new SharedGeometryValidationProbe(renderProbe):undefined;
 // The on-foot rig receives no pose updates in the car. Its seated driver
 // is a separate skeleton. Resume native traversal immediately on exit.
 if(appleTablet)cacheIdleVehicleMatrices(hero.root,scene,()=>!active||scenePreparing||!cadillac?.riding);
 if(desktopMetal||(ipad&&appleTouchGpu))installGardenPackets(renderer,scene,()=>active&&!scenePreparing);
 // The covered gameplay views also prepare the ordered glass program.
 if(desktopMetal&&!ipad)installOrderedPanes(renderer,scene,true,view=>
  (view===camera||paneLaunchViews.has(view))&&world.quality.effective==='high'&&
  graphics.value===(world.quality.ultraActive?'ultra':'high'));
 if(desktopMetal)releaseRiverPassStorage(renderer,scene,()=>active&&!scenePreparing&&world.quality.effective==='high');
 if(desktopMetal)installApproachScissor(renderer,scene,camera,data.bridge,()=>active&&!scenePreparing&&world.quality.effective==='high');
 if(!softwareStartup)skipEmptyColourDraws(renderer,scene,
  ()=>(appleMetal||(ipad&&appleTouchGpu))&&active&&!scenePreparing,
  ()=>active&&!scenePreparing&&world.quality.effective==='high',desktopMetal);
 // Metal and iPad keep the authored buffers across quality changes.
 // On desktop D3D11, Ultra can draw the original buffers directly without
 // revalidating the shared geometry layout for every visible draw.
 const nativeDisplay=()=>appleTablet||(desktopD3D11&&world.quality.ultraActive);
 const geometryBuffers=prepareDisplayGeometry(renderer,scene,{
  rendererOutput,preferNativeView:view=>nativeDisplay()||view.userData.tabletFlightView===true,validationProbe:sharedValidation,
 },appleMetal||appleTablet,nativeDisplay,graphics);
 status('Preparing rider shadows');
 if(startupDetail)startupDetail.startMs=performance.now();
 await yieldStartupTask();await prepareRideShadows(hero.root,core.current.x,core.current.z,{warmCrossing:true});
 const weatherStart=startupDetail?performance.now():0;
 if(startupDetail)startupDetail.viewsMs=weatherStart-startupDetail.startMs;
 await weather?.prepare(renderer,camera);
 if(startupDetail)startupDetail.weatherMs=performance.now()-weatherStart;
 status('Preparing the first frame');const finishRideStart=()=>{starting=false;const visit=pendingJeffersonTravel;pendingJeffersonTravel=undefined;visit?.();};start.onclick=async()=>{if(starting||!prepared)return;starting=true;const choice:typeof startup.choice=pendingJeffersonTravel===enterMeadow||(enterForest&&pendingJeffersonTravel===enterForest)?{...startup.choice,water:'',vehicle:'onewheel',camera:'fpp'}:startup.choice;natureAudio.unlock();clear();startup.preparing(appleTablet);try{
  if(deferRiver&&(choice.water||!isCadillacVariant(choice.vehicle)))await ensureRiverOptics();
  if(choice.water){
   await prepareWater(choice.water,choice.team);
   if(choice.water==='speed')await companion.setEnabled(choice.boatDog);
  }
  // Decode the exact deferred actor concurrently with existing ride-selector
  // work, only for the native OneWheel path whose cold variants were measured.
  const bridgeUnicyclist=appleMetal&&!choice.water&&choice.vehicle==='onewheel'?preloadBridgeUnicyclist(scene):undefined;
  status('Preparing handheld camera shaders');
  // Software and iPad renderers already have a complete title frame. Starting the
  // wheel invalidates the paused title revision, so a full island redraw can
  // otherwise enter the queue during the async camera load, ahead of the
  // first ride fence. Keep the existing frame until ride preparation takes over.
  const holdWheelPreview=(softwareStartup||appleTablet)&&!choice.water&&choice.vehicle==='onewheel'&&!active&&!vr?.active;
  const wasPreparing=scenePreparing;
  if(holdWheelPreview)scenePreparing=true;
  try{
   if((appleTablet||desktopMetal||desktopD3D11)&&!choice.water&&choice.vehicle==='onewheel'){
    await Promise.all([photo?.prepareCarriedCamera(renderer,camera),districtPeople.preloadLaunch()]);
   }else await photo?.prepareCarriedCamera(renderer,camera);
  }
  finally{if(holdWheelPreview){scenePreparing=wasPreparing;resetFrameClock=true;}}
  setWheelProfile(core,choice.wheelModel);
  if(isCadillacVariant(choice.vehicle)){
  realLocation?.stopFollow('Avatar follow stopped for the Cadillac.');status('Preparing your car');
  if(cadillac?.variant!==choice.vehicle){
   const variant=choice.vehicle;
   const [model,cabin]=await Promise.all([cadillacModel(variant),cadillacOccupants(variant)]);
   const ride=new CadillacRide(model.clone(true),terrain,cabin,variant);
   cadillac?.dispose();
   cadillac?.model.removeFromParent();
   cadillac=ride;scene.add(ride.model);
  }
  status('Preparing vehicle lighting');
  await sceneWarmup.prepare(cadillac.model);
  await world.prepareCadillacLandmarks(camera,core.current.x,core.current.z);
  if(appleTablet)await prepareRideShadows(cadillac.model,core.current.x,core.current.z);
  cadillac.start(choice.station);cameraPitch=.1;
 }else if(choice.water){
  world.contactVehicle(null);
 }else if(choice.vehicle==='onewheel'){
  status('Preparing the ride view');
  const pose=core.current;
  world.sky.preview(false);
  try{
   hero.apply(roadContactPresentation(pose,terrain.roadContact));
   world.contactVehicle(pose.footBlend<.5?{x:pose.x,y:pose.y,z:pose.z,heading:pose.headingY,vehicle:'onewheel'}:null);
   await bridgeUnicyclist;
   await prepareRideShadows(hero.root,pose.x,pose.z,{primeGameplay:true});
  }catch(error){
   world.contactVehicle(null);
   world.sky.preview(!SUNSET_REFERENCE);
   throw error;
  }
 }else{
  await hover!.selectVehicle(choice,scene);
  await hover!.prepare(scene,true);
 }
 startup.leave(()=>{world.sky.preview(false);world.sky.protectStartup();startupMetrics.begin('solo');active=true;paused=false;if(!choice.water)destination??=firstRide.begin(destination);chooseView(choice.camera==='fpp');el('ridehud').hidden=false;el('navigation').hidden=false;zone.hidden=!touch.checked;snap=true;canvas.focus();vr?.refresh();if(choice.water){rideWater(choice.water,choice.camera==='fpp');finishRideStart()}else if(isCadillacVariant(choice.vehicle)){if(choice.camera==='tpp')cameraYaw=cadillac?.fromStation?3.43:.60;finishRideStart();if(cadillacDiagnostic)rideProfile?.start();}else if(choice.vehicle!=='onewheel')void hover!.mount(scene).finally(finishRideStart);else finishRideStart();});}catch(error){starting=false;startup.retryRide('Your ride could not load. Try again, or choose the other vehicle.');console.warn('Selected ride preparation failed',error);}};
 let savedFirst=false,savedQuality='automatic';
 const restoreScreen=()=>{
  renderer.xr.removeEventListener('sessionend',restoreScreen);
  world.setQuality(savedQuality);
  if(savedQuality==='automatic')world.setBudget(frameBudget.scale);
  refreshDisplay();
 };
 vr=new BelleVR(renderer,scene,camera,terrain,{
  ready:()=>!heroWater?.active&&!locationFollowing&&active&&!scenePreparing&&!race?.active&&!trials?.active&&!coop?.active,pose:()=>core.current,places:()=>[{label:'Jefferson Avenue · bridge start',go:()=>el('restart').click()},...vrPlaces],clear:()=>{clear();core.clearPendingActions();},
  enter:()=>{realLocation?.stopFollow('Avatar follow stopped for VR.');trials?.interrupt();activities?.interrupt('Activities are available in the desktop and touch views. Your records are saved.');fishing?.stop();slide?.cancel();photo?.close();cadillac?.leave();hover?.leaveForTravel();boat?.leave();savedFirst=first;savedQuality=el<HTMLSelectElement>('quality').value;clear();release();document.querySelectorAll<HTMLDialogElement>('dialog[open]').forEach(d=>d.close());paused=false;first=true;zone.hidden=true;world.quality.setDisplayScale('preset',1);world.setQuality('smooth');previous=performance.now();},
  exit:()=>{clear();release();first=savedFirst;paused=true;el('pause').textContent='Resume';zone.hidden=!touch.checked;hero.rider.visible=true;snap=true;previous=performance.now();cameraYaw=0;cameraPitch=.1;
   // The raw session end can precede Three restoring the canvas dimensions.
   if(renderer.xr.isPresenting)renderer.xr.addEventListener('sessionend',restoreScreen);
   else restoreScreen();
   canvas.focus();
  }
 });
 const profileQuery=new URLSearchParams(location.search);
 let localMetalDurations:import('./localMetal.ts').LocalReceipt|undefined;
 // The extra observer is exclusive to the local supplemental desktop trace.
 if(renderProbe&&desktopMetal&&!ipad&&!aaDevice.coarsePointer&&location.protocol==='http:'&&
    ['127.0.0.1','localhost','[::1]'].includes(location.hostname)&&profileQuery.size===3&&
    profileQuery.get('profile')==='1'&&profileQuery.get('locationPerf')==='1'&&profileQuery.get('renderTrace')==='1'){
  try{
   const {localMetal}=await import('./localMetal.ts');
   localMetalDurations=localMetal(renderer,scene,camera,desktopMetal,aaDevice.coarsePointer,renderProbe)?.stats;
  }catch{/* Keep the original trace if the optional module is unavailable. */}
 }
 const submissionProbe=renderProbe?installRenderSubmissionProbe(renderer,scene):undefined;
 const loopProbe=renderProbe?new ManualLoopProbe():undefined;const loopBinding=loopProbe?attachGpuFramePacingProbe(renderer,loopProbe):undefined;
 let rideProfile:RideProfile|null=null;
 const getRideProfile=(mode:string|null)=>rideProfile??=(new RideProfile(()=>({quality:graphics.value,effectiveQuality:world.quality.effective,ultraActive:world.quality.ultraActive,ultraArchitecture:world.ultraTextureStats(),cap,shadowMappingSupported:renderer.shadowMap.enabled,pixelRatio:renderer.getPixelRatio(),adaptiveScale:frameBudget.scale,...(localMetalDurations?{localMetalDurations}:{}),world:world.stats,jetsonBridgeWarmup,batchIndirectUpdates:batchedIndirectUpdateDiagnostics(scene),sharedGeometryBuffers:geometryBuffers?.read(),diagnosticReduction:localPerformanceProbe(),vehicle:cadillac?.riding?(cadillac.variant==='cadillac'?'silver-cadillac':cadillac.variant):hover?.riding?hover.vehicle:boat?.riding?'boat':'onewheel',cadillac:cadillac?.riding?cadillac.diagnostics():null,cockpitDisplay:hover?.cockpitDisplayDiagnostics??null}),{shortRideSeconds:cadillacDiagnostic?150:undefined,build:createRideProfileBuildReader(mode),loopProbe,loopCoverage:()=>loopBinding?.coverage(),sharedValidation,gpuPacing:()=>gpuFramePacingDiagnostics(renderer),submissionCoverage:()=>submissionProbe?.coverage(),resetRenderDiagnostics:()=>{renderProbe?.cancelFrame();submissionProbe?.cancelFrame();}}));
 if(profileQuery.has('profile'))getRideProfile(profileQuery.get('profile'));
 else installRideProfileLauncher(()=>getRideProfile('manual'));
 // The browser map has an explicit geographic origin. Fail closed if its projection changes.
 const locationMapMatches=Array.isArray(data.origin)&&data.origin.length===2&&data.origin.every((v,i)=>Number.isFinite(v)&&Math.abs(v-REAL_LOCATION_ORIGIN[i])<1e-8)&&(data as ParkMap&{axes?:string}).axes===REAL_LOCATION_AXES;
 const locationMapPoints=[...data.island,...data.mainland,...(data.outerIslets??[]).flatMap(i=>i.points)];
 const locationBounds=locationMapPoints.reduce((b,[x,z])=>({minX:Math.min(b.minX,x),maxX:Math.max(b.maxX,x),minZ:Math.min(b.minZ,z),maxZ:Math.max(b.maxZ,z)}),{minX:Infinity,maxX:-Infinity,minZ:Infinity,maxZ:-Infinity});
 const mappedLocation=(x:number,z:number)=>locationMapMatches&&Number.isFinite(x)&&Number.isFinite(z)&&x>=locationBounds.minX&&x<=locationBounds.maxX&&z>=locationBounds.minZ&&z<=locationBounds.maxZ;
 const locationGroundAvailable=(x:number,z:number)=>mappedLocation(x,z)&&terrain.land(x,z)&&!terrain.obstructed(x,z,.4);
 const locationPresentation=new LocationPresentation();
 let locationSavedView={first,yaw:cameraYaw,pitch:cameraPitch,position:camera.position.clone(),quaternion:camera.quaternion.clone(),fov:camera.fov,rootVisible:hero.root.visible,riderVisible:hero.rider.visible,vehicleVisible:hero.vehicle.visible};
 function canFollowLocation(fix:RealLocationFix){
  if(!locationMapMatches)return 'This map uses a different coordinate layout. Avatar follow is unavailable.';
  if(!active||paused||scenePreparing)return 'Start or resume solo exploration before following your location.';
  if(online?.sessionActive)return 'Leave the multiplayer room before following your location.';
  if(cadillac?.riding||cadillac?.exiting||vr?.active||coop?.active||race?.active||trials?.active||activities?.active||fishing?.active||golf?.active||slide?.active||hover?.riding||boat?.riding||photo?.active)return 'Return to solo exploration and exit vehicles and activities first.';
  if(!locationGroundAvailable(fix.x,fix.z))return 'Your location is not on clear mapped ground. The map marker remains available.';
  return null;
 }
 realLocation=new RealLocationPanel({contains:mappedLocation,canFollow:canFollowLocation,reducedMotion:()=>reduced,onOpen:()=>{clear();release();},onFollowChanged:following=>{
  if(following===locationFollowing)return;
  if(following){
   locationSavedView={first,yaw:cameraYaw,pitch:cameraPitch,position:camera.position.clone(),quaternion:camera.quaternion.clone(),fov:camera.fov,rootVisible:hero.root.visible,riderVisible:hero.rider.visible,vehicleVisible:hero.vehicle.visible};
   locationPresentation.begin(core.current);first=false;cameraYaw=0;cameraPitch=.1;
  }else{
   first=locationSavedView.first;cameraYaw=locationSavedView.yaw;cameraPitch=locationSavedView.pitch;
   // Hidden tabs and shader preparation may not render another frame. Restore
   // the parked presentation now, before any other mode can observe follow off.
   locationPresentation.begin(core.current);hero.apply(roadContactPresentation(core.renderPose,terrain.roadContact));
   hero.root.visible=locationSavedView.rootVisible;hero.rider.visible=locationSavedView.riderVisible;hero.vehicle.visible=locationSavedView.vehicleVisible;
   camera.position.copy(locationSavedView.position);camera.quaternion.copy(locationSavedView.quaternion);camera.fov=locationSavedView.fov;camera.updateProjectionMatrix();
  }
  rideProfile?.breakFrameAssociation();renderProbe?.cancelFrame();submissionProbe?.cancelFrame();
  locationFollowing=following;document.body.classList.toggle('location-following',following);clear();release();syncViewLabel();syncTrialControls();zone.hidden=following||!active||!touch.checked;snap=true;resetFrameClock=true;
 }});
 window.addEventListener('pagehide',()=>realLocation?.stop());
 const locationPerformance=createLocationPerformancePanel(()=>({
  active,paused,hidden:document.hidden,focused:renderFocused,preparing:scenePreparing,modal:hasOpenDialog(),
  immersive:!!vr?.active,cooperative:!!coop?.active,reducedScene:localPerformanceProbe(),
  viewportWidth:innerWidth,viewportHeight:innerHeight,devicePixelRatio,renderPixelRatio:renderer.getPixelRatio(),targetFrameCap:cap,reducedMotion:reduced,
  locationState:locationFollowing?'follow':realLocation?.snapshot.status??'off',
 }));
 let pendingTitle:{epoch:AbortSignal;completed:number;revision:number|undefined}|undefined;
 const publishWelcome=()=>{
  if(!prepared&&!graphicsGuard.check(gameGl))return;
  if(!prepared){graphicsGuard.presented(gameGl);prepared=true;startup.ready(destinations.length);graphicsGuard.ready();
   activities?.refreshAvailability();
   trials?.refreshAvailability();
   coop?.refreshAvailability();
  }
 };
 let fpsWindowFrames=0,fpsWindowSeconds=0,displayedFps:number|undefined;
 let profilePlace='';let previous=performance.now(),lastUI=0,lastRender=0,lastMeasurementEligible=false,activeFrames=0,stalledFrames=0,severeFrames=0,longestFrameMs=0;const samples:number[]=[];const target=new T.Vector3(),desired=new T.Vector3(),forward=new T.Vector3();function frame(now:number,xrFrame?:XRFrame){
  if(!graphicsGuard.check(gameGl)){world.riverExploration?.silence();gyroGameplay=false;gyro?.reset();seabreacherReview?.suspendInput?.();return;}
  // Sample menu edges before low-rate title and pause paints. The existing
  // VR, split-screen and race inputs retain sole ownership in their modes.
  const padOff=!renderFocused||document.hidden||!!vr?.active||!!coop?.active||!!race?.active||
   !!gallery.active||!!wintergarden?.active||!!seabreacherReview?.active||!!seabreacherLoading||
   !!riverGallery||!!online?.inputBlocked||scenePreparing||ultraTexturePreparing||starting;
  const padDialog=!padOff&&hasOpenDialog();
  const padMenu=!padOff&&(!active||paused||padDialog);
  if(padOff)islandPad.suspend();
  else if(padMenu)islandPad.navigate(now,padDialog,paused);
  if(gallery.active){previous=now;lastMeasurementEligible=false;rideProfile?.breakFrameAssociation();gyroGameplay=false;return;}
  if(!prepared&&pendingTitle){
   const title=pendingTitle;
   pendingTitle=undefined;
   const queue=gpuFramePacingDiagnostics(renderer);
   // A software title can take seconds to finish after the CPU returns.
   // Publish it only after the same renderer has retired its actual frame.
   if(!xrFrame&&!title.epoch.aborted&&title.epoch===preparationEpoch(renderer)&&
      queue?.installed&&queue.mode==='fence'&&queue.capacity===1&&queue.pendingCallbacks===0&&
      queue.completedCallbacks!==null&&queue.completedCallbacks>title.completed&&
      title.revision===startup.pausedSceneRevision&&title.revision===renderedPausedRevision){
    publishWelcome();
    // ready() updates the menu. Do not submit a duplicate paused island.
    if(title.revision!==undefined)renderedPausedRevision=startup.pausedSceneRevision;
    previous=now;lastMeasurementEligible=false;return;
   }
  }
  gyroGameplay=active&&!seabreacherLoading&&!seabreacherReview?.active&&!wintergarden?.active&&!riverGallery;
  if(swimmer?.wet&&(seabreacherReview?.active||wintergarden?.active||coop?.active)){
   swimmer.tray.hidden=true;document.body.classList.remove('submerged');
  }
 locationPerformance?.check();
  // Loading an optional review owns the same pause as its open modal. Keep
  // the island swimmer and companion at their click-time positions even when
  // the module download takes several frames, and never charge that gap to play.
  if(seabreacherLoading){previous=now;lastMeasurementEligible=false;rideProfile?.breakFrameAssociation();return;}
  if(wintergarden?.active){
   lastMeasurementEligible=false;
   if(document.hidden||!renderFocused){previous=now;return;}
   if(resetFrameClock){previous=now;resetFrameClock=false;}
   // Keep the scheduled cadence across paints; movement uses actual elapsed time.
   const interiorSlot=rideFrameSlot(now,lastRender,cap);
   if(interiorSlot===null)return;
   const interiorDt=Math.min(.05,Math.max(0,(now-previous)/1000));
   previous=now;lastRender=interiorSlot;
   wintergarden.frame(renderer,interiorDt,world.sky.nightAmount.value,reduced);
   lastInteriorFrame=now;
   return;
  }
  dashboardRadio.sync(cadillac,first&&!blocked()&&!photo?.active&&!seabreacherReview?.active);
  if(seabreacherReview?.active){
   mirrors.dispose();
   lastMeasurementEligible=false;
   const sub=document.getElementById('river-pilot');
   radio.setTrunkSpeaker(null);
   radio.update(!!sub,document.hidden||!renderFocused||!!sub?.querySelector('dialog[open]'),false,false,true,sub??undefined);
   if(document.hidden||!renderFocused){seabreacherReview.suspendInput?.();previous=now;return;}
   if(resetFrameClock){previous=now;resetFrameClock=false;}
   const reviewSlot=rideFrameSlot(now,lastRender,cap);
   if(reviewSlot===null)return;
   const reviewDt=Math.min(.05,Math.max(0,(now-previous)/1000));
   previous=now;lastRender=reviewSlot;
   seabreacherReview.frame(renderer,reviewDt,reduced);
   const aquaticPaused=!!sub?.querySelector('dialog[open]')||!!document.querySelector('.graphics-recovery[open]');
   if(aquaticPaused)world.riverExploration?.silence();
   const aquaticAudio=world.riverExploration?.audioFrame();
   // Both Detroit Rise and Sea Creature have enclosed cabins even on the surface.
   natureAudio.update(aquaticAudio?.x??core.current.x,aquaticAudio?.z??core.current.z,false,!!sub&&!aquaticPaused&&(aquaticAudio?.playing??true),world.sky.hour,true);
   startup.presented(canvas);
   return;
  }
 // Keep the actual first island frame. A paused flyover redraws on Next,
 // resize and return to the title. Starting a ride always resumes rendering.
 const pausedRevision=softwareStartup?startup.pausedSceneRevision:undefined;
 if(softwareStartup&&pauseSoftwareStartupScene(softwareStartup,prepared,active||starting,startup.pickerOpen,!!vr?.active,pausedRevision!==undefined&&renderedPausedRevision===pausedRevision)){
  previous=now;lastMeasurementEligible=false;return;
 }
 if(scenePreparing||ultraTexturePreparing||(document.hidden&&!vr?.active)){previous=now;lastMeasurementEligible=false;rideProfile?.breakFrameAssociation();return;}const resetMeasurementFrame=resetFrameClock;if(resetFrameClock){previous=now;lastMeasurementEligible=false;rideProfile?.breakFrameAssociation();resetFrameClock=false;}const overlay=paused||hasOpenDialog();if(!active||overlay||!renderFocused)rideProfile?.breakFrameAssociation();const frameCap=sceneFrameCap(cap,active,overlay,renderFocused);
 const slot=vr?.active?now:rideFrameSlot(now,lastRender,frameCap);
 if(slot===null)return;
 const measureFrame=active&&!overlay&&renderFocused;const eligibleFrame=measureFrame&&lastMeasurementEligible;lastMeasurementEligible=measureFrame;const cpuStart=performance.now();const elapsed=(now-previous)/1000;previous=now;lastRender=slot;clock+=Math.min(elapsed,.1);const dt=Math.min(elapsed,.05);world.sky.observeFrame(elapsed*1000,eligibleFrame&&!coop?.paused);const budgetChanged=graphics.value==='automatic'&&!vr?.active&&frameBudget.sample(elapsed,cap,eligibleFrame);world.sky.tick(dt,!!online?.online||(active&&!paused&&!coop?.paused&&!hasOpenDialog()&&(!vr?.active||!vr.suspended)),reduced);
 // One weather/water frame is shared by vessel contact and every render view.
 if(DETROIT_RIVER_REALISM_ENABLED)updateDetroitRiverPresentation(scene,clock,reduced,!overlay&&renderFocused&&!coop?.paused&&!online?.inputBlocked&&(!vr?.active||!vr.suspended));
 // Apply adaptive quality first so geometry and contact use the same flat/wave mode.
 if(budgetChanged)world.setBudget(frameBudget.scale);
 if(ipad){
  const tabletFlight=!!hover?.riding&&(hover.vehicle==='jetson'||hover.vehicle==='hoverbike')&&!vr?.active&&!coop?.active;
  world.quality.setTabletFlightView(tabletFlight);
  scene.userData.tabletFlightView=camera.userData.tabletFlightView=tabletFlight&&world.quality.effective==='high';
  if(hover)hover.tabletFlightView=tabletFlight;
 }
 weather?.update(dt,{running:active&&!paused&&!coop?.paused&&!hasOpenDialog()&&!document.hidden&&renderFocused&&!scenePreparing&&!online?.inputBlocked&&(!vr?.active||!vr.suspended),reducedMotion:reduced,quality:world.quality.effective,xr:renderer.xr.isPresenting,night:world.sky.nightAmount.value});
 const riverGalleryFrame=!!(riverGallery&&active&&!blocked()&&!locationFollowing&&!online?.online&&!photo?.active&&!hover?.riding&&!cadillac?.riding&&!boat?.riding&&!slide?.active&&!golf?.active&&!fishing?.active&&!vr?.active&&!trials?.active&&renderFocused&&riverGallery.place());
 if(!coop?.active&&!race?.active)prepareDisplayedWaterFrame(scene,camera,clock);
 coop?.refreshAvailability();
 wheelLook.legs.visible=false;
 if(coop?.active){
  syncCadillacSound(dt);
  rideProfile?.breakFrameAssociation();
  const pairPose=coop.update(dt,now,paused||!renderFocused);hero.root.visible=false;
  world.contactVehicle(null);world.waterVehicle(null);companion.update(core.current,0,false,false);if(photo)photo.carried.visible=false;
  mirrors.dispose();
  coop.render(renderer,world,clock);
  const sounding=!coop.paused&&!paused&&renderFocused&&!document.hidden&&!hasOpenDialog();
  belleAudio.update(pairPose,{active:sounding,wheel:false},now);updateSpatialListener(false);natureAudio.update(pairPose.x,pairPose.z,false,sounding,world.sky.hour);
  startupMetrics.sample(performance.now()-cpuStart,Number(document.getElementById('coop-overlay')?.dataset.drawCalls??renderer.info.render.calls),renderer.info.memory.textures,renderer.info.memory.geometries,renderer.info.programs?.length??0,measureFrame&&!coop.paused);lastMeasurementEligible=measureFrame&&!coop.paused;return;
 }
 // Keep analogue values separate from persistent touch and keyboard state.
 // A press is consumed once, on an eligible frame, even at a lower FPS cap.
 const playerControl=!padOff&&!padMenu&&!inputCaptureBlocked()&&!photo?.active&&!slide?.active&&!sunsetPreview?.showcase;
 if(!playerControl&&!padOff&&!padMenu)islandPad.suspend();
 const pad=playerControl?islandPad.drive(dt):undefined;
 const stickThrottle=throttle+(pad?.throttle??0),stickSteer=steer+(pad?.steer??0);
 const locationPoint=realLocation?.update(dt)??null;race?.update(dt,now);if(heroWater?.active&&(cadillac?.riding||hover?.riding||boat?.riding||slide?.active||race?.active||coop?.active||vr?.active))heroWater.reset();const swimmingHandled=heroWater?.update(dt,{throttle:stickThrottle+(keys.has('KeyW')||keys.has('ArrowUp')?1:0)-(keys.has('KeyS')||keys.has('ArrowDown')?1:0),steer:stickSteer+(keys.has('KeyD')||keys.has('ArrowRight')?1:0)-(keys.has('KeyA')||keys.has('ArrowLeft')?1:0),run:keys.has('ShiftLeft')||!!hud?.running||!!pad?.boost},active&&!blocked()&&renderFocused&&!document.hidden&&!photo?.active&&!hover?.riding&&!cadillac?.riding&&!boat?.riding&&!slide?.active&&!vr?.active)??false;let pose=core.renderPose;const vrActions=vr?.active?vr.poll(xrFrame):null;if(vr?.active){if(!vr.suspended){const input={...vrActions};if(input.recover||input.reset)input.reset=prepareIslandRecovery(core,terrain);const result=core.advance(dt,input);pose=result.pose;vr.consumed(result.steps);}}else if(!swimmingHandled&&!cadillac?.riding&&!blocked()&&!photo?.active&&!hover?.riding&&!boat?.riding&&!slide?.active){const walkingInput={throttle:hud?.held.has('brake')?(core.current.footBlend>.5?0:brakeThrottle(core.current.speed)):stickThrottle+(keys.has('KeyW')||keys.has('ArrowUp')?1:0)-(keys.has('KeyS')||keys.has('ArrowDown')?1:0),steer:stickSteer+(keys.has('KeyD')||keys.has('ArrowRight')?1:0)-(keys.has('KeyA')||keys.has('ArrowLeft')?1:0),swimVertical:(swimmer?.vertical??0)+(pad?.lift??0)+Number(keys.has('KeyQ'))-Number(keys.has('KeyE')),crouch:false,hop,hopHeld:keys.has('Space')||!!hud?.held.has('hop')||!!pad?.primary,reset:recover&&prepareIslandRecovery(core,terrain),trick:0,dismount:mount,recover,run:keys.has('ShiftLeft')||!!hud?.running||!!pad?.boost};
  const advanceRider=()=>swimmer?swimmer.advance(core,dt,walkingInput,canSwim()):core.advance(dt,walkingInput);
  pose=(probes?probes.advance(advanceRider):advanceRider()).pose;
  hop=recover=mount=false;}if(cadillac?.riding){
    if(!blocked()&&!photo?.active&&renderFocused){
      if(recover){cadillac.start();recover=false;snap=true;}
      const forward=stickThrottle+cadillacDriveHud.throttle+Number(keys.has('KeyW')||keys.has('ArrowUp'))-Number(keys.has('KeyS')||keys.has('ArrowDown'));
      const turn=stickSteer+cadillacDriveHud.steering+Number(keys.has('KeyD')||keys.has('ArrowRight'))-Number(keys.has('KeyA')||keys.has('ArrowLeft'));
      const touchBrake=!!hud?.held.has('brake');
      const handbrake=keys.has('Space')||!!pad?.primary||(touchBrake&&forward>.3);
      cadillac.update(dt,{gas:Math.max(0,forward),brake:Math.max(-forward,touchBrake&&!handbrake?1:0),steer:turn,handbrake},world.sky.nightAmount.value,reduced,keys,cadillacDriveHud.hydraulicDirection);
      if(cadillac.exitReady){const exit=cadillac.sim.exitPoint();if(exit){jump(exit.x,exit.z,exit.heading);core.advance(1/60,{dismount:true,instantDismount:true});pose=core.current;}}
    }
    if(cadillac.riding){const p=cadillac.sim.pose;pose={...pose,x:p.x,y:p.y,z:p.z,headingY:p.heading,speed:p.speed,groundPitch:p.pitch,groundRoll:p.roll};}
  }
  sunsetPreview?.sync();hover?.update(dt,!blocked()&&!photo?.active&&!sunsetPreview?.showcase,clock,pad);boat?.update(dt,!blocked()&&!photo?.active,clock,reduced,pad);world.boatWake(boat?.wake??null);world.waterVehicle(hover?.riding?hover.sim.pose:null);if(hover?.riding){const hp=hover.sim.pose;pose={...pose,x:hp.x,y:hp.y,z:hp.z,headingY:hp.heading,speed:hp.speed,groundPitch:hp.pitch,groundRoll:hp.roll};}if(boat?.riding){const bp=boat.sim.pose;pose={...pose,x:bp.x,y:bp.y,z:bp.z,headingY:bp.heading,speed:bp.speed};}const slidePose=slide?.update(dt,!cadillac?.riding&&!blocked()&&!photo?.active&&!hover?.riding);if(slidePose)pose=slidePose;if(slide?.active){hop=recover=mount=false;}const manualPose=pose;world.observeStagedActor?.(manualPose,first);const trialPose:TrialPose={x:pose.x,y:pose.y,z:pose.z,heading:pose.headingY,vehicle:hover?.riding?'hoverbike':'onewheel',onFoot:!hover?.riding&&pose.footBlend>.05,pitch:hover?.riding?hover.sim.pose.pitch:pose.wheelPitch,roll:hover?.riding?hover.sim.pose.roll:pose.groundRoll*.25-pose.rollAngle};trials?.update(elapsed,trialPose,now);const simEnd=performance.now();
  // GPS affects only the local on-foot display. Simulated vehicle state,
  // online messages, progress and located diagnostics keep the manual pose.
  if(locationPoint){
   const displayPose=locationGroundAvailable(locationPoint.x,locationPoint.z)?locationPresentation.update(locationPoint,terrain.height(locationPoint.x,locationPoint.z),dt):null;
   if(displayPose)pose=displayPose;else realLocation?.stopFollow('Avatar follow paused because mapped ground is unavailable.');
  }
  wintergardenExterior.visible=active&&Math.hypot(pose.x-WINTERGARDEN_DOOR.x,pose.z-WINTERGARDEN_DOOR.z)<840;
  updateWintergardenEntry();
  gallery.update(dt);galleryBlock.updateLighting(world.sky.nightAmount.value);
  const districtDelta=blocked()?0:dt;
  jeffersonDistrict.update(districtDelta,world.sky.nightAmount.value,reduced,pose.x,pose.z);
  districtPeople.update(districtDelta,reduced,pose.x,pose.z,camera);
  swimmer?.update(pose,blocked()?0:dt,canSwim(),!blocked()&&!photo?.active);
  // The companion may follow the local GPS presentation. Online messages,
  // saved progress and the authoritative ride simulation still use manualPose.
  // Once local location has influenced wildlife, this session cannot export
  // wildlife coordinates through the optional acceptance-evidence hook.
  if(WILDLIFE_PREVIEW){
   if(locationFollowing)wildlifeLocationPrivate=true;
   if(companionLocationFollowing!==locationFollowing){companion.relocate(locationFollowing?pose:manualPose);companionLocationFollowing=locationFollowing;}
  }
  const companionPose=WILDLIFE_PREVIEW&&locationFollowing?pose:slide?.active?core.current:manualPose;
  const localCompanionRunning=WILDLIFE_PREVIEW&&locationFollowing?active&&!scenePreparing&&!paused&&!online?.inputBlocked&&!hasOpenDialog()&&!trials?.active&&!golf?.active&&!race?.active&&!fishing?.active&&!coop?.active:!blocked();
  companion.update(companionPose,dt,active&&!vr?.active&&(WILDLIFE_PREVIEW||!locationFollowing),localCompanionRunning&&renderFocused&&!document.hidden,!!cadillac?.riding||!!boat?.dogAboard,swimmer?.wet??false);
  // The seated clone owns character presentation during a Cadillac ride.
  const swimmingView=!!heroWater?.active&&!locationFollowing;
  if(!cadillac?.riding){if(swimmingView)hero.apply(pose);else hero.apply(!hover?.riding&&!boat?.riding&&!slide?.active&&!race?.active?roadContactPresentation(pose,terrain.roadContact):pose);}
  swimmer?.animate(hero,pose);
  if(!locationFollowing)heroWater?.present();
  if(locationFollowing)hero.vehicle.visible=false;
  const unicycleActive=active&&!riverGalleryFrame&&!locationFollowing&&!vr?.active&&!swimmingView&&!swimmingWet()&&!cadillac?.riding&&!boat?.riding&&!hover?.riding&&!slide?.active&&!race?.active&&!golf?.active&&!fishing?.active&&!photo?.active;
  if(unicycleActive&&!blocked()&&!pose.footMode&&!pose.crashMotion){
   const tilt=Number(keys.has('PageDown'))-Number(keys.has('PageUp'));
   if(tilt)cameraPitch=T.MathUtils.clamp(cameraPitch+tilt*dt*1.5,-1.25,LOOK_FULL);
  }
  const lookWeight=unicycleLookWeight(unicycleActive,pose,cameraPitch);
  wheelLook.aim(hero,lookWeight,first);
  world.contactVehicle(!cadillac?.riding&&active&&!race?.active&&!slide?.active?(hover?.riding?{...hover.sim.pose,vehicle:'hoverbike'}:pose.footBlend<.5?{x:pose.x,y:pose.y,z:pose.z,heading:pose.headingY,vehicle:'onewheel'}:null):null);slide?.present();if(online){const car=cadillac?.riding?cadillac:undefined,flight=!car&&hover?.riding?hover:undefined;online.update({pose:manualPose,...(!car&&hover?.riding?hover.vehicleTelemetry:undefined),vehicle:car?.variant??flight?.vehicle??'onewheel',pilot:flight?.selection.pilot,livery:flight?.selection.livery,...(car?{cadillac:car.networkState,brake:car.sim.braking}:{}),mode:flight?'hover':slide?.active?'slide':'ride',seat:slide?.active?slide.motion.seat:0,active:active&&!locationFollowing});remoteRiders.update(online,now,manualPose.x,manualPose.z);}const presentationEnd=performance.now();hero.rider.visible=!vr?.active;if(riverGalleryFrame){hero.root.visible=false;world.update(clock,camera.position.x,camera.position.z,camera,true,false);}else if(vr?.active){hero.root.visible=true;vr.update(pose,dt);world.update(clock,pose.x,pose.z,camera,!paused&&!hasOpenDialog());}else if(!active){hero.root.visible=false;const shot=SUNSET_REFERENCE?{index:0,position:[60,35,1488],target:[-300,-18,1550]}:startup.camera(Math.min(elapsed,.08),camera.aspect);world.sky.previewShot(shot.index);camera.position.fromArray(shot.position);camera.lookAt(new T.Vector3().fromArray(shot.target));if(camera.fov!==52){camera.fov=52;camera.updateProjectionMatrix();}world.update(clock,camera.position.x,camera.position.z,camera,true,false);}else if(race?.active){hero.root.visible=true;}else if(golf?.active){hero.root.visible=false;golf.update(dt,camera,!overlay&&!online?.inputBlocked);world.update(clock,pose.x,pose.z,camera,!overlay);}else if(cadillac?.riding){hero.root.visible=false;cadillac.camera(camera,first,cameraYaw,cameraPitch,dt,snap||reduced,activeThirdView(),cadillacDriveHud.seat);snap=false;world.update(clock,pose.x,pose.z,camera,!overlay);}else if(boat?.riding){hero.root.visible=false;boat.camera(camera,first,cameraYaw,cameraPitch,dt,snap||reduced,activeThirdView());snap=false;world.update(clock,pose.x,pose.z,camera,!overlay);}else if(hover?.riding){hero.root.visible=false;hover.camera(camera,sunsetPreview?.showcase?false:first,cameraYaw,cameraPitch,dt,snap||reduced,!!photo?.active,reduced,sunsetPreview?.showcase?'chase':activeThirdView());sunsetPreview?.update();snap=false;world.update(clock,pose.x,pose.z,camera,!paused&&!hasOpenDialog());}else{hero.root.visible=!first||wheelLook.legs.visible;
   const yaw=pose.headingY+cameraYaw+(slide?.active?.65:0);forward.set(Math.sin(yaw),0,Math.cos(yaw));target.set(pose.x,pose.y+(swimmingView?heroWater!.eyeHeight:slide?.active&&slide.motion.seat>.1?1.0:pose.footBlend > .5?1.55:1.8),pose.z);
   if(!first&&pose.crashMotion&&!slide?.active){
    target.x+=pose.crashLateral*Math.cos(pose.headingY)+pose.crashForward*Math.sin(pose.headingY);
    target.z+=pose.crashForward*Math.cos(pose.headingY)-pose.crashLateral*Math.sin(pose.headingY);
    target.y-=.54*pose.crashContact;
   }
   if(!first&&!slide?.active)target.y-=.4;const inAquarium=!!data.aquarium&&aquariumInside(data.aquarium,pose.x,pose.z);const inDossin=!!data.dossin&&dossinInside(data.dossin,pose.x,pose.z);const inYacht=yachtInside(pose.x,pose.z);const indoors=inYacht||inDossin||inAquarium||(!!data.conservatory&&greenhouseInside(data.conservatory,pose.x,pose.z));const framing=cameraFraming(first||indoors||swimmingView?'chase':activeThirdView());const viewFov=60+framing.fovDelta;if(camera.fov!==viewFov){camera.fov=viewFov;camera.updateProjectionMatrix();}if(first){desired.copy(target);target.addScaledVector(forward,15);target.y-=Math.tan(cameraPitch)*15;
    wheelLook.frame(desired,target,forward,lookWeight);
   }else{desired.copy(target).addScaledVector(forward,(slide?.active?-2.5:indoors?-3:-4.8)*framing.distanceScale);desired.x+=Math.cos(yaw)*framing.side;desired.z-=Math.sin(yaw)*framing.side;desired.y+=(slide?.active?.3+Math.min(.15,cameraPitch):indoors?.6+cameraPitch:1.4+cameraPitch*3)+framing.heightDelta;desired.y=Math.max(desired.y,swimmingView?(heroWater!.cameraFloor(desired.x,desired.z)??terrain.height(desired.x,desired.z,pose.y))+.65:(swimmer?.cameraFloor(desired.x,desired.z,pose.y)??terrain.height(desired.x,desired.z,pose.y)+.65));}if(!first&&inAquarium&&data.aquarium){const dir=desired.clone().sub(target),length=dir.length();dir.normalize();const hit=aquariumRay(data.aquarium,target,dir,length,.18);if(hit!==null)desired.copy(target).addScaledVector(dir,Math.max(.15,hit-.22));}if(!first&&inDossin&&data.dossin){const dir=desired.clone().sub(target),length=dir.length();dir.normalize();const hit=dossinRay(data.dossin,target,dir,length,.18);if(hit!==null)desired.copy(target).addScaledVector(dir,Math.max(.15,hit-.22));}if(!first&&inYacht){const dir=desired.clone().sub(target),length=dir.length();dir.normalize();const hit=yachtRay(target,dir,length,.18);if(hit!==null)desired.copy(target).addScaledVector(dir,Math.max(.15,hit-.22));}if(!first){const dir=desired.clone().sub(target),length=dir.length();dir.normalize();const hit=terrain.raycastCamera(target,dir,length,.16);if(hit!==null)desired.copy(target).addScaledVector(dir,Math.max(.15,hit-.2));}camera.position.lerp(desired,snap||reduced?1:1-Math.exp(-dt*12)*(first?1-lookWeight:1));
   if(first&&lookWeight>0)wheelLook.orient(camera,target,forward,lookWeight);else camera.lookAt(target);
   hero.rider.visible=!first&&camera.position.distanceTo(target)>.85;snap=false;world.update(clock,pose.x,pose.z,camera,!paused&&!hasOpenDialog());}fishing?.update(dt,camera,active&&!paused&&!vr?.active&&!online?.inputBlocked&&!hasOpenDialog());syncCadillacSound(dt);updateSpatialListener(active&&!paused&&!race?.active&&!vr?.active&&!coop?.active&&!scenePreparing&&!hasOpenDialog()&&renderFocused&&!document.hidden&&!online?.inputBlocked);belleAudio.update(pose,{active:active&&!scenePreparing&&!paused&&renderFocused&&!document.hidden&&!online?.inputBlocked&&!hasOpenDialog()&&(!vr?.active||!vr.suspended),wheel:!locationFollowing&&!cadillac?.riding&&!boat?.riding&&!hover?.riding&&!slide?.active&&!race?.active&&!fishing?.active&&!photo?.active&&!trials?.inputLocked,radioPlaying:radio.playing,
   car:cadillac?.riding&&!photo?.active?{
    ignition:cadillac.audioIgnition,engine:cadillac.sim.engine,signal:cadillac.road?.lamps.x?(cadillac.road.motion.z<.5?1:-1):0,
    cadillac:cadillac.variant==='cadillac'||cadillac.variant==='hydraulic-cadillac',
    chrysler:cadillac.variant.startsWith('chrysler'),gear:cadillac.sim.gear,
    braking:cadillac.sim.braking,skid:cadillac.sim.skid,spin:cadillac.sim.wheelspin,
    speed:cadillac.sim.pose.speed,throttle:cadillac.audioThrottle
   }:undefined,hydraulics:cadillac?.riding&&!photo?.active?cadillac.switchHydraulics?.audio:undefined,boat:boat?.riding&&!photo?.active?{...boat.sim.telemetry,speed:boat.sim.pose.speed,hydroplane:boat.sim.kind==='hydroplane'}:undefined},now);golf?.proximity(pose.x,pose.z,active&&!blocked()&&!photo?.active&&!hover?.riding&&!boat?.riding);radio.update(active&&!vr?.active,paused||hasOpenDialog(),!!hover?.riding&&(hover.sim.hazard||hover.sim.collision),!!hover?.riding&&first&&!photo?.active,!!cadillac?.riding||!!hover?.riding||!!boat?.riding||pose.footBlend<.5);photo?.update(camera,active&&!locationFollowing&&!vr?.active&&!paused,hover?.riding?(hover.riderObject??hero.rider):hero.rider,now);activities?.update(elapsed,{x:manualPose.x,y:manualPose.y,z:manualPose.z,speedMps:manualPose.speed,onFoot:!hover?.riding&&manualPose.footBlend>.95,ride:hover?.riding?'hoverbike':'onewheel',height:Math.max(0,manualPose.y-terrain.height(manualPose.x,manualPose.z))},now);if((slide?.active||fishing?.active||race?.active)&&photo)photo.carried.visible=false;
  const underwater=swimmer?.optics(camera,reduced)??(swimmingView&&heroWater!.underwater);
  natureAudio.update(pose.x,pose.z,!!(yachtInside(pose.x,pose.z)||(data.aquarium&&aquariumInside(data.aquarium,pose.x,pose.z))||(data.dossin&&dossinInside(data.dossin,pose.x,pose.z))||(data.conservatory&&greenhouseInside(data.conservatory,pose.x,pose.z))),active&&!paused&&!hasOpenDialog()&&(!vr?.active||!vr.suspended),world.sky.hour,underwater);
  if(!active||race?.active||photo?.active||vr?.active)mirrors.bind();
  else if(cadillac?.riding)mirrors.bind();
  else if(boat?.riding)mirrors.bind(boat.mirrorRoot,boat.mirrorKind);
  else if(hover?.riding&&hover.vehicle!=='corleo')mirrors.bind(hover.visualModel,hover.vehicle);
  else mirrors.bind();
  const worldEnd=performance.now();renderProbe?.beginFrame(!!rideProfile?.enabled&&eligibleFrame&&!locationFollowing);submissionProbe?.beginFrame(!!rideProfile?.enabled&&eligibleFrame&&!locationFollowing);const locationRenderStart=locationPerformance?performance.now():worldEnd;try{if(race?.active)race.render(renderer,world,clock);else if(photo)photo.render(renderer,camera,now,heroOptics?()=>heroOptics.render(renderer,camera,()=>renderer.render(scene,camera)):undefined);else if(heroOptics)heroOptics.render(renderer,camera,()=>renderer.render(scene,camera));else renderer.render(scene,camera);
  if(active&&!paused&&!race?.active&&!photo?.active&&!vr?.active&&!locationFollowing&&!slide?.active&&!golf?.active&&!fishing?.active&&!hasOpenDialog()&&!cadillac?.trunkView){
   if(cadillac?.riding)drawMirrors(renderer,scene,pose,cadillac.variant==='cadillac'||cadillac.variant==='hydraulic-cadillac'?'cadillac':'car',3.35,1.22);
   else if(!heroWater?.active)mirrors.draw(renderer,scene,camera,pose,false,now);
  }
  }catch(error){submissionProbe?.cancelFrame();renderProbe?.cancelFrame();throw error;}finally{swimmer?.submerged.end()}const renderEnd=performance.now();locationPerformance?.rendered(renderEnd,renderEnd-locationRenderStart);if(softwareStartup)renderedPausedRevision=!active&&!vr?.active?pausedRevision:undefined;const submissionFrame=submissionProbe?.finishFrame();startupMetrics.sample(renderEnd-cpuStart,renderer.info.render.calls,renderer.info.memory.textures,renderer.info.memory.geometries,renderer.info.programs?.length??0,measureFrame&&!blocked());if(riverGalleryFrame)riverGallery?.rendered();
  startup.presented(canvas);
  if(!prepared){
   const queue=softwareStartup&&!xrFrame?gpuFramePacingDiagnostics(renderer):null;
   if(queue?.installed&&queue.mode==='fence'&&queue.capacity===1&&queue.completedCallbacks!==null){
    if(!graphicsGuard.check(gameGl))return;
    // The animation loop submits its own fence immediately after this draw.
    pendingTitle={epoch:preparationEpoch(renderer),completed:queue.completedCallbacks,revision:pausedRevision};
   }else publishWelcome();
  }
  if(eligibleFrame&&!blocked()){samples.push(elapsed*1000);activeFrames++;fpsWindowFrames++;fpsWindowSeconds+=elapsed;if(elapsed>.25)stalledFrames++;if(elapsed>2)severeFrames++;longestFrameMs=Math.max(longestFrameMs,elapsed*1000);}if(samples.length>1800)samples.shift();if(now-lastUI>300){lastUI=now;
    if(fpsWindowSeconds>0){
     displayedFps=Math.round(fpsWindowFrames/fpsWindowSeconds);
     fpsWindowFrames=0;fpsWindowSeconds=0;
    }
    cadillacControls.refresh();cadillacDriveHud.refresh();firstRide.update(manualPose.x,manualPose.z,destination,active&&!locationFollowing&&!paused&&!vr?.active&&!coop?.active&&!race?.active&&!trials?.active);syncViewLabel();refreshSkySettings();paintOverview(pose.x,pose.z,pose.headingY,!online?.sessionActive&&!coop?.active&&!race?.active&&!trials?.active);el('speed').innerHTML=speedMph(pose.speed)+' <small>MPH</small>';hud?.mode(pose.footBlend>.5);syncTrialControls();el<HTMLButtonElement>('hop').disabled=locationFollowing||!!slide?.active;
    const doorButton=el('hop');if(cadillac?.riding){el('ride-mode').textContent=cadillac.label+' · '+cadillac.sim.gear;el('mount-label').textContent='Exit';el('mount').setAttribute('aria-label','Exit parked Cadillac (F)');doorButton.querySelector('span')!.textContent=cadillac.hydraulics?'Hydraulics':'Door';doorButton.setAttribute('aria-label',cadillac.hydraulics?'Cadillac hydraulics controls':'Open or close parked driver door (E)');el('hint').textContent=cadillac.hydraulics?'WASD drive · S brake/reverse · Keypad 8/2 raise/lower · Hydraulics for more · V view':'WASD drive · S brake/reverse · E driver door · T trunk · 1/2 rear doors · C trunk view · V view';el('hover-enter').setAttribute('disabled','');}else if(/driver door|Cadillac hydraulics/.test(doorButton.getAttribute('aria-label')??'')){doorButton.querySelector('span')!.textContent='Hop';doorButton.setAttribute('aria-label','Hop (Space)');}
    const nearest=destinations.reduce((a,b)=>Math.hypot(a.x-pose.x,a.z-pose.z)<Math.hypot(b.x-pose.x,b.z-pose.z)?a:b);el('place').textContent=yachtRoom(pose.x,pose.z)||(data.dossin&&dossinRoom(data.dossin,pose.x,pose.z))||(data.aquarium&&(aquariumRoom(data.aquarium,pose.x,pose.z)||(Math.hypot(pose.x-aquariumWorld(data.aquarium,0,-38).x,pose.z-aquariumWorld(data.aquarium,0,-38).z)<13?'Aquarium · North entrance':null)))||(data.conservatory&&greenhouseRoom(data.conservatory,pose.x,pose.z))||(data.conservatory&&Math.hypot(pose.x-data.conservatory.center[0],pose.z-data.conservatory.center[1])<35?'Conservatory · West entrance':Math.hypot(pose.x,pose.z)<210?'Jefferson Avenue · Bridge approach':terrain.bridge(pose.x,pose.z).active?'MacArthur Bridge':(districtName(pose.x,pose.z)??beachPlace(pose.x,pose.z)??nearest.name));if(!locationFollowing)profilePlace=el('place').textContent||'';const districtLabel=districtName(pose.x,pose.z);el('district-title').textContent=districtLabel?.startsWith('Elmwood')?'ELMWOOD':districtLabel?.startsWith('Downtown')?'DOWNTOWN DETROIT':districtLabel?'SWOOP DETROIT':'BELLE ISLE';el('destination').textContent=destination?destination.name+' · '+Math.round(Math.hypot(destination.x-pose.x,destination.z-pose.z))+' m':destinations.length+' places · Greater Detroit guide';referenceHud?.update(pose,active&&!sunsetPreview?.showcase&&!photo?.active&&!vr?.active&&!race?.active&&!coop?.active,destination??undefined,el('place').textContent||'',!!trials?.active);const flightPanelFactor=flightHudBackdropFactor(pose.speed,!!hover?.riding,paused||overlay||!!coop?.active);document.body.style.setProperty('--belle-flight-hud-alpha',(.87*flightPanelFactor).toFixed(3));const s=samples.slice().sort((a,b)=>a-b),diagnostic=el('profile');Object.assign(diagnostic.dataset,{quality:graphics.value,effectiveQuality:world.quality.effective,adaptiveScale:String(world.quality.scale),frameCap:String(cap),activeFrames:String(activeFrames),stalledFrames:String(stalledFrames),severeFrames:String(severeFrames),longestFrameMs:longestFrameMs.toFixed(1),pixelRatio:renderer.getPixelRatio().toFixed(3),programs:String(renderer.info.programs?.length??0),sampleCount:String(s.length),frameP50Ms:s.length?s[Math.floor(s.length*.50)].toFixed(2):'',frameP95Ms:s.length?s[Math.min(s.length-1,Math.floor(s.length*.95))].toFixed(2):'',frameP99Ms:s.length?s[Math.min(s.length-1,Math.floor(s.length*.99))].toFixed(2):'',drawCalls:String(renderer.info.render.calls),triangles:String(renderer.info.render.triangles),textures:String(renderer.info.memory.textures),geometries:String(renderer.info.memory.geometries)});diagnostic.textContent=displayedFps===undefined?'':displayedFps+' FPS · '+renderer.info.render.calls+' draws · '+(world.quality.ultraActive?'ultra':world.quality.effective)+' · '+stalledFrames+' long stalls'+(rideProfile?.shortStatus?' · '+rideProfile.shortStatus:'');}
  // A clock reset deliberately renders with zero simulation time. It is a
  // measurement boundary, not a malformed captured interval. Keep every
  // subsequent interval (including long stalls and invalid real samples).
  if(!resetMeasurementFrame)rideProfile?.sample(elapsed,[simEnd-cpuStart,presentationEnd-simEnd,worldEnd-presentationEnd,renderEnd-worldEnd,performance.now()-renderEnd],renderer.info.render.calls,renderer.info.render.triangles,renderer.info.memory.textures,renderer.info.memory.geometries,manualPose.x,manualPose.z,manualPose.speed,profilePlace,eligibleFrame&&!blocked()&&!locationFollowing,renderProbe?.finishFrame(),submissionFrame);}
 // Hidden tabs may suspend animation frames entirely; do not charge that gap to a delivery.
 // An already-issued animation timestamp can precede this event's performance.now().
 // Reanchor on the next animation callback so a boundary cannot create negative dt.
 const breakMeasurementInterval=()=>{resetFrameClock=true;lastMeasurementEligible=false;rideProfile?.breakFrameAssociation();};
 // This document can resume from the back/forward cache after pagehide.
 // Keep its modal observer for the same lifetime as the visibility listeners.
 observeModalMeasurementBoundaries(document,()=>{
  breakMeasurementInterval();locationPerformance?.modalBoundary();
 });
 document.addEventListener('visibilitychange',breakMeasurementInterval);
 window.addEventListener('focus',breakMeasurementInterval);

 renderer.setAnimationLoop(frame);
}
// Give the title a painted frame before building the geographic scene.
requestAnimationFrame(()=>requestAnimationFrame(()=>{void boot().finally(()=>loadingSpan.abort()).catch(e=>{graphicsGuard.ready();console.error(e);startup.error(e instanceof Error?e.message:String(e));});}));
