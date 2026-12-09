import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {HeroSwimmingController,HERO_WATER_LIMITS,heroEntryPoint,heroWaterPathClear,type HeroWaterEnvironment,type HeroWaterPose,type HeroSwimEntry} from './heroSwimming.ts';
import {createHeroSwimmingNavigation} from './heroSwimmingNavigation.ts';
import {ParkTerrain,type ParkMap} from './terrain.ts';
import {DisplayedWaterSurface} from './displayedWater.ts';
import {RideCore} from '../../runtime/ride-core/src/ridecore.ts';
import type {TerrainSampler} from '../../runtime/ride-core/src/terrain.ts';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {HeroSwimmingView,type HeroSwimmingRig} from './heroSwimmingView.ts';
import {RockContactSurface,registerRockContactSurface} from './rockContacts.ts';

const entry:HeroSwimEntry={id:'graded-test',x:0,z:0,nx:1,nz:0,distance:24};
const environment:HeroWaterEnvironment={
 sample(x,z){if(x>36||Math.abs(z)>8||!Number.isFinite(x+z))return null;return{floor:x<0?.12-x*.03:-.12-x*.085-x*x*.0015,surface:0,wet:x>=0,dx:0,dz:0,tag:x<0?'Ground':'Water-Surface',normalY:1};},
 clear:()=>true,exitGround(x,z){return x<-.3&&Math.abs(z)<8?{x,y:.12-x*.03,z}:null;}
};
const pose=():HeroWaterPose=>({x:-3,y:.21,z:0,headingY:Math.PI/2,speed:0,footMode:2,footBlend:1});
function advance(swim:HeroSwimmingController,p:HeroWaterPose,seconds:number,hz=60,reduced=false,inputs={throttle:0,steer:0}){
 for(let i=0;i<Math.round(seconds*hz);i++){const before={...p},movement=swim.update(p,1/hz,inputs,true,reduced);if(movement)Object.assign(p,movement);assert(Math.hypot(p.x-before.x,p.z-before.z)<=HERO_WATER_LIMITS.walkSpeed/hz+.00001);assert(Math.abs(p.y-before.y)<=HERO_WATER_LIMITS.verticalSpeed/hz+.00001);}
}

test('player enters by body contact, swims and treads with supported clearance, dives, surfaces and exits via a ground ray',()=>{
 const swim=new HeroSwimmingController(environment,[entry]),p=pose(),seen=new Set<string>();assert(swim.command('swim',p));
 for(let i=0;i<1800;i++){const movement=swim.update(p,1/60,{throttle:0,steer:0});if(movement)Object.assign(p,movement);seen.add(swim.mode);}
 assert(seen.has('land')&&seen.has('wading')&&seen.has('swimming')&&seen.has('treading'));assert(swim.active);assert(p.x>23.7);assert(Math.abs(p.y+HERO_WATER_LIMITS.surfaceDraft)<.015);assert(swim.floor<p.y-.8);
 assert(swim.command('dive',p));advance(swim,p,3);assert.equal(swim.mode,'diving');assert(p.y< -2.4);assert(p.y>=swim.floor);assert(p.y+swim.eyeHeight<0,'The actual body/eye can submerge only where the shelf is deep enough');
 assert(swim.command('surface',p));advance(swim,p,4);assert.equal(swim.mode,'treading');assert(p.y+swim.eyeHeight>.1);
 assert(swim.command('exit',p));advance(swim,p,28);assert.equal(swim.active,false);assert.equal(swim.mode,'land');assert(p.x<0);assert.equal(p.y,environment.exitGround(p.x,p.z,p.y+2,4)!.y);assert(swim.snapshot().exitRays>=2);
});

