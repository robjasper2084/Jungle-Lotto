import * as T from 'three';
import {GLTFLoader,type GLTF} from 'three/addons/loaders/GLTFLoader.js';
import {CarController,type CarInput,type CarCollisionEnvelopeBounds} from './carController.ts';
import {CadillacCabin} from './cadillacCabin.ts';
import {CadillacAccess,type CadillacAccessResult,type CadillacPanel} from './cadillacAccess.ts';
import {CadillacTrunk} from './cadillacTrunk.ts';
import {CadillacHydraulics,hydraulicGroups,type HydraulicPose} from './cadillacHydraulics.ts';
import {fitCadillacWireWheels} from './cadillacWireWheels.ts';
import {invalidateAnimatedShadow} from '../../runtime/ride-core/src/shadowBudget.ts';
import {CadillacSuspension,CADILLAC_CORNERS,CADILLAC_DRIVING_SUSPENSION,CADILLAC_SUSPENSION_LIMITS,type CadillacCorner,type CadillacCornerHeights,type CadillacHop,type CadillacStance,type CadillacSuspensionPose} from './cadillacSuspension.ts';
import {CadillacWheels,CADILLAC_WHEEL_FITS,type CadillacWheelSelection} from './cadillacWheels.ts';
import {CadillacClearance,cadillacPartSweep} from './cadillacClearance.ts';
import {CadillacWheelClearance,cadillacSuspensionHubXZ,type CadillacFenderRecovery} from './cadillacWheelClearance.ts';
import {HYDRAULIC_SMART_POSES,type HydraulicSmartPose} from './hydraulicController.ts';
import {CadillacHydraulicSwitches} from './cadillacHydraulicSwitches.ts';
import {fitHydraulicCadillacCabin} from './hydraulicCadillacCabin.ts';
import type {ParkTerrain} from './terrain.ts';

