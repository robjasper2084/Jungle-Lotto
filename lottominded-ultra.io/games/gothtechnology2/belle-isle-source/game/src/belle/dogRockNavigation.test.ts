import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {DogView} from '../detroit/dog-view.ts';
import {ElmwoodCompanion} from '../detroit/elmwood-companion.ts';
import type {DogCompanion} from '../detroit/companion.ts';
import {ParkTerrain,type ParkMap} from './terrain.ts';
import {FlightSolids} from './flightCollision.ts';
import {RockContactSurface,registerRockContactSurface} from './rockContacts.ts';
import {addGeology} from './geology.ts';
import {fitRockReviewGeometry} from './polyhavenRockReview.ts';
import {REVIEW_ROCK_FILES} from './polyhavenRockReviewFiles.ts';
import {createDogGroundContacts,DOG_ROCK_LIMITS} from './dogGroundContacts.ts';
import {dogRockInspection,planDogRockGuideArrival} from './dogRockInspection.ts';
import {cameraFraming} from './precisionCamera.ts';
import {RideCore} from '../../runtime/ride-core/src/ridecore.ts';
import {DogBehavior,dogDirectSteering,moveDogNavigation} from './dogBehavior.ts';
import {advanceDogClamber,beginDogClamber,cancelDogClamber,dogIsClambering} from './dogRockLocomotion.ts';
import {dogWaterPathClear,type SwimmingDog,type DogWaterPoint} from './dogSwimming.ts';
import {aquariumInside,aquariumRay} from './aquarium.ts';
import {dossinInside,dossinRay} from './dossin.ts';
import {yachtInside,yachtRay} from './yachtClub.ts';
import {greenhouseInside} from './conservatory.ts';