test('swim state is deterministic at 30/60/120 Hz, reduced motion freezes strokes, and pause advances no physics',()=>{
 const runs=[30,60,120].map(hz=>{const p=pose(),swim=new HeroSwimmingController(environment,[entry]);swim.command('swim',p);advance(swim,p,20,hz);return{p,swim};});
 for(const r of runs.slice(1))for(const key of ['x','y','z'] as const)assert(Math.abs(r.p[key]-runs[0].p[key])<1e-8,key);
 const {p,swim}=runs[0],before={...p},phase=swim.phase;assert.equal(swim.update(p,4,{throttle:1,steer:0},false),null);assert.deepEqual(p,before);advance(swim,p,1,60,true);assert.equal(swim.phase,phase);
 const x=p.x;const movement=swim.update(p,30,{throttle:1,steer:0});if(movement)Object.assign(p,movement);assert(Math.abs(p.x-x)<.18,'A stalled frame cannot teleport across the lane');
});

test('read-only swimming evidence distinguishes the treading transition from a settled stationary player',()=>{
 const p=pose(),swim=new HeroSwimmingController(environment,[entry]);assert(swim.command('swim',p));
 for(let i=0;i<2400&&swim.mode!=='treading';i++)advance(swim,p,1/60);
 assert.equal(swim.mode,'treading');assert(swim.snapshot().speed>0,'Treading presentation starts while residual speed decays');
 const arriving=swim.snapshot().position;advance(swim,p,1);
 assert.equal(swim.snapshot().speed,0);assert(Math.hypot(p.x-arriving.x,p.z-arriving.z)>1e-5);
 const settled=swim.snapshot().position;advance(swim,p,1);
 assert.equal(p.x,settled.x);assert.equal(p.z,settled.z,'A settled player can be compared exactly across inspection entry');
});

test('automatic shoreline contact takes control before the virtual rider water boundary without a button',()=>{
 const p={...pose(),x:-.55,y:.1365},swim=new HeroSwimmingController(environment,[entry]);
 advance(swim,p,12,60,false,{throttle:1,steer:0});assert(p.x>10);assert(swim.active);assert(['swimming','wading'].includes(swim.mode));
 const cameraOnly={...pose(),x:4,y:4},dry=new HeroSwimmingController(environment,[entry]);assert.equal(dry.update(cameraOnly,1/60,{throttle:0,steer:0}),null);assert(!dry.active,'Camera/display above water never activates body buoyancy');
});

test('physical gates, unknown water and rejected exit rays stop movement; surface/recall never bypass solids',()=>{
 let wall=false;const blocked:HeroWaterEnvironment={...environment,clear:(a,b,radius)=>!wall||!(Math.min(a.x,b.x)-radius<=4&&Math.max(a.x,b.x)+radius>=4)};
 const p=pose(),swim=new HeroSwimmingController(blocked,[entry]);assert(swim.command('swim',p));advance(swim,p,2);wall=true;advance(swim,p,10);assert(p.x<4-HERO_WATER_LIMITS.radius);assert(swim.blocked);assert(!swim.command('dive',p));
 assert(swim.command('exit',p));advance(swim,p,10);assert(!swim.active);assert(p.x<0);
 const gap={...environment,sample:(x:number,z:number,y:number)=>x>10&&x<10.15?null:environment.sample(x,z,y)};
 assert(!heroWaterPathClear(gap,{x:-2.5,y:.195,z:0},{x:24,z:0}));assert(!new HeroSwimmingController(gap,[entry]).command('swim',pose()));
 const noGround={...environment,exitGround:()=>null},p2=pose(),s2=new HeroSwimmingController(noGround,[entry]);s2.command('swim',p2);advance(s2,p2,20);assert(!s2.command('exit',p2));assert(s2.active);
});