export type CadillacVariant='cadillac'|'hydraulic-cadillac';
const modelUrls={cadillac:'./belle/vehicles/silver-cadillac.glb','hydraulic-cadillac':'./belle/vehicles/hydraulics-cadillac.glb'};
const source:Partial<Record<CadillacVariant,Promise<T.Group>>>={};
export function cadillacModel(variant:CadillacVariant='cadillac'):Promise<T.Group>{
  return source[variant]??=Promise.all([
    new GLTFLoader().loadAsync(modelUrls[variant]),
    variant==='hydraulic-cadillac'?cadillacModel('cadillac'):undefined,
  ]).then(([asset,silver])=>{
    if(silver){
      fitCadillacWireWheels(asset.scene);
      fitHydraulicCadillacCabin(asset.scene,silver);
    }
    return asset.scene;
  }).catch(error=>{delete source[variant];throw error;});
}
/** One material set per visible car. Geometry and textures stay shared. */
export function cloneCadillacModel(source:T.Group){
  const model=source.clone(true),materials=new Map<T.Material,T.Material>();
  const materialFor=(original:T.Material)=>{
    let copy=materials.get(original);
    if(!copy){copy=original.clone();materials.set(original,copy);}
    return copy;
  };
  model.traverse(object=>{
    if(object instanceof T.Mesh)object.material=Array.isArray(object.material)?object.material.map(materialFor):materialFor(object.material);
  });
  return {model,dispose:()=>{for(const material of materials.values())material.dispose();}};
}
const wheelbase=3.213;
const clamp=T.MathUtils.clamp;
const emptyKeys:ReadonlySet<string>=new Set();
export class CadillacRide {
  readonly sim:CarController;
  readonly cabin?:CadillacCabin;
  readonly access?:CadillacAccess;
  readonly hydraulics?:CadillacHydraulics;
  readonly suspension:CadillacSuspension;
  readonly wheels:CadillacWheels;
  readonly hydraulicSwitches:CadillacHydraulicSwitches;
  private suspensionPose?:HydraulicPose;
  readonly trunk?:CadillacTrunk;
  readonly trunkSpeakerAnchor?:T.Object3D;
  private inspectTrunk=false;
  private readonly body:T.Object3D;
  private readonly clearance:CadillacClearance;
  private readonly wheelClearance:CadillacWheelClearance;
  private readonly hubAnchors:{x:number;y:number;z:number}[];
  private readonly driverSweep?:T.Box3;
  private readonly bodyMatrix=new T.Matrix4();
  private readonly bodyParentMatrix=new T.Matrix4();
  private readonly bodyBounds=new T.Box3();
  private readonly partBounds=new T.Box3();
  private readonly collisionPoint=new T.Vector3();
  private readonly extraParts:T.Box3[]=[];
  private readonly collisionParts:CarCollisionEnvelopeBounds[]=[];
  private readonly posePosition=new T.Vector3();
  private readonly poseRotation=new T.Quaternion();
  private readonly poseEuler=new T.Euler();
  private automaticLevel=false;
  private levelDenied=false;
  private parkedSuspension=false;
  private modificationMessage='';
  private readonly door?:T.Object3D;
  private readonly steeringWheel?:T.Object3D;
  private readonly hubs:{hub:T.Object3D;spin:T.Object3D;front:boolean}[];
  private readonly lenses=new Map<string,T.MeshStandardMaterial>();
  private readonly eye=new T.Vector3();
  private readonly aim=new T.Vector3();
  private readonly wanted=new T.Vector3();
  private readonly steeringAxis=new T.Vector3(0,.42,-.91).normalize();
  private readonly interiorEye=new T.Object3D();
  private readonly interiorAim=new T.Object3D();
  private doorAngle=0;
  private doorOpen=false;
  exiting=false;
  private pitch=0;
  private heave=0;
  private travel=0;
  private lastSpeed=0;
  private hydraulicRevision=0;
  private hydraulicAcceptedAt=0;
  riding=false;
  constructor(readonly model:T.Group,private terrain:ParkTerrain,occupants?:{hero:T.Object3D;dog:GLTF;heroClips?:T.AnimationClip[]},readonly variant:CadillacVariant='cadillac',controller?:CarController,private readonly hydraulicNow:()=>number=()=>performance.now()){
    const need=(name:string)=>{const item=model.getObjectByName(name);if(!item)throw Error('Cadillac part missing: '+name);return item;};
    this.body=need(variant==='cadillac'?'SprungBody':'ChassisGeometry');
    model.updateWorldMatrix(true,true);
    this.bodyParentMatrix.copy(model.matrixWorld).invert().multiply(this.body.parent!.matrixWorld);
    this.clearance=new CadillacClearance(this.body);
    if(variant==='cadillac'){this.door=need('DriverDoor');this.driverSweep=cadillacPartSweep(this.body,this.door,-1.03);}
    else {
      this.hydraulics=new CadillacHydraulics(need('Cadillac_Model'),this.body);
    }
    const cabinSource=variant==='cadillac'?model:model.getObjectByName('MatchedCadillacCabin');
    const cabinBody=cabinSource?.getObjectByName('SprungBody')??this.body;
    this.steeringWheel=cabinSource?.getObjectByName('SteeringWheel');
    // A passenger-side cabin camera shows the driver's profile and rear passenger.
    // These anchors follow the same suspension transform as the seats and occupants.
    this.interiorEye.name='Cadillac_InteriorCamera';this.interiorEye.position.set(-.61,1.19,.57);
    this.interiorAim.name='Cadillac_InteriorTarget';this.interiorAim.position.set(.10,1.16,-.28);
    cabinBody.add(this.interiorEye,this.interiorAim);
    this.hubs=this.hydraulics?.hubs??['FL','FR','RL','RR'].map(axle=>({hub:need('Hub'+axle),spin:need('Spin'+axle),front:axle.startsWith('F')}));
    this.hubAnchors=this.hubs.map(({hub})=>({x:hub.position.x,y:hub.position.y,z:hub.position.z}));
    this.suspension=this.hydraulics?.suspension??new CadillacSuspension(Object.fromEntries(CADILLAC_CORNERS.map((corner,i)=>[corner,{x:this.hubs[i].hub.position.x,y:this.hubs[i].hub.position.y,z:this.hubs[i].hub.position.z}])) as Record<CadillacCorner,{x:number;y:number;z:number}>);
    this.wheelClearance=new CadillacWheelClearance(model,this.body,this.hubs.map(({hub})=>hub),variant);
    this.wheels=new CadillacWheels(model,variant);
    model.traverse(o=>{if(o instanceof T.Mesh){
      for(const m of ([] as T.Material[]).concat(o.material))if(m instanceof T.MeshStandardMaterial)this.lenses.set(m.name,m);
    }});
    if(occupants&&cabinSource)this.cabin=new CadillacCabin(cabinSource,occupants.hero,occupants.dog,occupants.heroClips,variant==='hydraulic-cadillac');
    // Cabin fitting preserves the source vertex IDs; partition the fitted index
    // buffers afterward so every door variant retains the steering-column fit.
    if(variant==='cadillac'){
      this.access=new CadillacAccess(this.body);
      this.trunk=new CadillacTrunk(this.body,this.access.trunkLid);this.trunkSpeakerAnchor=this.trunk.audioAnchor;
    }
    // The console is cabin equipment, not authored fender geometry. Attach it
    // after the fixed clearance captures and access-panel partitioning.
    this.hydraulicSwitches=new CadillacHydraulicSwitches(this.body,variant);
    this.sim=controller??new CarController(terrain,terrain.map.spawn);
    model.visible=false;
  }
  start(){
    this.sim.setCollisionEnvelope();
    const spawn=this.terrain.map.spawn;
    // Spawn along a real road tangent with clear pavement ahead of the bumper.
    const lanes=this.terrain.map.roads.flatMap(road=>road.points.slice(1).map((b,i)=>{
      const a=road.points[i],dx=b[0]-a[0],dz=b[1]-a[1];
      return {x:(a[0]+b[0])/2,z:(a[1]+b[1])/2,heading:Math.atan2(dx,dz),length:Math.hypot(dx,dz)};
    })).filter(lane=>lane.length>=25).sort((a,b)=>Math.hypot(a.x-spawn.x,a.z-spawn.z)-Math.hypot(b.x-spawn.x,b.z-spawn.z));
    const lane=lanes.find(p=>[0,4,10].every(d=>this.sim.valid(p.x+d*Math.sin(p.heading),p.z+d*Math.cos(p.heading),p.heading,this.terrain.height(p.x,p.z))));
    const p=lane??spawn;
    if(!this.sim.reset(p.x,p.z,p.heading))throw Error('No clear pavement for Cadillac');
    this.sim.engine=true;this.sim.selectGear('D');this.riding=this.model.visible=true;
    this.doorAngle=0;this.doorOpen=this.exiting=this.inspectTrunk=false;this.pitch=this.heave=this.travel=this.lastSpeed=0;
    this.access?.reset();this.trunk?.setOpen(0);if(this.hydraulics)this.hydraulics.reset();else this.suspension.reset();this.suspensionPose=undefined;this.hydraulicSwitches.reset();this.automaticLevel=this.levelDenied=this.parkedSuspension=false;this.modificationMessage='';
    this.markHydraulicCommand();
    this.cabin?.reset();
    this.update(0,{gas:0,brake:0,steer:0,handbrake:false},0,false);
  }
  /** Park on the Nature Center service road facing along its straight section. */
  travelToNatureCenter(){
    if(!this.riding||this.exiting||this.variant!=='cadillac')return false;
    const gear=this.sim.gear;
    const heading=Math.atan2(3052.76-3093.39,-40.25+26.23);
    if(!this.sim.reset(3089.327,-27.632,heading))return false;
    this.sim.selectGear(gear);
    this.pitch=this.heave=this.lastSpeed=0;
    return true;
  }
  leave(){
    this.riding=this.model.visible=this.exiting=this.doorOpen=this.inspectTrunk=false;
    this.doorAngle=0;if(this.door)this.door.rotation.y=0;this.access?.reset();this.trunk?.setOpen(0);this.sim.cancelCruise();this.sim.pose.speed=0;
    this.suspension.reset();this.hydraulicSwitches.reset();this.sim.setCollisionEnvelope();this.automaticLevel=this.levelDenied=this.parkedSuspension=false;this.modificationMessage='';
    this.markHydraulicCommand();
  }
  get hydraulicCommandRevision(){return this.hydraulicRevision;}
  get hydraulicCommandTime(){return this.hydraulicAcceptedAt;}
  clearHydraulicCatchUp(){this.suspension.clearCatchUp();}
  private markHydraulicCommand(){this.clearHydraulicCatchUp();this.hydraulicAcceptedAt=this.hydraulicNow();this.hydraulicRevision++;}
  private commitSuspensionLevel(){
    const targets=this.suspension.targets,height=CADILLAC_CORNERS.reduce((sum,corner)=>sum+targets[corner]/4,0);
    const changed=CADILLAC_CORNERS.some(corner=>targets[corner]!==height)&&(!this.suspension.snapshot().hop||!this.suspension.levelingQueued);
    this.suspension.settle();if(changed)this.markHydraulicCommand();
  }
  private parkForAccess(){this.sim.selectGear(this.sim.gear);this.sim.cancelCruise();}
  toggleDoor(){if(this.door&&this.riding&&Math.abs(this.sim.pose.speed)<.25&&!this.exiting){
    if(!this.pathClear(this.plannedSuspensionPath(),undefined,true)){this.modificationMessage='There is not enough clearance for the door and suspension.';return;}
    this.doorOpen=!this.doorOpen;if(this.doorOpen)this.parkForAccess();
  }}
  private toggleAccess(panel:CadillacPanel):CadillacAccessResult{
    if(!this.access)return {accepted:false,opening:false,reason:'unavailable'};
    if(!this.riding)return this.access.reject('unavailable');
    if(this.exiting)return this.access.reject('exiting');
    if(Math.abs(this.sim.pose.speed)>=.25)return this.access.reject('moving');
    if(!this.pathClear(this.plannedSuspensionPath(),panel))return this.access.reject('blocked');
    const result=this.access.toggle(panel,this.terrain,this.sim.pose.y);
    if(result.accepted&&result.opening)this.parkForAccess();
    return result;
  }
  toggleTrunk(){return this.toggleAccess('trunk');}
  toggleRearDoor(side:'left'|'right'){return this.toggleAccess(side==='left'?'rearLeft':'rearRight');}
  accessSnapshot(){return this.access?.snapshot();}
  get networkState(){
    const access=this.access?.snapshot();
    const suspension=this.renderedHydraulics();
    return {steering:this.sim.pose.steering,gear:this.sim.gear,...(access?{panels:[access.trunk.progress,access.rearLeft.progress,access.rearRight.progress] as const}:{}),...(suspension?{suspension}:{})};
  }
  get suspensionHeight(){return this.suspensionPose?.heave??this.hydraulics?.heave;}
  private renderedHydraulics():HydraulicPose|undefined{
    if(!this.hydraulics)return;
    if(this.suspensionPose)return this.suspensionPose;
    const {heave,pitch,roll,wheelLifts}=this.suspension.pose;
    return {heave,pitch,roll,front:(wheelLifts.FL+wheelLifts.FR)/2,rear:(wheelLifts.RL+wheelLifts.RR)/2};
  }
  presentNetworkPanels(progress:readonly [number,number,number]){
    this.access?.present(progress);this.trunk?.setOpen(progress[0]);
  }
  setTrunkView(enabled:boolean){
    if(enabled&&(!this.trunk||!this.riding||this.exiting||Math.abs(this.sim.pose.speed)>=.25))return false;
    this.inspectTrunk=enabled;return true;
  }
  get trunkView(){return this.inspectTrunk;}
  get modificationStatus(){return this.modificationMessage;}
  private get drivingHydraulics(){return !!this.hydraulics&&!this.parkedSuspension;}
  private modificationReady(){
    if(!this.riding||this.exiting)return 'Return to the parked Cadillac to change its setup.';
    if(Math.abs(this.sim.pose.speed)>=.25)return 'Stop the Cadillac before changing its setup.';
    return '';
  }
  private result(accepted:boolean,message:string){this.modificationMessage=message;return{accepted,message};}
  private extraBounds(panel?:CadillacPanel,driver=false){
    const extra=this.extraParts;extra.length=0;this.access?.collisionParts(panel,extra);
    if(this.driverSweep&&(driver||this.doorOpen||this.doorAngle>0))extra.push(this.driverSweep);
    return extra;
  }
  private suspensionMatrix(pose:Readonly<CadillacSuspensionPose>,world:boolean,matrix=new T.Matrix4()){
    const p=this.sim.pose;
    this.posePosition.set(this.body.position.x,this.heave+pose.heave,this.body.position.z);
    this.poseEuler.set(p.pitch-this.pitch+pose.pitch,0,p.roll+pose.roll);
    this.poseRotation.setFromEuler(this.poseEuler);
    matrix.compose(this.posePosition,this.poseRotation,this.body.scale);
    // Keep physics bounds in car-local coordinates. Going through world space
    // and back introduces tiny moving-origin errors that invalidate caches.
    matrix.premultiply(this.bodyParentMatrix);
    if(world){this.model.updateWorldMatrix(true,false);matrix.premultiply(this.model.matrixWorld);}
    return matrix;
  }
  private plannedSuspensionPath(){
    return this.suspension.previewPendingMotion(24);
  }
  private pathClear(poses:readonly CadillacSuspensionPose[],panel?:CadillacPanel,driver=false,recovery?:CadillacFenderRecovery){
    const p=this.sim.pose,sine=Math.sin(p.heading),cosine=Math.cos(p.heading),curvature=Math.tan(p.steering)/wheelbase;
    const samples=poses.map(pose=>{
      const wheelCenters=this.hubAnchors.map((anchor,i)=>{
        const center={x:0,y:0,z:0};cadillacSuspensionHubXZ(anchor,pose,center);
        const x=p.x+center.x*cosine+center.z*sine,z=p.z-center.x*sine+center.z*cosine;
        const ground=this.terrain.height(x,z,p.y),surface=this.terrain.roadContact?.height(x,z,ground)??ground;
        center.y=this.wheels.radius+clamp(surface-p.y,-.22,.22)+pose.wheelLifts[CADILLAC_CORNERS[i]];
        return center;
      });
      return{bodyMatrix:this.suspensionMatrix(pose,false),wheelCenters,
        steering:wheelCenters.map((center,i)=>this.hubs[i].front?Math.atan2(wheelbase*curvature,1-center.x*curvature):0)};
    });
    if(!this.wheelClearance.clearPath(samples,recovery))return false;
    return this.clearance.clearPath(poses.map(pose=>this.suspensionMatrix(pose,true)),this.terrain,p.y,this.extraBounds(panel,driver));
  }
  private clearanceMessage(fallback:string){
    const failure=this.wheelClearance.failure;
    if(!failure)return fallback;
    const names={FL:'front left',FR:'front right',RL:'rear left',RR:'rear right'};
    return `That stance would bring the ${names[failure.corner]} tire into its fender. Use a more level setting or straighten the wheels.`;
  }
  private acceptTargets(targets:CadillacCornerHeights,immediate:boolean){
    const reason=this.modificationReady();if(reason)return this.result(false,reason);
    if(this.suspension.snapshot().hop)return this.result(false,'Let the current hop finish before changing corner heights.');
    if(!CADILLAC_CORNERS.every(corner=>Number.isFinite(targets[corner])&&targets[corner]>=CADILLAC_SUSPENSION_LIMITS.min&&targets[corner]<=CADILLAC_SUSPENSION_LIMITS.max))return this.result(false,'Choose a height within the suspension range.');
    const current=this.suspension.snapshot().current;
    const steps=Math.max(1,Math.ceil(Math.max(...CADILLAC_CORNERS.map(corner=>Math.abs(targets[corner]-current[corner])))/.025));
    // Either car can start a lift, or retarget one already underway, while
    // road contact holds a tire above its authored rest position.
    const recovery=CADILLAC_CORNERS.every(corner=>targets[corner]===0)?'factory-height':'starting-overlap';
    if(!this.pathClear(this.suspension.previewPath(targets,steps),undefined,false,recovery))return this.result(false,this.clearanceMessage('Not enough clearance. Move away from the obstacle or choose a higher, more level stance.'));
    const previous=this.suspension.targets,changed=CADILLAC_CORNERS.some(corner=>targets[corner]!==previous[corner])||immediate&&!this.suspension.settled;
    this.parkedSuspension=!!this.hydraulics;
    this.parkForAccess();this.suspension.setTargets(targets,immediate);if(changed)this.markHydraulicCommand();this.automaticLevel=this.levelDenied=false;
    this.hydraulicSwitches.syncTargets(this.suspension.targets);
    if(immediate)this.presentSuspension(0);
    return this.result(true,'Suspension updated. Uneven corners level before steering or driving.');
  }
  private parkedTargets(){
    const targets={...this.suspension.targets};
    for(const corner of CADILLAC_CORNERS)targets[corner]=Math.max(CADILLAC_SUSPENSION_LIMITS.min,targets[corner]);
    return targets;
  }
  enterParkedHydraulics(reduced:boolean){
    const reason=this.modificationReady();if(reason)return this.result(false,reason);
    if(this.drivingHydraulics)return this.acceptTargets(this.parkedTargets(),reduced);
    this.parkForAccess();
    return this.result(true,'Hydraulic Mode ready.');
  }
  setSuspensionCorner(corner:CadillacCorner,metres:number,immediate=true){
    if(!CADILLAC_CORNERS.includes(corner))return this.result(false,'Choose one of the four wheel corners.');
    return this.acceptTargets({...this.parkedTargets(),[corner]:metres},immediate);
  }
  setSuspensionStance(stance:CadillacStance,immediate=true){
    if(!['low','cruise','raised','level'].includes(stance))return this.result(false,'Choose a suspension preset.');
    const targets=this.parkedTargets(),height=stance==='level'?CADILLAC_CORNERS.reduce((sum,corner)=>sum+targets[corner]/4,0):CADILLAC_SUSPENSION_LIMITS[stance];
    return this.acceptTargets({FL:height,FR:height,RL:height,RR:height},immediate);
  }
  setHydraulicPose(pose:HydraulicSmartPose,reducedMotion=false){
    if(!Object.hasOwn(HYDRAULIC_SMART_POSES,pose))return this.result(false,'Choose a Smart Pump pose.');
    const result=this.acceptTargets({...HYDRAULIC_SMART_POSES[pose]},reducedMotion);
    if(!result.accepted)return result;
    this.hydraulicSwitches.trigger(pose,reducedMotion);
    const title=pose==='front-up'?'Front up':pose==='back-up'?'Back up':'Pancake · factory height';
    return this.result(true,`Smart Pump: ${title}${reducedMotion?' applied.':'. Suspension moving smoothly.'}`);
  }
  hopSuspension(mode:CadillacHop,reduced:boolean){
    const reason=this.modificationReady();if(reason)return this.result(false,reason);
    if(reduced)return this.result(false,'Hops are off with Reduced camera motion. Static height controls are available.');
    if(!['all','front','rear'].includes(mode))return this.result(false,'Choose all wheels, front, or rear.');
    const state=this.suspension.snapshot();if(!state.settled||state.cooldown>0)return this.result(false,'Let the suspension settle before the next hop.');
    if(!this.pathClear(this.suspension.previewHop(mode,24)))return this.result(false,this.clearanceMessage('Not enough overhead or panel clearance to hop here.'));
    if(!this.suspension.hop(mode,reduced))return this.result(false,'Let the suspension settle before the next hop.');
    this.parkedSuspension=!!this.hydraulics;
    this.parkForAccess();this.markHydraulicCommand();this.automaticLevel=this.levelDenied=false;return this.result(true,'Hydraulic hop started. Driving resumes after landing and leveling.');
  }
  settleSuspension(){
    const reason=this.modificationReady();if(reason)return this.result(false,reason);
    const targets=this.parkedTargets(),height=CADILLAC_CORNERS.reduce((sum,corner)=>sum+targets[corner]/4,0);
    if(this.drivingHydraulics)return this.acceptTargets({FL:height,FR:height,RL:height,RR:height},false);
    if(!this.pathClear(this.suspension.previewPath({FL:height,FR:height,RL:height,RR:height})))return this.result(false,this.clearanceMessage('There is not enough clearance to level here.'));
    this.commitSuspensionLevel();this.automaticLevel=true;this.levelDenied=false;this.parkForAccess();return this.result(true,'Finishing the current motion, then leveling the Cadillac.');
  }
  setWheels(selection:CadillacWheelSelection){
    const reason=this.modificationReady();if(reason)return this.result(false,reason);
    if(!this.suspension.settled)return this.result(false,'Let the suspension settle before changing wheels.');
    return this.wheels.apply(selection)?this.result(true,'Wheels and tires updated.'):this.result(false,'Choose a supported wheel and tire option.');
  }
  suspensionKey(code:string,shift:boolean,repeat:boolean,reduced:boolean){
    if(this.drivingHydraulics)return this.hydraulics!.key(code,shift,repeat,this.sim.pose.speed,reduced);
    const group=this.hydraulics&&hydraulicGroups.find(item=>code==='Numpad'+item.key);
    const level=shift&&code==='KeyY'||!!this.hydraulics&&code==='Numpad5';
    const front=shift&&code==='KeyZ'||!!this.hydraulics&&code==='NumpadAdd';
    const rear=shift&&code==='KeyX'||!!this.hydraulics&&code==='NumpadSubtract';
    if(!group&&!level&&!front&&!rear)return false;
    if(!repeat){
      if(group&&this.hydraulics)this.hydraulics.group=group.key;
      else if(level)this.setSuspensionStance('cruise',reduced);
      else this.hopSuspension(front?'front':'rear',reduced);
    }
    return true;
  }
  requestExit(){
    if(!this.riding||!this.sim.exitPoint())return;
    if(this.drivingHydraulics){this.exiting=true;this.inspectTrunk=false;this.parkForAccess();return;}
    const needsLevel=!this.suspension.readyForDrive,path=this.plannedSuspensionPath();
    if(needsLevel){const targets=this.suspension.targets,height=CADILLAC_CORNERS.reduce((sum,corner)=>sum+targets[corner]/4,0);path.push(...this.suspension.previewPath({FL:height,FR:height,RL:height,RR:height}));}
    if(!this.pathClear(path,undefined,true)||this.access&&!this.access.closeAll(this.terrain,this.sim.pose.y))return;
    // All exit checks precede both panel and suspension commits.
    if(needsLevel){this.commitSuspensionLevel();this.automaticLevel=true;this.levelDenied=false;}
    this.exiting=this.doorOpen=true;this.inspectTrunk=false;this.parkForAccess();
  }
  get exitReady(){return this.exiting&&(this.drivingHydraulics||this.suspension.readyForDrive)&&(!this.door||this.doorAngle>.96)&&!this.access?.held;}
  /** A detailed setup dialog pauses driving, while its requested lift previews
   * keep using the same motion controller. Other animation layers stay paused. */
  updateHydraulicPreview(dt:number,reduced:boolean,hydraulicSeconds=dt){
    if(!this.riding||this.exiting||Math.abs(this.sim.pose.speed)>.001||this.suspension.snapshot().hop&&!reduced){this.clearHydraulicCatchUp();return;}
    this.suspension.advanceElapsed(hydraulicSeconds,reduced);this.presentSuspension(0,true);
    this.hydraulicSwitches.update(dt,reduced);
  }
  update(dt:number,input:CarInput,night:number,reduced:boolean,keys:ReadonlySet<string>=emptyKeys,controlsHeld=false,hydraulicSeconds=dt,hydraulicDirection=0){
    if(!this.riding)return;
    dt=clamp(Number.isFinite(dt)?dt:0,0,.12);
    // Recover time only for motion accepted before this callback. Held keys
    // and automatic leveling below start a new epoch at their acceptance time.
    if(!this.drivingHydraulics)this.suspension.advanceElapsed(hydraulicSeconds,reduced);
    if(!controlsHeld&&this.parkedSuspension&&this.suspension.readyForDrive)this.parkedSuspension=false;
    const driving=this.drivingHydraulics;
    const liftDirection=Number(keys.has('PageUp')||keys.has('Numpad8')||hydraulicDirection>0)-Number(keys.has('PageDown')||keys.has('Numpad2')||hydraulicDirection<0);
    if(liftDirection&&dt>0&&!this.exiting&&(driving||Math.abs(this.sim.pose.speed)<.25)&&!this.suspension.snapshot().hop){
      const selectors=['KeyU','KeyO','KeyJ','KeyL'],single=selectors.some(key=>keys.has(key)),previous=this.suspension.targets,targets={...previous};
      const selected=this.hydraulics?.selectedCorners;
      const {min,max}=driving?CADILLAC_DRIVING_SUSPENSION:CADILLAC_SUSPENSION_LIMITS;
      CADILLAC_CORNERS.forEach((corner,i)=>{if(single?keys.has(selectors[i]):!selected||selected.includes(i))targets[corner]=clamp(targets[corner]+liftDirection*dt*.28,min,max);});
      if(CADILLAC_CORNERS.some(corner=>targets[corner]!==previous[corner])){
        if(driving)this.suspension.setDrivingTargets(targets,reduced);
        else this.acceptTargets(targets,reduced);
      }
    }
    if(driving)this.suspension.advanceDriving(dt,reduced);
    const wantsDrive=!controlsHeld&&(input.gas>.02||input.brake>.02&&!input.handbrake||this.sim.cruise>0);
    if(!driving&&wantsDrive&&!this.suspension.readyForDrive&&!this.automaticLevel&&!this.levelDenied){
      if(!this.settleSuspension().accepted)this.levelDenied=true;
    }
    if(!wantsDrive)this.levelDenied=false;
    if(this.suspension.readyForDrive)this.automaticLevel=false;
    const smooth=1-Math.exp(-dt*8);
    this.doorAngle=T.MathUtils.lerp(this.doorAngle,Number(this.doorOpen),reduced?1:smooth);
    if(Math.abs(this.doorAngle-Number(this.doorOpen))<.0001)this.doorAngle=Number(this.doorOpen);
    if(this.door)this.door.rotation.y=-this.doorAngle*1.03||0;
    this.access?.update(dt,reduced);this.trunk?.setOpen(this.access!.trunkProgress);
    // Preserve the intentional open-panel driving feature. Only an unfinished
    // hydraulic motion/asymmetric wheel contact or exit holds the brakes.
    const suspensionHeld=!driving&&!this.suspension.readyForDrive,poseHeld=suspensionHeld||controlsHeld,held=this.exiting||poseHeld;
    this.syncCollisionEnvelope();
    // Keep the steering angle used by the accepted fender-clearance sweep.
    // Normal steering resumes as soon as all corners have landed and leveled.
    this.sim.advance(dt,held?{...input,gas:0,brake:1,handbrake:true,lockSteering:poseHeld,lockAttitude:poseHeld}:input);
    this.presentPose(dt,night,reduced,poseHeld,controlsHeld);
  }
  /** Display split-screen or received motion without advancing its controller. */
  present(dt:number,night:number,reduced:boolean,receivedSuspension?:HydraulicPose){
    dt=clamp(Number.isFinite(dt)?dt:0,0,.12);
    this.suspensionPose=receivedSuspension;
    if(!receivedSuspension&&this.drivingHydraulics)this.suspension.advanceDriving(dt,reduced);
    else if(!receivedSuspension)this.suspension.advanceElapsed(dt,reduced);
    this.presentPose(dt,night,reduced);
  }
  private presentPose(dt:number,night:number,reduced:boolean,poseHeld=false,controlsHeld=false){
    const p=this.sim.pose,smooth=1-Math.exp(-dt*8);
    this.model.position.set(p.x,p.y,p.z);this.model.rotation.y=p.heading;
    if(Math.abs(p.speed)>=.25)this.inspectTrunk=false;
    const acceleration=dt?clamp((p.speed-this.lastSpeed)/dt,-10,6):0;
    this.lastSpeed=p.speed;
    if(!poseHeld)this.pitch=T.MathUtils.lerp(this.pitch,reduced?0:acceleration*.004,smooth);
    this.presentSuspension(dt,controlsHeld);
    this.hydraulicSwitches.update(dt,reduced);
    this.steeringWheel?.quaternion.setFromAxisAngle(this.steeringAxis,p.steering*5.5);
    this.cabin?.update(dt,p.steering,reduced);
    this.travel+=Math.abs(p.speed)*dt;
    this.lenses.get('BrakeLens')?.emissive.setRGB(this.sim.braking?.95:.15,.005,.007);
    this.lenses.get('Headlamp')?.emissive.setRGB(.23+.75*night,.21+.67*night,.15+.51*night);
    this.lenses.get('ReverseLens')?.emissive.setScalar(this.sim.gear==='R'?.9:0);
  }
  private presentSuspension(dt:number,holdGround=false){
    const p=this.sim.pose,smooth=1-Math.exp(-dt*8),received=this.suspensionPose;
    const suspension=received?{
      heave:received.heave,pitch:received.pitch,roll:received.roll,
      wheelLifts:{FL:received.front,FR:received.front,RL:received.rear,RR:received.rear},
    }:this.suspension.pose;
    const sine=Math.sin(p.heading),cosine=Math.cos(p.heading);
    const curvature=Math.tan(p.steering)/wheelbase;
    const wheelRadius=this.wheels.radius;
    let mean=0;
    for(let i=0;i<this.hubs.length;i++){
      const {hub,spin,front}=this.hubs[i];
      // Keep the wheel centered beneath its tilted fender. The original hub
      // anchors remain immutable, so repeated edits never accumulate drift.
      cadillacSuspensionHubXZ(this.hubAnchors[i],suspension,hub.position);
      const {x,z}=hub.position;
      const wheelX=p.x+x*cosine+z*sine,wheelZ=p.z-x*sine+z*cosine;
      const ground=this.terrain.height(wheelX,wheelZ,p.y);
      const surface=this.terrain.roadContact?.height(wheelX,wheelZ,ground)??ground;
      const dy=clamp(surface-p.y,-.22,.22);
      hub.position.y=wheelRadius+dy+suspension.wheelLifts[CADILLAC_CORNERS[i]];mean+=dy*.25;
      const arc=1-x*curvature;
      hub.rotation.y=front?Math.atan2(wheelbase*curvature,arc):0;
      const distance=p.speed*dt*Math.hypot(arc,front?wheelbase*curvature:0);
      spin.rotation.x=(spin.rotation.x+distance/wheelRadius)%(Math.PI*2);
    }
    // Clearance was checked against this parked base attitude and road heave.
    // Do not add an unmeasured ground-settling transform during a hop/tilt.
    if((this.drivingHydraulics||this.suspension.readyForDrive)&&!holdGround)this.heave=T.MathUtils.lerp(this.heave,mean,smooth);
    this.body.position.y=this.heave+suspension.heave;
    this.body.rotation.set(p.pitch-this.pitch+suspension.pitch,0,p.roll+suspension.roll);
    this.hydraulics?.updateCylinders();
    this.hydraulicSwitches.syncTargets(this.suspension.targets);
    this.syncCollisionEnvelope(suspension);
  }
  private syncCollisionEnvelope(suspension:Readonly<CadillacSuspensionPose>=this.suspension.pose){
    const matrix=this.suspensionMatrix(suspension,false,this.bodyMatrix),bounds=this.clearance.bounds(matrix,this.bodyBounds);
    const fit=CADILLAC_WHEEL_FITS[this.variant],halfWidth=Math.max(fit.halfWidth,fit.outset),radius=this.wheels.radius;
    for(const {hub}of this.hubs){
      const sine=Math.abs(Math.sin(hub.rotation.y)),cosine=Math.abs(Math.cos(hub.rotation.y));
      const halfX=halfWidth*cosine+radius*sine,halfZ=halfWidth*sine+radius*cosine;
      bounds.expandByPoint(this.collisionPoint.set(hub.position.x-halfX,hub.position.y-radius,hub.position.z-halfZ));
      bounds.expandByPoint(this.collisionPoint.set(hub.position.x+halfX,hub.position.y+radius,hub.position.z+halfZ));
    }
    const parts=this.collisionParts,extra=this.extraBounds();
    for(let i=0;i<extra.length;i++){
      const part=this.partBounds.copy(extra[i]).applyMatrix4(matrix),entry=parts[i]??={minX:0,maxX:0,minY:0,maxY:0,minZ:0,maxZ:0};
      entry.minX=part.min.x;entry.maxX=part.max.x;entry.minY=part.min.y;entry.maxY=part.max.y;entry.minZ=part.min.z;entry.maxZ=part.max.z;
    }
    parts.length=extra.length;
    this.sim.setCollisionEnvelope({minX:bounds.min.x,maxX:bounds.max.x,minY:bounds.min.y,maxY:bounds.max.y,minZ:bounds.min.z,maxZ:bounds.max.z,parts});
  }
  camera(camera:T.PerspectiveCamera,inside:boolean,yaw:number,pitch:number,dt:number,snap:boolean){
    const p=this.sim.pose,angle=p.heading+yaw;
    const interior=inside&&!this.inspectTrunk;
    if(this.inspectTrunk){
      // Rear three-quarter view exposes the lid lettering and all three cones.
      // It shares the normal look controls and terrain obstruction clipping.
      this.aim.set(0,1.25,-2.12);this.body.localToWorld(this.aim);
      const distance=3.8,viewAngle=angle+.48,height=clamp(1.45+pitch*2,.7,3.1);
      this.wanted.set(-Math.sin(viewAngle)*distance,height,-Math.cos(viewAngle)*distance);
      const length=this.wanted.length();this.wanted.normalize();
      const obstacle=this.terrain.raycastObstacle(this.aim,this.wanted,length,.15);
      this.wanted.multiplyScalar(obstacle===null?length:Math.max(.35,obstacle-.2)).add(this.aim);
      this.wanted.y=Math.max(this.wanted.y,this.terrain.height(this.wanted.x,this.wanted.z,p.y)+.5);
      camera.position.lerp(this.wanted,snap?1:1-Math.exp(-dt*12));
    }else if(interior){
      this.interiorEye.getWorldPosition(this.eye);
      this.wanted.copy(this.interiorAim.position).sub(this.interiorEye.position);
      const heading=Math.atan2(this.wanted.x,this.wanted.z)+yaw;
      const elevation=clamp(Math.atan2(this.wanted.y,Math.hypot(this.wanted.x,this.wanted.z))-(pitch-.1),-1.35,1.35);
      this.wanted.set(Math.sin(heading)*Math.cos(elevation),Math.sin(elevation),Math.cos(heading)*Math.cos(elevation));
      this.aim.copy(this.interiorEye.position).add(this.wanted);
      this.interiorEye.parent!.localToWorld(this.aim);
      camera.position.copy(this.eye);
    }else{
      this.aim.set(p.x,p.y+1.03,p.z);
      const d=7.1,h=clamp(2.3+pitch*4,1.05,6.2);
      this.wanted.set(-Math.sin(angle)*d,h,-Math.cos(angle)*d);
      const length=this.wanted.length();this.wanted.normalize();
      const obstacle=this.terrain.raycastObstacle(this.aim,this.wanted,length,.15);
      this.wanted.multiplyScalar(obstacle===null?length:Math.max(1,obstacle-.2)).add(this.aim);
      this.wanted.y=Math.max(this.wanted.y,this.terrain.height(this.wanted.x,this.wanted.z,p.y)+.5);
      camera.position.lerp(this.wanted,snap?1:1-Math.exp(-dt*12));
    }
    // Retain enough horizontal coverage for both occupants when an iPad rotates.
    const fov=interior?clamp(T.MathUtils.radToDeg(2*Math.atan(Math.tan(T.MathUtils.degToRad(41))/camera.aspect)),55,110):54;
    if(camera.fov!==fov){camera.fov=fov;camera.updateProjectionMatrix();}
    camera.up.copy(T.Object3D.DEFAULT_UP);
    camera.lookAt(this.aim);
  }
  diagnostics(){return {vehicle:this.variant==='cadillac'?'silver-cadillac':this.variant,gear:this.sim.gear,speedMps:this.sim.pose.speed,distanceM:this.travel,
    steeringRad:this.sim.pose.steering,wheelPhaseRad:this.hubs.map(w=>w.spin.rotation.x),driverDoorRad:this.door?.rotation.y??0,
    suspensionPitchRad:this.body.rotation.x,suspensionRollRad:this.body.rotation.z,braking:this.sim.braking,collision:this.sim.collided,
    hydraulics:this.hydraulics?.diagnostics(),access:this.access?.diagnostics(),trunkInstallation:this.trunk?.diagnostics(),trunkView:this.inspectTrunk,
    suspension:this.suspension.snapshot(),hydraulicSwitches:this.hydraulicSwitches.diagnostics(),wheels:this.wheels.diagnostics(),modificationStatus:this.modificationMessage,
    fenderClearanceFailure:this.wheelClearance.failure,
    ...(this.cabin?{occupants:this.cabin.diagnostics()}: {})};}
  dispose(){this.leave();this.hydraulicSwitches.dispose();this.wheels.dispose();this.trunk?.dispose();this.access?.dispose();this.cabin?.dispose();this.interiorEye.removeFromParent();this.interiorAim.removeFromParent();}
}