const map:ParkMap=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8'));
const center={x:2388.45,z:208.92};
const dog=(x:number,y:number,z:number,heading=0):SwimmingDog=>({x,y,z,heading,speed:0,groundPitch:0,groundRoll:0,sit:0,lie:0});
const close=(a:number,b:number,e=1e-6)=>assert(Math.abs(a-b)<e,`${a} versus ${b}`);
const inspectionViewports=[[2560,1440],[320,568],[390,340],[768,1024],[1024,768]] as const;
// Execute the shipped camera branch, including its floor and obstruction rays,
// so the framing regression cannot silently use a different camera equation.
const main=ts.createSourceFile('main.ts',readFileSync(new URL('./main.ts',import.meta.url),'utf8'),ts.ScriptTarget.Latest,true,ts.ScriptKind.TS);
let cameraBranch:ts.Block|undefined,guideHandler:ts.ArrowFunction|undefined;
const findCamera=(node:ts.Node)=>{
 if(ts.isIfStatement(node)&&node.expression.getText(main).replace(/\s/g,'')==='camera.fov!==viewFov'){assert(!cameraBranch);assert(ts.isBlock(node.parent));cameraBranch=node.parent;}
 if(ts.isBinaryExpression(node)&&node.left.getText(main)==='button.onclick'&&ts.isArrowFunction(node.right)&&node.right.getText(main).includes('planDogRockGuideArrival')){assert(!guideHandler);guideHandler=node.right;}
 ts.forEachChild(node,findCamera);
};findCamera(main);assert(cameraBranch&&guideHandler);
const cameraScript=new vm.Script(ts.transpileModule(cameraBranch.getText(main),{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText);
const guideScript=new vm.Script(ts.transpileModule('('+guideHandler.getText(main)+')()',{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText);
const companionSource=ts.createSourceFile('parkCompanion.ts',readFileSync(new URL('./parkCompanion.ts',import.meta.url),'utf8'),ts.ScriptTarget.Latest,true,ts.ScriptKind.TS);
let relocateMethod:ts.MethodDeclaration|undefined;
const findRelocate=(node:ts.Node)=>{if(ts.isMethodDeclaration(node)&&node.name.getText(companionSource)==='relocate')relocateMethod=node;ts.forEachChild(node,findRelocate);};findRelocate(companionSource);assert(relocateMethod);
const relocate=vm.runInNewContext(ts.transpileModule('({'+relocateMethod.getText(companionSource)+'})',{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,{cancelDogClamber}).relocate as (this:unknown,rider:CameraPose)=>void;
type CameraPose={x:number;y:number;z:number;headingY:number;speed:number};
function ordinaryRockCamera(terrain:ParkTerrain,pose:CameraPose,cameraYaw:number,aspect=16/9,reduced=false){
 const camera=new T.PerspectiveCamera(60,aspect,.08,22000),target=new T.Vector3(),desired=new T.Vector3();
 cameraScript.runInNewContext({cameraFraming,activeThirdView:()=>'chase',camera,terrain,pose:{...pose,footBlend:1},cameraYaw,cameraPitch:.22,data:map,forward:new T.Vector3(),target,desired,
  aquariumInside,aquariumRay,dossinInside,dossinRay,yachtInside,yachtRay,greenhouseInside,first:false,swimmingView:false,slide:null,heroWater:null,swimmer:null,reduced,dt:1/60,clock:0,paused:false,hasOpenDialog:()=>false,snap:true,
  hero:{root:{visible:true},rider:{visible:true}},world:{update(){}}});
 camera.updateMatrixWorld(true);return{camera,target,desired};
}
function projectedBox(box:T.Box3,camera:T.Camera){
 const projected=new T.Box3();for(const x of [box.min.x,box.max.x])for(const y of [box.min.y,box.max.y])for(const z of [box.min.z,box.max.z])projected.expandByPoint(new T.Vector3(x,y,z).project(camera));return projected;
}
function assertInFrame(box:T.Box3,label:string){
 assert(box.min.x>-.94&&box.max.x<.94&&box.min.y>-.94&&box.max.y<.94&&box.min.z>-1&&box.max.z<1,`${label}: ${JSON.stringify({min:box.min,max:box.max})}`);
}
// Native run 47396545914 at d52a1632: recorded before/after paw soles for PNG20
// (metres, rounded to 10 decimals), normal then reduced motion. Read-only observations.
const capturedContactPaws=[
 [[2503.4507831461,2.6808986289,292.4751348877],[2503.5843486354,2.6682461289,292.1853825338],[2503.0303485055,2.1404345015,291.7894734782],[2503.3481985684,2.2244379948,291.7649052500]],
 [[2503.4317179284,2.4915239244,293.0742784854],[2503.7479490524,2.5546163544,292.9284717446],[2503.7128289084,2.6677069109,292.1441932694],[2503.9183002379,2.6291580889,292.4588563009]],
 [[2503.4944942611,2.7095490494,292.5474042459],[2503.6391235066,2.6448212096,292.2805038477],[2503.0787438461,2.1873903080,291.8740954039],[2503.4843821754,2.3660042270,291.9790318907]],
 [[2503.2900570516,2.2348605413,293.1755162052],[2503.6683244750,2.5230946411,292.9847035286],[2503.6164529287,2.7672170118,292.4713687856],[2503.8150692118,2.6496890871,292.7379245311]],
];
let assetPromise:ReturnType<GLTFLoader['parseAsync']>|undefined;
function asset(){
 const loader=new GLTFLoader();loader.register(()=>({name:'CPU_ONLY_DOG_TEXTURES',loadTexture:()=>Promise.resolve(new T.Texture())}));
 return assetPromise??=loader.parseAsync(Uint8Array.from(readFileSync(new URL('../../public/exports/glb/DS_Boerboel_01/DS_Boerboel_Elmwood.glb',import.meta.url))).buffer,'');
}
function fixture(geometry:T.BufferGeometry,top=.2){
 const terrain=new ParkTerrain(map),base=terrain.height(center.x,center.z),matrix=new T.Matrix4().makeTranslation(center.x,base,center.z);
 terrain.registerBoulders([{...center,bottom:base,top:base+top,radius:1}]);
 const contacts=new RockContactSurface([{id:'visible-fixture',geometry,matrix,collider:center}]),release=registerRockContactSurface(terrain,contacts);
 return{terrain,base,contacts,env:createDogGroundContacts(terrain),dispose(){release();geometry.dispose();}};
}
test('support-aware broad phase excludes only the named rock; trees and unselected rocks remain physical',()=>{
 const solids=new FlightSolids(),ray={x:1,y:0,z:0},origin={x:0,y:3,z:0};
 solids.add({x:4,z:0,bottom:2,top:5,radius:.5,kind:'rock'});solids.add({x:7,z:0,bottom:2,top:5,radius:.5,kind:'rock'});
 close(solids.ray(origin,ray,10,.2)!,3.3);close(solids.ray(origin,ray,10,.2,[{x:4,z:0}])!,6.3);
 assert.equal(solids.ray(origin,ray,10,.2,[]),solids.ray(origin,ray,10,.2));
 solids.add({x:4,z:0,bottom:2,top:5,radius:.1,kind:'tree'});close(solids.ray(origin,ray,10,.2,[{x:4,z:0},{x:7,z:0}])!,3.7);
});
test('a reachable exact rock top is walkable, while a tall vertical face and every ordinary caller remain blocked',()=>{
 const f=fixture(new T.BoxGeometry(2,.2,2).translate(0,.1,0));
 const d=dog(center.x-2,f.base,center.z,Math.PI/2),goal={x:center.x+2,z:center.z};
 assert(f.terrain.obstructed(center.x,center.z,.28));assert.equal(f.terrain.height(center.x,center.z),f.base);
 const contact=f.env.sample(center.x,center.z,f.base);assert(contact);assert.equal(contact.tag,'Rock-Surface');close(contact.floor,f.base+.2);assert.equal(contact.traction,1.45);
 assert(dogWaterPathClear(f.env,d,goal,true));let max=f.base;for(let i=0;i<360;i++){moveDogNavigation(d,goal,1/60,f.env,1);max=Math.max(max,d.y);}assert(max>f.base+.19);assert(d.x>center.x+1.5);close(d.y,f.base);
 assert.equal(f.env.paw(center.x+1.7,center.z,f.base+.5,1)?.id,'ground','Exit ray reaches actual ground outside the rendered silhouette');
 f.dispose();
 const wall=fixture(new T.BoxGeometry(2,2,2).translate(0,1,0),2);
 assert.equal(wall.env.sample(center.x,center.z,wall.base),null);assert.equal(wall.env.clamber(dog(center.x-1.4,wall.base,center.z,Math.PI/2),goal),null);
 assert.equal(wall.env.paw(center.x,center.z,wall.base+.2,1),null,'Ground hidden under a solid is never a foot fallback');wall.dispose();
});
test('exact chest rays still hit a protrusion after its own supported rock proxy is selectively excluded',()=>{
 const base=new T.BoxGeometry(2,.2,2).translate(0,.1,0),pillar=new T.BoxGeometry(.18,1.3,1.3).translate(0,.85,0),geometry=mergeGeometries([base,pillar])!;base.dispose();pillar.dispose();
 const f=fixture(geometry,1.5),a={x:center.x-.7,y:f.base+.2,z:center.z},b={x:center.x+.7,y:f.base+.2,z:center.z};
 assert(f.env.sample(a.x,a.z,a.y)?.support);assert(f.env.sample(b.x,b.z,b.y)?.support);assert.equal(f.env.clear(a,b,.28),false);
 f.terrain.boxes.push({minX:center.x-.65,maxX:center.x-.62,minZ:center.z-.8,maxZ:center.z+.8,base:f.base,height:2});
 assert.equal(f.terrain.obstructedWithRockSupport(center.x-.64,center.z,.02,[center]),true,'A thin real gate/wall is retained');f.dispose();
});
test('actual mapped rock traversal starts with the ordinary companion reset and Follow inputs and returns to ground at 20/60 Hz',()=>{
 for(const hz of [20,60]){
  const terrain=new ParkTerrain(map),geology=addGeology(new T.Scene(),map,terrain),env=createDogGroundContacts(terrain),visit=dogRockInspection(terrain)!;assert(visit);
  const rider={x:visit.x,y:2,z:visit.z,headingY:visit.heading,speed:0},ground={height:0,normal:{x:0,y:1,z:0},surface:'pavement' as const,offCourse:false};
  const d=new ElmwoodCompanion({sampleGround(x,z,out){terrain.sampleGround(x,z,ground);out.height=ground.height;Object.assign(out.normal,ground.normal);out.offCourse=ground.offCourse;out.surface='pavement';return out;},raycast:(...args)=>terrain.raycast(...args),raycastObstacle:(origin,direction,distance,width)=>terrain.raycastObstacle(origin,direction,distance,width)});
  d.reset(rider);const behavior=new DogBehavior();let steering:DogWaterPoint|null=null,maxY=d.y,largestStep=0,sawClimb=false;
  for(let i=0;i<15*hz;i++){
   const distance=Math.min(6,i/hz*1.4);rider.x=visit.x+Math.sin(visit.heading)*distance;rider.z=visit.z+Math.cos(visit.heading)*distance;behavior.observePlayer(rider);
   if(behavior.tick(1/hz)&&!dogIsClambering(d)){const desired=behavior.desired(rider);steering=desired?dogDirectSteering(env,d,desired):null;}
   const before={x:d.x,y:d.y,z:d.z};moveDogNavigation(d,steering,1/hz,env,4.4);largestStep=Math.max(largestStep,Math.hypot(d.x-before.x,d.y-before.y,d.z-before.z));maxY=Math.max(maxY,d.y);sawClimb||=dogIsClambering(d);
  }
  assert(sawClimb);assert(maxY>2.5&&maxY<3);assert(largestStep<.28,'Every body increment is bounded; no pose teleport');close(d.y,terrain.height(d.x,d.z));const goal=behavior.desired(rider)!;assert(Math.hypot(d.x-goal.x,d.z-goal.z)<1.05);geology.dispose();
 }
});
test('a new wall aborts a clamber and high-priority Stay cancels its horizontal authority immediately',()=>{
 const terrain=new ParkTerrain(map),geology=addGeology(new T.Scene(),map,terrain),env=createDogGroundContacts(terrain),d=dog(2388.14213016994,2,207.7710141520996,.2617993877991494),goal={x:2389,z:211};
 const plan=env.clamber(d,goal);assert(plan);beginDogClamber(d,plan);advanceDogClamber(d,goal,1/60,env);assert(dogIsClambering(d));
 const behavior=new DogBehavior(),before={x:d.x,z:d.z,heading:d.heading};behavior.issue('stay',d);assert(!dogIsClambering(d));assert.deepEqual({x:d.x,z:d.z,heading:d.heading},before);assert(behavior.locked);
 behavior.issue('come',d);const retry=env.clamber(d,goal);assert(retry);beginDogClamber(d,retry);terrain.boxes.push({minX:d.x-.1,maxX:d.x+.2,minZ:d.z+.02,maxZ:d.z+.05,base:2,height:2});const x=d.x,z=d.z;advanceDogClamber(d,goal,.05,env);assert(!dogIsClambering(d));close(d.x,x);close(d.z,z);
 geology.dispose();
});
test('actual Boerboel soles contact transformed triangle supports; planted feet do not float, clip or accumulate a paused pose',async()=>{
 const source=await asset(),view=new DogView(source),geometry=new T.BoxGeometry(4,.1,4),matrix=new T.Matrix4().compose(new T.Vector3(0,.2,0),new T.Quaternion().setFromEuler(new T.Euler(.22,.4,-.18)),new T.Vector3(1,1,1)),surface=new RockContactSurface([{id:'rendered-slope',geometry,matrix,collider:{x:0,z:0}}]);
 view.setPawSurface((x,z,y,drop)=>surface.sample(x,z,y,drop));const hit=surface.sample(0,0,2,3)!,heading=.43,n=hit.normal,s=Math.sin(heading),c=Math.cos(heading),d=dog(0,hit.y,0,heading);
 d.groundPitch=Math.atan2(n.x*s+n.z*c,n.y);d.groundRoll=-Math.atan2(n.x*c-n.z*s,n.y);
 for(let i=0;i<120;i++)view.update(d as unknown as DogCompanion,1/60);
 const snapshot=view.pawSnapshot()!;assert.equal(snapshot.chains,4);assert(snapshot.feet.every(f=>f.planted&&f.support==='rendered-slope'&&Math.abs(f.error)<.003));assert(snapshot.queries<=24);
 view.root.updateMatrixWorld(true);let min=Infinity;
 view.model.traverse(object=>{const mesh=object as T.SkinnedMesh;if(!mesh.isSkinnedMesh)return;mesh.skeleton.update();const p=mesh.geometry.getAttribute('position'),ids=mesh.geometry.getAttribute('skinIndex'),weights=mesh.geometry.getAttribute('skinWeight');
  for(let i=0;i<p.count;i++){let paw=false;for(let k=0;k<4;k++)if(weights.getComponent(i,k)>.99&&mesh.skeleton.bones[ids.getComponent(i,k)].name.includes('_paw_'))paw=true;if(!paw)continue;
   const vertex=new T.Vector3().fromBufferAttribute(p,i);mesh.applyBoneTransform(i,vertex);vertex.applyMatrix4(mesh.matrixWorld);const contact=surface.sample(vertex.x,vertex.z,2,4);if(contact)min=Math.min(min,vertex.y-contact.y);
  }
 });assert(min>=.009&&min<.018,`Real skin clearance: ${min}`);
 const planted=snapshot.feet.map(f=>f.sole);d.reducedMotion=true;for(let i=0;i<20;i++)view.update(d as unknown as DogCompanion,0);view.pawSnapshot()!.feet.forEach((f,i)=>{close(f.sole.x,planted[i].x,1e-5);close(f.sole.y,planted[i].y,1e-5);close(f.sole.z,planted[i].z,1e-5);});
 d.swimBlend=1;view.update(d as unknown as DogCompanion,0);assert.equal(view.pawSnapshot()!.solves,0,'Water paddling retains pose authority');assert.equal(new DogView(source).pawSnapshot(),null,'Legacy/cabin copies are opt-in');surface.dispose();geometry.dispose();
});
test('the moving Follow route keeps the shipped skinned paw soles outside the actual boulder and grounds all four after exit',async()=>{
 const terrain=new ParkTerrain(map),geology=addGeology(new T.Scene(),map,terrain),env=createDogGroundContacts(terrain),visit=dogRockInspection(terrain)!,view=new DogView(await asset()),behavior=new DogBehavior();
 const rider={x:visit.x,y:2,z:visit.z,headingY:visit.heading,speed:0},ground={height:0,normal:{x:0,y:1,z:0},surface:'pavement' as const,offCourse:false};
 const d=new ElmwoodCompanion({sampleGround(x,z,out){terrain.sampleGround(x,z,ground);out.height=ground.height;Object.assign(out.normal,ground.normal);out.offCourse=ground.offCourse;out.surface='pavement';return out;},raycast:(...args)=>terrain.raycast(...args),raycastObstacle:(origin,direction,distance,width)=>terrain.raycastObstacle(origin,direction,distance,width)});d.reset(rider);view.setPawSurface(env.paw);
 const samples:{mesh:T.SkinnedMesh;index:number;name:string}[]=[];
 view.model.traverse(object=>{const mesh=object as T.SkinnedMesh;if(!mesh.isSkinnedMesh)return;const p=mesh.geometry.getAttribute('position'),ids=mesh.geometry.getAttribute('skinIndex'),weights=mesh.geometry.getAttribute('skinWeight');
  for(let i=0;i<p.count;i++){if(p.getY(i)>.025||i%5)continue;for(let k=0;k<4;k++)if(weights.getComponent(i,k)>.99&&mesh.skeleton.bones[ids.getComponent(i,k)].name.includes('_paw_'))samples.push({mesh,index:i,name:mesh.skeleton.bones[ids.getComponent(i,k)].name});}
 });assert(samples.length>200);
 let steering:DogWaterPoint|null=null,worst=0,worstDetail='',rockFeet=0;
 for(let i=0;i<900;i++){
  const distance=Math.min(6,i/60*1.4);rider.x=visit.x+Math.sin(visit.heading)*distance;rider.z=visit.z+Math.cos(visit.heading)*distance;behavior.observePlayer(rider);
  if(behavior.tick(1/60)&&!dogIsClambering(d)){const desired=behavior.desired(rider);steering=desired?dogDirectSteering(env,d,desired):null;}
  moveDogNavigation(d,steering,1/60,env,4.4);view.update(d,1/60);if(i%6)continue;
  view.root.updateMatrixWorld(true);view.model.traverse(object=>{const mesh=object as T.SkinnedMesh;if(mesh.isSkinnedMesh)mesh.skeleton.update();});
  rockFeet+=view.pawSnapshot()!.feet.filter(foot=>foot.planted&&foot.support?.startsWith('boulder:')).length;
  for(const {mesh,index,name}of samples){const p=new T.Vector3().fromBufferAttribute(mesh.geometry.getAttribute('position'),index);mesh.applyBoneTransform(index,p);p.applyMatrix4(mesh.matrixWorld);const hit=geology.contacts.sample(p.x,p.z,5,5),floor=Math.max(terrain.height(p.x,p.z),hit?.y??-Infinity),clip=floor-p.y;if(clip>worst){worst=clip;worstDetail=JSON.stringify({frame:i,name,dog:{x:d.x,y:d.y,z:d.z},clambering:dogIsClambering(d),foot:{x:p.x,y:p.y,z:p.z},floor});}}
 }
 assert(rockFeet>8,'Paw support is demonstrated on the actual mapped stone');assert(worst<.008,`Skin penetration ${worst}m: ${worstDetail}`);
 assert(view.pawSnapshot()!.feet.every(foot=>foot.planted&&foot.support==='ground'&&Math.abs(foot.error)<.003),'Every foot returns to actual ground: '+JSON.stringify(view.pawSnapshot()));geology.dispose();
});

test('High artwork supports the ordinary Stay–Guide–Come route with actual skin clearance at every frame and returns all paws to ground',async t=>{
 const loader=new GLTFLoader();loader.register(()=>({name:'CPU_ONLY_ROCK_TEXTURES',loadTexture:()=>Promise.resolve(new T.Texture())}));
 const review=[];
 for(const file of REVIEW_ROCK_FILES){
  const source=await loader.parseAsync(Uint8Array.from(readFileSync(new URL('../../public/belle/polyhaven-review/'+file,import.meta.url))).buffer,'');source.scene.updateMatrixWorld(true);
  let mesh:T.Mesh|undefined;source.scene.traverse(object=>{if((object as T.Mesh).isMesh)mesh=object as T.Mesh;});assert(mesh);
  const geometry=mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);review.push({geometry:fitRockReviewGeometry(geometry),material:new T.MeshStandardMaterial()});geometry.dispose();
 }
 const terrain=new ParkTerrain(map),geology=addGeology(new T.Scene(),map,terrain,review);geology.setQuality('high');geology.update(map.spawn.x,map.spawn.z,true);
 const trees=JSON.parse(readFileSync(new URL('../../public/belle/nature/placements.json',import.meta.url),'utf8')).trees as {x:number;z:number;y?:number;scale?:number}[];
 for(const tree of trees){const y=tree.y??terrain.height(tree.x,tree.z);terrain.flightSolids.add({x:tree.x,z:tree.z,bottom:y,top:y+20,radius:.28*(tree.scale??1),kind:'tree'});}
 const env=createDogGroundContacts(terrain),visit=dogRockInspection(terrain);assert(visit);assert.equal(visit.contactProfile,'review');assert.equal(visit.rockId,'boulder:31');
 // Exercise the real Guide reset/dismount sequence: its clear side step must
 // end at each authored person coordinate, not 0.68 m beside the waypoint.
 for(const target of [visit,visit.recall]){
  const spawn=planDogRockGuideArrival(terrain,target);assert(spawn,'A collision-validated parking point exists');
  const core=new RideCore(terrain,{spawn}),state:Record<string,unknown>&{cameraYaw:number;cameraPitch:number;first:boolean}={terrain,core,planDogRockGuideArrival,farSide:target===visit.recall,
   companion:{rockInspection:()=>visit,relocate(){}},button:{dataset:{}},rockNote:{textContent:''},active:true,start:{click(){}},el:()=>({close(){}}),
   cameraYaw:.37,cameraPitch:.1,first:true};
  Object.assign(state,{chooseView(value:boolean){state.first=value;state.cameraYaw=0;},jump(x:number,z:number,headingY:number){core.reset({position:{x,y:terrain.height(x,z),z},headingY});state.cameraYaw=0;state.cameraPitch=.1;}});
  guideScript.runInNewContext(state);
  assert.equal(core.current.footMode,2);close(core.current.x,target.x);close(core.current.z,target.z);close(core.current.headingY,target.heading);
  assert.equal(state.first,false);close(state.cameraYaw,target.cameraYaw);close(state.cameraPitch,.22);
  assert(Math.hypot(core.current.parkX-core.current.x,core.current.parkZ-core.current.z)>.6,'The parked wheel remains separate from the person');
 }
 const receiptPlayer={...visit.recall,y:terrain.height(visit.recall.x,visit.recall.z),headingY:visit.recall.heading,speed:0};
 const oldCamera=ordinaryRockCamera(terrain,receiptPlayer,0).camera;
 for(const reduced of [false,true])for(const [width,height]of inspectionViewports){
  const aspect=width/height,{camera,target}=ordinaryRockCamera(terrain,receiptPlayer,visit.recall.cameraYaw,aspect,reduced);
  const hero=projectedBox(new T.Box3(new T.Vector3(receiptPlayer.x-.5,receiptPlayer.y,receiptPlayer.z-.5),new T.Vector3(receiptPlayer.x+.5,receiptPlayer.y+1.9,receiptPlayer.z+.5)),camera);
  const poses=capturedContactPaws.slice(reduced?2:0,reduced?4:2),oldPoints=poses.flat().map(p=>new T.Vector3(...p).project(oldCamera));
  assert(Math.min(...oldPoints.map(p=>p.y))<-1.2,'The unmodified far-side orbit reproduces the native cropped paws');
  for(const pose of poses){const paws=new T.Box3().setFromPoints(pose.map(p=>new T.Vector3(...p).project(camera)));assertInFrame(paws,'Native before/after contact paws');assert(paws.max.x<hero.min.x-.01,'The hero cannot cover the contact paws');}
  close(camera.fov,60);close(camera.position.distanceTo(target),Math.hypot(4.8,1.4+.22*3));
  // The same ordinary camera still retracts for physical obstructions.
  const halfway=camera.position.clone().lerp(target,.5);terrain.boxes.push({minX:halfway.x-.2,maxX:halfway.x+.2,minZ:halfway.z-.2,maxZ:halfway.z+.2,base:2,height:4});
  try{assert(ordinaryRockCamera(terrain,receiptPlayer,visit.recall.cameraYaw,aspect,reduced).camera.position.distanceTo(target)<3,'Normal collision prevents the inspection orbit from crossing a wall');}finally{terrain.boxes.pop();}
 }
 const source=await asset(),runs=[...[20,30,60,120].map(hz=>({hz,hold:0})),...[1,2.17,4.8].flatMap(hold=>[20,60].map(hz=>({hz,hold})))];
 let measuredPeak=0,measuredClip=0,framedContacts=0,maxFramedExtent=0;
 for(const {hz,hold}of runs){
  const ground={height:0,normal:{x:0,y:1,z:0},surface:'pavement' as const,offCourse:false};
  const d=new ElmwoodCompanion({sampleGround(x,z,out){terrain.sampleGround(x,z,ground);out.height=ground.height;Object.assign(out.normal,ground.normal);out.offCourse=ground.offCourse;out.surface='pavement';return out;},raycast:(...args)=>terrain.raycast(...args),raycastObstacle:(origin,direction,distance,width)=>terrain.raycastObstacle(origin,direction,distance,width)});
  const rider={x:visit.x,y:terrain.height(visit.x,visit.z),z:visit.z,headingY:visit.heading,speed:0};d.reset(rider);
  const behavior=new DogBehavior(),view=new DogView(source);view.setPawSurface(env.paw);behavior.observePlayer(rider);behavior.issue('stay',d);
  const held={x:d.x,z:d.z,heading:d.heading};
  for(let i=0;i<Math.ceil(hold*hz);i++){behavior.tick(1/hz);behavior.enforce(d,1/hz);view.update(d,1/hz);}assert.deepEqual({x:d.x,z:d.z,heading:d.heading},held);
  Object.assign(rider,{x:visit.recall.x,z:visit.recall.z});rider.y=terrain.height(rider.x,rider.z);
  // Use the production relocation method called by the Guide, with the real
  // held behavior and dog; constructing unrelated DOM/audio controls is not needed.
  relocate.call({terrain,enabled:true,dog:d,behavior,anchor:{...rider}},rider);behavior.enforce(d,0);assert.deepEqual({x:d.x,z:d.z,heading:d.heading},held);behavior.issue('come',d);
  const cameras=inspectionViewports.map(([width,height])=>({width,height,...ordinaryRockCamera(terrain,rider,visit.recall.cameraYaw,width/height)})),bodyBox=new T.Box3();
  const vertices:{mesh:T.SkinnedMesh;index:number;name:string}[]=[];
  view.model.traverse(object=>{const mesh=object as T.SkinnedMesh;if(!mesh.isSkinnedMesh)return;const p=mesh.geometry.getAttribute('position'),ids=mesh.geometry.getAttribute('skinIndex'),weights=mesh.geometry.getAttribute('skinWeight');
   for(let i=0;i<p.count;i++){if(p.getY(i)>.025||i%5)continue;for(let k=0;k<4;k++)if(weights.getComponent(i,k)>.99&&mesh.skeleton.bones[ids.getComponent(i,k)].name.includes('_paw_'))vertices.push({mesh,index:i,name:mesh.skeleton.bones[ids.getComponent(i,k)].name});}
  });assert(vertices.length>200);
  let goal:DogWaterPoint|null=null,worst=0,worstDetail='',rise=0,rockFrames=0,rockFeet=0,groundFrames=0,largestStep=0,peakQueries=0;const point=new T.Vector3();
  for(let i=0;i<12*hz;i++){
   if(behavior.tick(1/hz)&&!dogIsClambering(d)){const desired=behavior.desired(rider);goal=desired?dogDirectSteering(env,d,desired):null;}
   const before={x:d.x,y:d.y,z:d.z};moveDogNavigation(d,goal,1/hz,env,4.4);behavior.enforce(d,1/hz);view.update(d,1/hz);largestStep=Math.max(largestStep,Math.hypot(d.x-before.x,d.y-before.y,d.z-before.z));
   view.root.updateMatrixWorld(true);view.model.traverse(object=>{const mesh=object as T.SkinnedMesh;if(mesh.isSkinnedMesh)mesh.skeleton.update();});
   const paws=view.pawSnapshot()!;peakQueries=Math.max(peakQueries,paws.queries);rockFeet+=paws.feet.filter(foot=>foot.planted&&foot.support===visit.rockId).length;
   for(const {mesh,index,name}of vertices){point.fromBufferAttribute(mesh.geometry.getAttribute('position'),index);mesh.applyBoneTransform(index,point);point.applyMatrix4(mesh.matrixWorld);const hit=geology.contacts.sample(point.x,point.z,5,5),floor=Math.max(terrain.height(point.x,point.z),hit?.y??-Infinity),clip=floor-point.y;if(clip>worst){worst=clip;worstDetail=JSON.stringify({hz,hold,frame:i,name,foot:point.toArray(),floor});}}
   const contact=env.sample(d.x,d.z,d.y);if(contact?.tag==='Rock-Surface'&&(d as ElmwoodCompanion&SwimmingDog).rockSupport===visit.rockId){
    rockFrames++;rise=Math.max(rise,d.y-rider.y);
    bodyBox.setFromObject(view.root,true);
    for(const {camera,width,height}of cameras){
     const envelope=projectedBox(bodyBox,camera);for(const foot of paws.feet)envelope.expandByPoint(new T.Vector3(foot.sole.x,foot.sole.y,foot.sole.z).project(camera));
     assertInFrame(envelope,`Whole animated dog and four paws at ${width}×${height}, ${hz} Hz, hold ${hold}, frame ${i}`);maxFramedExtent=Math.max(maxFramedExtent,Math.abs(envelope.min.x),Math.abs(envelope.max.x),Math.abs(envelope.min.y),Math.abs(envelope.max.y));
    }framedContacts++;
   }
   if(rockFrames&&contact?.tag==='Ground'&&!contact.support&&paws.feet.every(foot=>foot.planted&&foot.support==='ground'&&Math.abs(foot.error)<.003))groundFrames++;
  }
  assert(rise>.15&&rockFrames>hz*.5&&rockFeet>8,'Visible, physically supported High rock crossing');assert(largestStep<.28,'Every step is swept; no pose teleport');
  assert(worst<.008,`Actual High skin penetration ${worst} m: ${worstDetail}`);assert(peakQueries<=68,`Bounded real contact queries: ${peakQueries}`);
  assert(groundFrames>hz&&view.pawSnapshot()!.feet.every(foot=>foot.planted&&foot.support==='ground'&&Math.abs(foot.error)<.003),'Four grounded paws after the visible exit');
  measuredPeak=Math.max(measuredPeak,peakQueries);measuredClip=Math.max(measuredClip,worst);
 }
 assert(framedContacts>500);t.diagnostic(`High 20/30/60/120 Hz plus six Stay phases: peak ${measuredPeak} queries, worst skin penetration ${measuredClip} m; ${framedContacts} whole-dog contact frames at ${inspectionViewports.length} viewport aspects inside NDC ±${maxFramedExtent}`);geology.dispose();for(const item of review){item.geometry.dispose();item.material.dispose();}
});