test('core water handoff preserves parking, recovery and counters, validates bounded on-foot motion, and resumes walking without snapback',()=>{
 const ground:TerrainSampler={sampleGround(x,z,out){Object.assign(out,{height:0,normal:{x:0,y:1,z:0},surface:'pavement',offCourse:false});return out;},raycast:()=>null,raycastObstacle:()=>null};
 const core=new RideCore(ground,{spawn:{position:{x:0,y:0,z:0},headingY:0}}),data={x:.01,y:0,z:0,headingY:0,speed:1,velocityX:1,velocityZ:0,grounded:true,seconds:1/60};
 assert(!core.acceptOnFootLocomotion(data),'Mounted controller cannot be taken over');core.advance(1/60,{dismount:true,instantDismount:true});assert.equal(core.current.footMode,2);
 const parked=[core.current.parkX,core.current.parkY,core.current.parkZ,core.current.parkHeading],state=core.controller.captureState(),before=core.snapshot(),start={...core.current};
 const next={...data,x:start.x+.01,z:start.z,headingY:.05};assert(core.acceptOnFootLocomotion(next));assert.equal(core.current.x,next.x);assert.deepEqual(core.current,core.renderPose);assert.deepEqual(core.current,core.previous);
 assert.deepEqual([core.current.parkX,core.current.parkY,core.current.parkZ,core.current.parkHeading],parked);assert.deepEqual(core.controller.captureState().fields.safe,state.fields.safe);
 for(const k of ['hops','landings','crashes','distanceTravelled'] as const)assert.equal(core.snapshot()[k],before[k]);
 for(const invalid of [{x:NaN},{z:Infinity},{x:1e9},{y:99},{seconds:1},{speed:90},{velocityX:90}])assert(!core.acceptOnFootLocomotion({...next,...invalid}));
 core.advance(1/60,{});assert(Math.abs(core.current.x-next.x)<.1,'Resuming core walking uses the accepted position');assert.equal(core.current.footMode,2);
});

test('every frame of a complete swim commits through RideCore rather than writing a detached presentation pose',()=>{
 const terrain:TerrainSampler={sampleGround(x,z,out){const s=environment.sample(x,z,0)!;Object.assign(out,{height:s.wet?2:s.floor,normal:{x:0,y:1,z:0},surface:'pavement',offCourse:s.wet});return out;},raycast:()=>null,raycastObstacle:()=>null};
 const core=new RideCore(terrain,{spawn:{position:{x:-3,y:.21,z:0},headingY:Math.PI/2}});core.advance(1/60,{dismount:true,instantDismount:true});const swim=new HeroSwimmingController(environment,[entry]);assert(swim.command('swim',core.current));
 const advanceCore=(seconds:number)=>{for(let i=0;i<seconds*60;i++){const move=swim.update(core.current,1/60,{throttle:0,steer:0});if(move)assert(core.acceptOnFootLocomotion(move),JSON.stringify(move));}};
 advanceCore(25);assert(core.current.y< -1.2);assert(swim.command('dive',core.current));advanceCore(3);assert(core.current.y< -2.4);assert(swim.command('surface',core.current));advanceCore(4);assert(swim.command('exit',core.current));advanceCore(30);
 assert(!swim.active);assert(core.current.x<0);const before={...core.current};core.advance(1/60,{});assert(Math.hypot(core.current.x-before.x,core.current.y-before.y,core.current.z-before.z)<.08);assert.equal(core.current.footMode,2);
});

test('actual island beach navigation uses the displayed authored depth and retains the ordinary rider boundary',()=>{
 const map=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8')) as ParkMap,terrain=new ParkTerrain(map),water=new DisplayedWaterSurface(map,terrain);water.setQuality('smooth');
 const nav=createHeroSwimmingNavigation(terrain,water);assert(nav.entries.length>0);const e=nav.entries.slice().sort((a,b)=>Math.hypot(a.x-1949,a.z-184)-Math.hypot(b.x-1949,b.z-184))[0],dry=heroEntryPoint(e,-2.5),p={...pose(),...dry,y:terrain.height(dry.x,dry.z),headingY:Math.atan2(e.nx,e.nz)},swim=new HeroSwimmingController(nav.environment,nav.entries);
 assert(swim.command('swim',p));advance(swim,p,28);assert(swim.active);assert(water.isWater(p.x,p.z));assert(swim.surface-swim.floor>2.5);assert(swim.command('dive',p));advance(swim,p,3);assert(p.y+swim.eyeHeight<0);
 const distance=Math.hypot(p.x-dry.x,p.z-dry.z),direction={x:(p.x-dry.x)/distance,y:0,z:(p.z-dry.z)/distance};assert.notEqual(terrain.raycastObstacle({...dry,y:.65},direction,distance,.28),null);
 assert(swim.command('surface',p));advance(swim,p,4);assert(swim.command('exit',p));advance(swim,p,30);assert(!swim.active);assert(terrain.land(p.x,p.z));assert.equal(swim.mode,'land');
});

