import {forestClearings,type ForestClearing} from './forestDeer.ts';
import {addWoodsideBank} from './woodsideBank.ts';
import {consumeAnimatedShadowUpdate} from '../../runtime/ride-core/src/shadowBudget.ts';
import {dressSunsetGround} from './sunsetGround.ts';
import {addReferenceSkyline} from './referenceSkyline.ts';
import {addBoatClub} from './boatClubScene.ts';
import {addWaterfrontSkyline} from './waterfrontSkyline.ts';
import {batchStaticGround} from './staticGroundBatch.ts';
import {landmarkDisplayRange} from './landmarkRange.ts';
import {addWaterfront} from './waterfrontScene.ts';
import {LandmarkDetail} from './landmarkDetail.ts';
import {batchStaticArchitecture} from './staticArchitectureBatch.ts';
import {cullMacArthurSpans,type MacArthurUvReceipt} from './macArthurSpanCulling.ts';
import {addCoastGuard} from './coastGuard.ts';
import {WorldQuality,dynamicShadowsEnabled} from './worldQuality.ts';
import {setUltraSurfaceQuality} from './ultraSurfacePolicy.ts';
import {disableUltraArchitecturalTextures,prepareUltraArchitecturalTextures,ultraArchitectureStats} from './ultraArchitectureTextures.ts';
import {WorldFrameWork,freezeStaticWorldTransforms,ShadowMapCadence,directionalCasterEligible,ScenePreparationQueue,prepareSceneAsset,softwareWebGLRenderer,deferredSceneryRadius,islandRenderOrder} from './worldPerformancePolicy.ts';
import {LocalLightPool} from './localLighting.ts';
import {createRiverTraffic} from './riverTraffic.ts';
import {addWoodlandFloor} from './woodland.ts';
import {addMeadow,stageMeadow} from './meadow.ts';
import {applyRealisticMaterials,loadRealisticMaterials} from './realisticMaterials.ts';
import {applyPhotoReferenceSurfaces} from './photoReferenceSurfaces.ts';
import {addStreetLighting} from './streetLighting.ts';
import {addBridgeLighting} from './bridgeLighting.ts';
import {finishBridgeMaterial} from './bridgeMaterialFinish.ts';
import {finishMacArthurConcrete} from './macArthurSurface.ts';
import {finishMacArthurRailings} from './macArthurRailFinish.ts';
import {sunDirection,smooth} from './skyModel.ts';
import {visibleWithHysteresis} from './environmentDetail.ts';
import {createVehicleContactShadow,type ContactShadowPose} from './contactShadow.ts';
import {addPlaygrounds} from './playgroundScene.ts';
import {playgrounds} from './playgrounds.ts';
import {createApproachDetail} from './approachDetail.ts';
import {warmLandmarkPrograms} from './landmarkPrograms.ts';
import {streets} from './roadTraffic.mjs';
import {AutonomousJetsonPatrol} from './autonomousJetsonPatrol.ts';
import {AutonomousUnicyclist} from './autonomousUnicyclist.ts';
import {districts} from './detroitGround.ts';
import {spanMirror} from './spanMirror.mjs';
import {wetDetail} from './islandOptics.mjs';
import {createWater} from './water.ts';
import {createWater as createPreviewWater} from './waterPreview.ts';
import {addKoi,addFountainFlow} from './waterLife.ts';
import {addLagoonBridge} from './lagoonBridgeScene.ts';
import {addSmallBridgesStaged} from './smallBridgeScene.ts';
import {startupResource,warmObjectTextures,warmTextureList,yieldStartupTask} from './startupWork.ts';
import {primeRiverGraph} from './riverGraphPreload.ts';
import {addLakeHabitat} from './lakeHabitat.ts';
import {addBirds} from './birds.ts';
import {addWaterfowl} from './waterfowl.ts';
import {addGulls} from './gulls.ts';
import {addShoreBirds} from './shoreBirds.ts';
import {addLivingFauna,addIslandUtilityAccess} from './livingIsland.ts';
import {addIslandWildlife} from './islandWildlife.ts';
import {addNativeFish} from './nativeFish.ts';
import {DETROIT_RIVER_REALISM_ENABLED} from './detroitRiverEnvironment.ts';
import {getDisplayedWater} from './displayedWater.ts';
import {RIVER_EXPLORATION_ENABLED} from './riverExplorationFlag.ts';
import {dressOrganicSoil} from './organicSoil.ts';
import {addYachtClub} from './yachtClubScene.ts';
import {YACHT} from './yachtClub.ts';
import {addReferenceArchitecture,REFERENCE_BUILDING_CENTRES} from './referenceArchitecture.ts';
import {addGolfCenter,GOLF_CENTER_POSITION} from './golfCenterScene.ts';
import {addParkFacilities} from './parkFacilities.ts';
import {prepareDossinMaterials,addDossinLighting} from './dossinScene.ts';
import {prepareAquariumMaterials,addAquariumLife} from './aquariumScene.ts';
import {addBeach} from './beach.ts';
import {addServiceBuildings} from './serviceBuildings.ts';
import {installStagedLandmarkStudies} from './stagedLandmarkStudies.ts';
import {createStagedLandmarkProof} from './stagedLandmarkProof.ts';
import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {waterfrontMaterialReadiness} from './waterfrontMaterialReadiness.ts';
import {loadStartupModel,stageStartupModel} from './startupAssets.ts';
import {stageRequiredScenery} from './requiredScenery.ts';
import {REFERENCE_STYLE} from './sunsetReferencePolicy.ts';
import {addReferenceIsland,primeReferenceIsland} from './referenceIsland.ts';
import {createIslandSky} from './islandSky.ts';
import {loadShoreRockSkins} from './shoreStone.ts';
import {addShoreDetails} from './shore.ts';
import {addShoreStrata} from './shoreStrata.ts';
import {addGeology} from './geology.ts';
import {loadRockReview} from './polyhavenRockReview.ts';
import {stageStreetDetails} from './streetPreload.ts';
import {addStreetDetails} from './streetDetails.ts';
import {addActivities} from './activitiesScene.ts';
import {addNature,stageNatureModels} from './nature.ts';
import type {NatureRenderProbe} from './renderDiagnostics.ts';
import {addCanalRoots} from './canalRoots.ts';
import {addLivingCanals} from './livingCanals.ts';
import {addCanalReflections} from './canalReflections.ts';
import {localPerformanceProbe} from './performanceProbe.ts';
import {addGardens,stageGardens} from './gardens.ts';
import {addMacArthurSpandrels} from './macArthurSpandrels.ts';
import {finishNatureCenter} from './natureCenterEntrance.ts';
import {finishLivingstoneMarble} from './livingstoneMarble.ts';
import {addConservatoryGarden} from './conservatoryGarden.ts';
import {letterFormalGardenSign,lightConservatoryAtNight,tuneConservatoryMaterial} from './conservatoryVisuals.ts';
import {addOudolfDetails} from './oudolfScene.ts';
import {addDetroitDistricts} from './detroitScene.ts';
import {addJeffersonBuildings} from './jeffersonBuildings.ts';
import {stageJeffersonFronts} from './jeffersonFrontPreload.ts';
import {createJeffersonSignals} from './jeffersonSignals.ts';
import jeffersonSidewalkData from './jeffersonSidewalks.json' with {type:'json'};
import {createJeffersonSidewalkSurface,type JeffersonSidewalkData} from './jeffersonSidewalks.ts';
import {createJeffersonPedestrianClearance,type JeffersonWalkingCorridor} from './jeffersonPedestrianClearance.ts';
import {addPavement,stagePavement} from './pavement.ts';
import {finishAsphalt} from './surfaceFinish.ts';
import {buildRiverBank,riverBankMaterial} from './riverBank.ts';
import {pathWeatherFragment,type PathSurface} from './pathWeather.ts';
import {addEntrance} from './entrance.ts';
import {addWaterBanks} from './waterBanks.ts';
import {ParkTerrain,inside,segment,type Point,type ParkMap} from './terrain.ts';
const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).register(waterfrontMaterialReadiness);
function poly(p:Point[],y:number,holes:Point[][]=[]){const s=new T.Shape(p.map(v=>new T.Vector2(v[0],-v[1])));for(const h of holes)s.holes.push(new T.Path(h.map(v=>new T.Vector2(v[0],-v[1]))));const g=new T.ShapeGeometry(s);g.rotateX(-Math.PI/2);g.translate(0,y,0);const a=g.attributes.position,uv=g.attributes.uv;for(let i=0;i<a.count;i++)uv.setXY(i,a.getX(i)/8,a.getZ(i)/8);return g;}
function road(points:Point[],width:number,height:(x:number,z:number)=>number){const p:number[]=[],uv:number[]=[],routeUV:number[]=[],idx:number[]=[];let len=0;for(let i=0;i<points.length;i++){const a=points[Math.max(0,i-1)],b=points[Math.min(i+1,points.length-1)],before=new T.Vector2(points[i][0]-a[0],points[i][1]-a[1]).normalize(),after=new T.Vector2(b[0]-points[i][0],b[1]-points[i][1]).normalize(),v=before.clone().add(after).normalize(),miter=Math.min(1.8,1/Math.max(.56,v.dot(i===points.length-1?before:after)));if(i)len+=Math.hypot(points[i][0]-a[0],points[i][1]-a[1]);for(const side of[-1,1]){const x=points[i][0]+v.y*width*.5*side*miter,z=points[i][1]-v.x*width*.5*side*miter;p.push(x,height(x,z),z);uv.push(x/8,z/8);routeUV.push(side*width*.5,len);}if(i){const j=i*2;idx.push(j-2,j,j-1,j,j+1,j-1);}}const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setAttribute('routeCoord',new T.Float32BufferAttribute(routeUV,2));g.setIndex(idx);g.computeVertexNormals();return g;}
const mat=(color:number,roughness=.8)=>new T.MeshStandardMaterial({color,roughness});
export async function createWorld(scene:T.Scene,renderer:T.WebGLRenderer,data:ParkMap,terrain:ParkTerrain,status:(s:string)=>void,renderProbe?:NatureRenderProbe,appleTablet=false,tabletUltra=false,waterStart=false){
 if(appleTablet&&tabletUltra)terrain.indexMapBuildings();
 if(appleTablet&&tabletUltra&&RIVER_EXPLORATION_ENABLED)primeRiverGraph(terrain);
 status('Preparing island surfaces and sky');
 // Optional downloads retain their own serial lane. Only decoded assets acquire
 // the GPU lane shared with Detroit, berths and strict ride view preparation.
 const sceneryPreparation=new ScenePreparationQueue();
 const gpuPreparation=new ScenePreparationQueue();
 const livingIslandPreview=import.meta.env.VITE_BELLE_LIVING_ISLAND_PREVIEW==='1';
 const wildlifePreview=import.meta.env.VITE_BELLE_WILDLIFE_PREVIEW==='1';
 // The two reference buildings are the first large scenery upload on the
 // bridge. Decode them alongside the normal loading work when available.
 const referenceBuildings=new T.Group();
 let decodedBuildings:Awaited<ReturnType<typeof addReferenceArchitecture>>|undefined;
 const buildingLoad=addReferenceArchitecture(referenceBuildings,loader).then(
  buildings=>decodedBuildings=buildings,()=>undefined);
 const photoMode=import.meta.env.VITE_JEFFERSON_PHOTO_PREVIEW;
 // A missing optional facade must never prevent the rest of the island from loading.
 const loadWalls=()=>import('./jeffersonPhotoMaterials.ts')
  .then(({loadJeffersonPhotoMaterials})=>loadJeffersonPhotoMaterials(renderer,photoMode))
  .catch((error:unknown)=>{console.warn('Using the original Jefferson masonry.',error);return undefined;});
 // Overlap the serial KTX2 worker with sky and surface setup. Attach in original order.
 const earlyWalls=appleTablet&&photoMode==='ktx2'?loadWalls():undefined;
 const loadLandmarks=stageStartupModel('./belle/landmarks.glb?v=walkthrough-20261103',appleTablet);
 const overlapScenery=appleTablet&&tabletUltra;
 const takeStreets=stageStreetDetails(overlapScenery);
 const takeFronts=overlapScenery&&photoMode==='ktx2'?stageJeffersonFronts(terrain):undefined;
 const [islandSky,rockSkins]=await Promise.all([createIslandSky(scene,renderer,status),loadShoreRockSkins(renderer,scene),loadRealisticMaterials(renderer,appleTablet&&tabletUltra)]);if(REFERENCE_STYLE)renderer.toneMappingExposure=1.02;
 if(appleTablet)await yieldStartupTask();
 // Begin the existing single-worker texture pipeline once surface setup
 // has finished. The selector still awaits and validates the same tier.
 if(appleTablet&&tabletUltra)void prepareUltraArchitecturalTextures(renderer,true).catch(()=>{});
 // Stagger required CPU transfers, leaving model parsing and GPU uploads in scene order.
 const earlyTrees=overlapScenery?stageNatureModels(true):undefined;
 const loadWaterfront=stageStartupModel('./belle/waterfront-detail.glb',overlapScenery);
 // Only fetch and decode here. The original river builder still owns
 // validation, registration, lights, textures and all scene changes.
 const takeRiver=overlapScenery&&!waterStart&&RIVER_EXPLORATION_ENABLED?stageRequiredScenery(true,async()=>{
  const module=await import('./riverExploration.ts');
  return {module,prepared:await module.prepareRiverSources()};
 }):undefined;
 const takePavement=stagePavement(overlapScenery);
 const localLights=new LocalLightPool(scene);
 // Surface skins are ready before world creation. Do not fetch the discarded PNG fallback atlases.
 const grass=mat(0x8f9b7e);grass.onBeforeCompile=shader=>{shader.vertexShader='varying vec2 terrainXZ;\n'+shader.vertexShader.replace('#include <worldpos_vertex>','#include <worldpos_vertex>\nterrainXZ=(modelMatrix*vec4(transformed,1.)).xz;');shader.fragmentShader='varying vec2 terrainXZ;\n'+shader.fragmentShader.replace('#include <map_fragment>','#include <map_fragment>\nfloat meadowVariation=.5+.25*sin(terrainXZ.x*.037+sin(terrainXZ.y*.043)*2.)+.25*sin(terrainXZ.y*.077+terrainXZ.x*.019);diffuseColor.rgb*=mix(vec3(.31,.43,.35),vec3(.70,.78,.58),meadowVariation);diffuseColor.rgb*=mix(vec3(1.),vec3(.61,.69,.87),smoothstep(150.,600.,distance(terrainXZ,cameraPosition.xz)));');};const pavement=mat(0x979b99);finishAsphalt(pavement);const pathMat=mat(0x948f81),concrete=mat(0xbebdb2),sand=mat(0xc3b28c);
 grass.name='Park lawn';pavement.name='Island asphalt';pathMat.name='Concrete pathways';concrete.name='Poured concrete';sand.name='Beach sand';
 // The Higgsfield maps provide filtered aggregate. Keep broad weathering only;
 // the old high-frequency sine hash produced visible diagonal bands on paths.
 for(const m of [pathMat,concrete]){
  m.onBeforeCompile=shader=>{
   shader.vertexShader='varying vec2 pavingXZ;\n'+shader.vertexShader.replace('#include <worldpos_vertex>','#include <worldpos_vertex>\npavingXZ=(modelMatrix*vec4(transformed,1.)).xz;');
   shader.fragmentShader='varying vec2 pavingXZ;\n'+shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
    float weather=.94+.045*sin(pavingXZ.x*.85+sin(pavingXZ.y*.47))+.025*sin(pavingXZ.y*3.1);
    diffuseColor.rgb*=weather;
   `);
  };m.customProgramCacheKey=()=>'paving-weather-v2';
 }

 const bridgeConcrete=concrete.clone();bridgeConcrete.name='MacArthur aged concrete';finishBridgeMaterial(bridgeConcrete,'aged-concrete');
 const groundPatches:T.Mesh[]=[];
 function add(g:T.BufferGeometry,m:T.Material|T.Material[]){
  const mesh=new T.Mesh(g,m);mesh.receiveShadow=true;
  // The land and bridge deck already fill the depth buffer. Draw them before
  // the far-plane sky so covered samples skip its procedural cloud shader.
  if(m===grass||m===bridgeConcrete||m===pavement)mesh.renderOrder=islandRenderOrder.ground;
  scene.add(mesh);groundPatches.push(mesh);return mesh;
 }
 const dryLand:Point[][][]=await fetch('./belle/beach-land.json').then(r=>r.json());for(const p of dryLand)add(poly(p[0],2,p.slice(1)),grass);const beachStats=await addBeach(scene,data,terrain);
 add(buildRiverBank(data,terrain),[riverBankMaterial(rockSkins.scree),beachStats.material]);
 if(appleTablet)await yieldStartupTask();
 const tabletLand=appleTablet&&tabletUltra&&!waterStart;
 const updateDetroitArt=addDetroitDistricts(scene,renderer,terrain,poly,road,grass,pavement,gpuPreparation,tabletLand);
 const photoWalls=await (earlyWalls??loadWalls());
 if(appleTablet)await yieldStartupTask();
 const jeffersonBuildings=addJeffersonBuildings(scene,terrain,photoWalls,takeFronts?.());
 const jeffersonSidewalks=createJeffersonSidewalkSurface(jeffersonSidewalkData as unknown as JeffersonSidewalkData,(x,z)=>terrain.height(x,z));
 jeffersonSidewalks.addToScene(scene,renderer.extensions.has('WEBGL_multi_draw'));terrain.registerPedestrianSupport(jeffersonSidewalks);
 const jeffersonSignals=createJeffersonSignals(scene,terrain,{pedestrianClearance:createJeffersonPedestrianClearance(jeffersonSidewalkData.walkingCorridors as unknown as JeffersonWalkingCorridor[])});
 if(appleTablet)await yieldStartupTask();
 // Request the moss and boulder prototypes after the first tablet asset wave.
 // A slow moss transfer can now overlap shore, street and landmark setup.
 const rockPreview=import.meta.env.VITE_POLYHAVEN_ROCK_PREVIEW==='1';
 const takeRockReview=stageRequiredScenery(overlapScenery&&rockPreview,loadRockReview);
 const shoreStrata=addShoreStrata(scene,data,rockSkins.scree);
 if(appleTablet)await yieldStartupTask();
 const shoreDetails=addShoreDetails(scene,data,terrain,grass,concrete,rockSkins,shoreStrata.stones);if(!data.landPolygons)for(const w of data.water)for(const h of w.holes)add(poly(h,2),grass);
 if(appleTablet)await yieldStartupTask();
 const waterBanks=addWaterBanks(scene,data,terrain,shoreStrata.sedges);addWoodlandFloor(scene,data,livingIslandPreview);await yieldStartupTask();
 const riverSource=await takeRiver?.();
 const riverExploration=RIVER_EXPLORATION_ENABLED?await (riverSource?.module??await import('./riverExploration.ts')).createRiverExploration(scene,renderer,terrain,localLights,{landLaunch:tabletLand,prepared:riverSource?.prepared}):undefined;
 const water=wildlifePreview?createPreviewWater(scene,renderer,data,terrain,poly,{shoreline:true}):{...createWater(scene,renderer,data,terrain,poly,true),beachShelf:undefined,beachStats:undefined};const nativeFish=water.beachShelf||DETROIT_RIVER_REALISM_ENABLED?addNativeFish(scene,data,terrain,water.beachShelf):undefined;const koi=addKoi(scene);const waterfowl=addWaterfowl(scene);const gulls=addGulls(scene);const shoreBirds=addShoreBirds(scene,terrain);
 const gravel=mat(0x8d846c),wood=mat(0x81745b),pavers=pathMat.clone();
 gravel.name='Park gravel';wood.name='Timber boardwalk';pavers.name='Concrete pavers';
 function surfaceDetail(m:T.MeshStandardMaterial,kind:PathSurface){const base=m.onBeforeCompile;m.onBeforeCompile=(shader,r)=>{base(shader,r);shader.vertexShader='varying vec2 corridor;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\ncorridor=(modelMatrix*vec4(transformed,1.)).xz;');shader.fragmentShader='varying vec2 corridor;\n'+shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
 vec2 q=corridor;float seam=1.;
 ${kind==='wood'?`float edge=min(fract(q.y/.19),1.-fract(q.y/.19))*.19;seam=mix(.57,1.,smoothstep(0.,.008+fwidth(q.y),edge));seam*=.93+.06*sin(q.x*48.+sin(q.y*12.));`:kind==='pavers'?`vec2 cell=vec2(q.x+mod(floor(q.y/.22),2.)*.11,q.y)/.22;vec2 e=min(fract(cell),1.-fract(cell))*.22;seam=mix(.67,1.,smoothstep(0.,.006+length(fwidth(q)),min(e.x,e.y)));`:kind==='concrete'?`vec2 cell=q/2.4;vec2 edge=min(fract(cell),1.-fract(cell))*2.4;seam=mix(.87,1.,smoothstep(0.,.004+length(fwidth(q)),min(edge.x,edge.y)));`:`float grain=fract(sin(dot(floor(q*36.),vec2(12.89,78.23)))*43758.54);seam=mix(1.,.82+grain*.3,1.-smoothstep(.4,1.8,length(fwidth(q))*36.));`}
 if(length(q)<.000001)seam=1.;diffuseColor.rgb*=seam;
 ${pathWeatherFragment(kind)}
 `);};m.customProgramCacheKey=()=>kind+'-joined-pavement-detail-v3';}
 surfaceDetail(pathMat,'concrete');surfaceDetail(pavers,'pavers');surfaceDetail(wood,'wood');surfaceDetail(gravel,'gravel');
 await addPavement(scene,{asphalt:pavement,concrete:pathMat,gravel,wood,pavers},terrain.roadContact,takePavement);
 const bridgePts:Point[]=Array.from({length:151},(_,i)=>[data.bridge.a[0]+(data.bridge.b[0]-data.bridge.a[0])*i/150,data.bridge.a[1]+(data.bridge.b[1]-data.bridge.a[1])*i/150]);const deckY=(x:number,z:number)=>6+4*Math.sin(Math.PI*T.MathUtils.clamp(terrain.bridge(x,z).t,0,1));
 const concreteDeck=road(bridgePts,26,(x,z)=>deckY(x,z)+.015),asphaltDeck=road(bridgePts,20,(x,z)=>deckY(x,z)+.06);
 add(concreteDeck,bridgeConcrete);add(asphaltDeck,pavement);
 terrain.roadContact.add(concreteDeck);terrain.roadContact.add(asphaltDeck);
 // These nonoverlapping pitches and gardens have three authored finishes.
 // Sharing them lets the existing static ground batch submit one draw each.
 const pitchSurface=mat(0x728260),gardenSoil=grass.clone(),gardenLawn=grass.clone();
 gardenSoil.color.set(0x8d8062);gardenLawn.color.set(0x8f9b7e);
 gardenSoil.onBeforeCompile=gardenLawn.onBeforeCompile=grass.onBeforeCompile;
 const lawnKey=grass.customProgramCacheKey();gardenSoil.customProgramCacheKey=gardenLawn.customProgramCacheKey=()=>lawnKey;
 if(livingIslandPreview){gardenSoil.name='Organic garden soil';dressOrganicSoil(gardenSoil);}
 for(const a of data.areas){
  if(a.points.length<4)continue;
  if(a.kind==='pitch')add(poly(a.points,2.012),pitchSurface);
  if(a.kind==='garden')add(poly(a.points,2.012,a.holes),a.id==='107227702'?gardenLawn:gardenSoil);
 }
 const lagoonBridge=addLagoonBridge(scene,data);await yieldStartupTask();const smallBridges=await addSmallBridgesStaged(scene,terrain.smallBridges.plan);await yieldStartupTask();
 if(appleTablet)await yieldStartupTask();
 addServiceBuildings(scene,data,islandSky.nightAmount);const facilities=addParkFacilities(scene,data,renderer.extensions.has('WEBGL_multi_draw'));addWoodsideBank(scene,data);
 status('Adding road markings and wayfinding');
 const {plan:streetPlan,geometry:streetGeometry}=await takeStreets();
 const streetStats=addStreetDetails(scene,streetPlan,streetGeometry);
 const islandUtilityAccess=livingIslandPreview?addIslandUtilityAccess(scene,data,terrain,appleTablet):undefined;await yieldStartupTask();
 addEntrance(scene,data,terrain);await yieldStartupTask();
 status('Loading Detroit skyline');const skyline=await loadStartupModel(loader,'./belle/detroit-skyline.glb');skyline.scene.name='Detroit skyline · Renaissance Center';skyline.scene.traverse(o=>{if((o as T.Mesh).isMesh){o.castShadow=false;o.receiveShadow=false;}});scene.add(skyline.scene);islandSky.dressSkyline(skyline.scene);if(REFERENCE_STYLE)addReferenceSkyline(scene);const windsor=addWaterfrontSkyline(scene,data.landmarks);islandSky.dressSkyline(windsor);
 // These are separate CPU-side assets. Retain scene insertion, GPU uploads
 // and the six checked landmark study replacements in their existing order.
 const takeHistoric=stageRequiredScenery(overlapScenery,()=>loader.loadAsync('./belle/historic-houses.glb'));
 status('Loading landmark architecture');const landmarks=await loadLandmarks(loader);scene.add(landmarks.scene);const bridgePhotoFinish=finishMacArthurConcrete(landmarks.scene);const bridgeRailFinish=finishMacArthurRailings(landmarks.scene);landmarks.scene.traverse(o=>{if((o as T.Mesh).isMesh){o.castShadow=true;o.receiveShadow=true;(o as T.Mesh).geometry.computeBoundingSphere();for(const m of(Array.isArray((o as T.Mesh).material)?(o as T.Mesh).material:[(o as T.Mesh).material]) as T.MeshStandardMaterial[]){if(tuneConservatoryMaterial(m)==='glazing')o.castShadow=false;if(m.name==='Casino buff masonry'){m.color.setRGB(.72,.66,.53);m.bumpMap=m.map;m.bumpScale=.012;}if(m.map&&/limestone/i.test(m.name)){m.bumpMap=m.map;m.bumpScale=.018;m.roughness=.88;}};}});
 
 // Staged architecture preview is never enabled in an ordinary production build.
 const STAGED_BELLE_ARCHITECTURE=(import.meta as ImportMeta & {env?:Record<string,string|undefined>}).env?.VITE_STAGED_BELLE_ARCHITECTURE==='1';
 let stagedProof:ReturnType<typeof createStagedLandmarkProof>|undefined;
 let stagedStudies:Awaited<ReturnType<typeof installStagedLandmarkStudies>>|undefined;
 if(STAGED_BELLE_ARCHITECTURE){
  status('Verifying and preparing Conservatory/Aquarium study replacements');
  stagedStudies=await installStagedLandmarkStudies(loader,landmarks.scene,windsor);
  if(new URLSearchParams(location.search).get('stagedArchitectureProof')==='1'){
   stagedProof=createStagedLandmarkProof(landmarks.scene,terrain,data,windsor);
   Object.defineProperty(window,'__stagedLandmarkProof',{value:stagedProof.publicApi,writable:false,configurable:false});
  }
  console.info('STAGED landmark swap only; collisions, site survey and 90-second native performance remain unaccepted',stagedStudies.installed);
 }
 // Remove only the old solid Yacht Club shell; every other landmark remains intact.
 const oldBoatClub:T.Object3D[]=[];landmarks.scene.traverse(o=>{if(o.name.startsWith('107192915_'))oldBoatClub.push(o);});for(const o of oldBoatClub)o.removeFromParent();addBoatClub(scene,terrain,islandSky.nightAmount);
 const oldYacht:T.Object3D[]=[];landmarks.scene.traverse(o=>{if(o.name.startsWith('264321737_'))oldYacht.push(o);});for(const o of oldYacht)o.removeFromParent();
 // Only one optional large landmark may decode, upload textures and compile shaders
 // at a time. The Covered Bridge lies inside the Yacht Club, golf and
 // playground prefetch radii; simultaneous warmups starved SwiftShader frames.
 const gl=renderer.getContext(),gpuInfo=gl.getExtension('WEBGL_debug_renderer_info');
 const softwareScenery=softwareWebGLRenderer(String(gl.getParameter(gpuInfo?.UNMASKED_RENDERER_WEBGL??gl.RENDERER)||''));
 const yachtPrefetch=deferredSceneryRadius(1000,1550,softwareScenery,20);
 const yachtStats={boats:YACHT.boats.length,piers:YACHT.piers.length,triangles:0,meshes:0};
 let yachtClub:Awaited<ReturnType<typeof addYachtClub>>|undefined;
 let yachtTask:Promise<void>|undefined,attemptedYachtApproach=false;
 function prepareYachtClub(camera:T.Camera){
  if(yachtClub)return Promise.resolve();
  if(yachtTask)return yachtTask;
  const task=prepareSceneAsset(sceneryPreparation,gpuPreparation,async()=>{
   const root=new T.Group();
   const detail=await addYachtClub(root,loader,localLights);
   return {root,detail};
  },async({root,detail})=>{
   applyRealisticMaterials(root);
   await warmObjectTextures(renderer,root);
   await warmLandmarkPrograms(renderer,root,camera,scene);
   scene.add(root);
   yachtClub=detail;
   Object.assign(yachtStats,detail.stats);
  });
  yachtTask=task;
  void task.then(()=>{yachtTask=undefined;},()=>{yachtTask=undefined;});
  return task;
 }
 const roadTraffic=streets(scene,data,terrain,districts.roads,streetPlan,jeffersonSignals.plan.junctions);
 const jetsonPatrol=new AutonomousJetsonPatrol(scene,terrain,data);
 const unicyclist=new AutonomousUnicyclist(scene,terrain,data);
 if(overlapScenery)unicyclist.stageTransfers();
 // Read-only inspection of the production patrol used by isolated native
 // desktop validation; no debug controls are installed in ordinary gameplay.
 if(new URLSearchParams(location.search).has('check'))
  (window as Window&{autonomousJetsonStatus?:()=>unknown}).autonomousJetsonStatus=()=>jetsonPatrol.diagnostics;
 function deerHabitat(clearing?:ForestClearing){
  const cx=clearing?.x??3078,cz=clearing?.z??13;
  type Herd=ReturnType<typeof import('./deerHerd.mjs')['makeHerd']>;
  let herd:Herd|undefined,staged:Herd|undefined,preparing=false;
  return (time:number,x:number,z:number,camera:T.Camera)=>{
   const distanceSq=(x-cx)**2+(z-cz)**2;
   if(herd){
    herd.group.visible=distanceSq<130**2;
    if(herd.group.visible){
     herd.pose(time,Math.sqrt(distanceSq),{x,z});
     if(clearing&&distanceSq<60**2)scene.userData.forestTargets=herd.targets;
    }else if(!clearing)scene.userData.herdTargets=undefined;
   }else if(!preparing&&distanceSq<235**2){
    preparing=true;
    void import('./deerHerd.mjs').then(async({prepareHerd})=>{
     // Keep the same objects on shader retries, including any fence colliders.
     const candidate=staged??=await prepareHerd({scene,T,terrain,mergeGeometries,clearing});
     candidate.group.visible=false;
     await gpuPreparation.run(async()=>{
      await warmObjectTextures(renderer,candidate.group);
      await warmLandmarkPrograms(renderer,candidate.group,camera,scene);
     });
     herd=candidate;staged=undefined;
    }).catch(()=>{setTimeout(()=>{preparing=false},10000)});
   }
  };
 }
 const habitats=[deerHabitat(),...forestClearings.map(deerHabitat)];
 function updateReleasedWildlife(time:number,x:number,z:number,camera:T.Camera){
  if(wildlifePreview)return;
  scene.userData.forestTargets=undefined;
  for(const update of habitats)update(time,x,z,camera);
 }
 const docks=(await import('./zHost.mjs')).dockWorld(scene,data,(root,view)=>gpuPreparation.run(async()=>{
  if(!view)throw Error('Berth preparation requires the live camera');
  // Land launches already draw the actual crossing views under cover.
  // Linking is still mandatory. Let those draws upload the maps they use
  // instead of also uploading the underside and cabin of both moored subs.
  if(!tabletLand)await warmObjectTextures(renderer,root);
  await warmLandmarkPrograms(renderer,root,view,scene);
 }));
 function updateYachtClub(x:number,z:number,camera:T.Camera,running:boolean,time:number){
  docks(x,z,time,camera);
  if(yachtClub){yachtClub.update(x,z);return;}
  // Start outside the club's 1 km display range so ordinary rides can keep moving.
  if(Math.hypot(x-YACHT.center[0],z-YACHT.center[1])>=yachtPrefetch){attemptedYachtApproach=false;return;}
  if(running&&!document.hidden&&!attemptedYachtApproach){
   attemptedYachtApproach=true;
   void prepareYachtClub(camera).catch(error=>console.warn('Yacht Club unavailable; choose it in the guide to retry.',error));
  }
 }
 // Both desktop and mobile now stage the 8.1 MB Yacht Club on approach.
 // The existing guide can still request prepareYachtClub(camera) explicitly.
 const oldGolf:T.Object3D[]=[];landmarks.scene.traverse(o=>{if(o.name.startsWith('509207568_'))oldGolf.push(o);});for(const o of oldGolf)o.removeFromParent();
 // Waterfront remains part of the first island view. The other three
 // mapped assets are visual-only, so they can load before entering view rather
 // than delaying the initial player spawn.
 status('Loading waterfront');const waterfront=await addWaterfront(scene,loader,loadWaterfront);
 const golfStats={meshes:0,triangles:0,stations:0,loaded:false};
 const playgroundStats={sites:playgrounds.length,meshes:0,triangles:0,loaded:false,batching:{sourceMeshes:0,renderMeshes:0,joinedSources:0,batches:0}};
 async function prepareApproach<A extends {update:(x:number,z:number)=>void}>(
  stage:T.Group,camera:T.Camera,load:()=>Promise<A>
 ){
  return prepareSceneAsset(sceneryPreparation,gpuPreparation,load,async model=>{
   applyRealisticMaterials(stage);applyPhotoReferenceSurfaces(stage);
   await warmObjectTextures(renderer,stage);
   await warmLandmarkPrograms(renderer,stage,camera,scene);
   return model;
  });
 }
 // Software WebGL stalls when offscreen golf and playground GLBs compile beside
 // the Covered Bridge. Defer only those optional details until they approach
 // their actual visibility range; hardware GPU prefetch distances stay intact.
 const golfCenterDetail=createApproachDetail(scene,[GOLF_CENTER_POSITION],deferredSceneryRadius(700,1000,softwareScenery,20),
  (stage,camera)=>prepareApproach(stage,camera,()=>addGolfCenter(stage,loader)),
  model=>Object.assign(golfStats,model.stats,{loaded:true}));
 // A slow or failed optional download can still finish or retry on approach.
 // When ready now, its actual shaders join the island's normal startup warmup.
 const referenceArchitectureDetail=decodedBuildings??createApproachDetail(scene,REFERENCE_BUILDING_CENTRES,950,
  (stage,camera)=>prepareApproach(stage,camera,async()=>{
   const buildings=await buildingLoad;
   if(!buildings)return addReferenceArchitecture(stage,loader);
   stage.add(referenceBuildings);return buildings;
  }));
 if(decodedBuildings){
  referenceBuildings.traverse(o=>{if(o instanceof T.Mesh)o.userData.warmIslandShaders=true;});
  scene.add(referenceBuildings);
 }
 const playgroundDetail=createApproachDetail(scene,playgrounds.map(site=>[site.center[0],site.center[1]] as const),deferredSceneryRadius(420,760,softwareScenery,100),
  (stage,camera)=>prepareSceneAsset(sceneryPreparation,gpuPreparation,()=>addPlaygrounds(stage,loader),async model=>{
   applyRealisticMaterials(stage);applyPhotoReferenceSurfaces(stage);
   playgroundStats.batching=model.batch();
   await warmObjectTextures(renderer,stage);
   await warmLandmarkPrograms(renderer,stage,camera,scene);
   return model;
  }),
  model=>Object.assign(playgroundStats,model.stats,{loaded:true}));
 async function prepareCadillacLandmarks(camera:T.Camera,x:number,z:number){
  // Both requests use the shared preparation queue. A missing optional model
  // can still retry on approach, and a slow download cannot lock the welcome screen.
  const landmarks=Promise.allSettled([
   playgroundDetail.prepareAt(x,z,camera),
   prepareYachtClub(camera).then(()=>yachtClub?.update(x,z))
  ]);
  try{
   const results=await startupResource(landmarks,45000,'Cadillac landmarks',()=>{});
   for(const result of results)if(result.status==='rejected')console.warn('Cadillac landmark will retry on approach.',result.reason);
  }catch(error){console.warn('Cadillac landmark preparation continues on approach.',error);}
 }
 if(new URLSearchParams(location.search).has('water-check'))
  window.dispatchEvent(new CustomEvent('belle-water-check',{detail:{scene,renderer,water,T,data,terrain}}));
 const fountainFlow=addFountainFlow(scene,data,landmarks.scene);
 for(const name of ['Scott cascade catch basins','Elmwood Pond']){
  const body=scene.getObjectByName(name) as T.Mesh|undefined;
  if(body)wetDetail(scene,body.material,'pool');
 }
 prepareDossinMaterials(landmarks.scene);const dossinLighting=data.dossin?addDossinLighting(scene,data.dossin,localLights):null;prepareAquariumMaterials(landmarks.scene);const aquariumLife=data.aquarium?addAquariumLife(scene,data.aquarium,localLights):null;
 for(const l of data.landmarks.filter(l=>/Yacht Club/.test(l.name))){const b=data.buildings.find(b=>b.id===l.id);if(b)add(poly(b.points,2),concrete);}
 status('Loading White House and stable yard');const historic=await takeHistoric();historic.scene.name='White House and former stable yard';historic.scene.traverse(o=>{if((o as T.Mesh).isMesh){const mesh=o as T.Mesh;mesh.castShadow=!o.name.startsWith('Stable flower');mesh.receiveShadow=true;mesh.geometry.computeBoundingSphere();if(o.name.startsWith('Stable flower'))(mesh.material as T.MeshStandardMaterial).side=T.DoubleSide;}});scene.add(historic.scene);
 const takeMeadow=stageMeadow(overlapScenery),takeGardens=stageGardens(overlapScenery);
 status('Adding park birds');const birds=await addBirds(scene,data,terrain);const activities=addActivities(scene,data,terrain,grass);const nature=await addNature(scene,status,terrain,renderProbe,renderer.getContextAttributes().antialias===false,appleTablet,earlyTrees);
 if(appleTablet)await yieldStartupTask();
 const islandLife=(!wildlifePreview||livingIslandPreview)?addLivingFauna(scene,data,terrain,nature.treeSites):undefined;const wildlife=wildlifePreview?addIslandWildlife(scene,data,terrain,nature.treeSites):undefined;
 if(appleTablet)await yieldStartupTask();
 const canalRoots=addCanalRoots(scene,data,terrain,nature.treeSites);const livingCanals=addLivingCanals(scene,data,terrain);const canalReflections=addCanalReflections(scene,data);const rockReview=rockPreview?await takeRockReview():undefined;
 if(appleTablet)await yieldStartupTask();
 const geology=addGeology(scene,data,terrain,rockReview,islandSky.prepareMaterial);
 if(overlapScenery&&REFERENCE_STYLE)primeReferenceIsland(scene,data,terrain);
 status('Planting meadow grass');const meadow=await addMeadow(scene,takeMeadow);const gardens=await addGardens(scene,takeGardens);
 if(appleTablet)await yieldStartupTask();
 const oudolf=addOudolfDetails(scene,data,grass);const lakeHabitat=await addLakeHabitat(scene);let lastX=Infinity,lastZ=Infinity;

 addMacArthurSpandrels(landmarks.scene,data.bridge);
 finishLivingstoneMarble(landmarks.scene);
 finishNatureCenter(landmarks.scene);
 if(data.conservatory)lightConservatoryAtNight(landmarks.scene,islandSky.nightAmount,data.conservatory);
 const conservatoryGarden=addConservatoryGarden(scene,data);
 if(data.conservatory)letterFormalGardenSign(conservatoryGarden.root);
 if(appleTablet)await yieldStartupTask();
 const groundBatch=batchStaticGround(groundPatches);
 if(appleTablet)await yieldStartupTask();
 const coastGuard=addCoastGuard(scene,islandSky.prepareMaterial);applyRealisticMaterials(coastGuard.root,'',islandSky.prepareMaterial);
 if(appleTablet)await yieldStartupTask();
 const streetLights=addStreetLighting(scene,data),bridgeLights=addBridgeLighting(scene,data,streetLights.lamps,localLights);for(const l of streetLights.plan)terrain.flightSolids.add({x:l.x,z:l.z,bottom:l.y,top:l.y+l.height,radius:.15,kind:'lamp'});applyRealisticMaterials(scene);applyPhotoReferenceSurfaces(scene);if(REFERENCE_STYLE)dressSunsetGround(scene);
 // The first covered approach uses the two street packs as well as the
 // nested facade kits. Decode while building the garden, publish in prepareAt.
 if(tabletLand)updateDetroitArt.stageBridgeKits(true);
 // Only this audited asset/decorator path approves the four opaque bridge
 // materials. Later geometry, material or shader replacements invalidate it.
 const macArthurShadowUvReceipts=new Map<T.Mesh,MacArthurUvReceipt>();
 for(const name of ['MacArthur_MacArthur_galvanized_crash_barrier','MacArthur_MacArthur_sidewalk_expansion_joints','MacArthur_Painted_steel_glazing_bars','MacArthur_Patinated_bronze']){
  const mesh=landmarks.scene.getObjectByName(name);
  if(mesh instanceof T.Mesh&&!Array.isArray(mesh.material)){
   const material=mesh.material;
   macArthurShadowUvReceipts.set(mesh,{geometry:mesh.geometry,material,compile:material.onBeforeCompile,key:material.customProgramCacheKey});
  }
 }
 if(appleTablet)await yieldStartupTask();
 const referenceGarden=REFERENCE_STYLE?await addReferenceIsland(scene,data,terrain):undefined;const traffic=createRiverTraffic(scene,data),contactShadow=createVehicleContactShadow(scene,terrain);
 riverExploration?.setTrafficRay(traffic.raycast);

 // Static world-space bounds are cached once. Interior gravel/plants used to be
 // rendered from across the island even though the enclosing building hid them.
 landmarks.scene.updateMatrixWorld(true);
 const landmarkDraws:{mesh:T.Mesh;center:T.Vector3;radius:number;range:number;shadow:boolean}[]=[];
 landmarks.scene.traverse(o=>{if(!(o instanceof T.Mesh))return;if(!o.geometry.boundingSphere)o.geometry.computeBoundingSphere();const sphere=o.geometry.boundingSphere!;
  landmarkDraws.push({mesh:o,center:sphere.center.clone().applyMatrix4(o.matrixWorld),radius:sphere.radius*o.matrixWorld.getMaxScaleOnAxis(),range:landmarkDisplayRange(o.name),shadow:o.castShadow});
 });
 const landmarkDetail=new LandmarkDetail(landmarks);
 await landmarkDetail.prepareDistant(scene);

 const mirrorBridge=spanMirror(scene,landmarks.scene,renderer);
 cullMacArthurSpans(landmarks.scene,macArthurShadowUvReceipts);
 if(appleTablet)await yieldStartupTask();
 batchStaticArchitecture(scene,renderer,[landmarks.scene,historic.scene],()=>landmarkDetail.isSplitActive,smallBridges.root,streetStats.batchSources());
 stagedStudies?.sealOwnership();
 // Static architecture transforms are fixed after the fountain is placed.
 // Scene root remains at identity. Don't force an entire world matrix
 // recomputation on every camera and reflection pass. Animated objects
 // retain Three's normal automatic updates.
 scene.updateMatrix();scene.matrixAutoUpdate=false;
 freezeStaticWorldTransforms([landmarks.scene,skyline.scene,historic.scene]);
 // Hold the full shoreline atlas out of peak shader preparation. Upload
 // after the covered stations finish, before the first interactive frame.
 const prepareShoreMaps=async()=>{
  const maps=nativeFish?.shoreMaps;
  if(tabletLand&&maps)await gpuPreparation.run(()=>warmTextureList(renderer,maps));
 };
 // Keep full quality shadow maps, but avoid redrawing identical static shadows at 60 Hz.
 const shadowCadence=new ShadowMapCadence();
 renderer.shadowMap.autoUpdate=false;
 renderer.shadowMap.needsUpdate=true;
 // Avoid reserving two full-size MSAA surfaces during iPad startup.
 // The first quality callback supplies the final DPR and viewport together.
 let needsInitialSize=appleTablet;
 const quality=new WorldQuality((q,mappedLayout,ultra)=>{
  setUltraSurfaceQuality(renderer,ultra);
  if(!ultra)disableUltraArchitecturalTextures(renderer);
  const dynamicShadows=dynamicShadowsEnabled(q);
  renderer.shadowMap.enabled=mappedLayout;
  shadowCadence.reset();
  renderer.shadowMap.needsUpdate=dynamicShadows;
  water.setQuality(q);nativeFish?.setQuality(q);wildlife?.setQuality(q);islandSky.setQuality(q,mappedLayout,ultra);geology.setQuality(q);canalRoots.setQuality(q);livingCanals.setQuality(q);canalReflections.setQuality(q);birds.setQuality(q);gulls.setQuality(q);waterfowl.setQuality(q);shoreBirds.setQuality(q);islandLife?.setQuality(q);
  referenceGarden?.setQuality(q);nature.setQuality(q,ultra);meadow.setQuality(q);gardens.setQuality(q);shoreDetails.setQuality(q);beachStats.setQuality(q);waterBanks.setQuality(q);contactShadow.setQuality(q);
  lastX=Infinity;
 },ratio=>{
  if(needsInitialSize){
   renderer.setDrawingBufferSize(innerWidth,innerHeight,ratio);
   needsInitialSize=false;
  }else renderer.setPixelRatio(ratio);
 },()=>devicePixelRatio,softwareScenery,matchMedia('(pointer: coarse)').matches?1.5:2);
 const beforeShadows=scene.onBeforeRender;
 scene.onBeforeRender=(...args)=>{
  const actorMoved=consumeAnimatedShadowUpdate(scene);
  if(actorMoved&&renderer.shadowMap.enabled&&dynamicShadowsEnabled(quality.effective))renderer.shadowMap.needsUpdate=true;
  // Nature's render hook needs the flag before choosing shadow-visible trees.
  beforeShadows.apply(scene,args);
 };
 const sharedFrameWork=new WorldFrameWork();
 let companionPresence:(()=>{x:number;z:number;chasing?:boolean}|null)|undefined;
 const wildlifeThreats=[{x:0,z:0},{x:0,z:0}];
 function updateWildlife(time:number,x:number,z:number,camera:T.Camera,running:boolean){
  if(!wildlifePreview&&!nativeFish)return;
  const reduced=getDisplayedWater(scene)?.snapshot().reducedMotion??false;
  const present=companionPresence?.(),dog=present?.chasing?present:null;wildlifeThreats[0].x=x;wildlifeThreats[0].z=z;
  wildlifeThreats.length=dog?2:1;if(dog){wildlifeThreats[1]??={x:0,z:0};wildlifeThreats[1].x=dog.x;wildlifeThreats[1].z=dog.z;}
  wildlife?.update(time,x,z,camera,{running,reduced,threats:wildlifeThreats});
  nativeFish?.update(time,x,z,camera,running,reduced);
 }

 let playerWake:{x:number;z:number;dx:number;dz:number;length:number;width:number;power:number}|null=null;
 return {riverExploration,prepareShoreMaps,aquaticPools:nativeFish?.aquaticPools,prepareScene:<T>(prepare:()=>Promise<T>)=>gpuPreparation.run(prepare),prepareDetroitArt:(x:number,z:number,view:T.Camera)=>updateDetroitArt.prepareAt(x,z,view),preloadUnicyclist:()=>unicyclist.preload(),prepareNearbyBerths:(x:number,z:number,view:T.Camera)=>docks.prepareNear(x,z,view),autonomousUnicyclistDiagnostics:()=>unicyclist.diagnostics,autonomousJetsonDiagnostics:()=>jetsonPatrol.diagnostics,wildlifeInspection:wildlife?.inspection,wildlifeBirdInspection:wildlife?.birdInspection,wildlifeTargets:()=>wildlife?.getTargets()??[],setWildlifeCompanion(get:()=>{x:number;z:number;chasing?:boolean}|null){companionPresence=get;},wildlifeEvidence(){return {...wildlife?.snapshot(),fish:nativeFish?{...nativeFish.stats,species:[...nativeFish.stats.species],visibleSpecies:[...nativeFish.stats.visibleSpecies]}:null,shoreline:water.beachStats};},observeStagedActor:stagedProof?.observeActor,prepareYachtClub,prepareCadillacLandmarks,boatWake:(wake:typeof playerWake)=>{playerWake=wake;},prepareSplitDetail:()=>landmarkDetail.prepare(),splitBatchRoot:()=>landmarkDetail.batchRoot,beginSplitView:(camera:T.Camera)=>landmarkDetail.beginView(camera),endSplitView:()=>landmarkDetail.endView(),splitDetail:(enabled:boolean)=>{landmarkDetail.setActive(enabled);nature.setSplitDetail(enabled);},sky:islandSky,prepareUltraTextures:()=>prepareUltraArchitecturalTextures(renderer,quality.ultraActive),ultraTextureStats:()=>ultraArchitectureStats(renderer),trafficRay:traffic.raycast,waterVehicle:water.setVehicle,contactVehicle(pose:ContactShadowPose|null){contactShadow.update(pose);},quality,setBudget(scale:number){quality.setBudget(scale);},setQuality(q:string){quality.setQuality(q);},update(time:number,x:number,z:number,camera:T.Camera,running=true,allowDeferred=true){stagedStudies?.maintainOwnership();stagedProof?.observeView(time,x,z,camera);const firstWorldView=sharedFrameWork.begin(time);if(renderer.shadowMap.enabled&&dynamicShadowsEnabled(quality.effective)&&shadowCadence.shouldRefresh(time,x,z))renderer.shadowMap.needsUpdate=true;referenceGarden?.update(x,z,camera);localLights.beginFrame(x,z);conservatoryGarden.update(x,z);updateYachtClub(x,z,camera,running&&allowDeferred,time);golfCenterDetail.update(x,z,camera,running&&allowDeferred);referenceArchitectureDetail.update(x,z,camera,running&&allowDeferred);playgroundDetail.update(x,z,camera,running&&allowDeferred);const skyLight=islandSky.update(camera,x,z);if(REFERENCE_STYLE&&islandSky.artStyle==='authentic'&&scene.fog instanceof T.FogExp2)scene.fog.density=.00012;const lampNight=1-smooth(-.12,.08,sunDirection(islandSky.renderHour)[1]);if(firstWorldView){coastGuard.update(time,lampNight);bridgeLights.setMood(islandSky.artStyle);streetLights.setMood(islandSky.artStyle);bridgeLights.setNight(lampNight);streetLights.setNight(lampNight);water.setLighting(skyLight.reflection,skyLight.light,skyLight.sun,skyLight.glint);water.setFountainNight(lampNight);}bridgeLights.update(time,x,z);water.setShipWakes([...(scene.userData.fleetWakes??(playerWake?[playerWake]:[])),...traffic.update(time,x,z,lampNight,skyLight.light,running)].slice(0,4));mirrorBridge(camera,skyLight.sun,quality.effective,quality.ultraActive);scene.userData.roadSun=skyLight.sun;roadTraffic(time,camera.position,x,z,lampNight,firstWorldView);
 unicyclist.update(time,x,z,running&&allowDeferred,scene.userData.roadFleetEnabled===false?[]:scene.userData.roadFleetVehicles??[]);
 jetsonPatrol.update(time,x,z,running&&allowDeferred);water.update(time,camera);updateWildlife(time,x,z,camera,running);waterfront.update(x,z,lampNight);koi.update(time,x,z);waterfowl.update(time,x,z);shoreBirds.update(time,x,z);islandLife?.update(time,x,z);fountainFlow.update(time,x,z,lampNight);birds.update(time,x,z);gulls.update(time,x,z);updateReleasedWildlife(time,x,z,camera);activities.update(islandSky.hour,x,z);nature.update(x,z,skyLight.night,skyLight.golden);shoreDetails.update(x,z);beachStats.update(x,z);if(firstWorldView){gardens.animate(time);}waterBanks.update(x,z);geology.update(x,z,allowDeferred);canalRoots.update(x,z);livingCanals.update(x,z,time);if(firstWorldView)canalReflections.update(time);meadow.update(time,x,z,camera.position.y-1.5);updateDetroitArt(x,z,camera,allowDeferred);jeffersonBuildings.update(x,z);jeffersonSignals.update(time,x,z);aquariumLife?.update(time,x,z);dossinLighting?.update(x,z);riverExploration?.update(time,camera,running,getDisplayedWater(scene)?.snapshot().reducedMotion??false);localLights.update();if(Math.hypot(x-lastX,z-lastZ)>30){lastX=x;lastZ=z;historic.scene.visible=visibleWithHysteresis(Math.hypot(x-1428,z-1000),900,historic.scene.visible,50);lakeHabitat.update(x,z);lagoonBridge.visible=visibleWithHysteresis(Math.hypot(x-3950,z+200),600,lagoonBridge.visible,40);facilities.update(x,z);streetStats.update(x,z);gardens.update(x,z);oudolf.update(x,z);for(const item of landmarkDraws){const distance=Math.hypot(item.center.x-x,item.center.z-z);item.mesh.visible=!item.mesh.userData.staticSprayReplaced&&(/MacArthur/.test(item.mesh.name)||visibleWithHysteresis(distance,item.range+item.radius,item.mesh.visible,item.range<200?14:45));item.mesh.castShadow=directionalCasterEligible(quality.effective,Math.max(0,distance-(item.mesh.castShadow?12:0)),item.radius,item.shadow);}}},stats:{jefferson:{buildings:jeffersonBuildings.stats,signals:jeffersonSignals.stats,sidewalks:jeffersonSidewalks.stats},performanceDiagnostic:localPerformanceProbe(),bridgePhotoFinish,bridgeRailFinish,water:{shallow:water.shallowStats,beach:water.beachStats},wildlifePreview:{enabled:wildlifePreview,fauna:wildlife?.stats,fish:nativeFish?.stats},groundBatch,conservatoryGarden:conservatoryGarden.stats,splitLandmarks:landmarkDetail.stats,smallBridges:smallBridges.stats,traffic:traffic.stats,waterfowl:waterfowl.stats,gulls:gulls.stats,shoreBirds:shoreBirds.stats,livingIslandPreview:{enabled:livingIslandPreview,fauna:islandLife?.stats,utilityAccess:islandUtilityAccess},activities:activities.stats,meadow:meadow.stats,playgrounds:playgroundStats,golfCenter:golfStats,yachtClub:yachtStats,koi:koi.stats,fountains:fountainFlow.stats,lakeHabitat:lakeHabitat.stats,birds:birds.stats,facilities:facilities.stats,beaches:{triangles:beachStats.triangles,detail:beachStats.stats},shore:{...shoreDetails.stats,lagoonSedges:waterBanks.stats,strata:shoreStrata.stats},geology:geology.stats,canalRoots:canalRoots.stats,livingCanals:livingCanals.stats,canalReflections:canalReflections.stats,gardens:gardens.stats,street:streetStats,nature:nature.stats,trees:nature.stats.trees,landmarks:data.landmarks.length,roads:data.roads.length}};

}