test('actual armored hero skeleton performs opposed swimming strokes, keeps its head clear, and respects bed clearance in a dive',async()=>{
 const bytes=readFileSync(new URL('../../public/exports/rigged-heroes/DS_Armored_Rider_01.glb',import.meta.url)),loader=new GLTFLoader();loader.register(()=>({name:'CPU_HERO_WATER_TEXTURES',loadTexture:()=>Promise.resolve(new T.Texture())}));
 const asset=await loader.parseAsync(Uint8Array.from(bytes).buffer,''),rider=asset.scene,root=new T.Group(),ground=new T.Group(),lean=new T.Group(),vehicle=new T.Group();root.add(ground);ground.add(lean);lean.add(rider,vehicle);
 const mixer=new T.AnimationMixer(rider);if(asset.animations[0]){mixer.clipAction(asset.animations[0]).play();mixer.setTime(0);}root.updateMatrixWorld(true);
 const bones:HeroSwimmingRig['bones']=[];rider.traverse(o=>{if((o as T.Bone).isBone)bones.push({o,p:o.position.clone(),q:o.quaternion.clone()});});
 const bone=(name:string)=>{const b=rider.getObjectByName(name);assert(b,name);return b;},arms=['Left','Right'].map(side=>({upper:bone(side+'Arm'),knee:bone(side+'ForeArm'),foot:bone(side+'Hand')})),legs=['Left','Right'].map(side=>({upper:bone(side+'UpLeg'),knee:bone(side+'Leg'),foot:bone(side+'Foot')}));
 const rig:HeroSwimmingRig={root,ground,lean,rider,vehicle,bones,hips:bone('Hips'),head:bone('Head'),neck:rider.getObjectByName('neck')??rider.getObjectByName('Neck'),arms,legs},scene=new T.Scene();scene.add(root);const view=new HeroSwimmingView(scene,rig),p=pose(),swim=new HeroSwimmingController(environment,[entry]);swim.command('swim',p);advance(swim,p,25);swim.blend=1;
 const lengths=arms.concat(legs).map(l=>[l.upper.getWorldPosition(new T.Vector3()).distanceTo(l.knee.getWorldPosition(new T.Vector3())),l.knee.getWorldPosition(new T.Vector3()).distanceTo(l.foot.getWorldPosition(new T.Vector3()))]);
 const handPositions:number[]=[];
 for(const moving of [false,true])for(let i=0;i<24;i++){
  swim.mode=moving?'swimming':'treading';swim.phase=i/24;const rootY=moving?-HERO_WATER_LIMITS.movingDraft:-HERO_WATER_LIMITS.surfaceDraft;root.position.set(0,rootY,0);root.rotation.y=0;
  view.apply(swim,0);root.updateMatrixWorld(true);
  const head=rig.head!.getWorldPosition(new T.Vector3());assert(head.y>.08,`Actual head above surface during ${swim.mode}: ${head.y}`);
  for(const l of legs)assert(l.foot.getWorldPosition(new T.Vector3()).y>=swim.floor+.02,'Actual ankle remains above the rendered bed');
  arms.concat(legs).forEach((l,k)=>{assert(Math.abs(l.upper.getWorldPosition(new T.Vector3()).distanceTo(l.knee.getWorldPosition(new T.Vector3()))-lengths[k][0])<1e-6);assert(Math.abs(l.knee.getWorldPosition(new T.Vector3()).distanceTo(l.foot.getWorldPosition(new T.Vector3()))-lengths[k][1])<1e-6);});
  if(moving)handPositions.push(arms[0].foot.getWorldPosition(new T.Vector3()).z);
 }
 assert(Math.max(...handPositions)-Math.min(...handPositions)>.5,'Arms have a real forward/back stroke');
 swim.mode='diving';root.position.y=Math.max(swim.floor+.035,-2.63);view.apply(swim,0);assert(rig.head!.getWorldPosition(new T.Vector3()).y<-.3);for(const l of legs)assert(l.foot.getWorldPosition(new T.Vector3()).y>swim.floor);
 // Inspect skinned vertices, not just controller coordinates or joint anchors,
 // at the shallowest allowed fully submerged pose.
 swim.floor=-HERO_WATER_LIMITS.diveDepth;root.position.y=swim.floor+.035;view.apply(swim,0);rider.traverse(o=>{if((o as T.SkinnedMesh).isSkinnedMesh)(o as T.SkinnedMesh).skeleton.update();});
 assert(new T.Box3().setFromObject(rider,true).min.y>=swim.floor-.005,'Actual deformed hero mesh clears the bed');
 view.apply(swim,0,true);const held=arms[0].upper.quaternion.clone();swim.phase=.8;view.apply(swim,0,true);assert(Math.hypot(...held.toArray().map((v,i)=>v-arms[0].upper.quaternion.toArray()[i]))<1e-9,'Reduced-motion strokes retain exactly the same articulated pose');
 view.dispose();view.dispose();assert.equal(scene.getObjectByName('Player water entry splash'),undefined);mixer.stopAllAction();mixer.uncacheRoot(rider);
});

test('hero rock support uses exact triangles and preserves neighboring physical gates and overhead clearance',()=>{
 const map=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8')) as ParkMap,terrain=new ParkTerrain(map),water=new DisplayedWaterSurface(map,terrain);water.setQuality('smooth');
 const nav=createHeroSwimmingNavigation(terrain,water),entry=nav.entries[0],dry=heroEntryPoint(entry,-2.5),base=terrain.height(dry.x,dry.z),geometry=new T.BoxGeometry(2,.22,2),matrix=new T.Matrix4().makeTranslation(dry.x,base+.11,dry.z);
 terrain.registerBoulders([{x:dry.x,z:dry.z,bottom:base,top:base+.22,radius:1.42}]);const rock=new RockContactSurface([{id:'exact-low-rock',geometry,matrix,collider:{x:dry.x,z:dry.z}}]),unregister=registerRockContactSurface(terrain,rock),top=base+.22;
 assert(terrain.obstructed(dry.x,dry.z,.28),'Original blanket rock boundary remains unchanged');const contact=nav.environment.sample(dry.x,dry.z,top);assert.equal(contact?.tag,'Rock');assert(Math.abs(contact!.floor-top)<1e-7);
 const from={...dry,y:top},to={x:dry.x+.1,y:top,z:dry.z};assert(nav.environment.clear(from,to,.28));assert(nav.environment.exitGround(dry.x,dry.z,top+2,4));
 terrain.boxes.push({minX:dry.x+.15,maxX:dry.x+.18,minZ:dry.z-2,maxZ:dry.z+2,base:top,height:2});assert(!nav.environment.clear(from,to,.28),'A support exemption cannot exempt an adjacent gate');
 terrain.boxes.pop();terrain.boxes.push({minX:dry.x-1,maxX:dry.x+1,minZ:dry.z-1,maxZ:dry.z+1,base:top+1,height:.2});assert.equal(nav.environment.exitGround(dry.x,dry.z,top+2,4),null,'Exit rejects insufficient headroom');
 unregister();geometry.dispose();
});

test('a validated emerged rock can support an exit without the old underwater 2 m datum overriding its triangles',()=>{
 const map=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8')) as ParkMap,terrain=new ParkTerrain(map),water=new DisplayedWaterSurface(map,terrain);water.setQuality('smooth');const nav=createHeroSwimmingNavigation(terrain,water),at=heroEntryPoint(nav.entries[0],3);
 assert(water.isWater(at.x,at.z));const geometry=new T.BoxGeometry(2,.6,2),matrix=new T.Matrix4().makeTranslation(at.x,-.05,at.z),rock=new RockContactSurface([{id:'emerged-rock',geometry,matrix,collider:at}]);terrain.registerBoulders([{...at,bottom:-.35,top:.25,radius:1.42}]);const unregister=registerRockContactSurface(terrain,rock);
 const hit=nav.environment.exitGround(at.x,at.z,3,6);assert(hit);assert(Math.abs(hit.y-.25)<1e-7);assert.equal(nav.environment.sample(at.x,at.z,hit.y)?.wet,false);unregister();geometry.dispose();
});
