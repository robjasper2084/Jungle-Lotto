import {ParkedCar} from './parkedCar.ts';
import {bridgePlate} from './bridgePlate.ts';
import {cameraFraming,type ThirdView} from './precisionCamera.ts';
import * as T from 'three';
import {GLTFLoader,type GLTF} from 'three/addons/loaders/GLTFLoader.js';
import {TireTrails} from './tireTrails.ts';
import {CarController,type CarInput} from './carController.ts';
import {CadillacCabin,chryslerPassenger,chryslerDriver} from './cadillacCabin.ts';
import {mountCarGlass} from './liveMirrors.ts';
import {carSeats,type CarSeat} from './carSeats.ts';
import {CadillacAccess,type CadillacAccessResult,type CadillacPanel} from './cadillacAccess.ts';
import {CadillacBass} from './cadillacBass.ts';
import {FleetwoodDisplay} from './fleetwoodDisplay.ts';
import {HydraulicTrunk} from './hydraulicTrunk.ts';
import {CadillacHydraulics,type HydraulicPose} from './cadillacHydraulics.ts';
import {CadillacSuspension} from './cadillacSuspension.ts';
import {fitHydraulicWheelWells,fitCadillacWireWheels,hydraulicAxleHeight,lowriderRadius,fitSilverCadillacWheels,fitSilverWheelWells,silverTireRadius} from './cadillacWireWheels.ts';
import {fitHydraulicCadillacCabin} from './hydraulicCadillacCabin.ts';
import type {ParkTerrain} from './terrain.ts';

import {sprint,runLabel} from './roadSprint.mjs';
import {station,roadId,roadStart,carNames,type RoadId} from './carNames.mjs';
import {loadCar,car} from './roadCars.mjs';
export type CadillacVariant=RoadId|'cadillac'|'hydraulic-cadillac';
const modelUrls={cadillac:'./belle/vehicles/silver-cadillac.glb','hydraulic-cadillac':'./belle/vehicles/hydraulics-cadillac.glb'};
const source:Partial<Record<CadillacVariant,Promise<T.Group>>>={};
export function cadillacModel(variant:CadillacVariant='cadillac'):Promise<T.Group>{
  if(roadId(variant))return loadCar(variant,true).then(()=>new T.Group());
  return source[variant]??=Promise.all([
    new GLTFLoader().loadAsync(modelUrls[variant]),
    variant==='hydraulic-cadillac'?cadillacModel('cadillac'):undefined,
  ]).then(([asset,silver])=>{
    if(silver){
      fitCadillacWireWheels(asset.scene);
      fitHydraulicCadillacCabin(asset.scene,silver);
    }else fitSilverCadillacWheels(asset.scene);
    return asset.scene;
  }).catch(error=>{delete source[variant];throw error;});
}
/** Fit a static showroom clone at neutral ride height. Leave the cached
 * source intact so gameplay can create its own moving carriers later. */
export function fitCadillacPreview(copy:T.Object3D,red:boolean){
  const body=copy.getObjectByName(red?'ChassisGeometry':'SprungBody');
  if(!body)return;
  if(red){
    const root=copy.getObjectByName('Cadillac_Model');
    if(!root)return;
    fitHydraulicWheelWells(body);
    const hydraulic=new CadillacHydraulics(root,body);
    hydraulic.updateCylinders();
    return CadillacSuspension.fit(body,hydraulic.hubs,true);
  }
  fitSilverWheelWells(body);
  const hubs=['FL','FR','RL','RR'].map(name=>({
    hub:copy.getObjectByName('Hub'+name)!,spin:copy.getObjectByName('Spin'+name)!,front:name.startsWith('F'),
  }));
  if(hubs.every(h=>h.hub&&h.spin))return CadillacSuspension.fit(body,hubs,false);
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
const radius=.346, wheelbase=3.213, track=1.648;
const clamp=T.MathUtils.clamp;
const emptyKeys:ReadonlySet<string>=new Set();
export class CadillacRide {
  private removeGlass?:()=>void;
  readonly sim:CarController;
  readonly cabin?:CadillacCabin;
  readonly roadDriver?:ReturnType<typeof chryslerDriver>;
  readonly passenger?:ReturnType<typeof chryslerPassenger>;
  readonly access?:CadillacAccess;
  readonly hydraulics?:CadillacHydraulics;
  private plateMount?:T.Group;
  private readonly bass?:CadillacBass;
  readonly switchHydraulics?:CadillacHydraulics;
  private suspensionPose?:HydraulicPose;
  private readonly runningGear?:CadillacSuspension;
  readonly trunk?:FleetwoodDisplay;
  readonly trunkSpeakerAnchor?:T.Object3D;
  private inspectTrunk=false;
  private springView:'front'|'rear'|undefined;
  private restoreView=false;
  private readonly body:T.Object3D;
  private readonly door?:T.Object3D;
  private readonly steeringWheel?:T.Object3D;
  private readonly hubs:{hub:T.Object3D;spin:T.Object3D;front:boolean}[];
  private readonly lenses=new Map<string,T.MeshStandardMaterial>();
  private readonly eye=new T.Vector3();
  private readonly aim=new T.Vector3();
  private readonly wanted=new T.Vector3();
  private readonly steeringAxis=new T.Vector3(0,.42,-.91).normalize();
  private readonly interiorEye=new T.Object3D();
  private seat:CarSeat='Cabin';
  private readonly interiorAim=new T.Object3D();
  private doorAngle=0;
  private doorOpen=false;
  exiting=false;
  private pitch=0;
  private heave=0;
  private travel=0;
  private lastSpeed=0;
  private trails?:TireTrails;
  readonly road?:ReturnType<typeof car>;
  private run={best:0}; private clock=0;
  get sprint(){return runLabel(this.run,this.clock);}
  // Both camera and stereo use the fitted cabin's sprung coordinate system.
  get dashboardMount(){return this.interiorEye.parent!;}
  audioThrottle=0;
  audioIgnition=Symbol();
  get label(){return roadId(this.variant)?carNames[this.variant]:'Cadillac';}
  riding=false;
  parked?:ParkedCar;
  private clearParking(){
    this.parked?.dispose();this.parked=undefined;
  }
  /** Hand off the stopped car without running the spawn or travel paths. */
  park(){
    if(!this.riding||!this.exitReady)return null;
    const exit=this.sim.exitPoint();
    this.exiting=this.doorOpen=false;
    if(!exit||!this.sim.selectGear('P'))return null;
    this.riding=false;this.audioThrottle=0;
    this.setTrunkBass(0,0);this.springView=undefined;this.restoreView=false;
    this.road?.quiet();this.road?.interior(false);
    if(this.cabin)this.cabin.driver.visible=this.cabin.dog.visible=false;
    if(this.passenger)this.passenger.dog.visible=false;
    if(this.roadDriver)this.roadDriver.driver.visible=false;
    this.parked=new ParkedCar(this.terrain,{...this.sim.pose},exit);
    return exit;
  }
  toggleParkedTrunk():CadillacAccessResult{
    const parked=this.parked,access=this.access;
    if(parked&&access)return parked.sweep(()=>access.toggle('trunk',this.terrain,this.sim.pose.y));
    if(parked&&this.road?.panels)return this.road.panels.toggle('trunk');
    return {accepted:false,opening:false,reason:'unavailable'};
  }
  get rearOpen(){return this.access?.trunkProgress??this.road?.panels?.trunkProgress??0;}
  get rearTarget(){return this.road?.panels?.controls.trunk.open??this.access?.trunkOpen??false;}
  get hasTrunk(){return !!(this.access||this.road?.panels);}
  /** Only move hinged parts. Keep wheel, body and hydraulic transforms frozen. */
  updateParked(dt:number,night:number,reduced:boolean){
    if(!this.parked)return;
    if(this.doorAngle>0){
      this.doorAngle=reduced?0:this.doorAngle*Math.exp(-dt*8);
      if(this.doorAngle<.0001)this.doorAngle=0;
      if(this.door)this.door.rotation.y=-this.doorAngle*1.03||0;
    }
    if(this.access&&this.access.trunkProgress!==Number(this.access.trunkOpen)){
      this.access.update(dt,reduced);this.trunk?.setOpen(this.access.trunkProgress);this.followPlate();
    }
    if(this.road)this.road.update({...this.sim.pose,parked:true,engine:false},dt,night,false,'P',this.doorAngle,reduced);
  }
  reenter(){
    if(!this.parked||this.parked.gear.size||this.access?.held||this.road?.panels?.held||!this.sim.selectGear('D'))return false;
    this.clearParking();this.riding=true;this.showOccupants(false);
    this.doorOpen=false;this.doorAngle=this.door?1:0;
    this.audioIgnition=Symbol();
    return true;
  }
  constructor(readonly model:T.Group,private terrain:ParkTerrain,occupants?:{hero?:T.Object3D;dog:GLTF;heroClips?:T.AnimationClip[]},readonly variant:CadillacVariant='cadillac',controller?:CarController){
    if(roadId(variant)){
      this.road=car(variant,true);this.body=this.road.root;model.add(this.body);
      if(occupants&&variant.startsWith('chrysler')){
        this.passenger=chryslerPassenger(this.body,occupants.dog);
        if(occupants.hero)this.roadDriver=chryslerDriver(this.body,occupants.hero,occupants.heroClips);
      }
      this.door=this.road.door;this.hubs=[];this.trunkSpeakerAnchor=this.road.panels?.audioAnchor;
      this.sim=controller??new CarController(terrain,roadStart(),variant);
      this.positionSeat('Driver');
      this.body.add(this.interiorEye,this.interiorAim);model.visible=false;
      this.removeGlass=mountCarGlass(this.body,true,this.door,this.road.panels?.controls.frontRight.pivot);
      return;
    }
    const need=(name:string)=>{const item=model.getObjectByName(name);if(!item)throw Error('Cadillac part missing: '+name);return item;};
    this.body=need(variant==='cadillac'?'SprungBody':'ChassisGeometry');
    if(variant==='cadillac'){
      this.door=need('DriverDoor');
      fitSilverWheelWells(this.body);
    }
    else{
      fitHydraulicWheelWells(this.body);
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
    this.switchHydraulics=this.hydraulics??new CadillacHydraulics(model,this.body,this.hubs);
    model.traverse(o=>{if(o instanceof T.Mesh){
      for(const m of ([] as T.Material[]).concat(o.material))if(m instanceof T.MeshStandardMaterial)this.lenses.set(m.name,m);
    }});
    if(occupants?.hero&&cabinSource)this.cabin=new CadillacCabin(cabinSource,occupants.hero,occupants.dog,occupants.heroClips,variant==='hydraulic-cadillac');
    // Cabin fitting preserves the source vertex IDs; partition the fitted index
    // buffers afterward so every door variant retains the steering-column fit.
    if(variant==='cadillac'){
      this.access=new CadillacAccess(this.body);
      this.trunk=new FleetwoodDisplay(this.body,this.access.trunkLid,true);
      this.trunkSpeakerAnchor=this.trunk.audioAnchor;
    }else{
      const deck=new HydraulicTrunk(this.body);
      this.access=new CadillacAccess(this.body,deck);
      this.trunk=new FleetwoodDisplay(deck.bay,deck.trunkLid,false);
      this.trunkSpeakerAnchor=this.trunk.audioAnchor;
    }
    // The access rig hides the split lid when the single closed mesh is
    // active. Follow its hinge independently so the tag is always visible.
    const plate=bridgePlate(variant==='cadillac'?'gray':'red');
    if(plate){
      this.plateMount=new T.Group();
      if(this.access)this.plateMount.position.copy(this.access.trunkLid.position);
      plate.position.sub(this.plateMount.position);
      this.plateMount.add(plate);this.body.add(this.plateMount);
    }
    this.bass=new CadillacBass(plate);
    this.removeGlass=mountCarGlass(cabinBody,false,cabinBody.getObjectByName('DriverDoor'));
    this.runningGear=CadillacSuspension.fit(this.body,this.hubs,!!this.hydraulics);
    this.sim=controller??new CarController(terrain,terrain.map.spawn);
    model.visible=false;
  }
  fromStation=false;
  private clearTrails(){
    this.trails?.dispose();this.trails=undefined;this.sim.clearSlip();
  }
  start(atStation=this.fromStation){
    this.clearParking();this.showOccupants(false);
    this.setTrunkBass(0,0);
    this.springView=undefined;this.restoreView=false;
    this.clearTrails();
    this.fromStation=this.variant==='patrol'&&atStation;
    this.road?.quiet();
    this.run={best:this.run.best};
    const spawn=this.terrain.map.spawn;
    // Spawn along a real road tangent with clear pavement ahead of the bumper.
    const p=this.fromStation?station:this.road?roadStart():this.findClearLane(spawn);
    if(!this.sim.reset(p.x,p.z,p.heading))throw Error('No clear pavement for Cadillac');
    if(this.fromStation&&this.model.parent)this.model.parent.userData.hqBorrower=this.model.uuid;
    this.audioIgnition=Symbol();
    this.sim.engine=true;this.sim.selectGear('D');this.riding=this.model.visible=true;
    this.doorAngle=0;this.doorOpen=this.exiting=this.inspectTrunk=false;this.pitch=this.heave=this.travel=this.lastSpeed=0;
    this.road?.panels?.reset();this.access?.reset();this.trunk?.setOpen(0);this.followPlate();this.switchHydraulics?.reset();
    this.suspensionPose=undefined;
    this.cabin?.reset();
    this.update(0,{gas:0,brake:0,steer:0,handbrake:false},0,false);
  }
  private findClearLane(spawn:{x:number;z:number;heading:number}){
    const lanes=this.terrain.map.roads.flatMap(road=>road.points.slice(1).map((b,i)=>{
      const a=road.points[i],dx=b[0]-a[0],dz=b[1]-a[1];
      return {x:(a[0]+b[0])/2,z:(a[1]+b[1])/2,heading:Math.atan2(dx,dz),length:Math.hypot(dx,dz)};
    })).filter(lane=>lane.length>=25)
      .map(lane=>({...lane,distance:Math.hypot(lane.x-spawn.x,lane.z-spawn.z)})).sort((a,b)=>a.distance-b.distance);
    const lane=lanes.find(p=>[0,4,10].every(d=>this.sim.valid(p.x+d*Math.sin(p.heading),p.z+d*Math.cos(p.heading),p.heading,this.terrain.height(p.x,p.z))));
    return lane??spawn;
  }
  /** Park on the Nature Center service road facing along its straight section. */
  travelToNatureCenter(){
    if(!this.riding||this.exiting||this.variant!=='cadillac')return false;
    const gear=this.sim.gear;
    const heading=Math.atan2(3052.76-3093.39,-40.25+26.23);
    if(!this.sim.reset(3089.327,-27.632,heading))return false;
    this.clearTrails();this.sim.selectGear(gear);
    this.pitch=this.heave=this.lastSpeed=0;
    return true;
  }
  leave(){
    this.clearParking();
    this.setTrunkBass(0,0);
    this.springView=undefined;this.restoreView=false;
    this.clearTrails();
    this.showOccupants(false);
    this.road?.interior(false);
    this.road?.quiet();
    if(this.model.parent?.userData.hqBorrower===this.model.uuid)delete this.model.parent.userData.hqBorrower;
    this.riding=this.model.visible=this.exiting=this.doorOpen=this.inspectTrunk=false;
    this.doorAngle=0;if(this.door)this.door.rotation.y=0;this.road?.panels?.reset();this.access?.reset();this.trunk?.setOpen(0);this.followPlate();this.sim.cancelCruise();this.sim.pose.speed=0;
  }
  private parkForAccess(){this.sim.selectGear(this.sim.gear);this.sim.cancelCruise();}
  toggleDoor(){if(this.door&&this.riding&&Math.abs(this.sim.pose.speed)<.25&&!this.exiting){this.doorOpen=!this.doorOpen;if(this.doorOpen)this.parkForAccess();}}
  get frontOpen(){return this.doorOpen;}
  toggleChrysler(part:CadillacPanel|'driver'|'frontRight'|'roof'|'show'):CadillacAccessResult{
    const panels=this.road?.panels;
    if(!panels||!this.riding)return {accepted:false,opening:false,reason:'unavailable'};
    if(this.exiting)return {accepted:false,opening:false,reason:'exiting'};
    if(part==='roof')return panels.toggle('roof');
    if(Math.abs(this.sim.pose.speed)>=.25)return {accepted:false,opening:false,reason:'moving'};
    if(part==='driver'){this.toggleDoor();return {accepted:true,opening:this.doorOpen};}
    const all=['frontRight','rearLeft','rearRight','trunk','roof'] as const;
    const opening=part==='show'?!(this.doorOpen&&all.every(k=>panels.controls[k].open)):!panels.controls[part].open;
    if(opening)this.parkForAccess();
    if(part==='show'){
      this.doorOpen=opening;
      for(const k of all)panels.setOpen(k,opening);
    }else panels.setOpen(part,opening);
    return {accepted:true,opening};
  }
  private toggleAccess(panel:CadillacPanel):CadillacAccessResult{
    if(this.road?.panels)return this.toggleChrysler(panel);
    if(!this.access)return {accepted:false,opening:false,reason:'unavailable'};
    if(!this.riding)return this.access.reject('unavailable');
    if(this.exiting)return this.access.reject('exiting');
    if(Math.abs(this.sim.pose.speed)>=.25)return this.access.reject('moving');
    const result=this.access.toggle(panel,this.terrain,this.sim.pose.y);
    if(result.accepted&&result.opening)this.parkForAccess();
    return result;
  }
  toggleTrunk(){return this.toggleAccess('trunk');}
  setTrunkBass(level:number,dt:number){
    const bass=this.bass;
    if(!bass||!bass.update(this.riding&&!this.exiting?level:0,dt,this.access?.trunkProgress??0))return;
    this.access?.setLidFlex(bass.lid);
    this.trunk?.setBass(bass.cone);
    this.followPlate();
  }
  toggleRearDoor(side:'left'|'right'){return this.toggleAccess(side==='left'?'rearLeft':'rearRight');}
  accessSnapshot(){return this.access?.snapshot()??this.road?.panels?.snapshot();}
  get networkState(){
    const access=this.accessSnapshot();
    // Only the hydraulic variant can carry suspension data in a player frame.
    return {steering:this.sim.pose.steering,gear:this.sim.gear,...(this.road?{road:{siren:this.road.siren,turn:this.road.lamps.x,beacon:this.road.lamps.w,door:this.doorAngle}}:{}),...(access?{panels:[access.trunk.progress,access.rearLeft.progress,access.rearRight.progress] as const}:{}),...(this.hydraulics&&this.suspensionPose?{suspension:this.suspensionPose}:{})};
  }
  remoteLights(q:{turn:number;beacon:number;door:number}){
    if(!this.road)return;
    this.road.door.rotation.y=-q.door*1.03;
    this.road.update({...this.sim.pose,turn:q.turn,beacon:!!q.beacon},0,0,this.sim.braking,this.sim.gear,q.door,q.beacon===2||matchMedia('(prefers-reduced-motion: reduce)').matches);
  }
  get suspensionHeight(){return this.suspensionPose?.heave;}
  presentNetworkPanels(progress:readonly [number,number,number]){
    this.road?.panels?.present(progress);this.access?.present(progress);this.trunk?.setOpen(progress[0]);this.followPlate();
  }
  setTrunkView(enabled:boolean){
    if(enabled&&((!this.trunk&&!this.road?.panels)||!this.riding||this.exiting||Math.abs(this.sim.pose.speed)>=.25))return false;
    if(enabled)this.setSpringCamera();
    this.inspectTrunk=enabled;return true;
  }
  get trunkView(){return this.inspectTrunk;}
  get springCamera(){return this.springView;}
  setSpringCamera(axle?:'front'|'rear'){
    if(axle&&(!this.hydraulics||!this.riding||this.exiting||Math.abs(this.sim.pose.speed)>=.25))return false;
    if(this.springView&&!axle)this.restoreView=true;
    if(axle)this.inspectTrunk=false;
    this.springView=axle;
    return true;
  }
  private frameSpring(camera:T.PerspectiveCamera,axle:'front'|'rear'){
    // Sight out through the front wishbone or across the rear axle. Both
    // seats move, so aim between their actual positions in vehicle space.
    const front=axle==='front',side=front?1:-1;
    const hub=this.hubs[front?0:3].hub,root=hub.parent!;
    this.hydraulics!.springFocus(front,this.aim);
    if(front)this.wanted.set(.16,hub.position.y-.17,this.aim.z+.012);
    else this.wanted.set(-.19,hub.position.y-.11,this.aim.z-.235);
    this.aim.z+=side*.10; // Leave room for the switch panel on the right.
    root.localToWorld(this.aim);root.localToWorld(this.wanted);
    this.wanted.y=Math.max(this.wanted.y,this.terrain.height(this.wanted.x,this.wanted.z,this.sim.pose.y)+.06);
    const distance=this.wanted.distanceTo(this.aim);
    this.eye.subVectors(this.wanted,this.aim).normalize();
    const hit=this.terrain.raycastObstacle(this.aim,this.eye,distance+.08,.05);
    if(hit!==null&&hit<=distance+.08)return false;
    camera.position.copy(this.wanted);
    const span=Math.max(front ? .73 : .63,.60/Math.max(.2,camera.aspect));
    const fov=Math.min(94,T.MathUtils.radToDeg(2*Math.atan(span/(2*distance))));
    if(camera.fov!==fov){camera.fov=fov;camera.updateProjectionMatrix();}
    camera.up.copy(T.Object3D.DEFAULT_UP);camera.lookAt(this.aim);
    return true;
  }
  requestExit(){
    if(this.riding&&this.sim.exitPoint()&&(!this.access||this.access.closeAll(this.terrain,this.sim.pose.y))){
      this.road?.panels?.closeAll();this.exiting=this.doorOpen=true;this.inspectTrunk=false;this.parkForAccess();
    }
  }
  get exitReady(){return this.exiting&&(!this.door||this.doorAngle>.96)&&!this.access?.held&&!this.road?.panels?.held;}
  update(dt:number,input:CarInput,night:number,reduced:boolean,keys:ReadonlySet<string>=emptyKeys,hydraulicDirection=0){
    if(!this.riding)return;
    if(this.road&&input.gas>0&&!this.exiting){this.doorOpen=false;this.road.panels?.closeAll(false);this.inspectTrunk=false;}
    this.sim.advance(dt,this.exiting?{...input,gas:0,brake:1,handbrake:true}:input,this.hydraulics?.handling);
    const inGear=this.sim.gear==='D'||this.sim.gear==='R';
    this.audioThrottle=this.exiting?0:inGear?this.sim.engineLoad:input.gas;
    this.present(dt,night,reduced,keys,hydraulicDirection,undefined,input.gas);
  }
  /** Display local, split-screen, or received car state without advancing physics. */
  present(dt:number,night:number,reduced:boolean,keys:ReadonlySet<string>=emptyKeys,hydraulicDirection=0,receivedSuspension?:HydraulicPose,throttle=0){
    const smooth=1-Math.exp(-dt*8);
    this.doorAngle=T.MathUtils.lerp(this.doorAngle,Number(this.doorOpen),reduced?1:smooth);
    if(Math.abs(this.doorAngle-Number(this.doorOpen))<.0001)this.doorAngle=Number(this.doorOpen);
    if(this.door)this.door.rotation.y=-this.doorAngle*1.03||0;
    this.access?.update(dt,reduced);this.trunk?.setOpen(this.access!.trunkProgress);this.followPlate();
    const p=this.sim.pose;
    const roadY=this.road?(this.terrain.roadContact?.height(p.x,p.z,p.y)??p.y):p.y;
    this.model.position.set(p.x,roadY,p.z);this.model.rotation.y=p.heading;
    if(Math.abs(p.speed)>=.25)this.inspectTrunk=false;
    if(this.springView&&(Math.abs(p.speed)>=.25||this.exiting))this.setSpringCamera();
    const acceleration=dt?clamp((p.speed-this.lastSpeed)/dt,-10,6):0;
    this.lastSpeed=p.speed;
    this.pitch=T.MathUtils.lerp(this.pitch,reduced?0:acceleration*.004,smooth);
    const sine=Math.sin(p.heading),cosine=Math.cos(p.heading);
    const curvature=Math.tan(p.steering)/wheelbase;
    const rig=this.switchHydraulics;
    if(rig&&(this.hydraulics||rig.panelActive||receivedSuspension)){
      if(receivedSuspension)this.suspensionPose=receivedSuspension;
      else{
        const axles=rig.update(dt,this.hydraulics?keys:emptyKeys,hydraulicDirection,p.speed,p.steering,acceleration);
        const {heave,pitch,roll}=rig;
        this.suspensionPose={...axles,heave,pitch,roll};
      }
    }
    const suspension=this.suspensionPose;
    const wheelRadius=this.hydraulics ? lowriderRadius : silverTireRadius;
    const hubHeight=this.hydraulics ? hydraulicAxleHeight : radius;
    let mean=0,foreAft=0,sideToSide=0,minDy=Infinity,maxDy=-Infinity;
    for(const {hub,spin,front} of this.hubs){
      const {x,z}=hub.position;
      const wheelX=p.x+x*cosine+z*sine,wheelZ=p.z-x*sine+z*cosine;
      const ground=this.terrain.height(wheelX,wheelZ,p.y);
      const surface=this.terrain.roadContact?.height(wheelX,wheelZ,ground)??ground;
      const dy=clamp(surface-p.y,-.22,.22);
      minDy=Math.min(minDy,dy);maxDy=Math.max(maxDy,dy);
      foreAft+=(front?-.5:.5)*dy;
      sideToSide+=Math.sign(x)*.5*dy;
      const lift=suspension?.threeWheelLift??0;
      const clearance=front?Math.max(0,x>0?lift:-lift):0;
      hub.position.y=hubHeight+dy+clearance+(suspension?(front?suspension.front:suspension.rear):0);mean+=dy*.25;
      const arc=1-x*curvature;
      hub.rotation.y=front?Math.atan2(wheelbase*curvature,arc):0;
      const distance=(front?p.speed:this.sim.rearSpeed)*dt*Math.hypot(arc,front?wheelbase*curvature:0);
      if(clearance<.002)spin.rotation.x=(spin.rotation.x+distance/wheelRadius)%(Math.PI*2);
    }
    const contacts=this.road?.contacts;
    if(contacts){
      // The playable patrol shell rides on four independent road samples.
      // Measure relative to the same road layer used by the car origin.
      for(const corner of contacts){
        const {x,z}=corner;
        const wx=p.x+x*cosine+z*sine,wz=p.z-x*sine+z*cosine;
        const ground=this.terrain.height(wx,wz,p.y);
        const surface=this.terrain.roadContact?.height(wx,wz,ground)??ground;
        corner.dy=clamp(surface-roadY,-.22,.22);
        mean+=corner.dy*.25;
        foreAft+=(z>0?-.5:.5)*corner.dy;
        sideToSide+=Math.sign(x)*.5*corner.dy;
      }
    }
    this.heave=T.MathUtils.lerp(this.heave,mean,smooth);
    this.body.position.y=this.heave+(suspension?.heave??0);
    const lean=clamp(Math.abs(suspension?.threeWheelLift??0)/.06,0,1);
    // Limit chassis sway relative to the tire contact plane, before adding
    // intentional hydraulic lift. A steep road still pitches the entire car.
    let pitch=p.pitch-this.pitch*(1-.85*lean),roll=p.roll;
    if(this.runningGear){
      const grade=Math.atan2(foreAft,wheelbase),bank=Math.atan2(sideToSide,track);
      pitch=clamp(pitch,grade-.036,grade+.036);
      roll=clamp(roll,bank-.04,bank+.04);
    }
    if(contacts){
      const grade=Math.atan2(foreAft,contacts[0].z-contacts[2].z);
      const bank=Math.atan2(sideToSide,contacts[1].x-contacts[0].x);
      pitch=clamp(pitch,grade-.012,grade+.012);
      roll=clamp(roll,bank-.014,bank+.014);
    }
    roll+=suspension?.roll??0;
    if(this.runningGear&&this.hydraulics){
      // Reserve lateral clearance in the rear tubs when the tires straddle
      // a step. Measure the road alone so a flat three-wheel pose stays intact.
      const limit=.065+.4*Math.max(0,.23-(maxDy-minDy));
      roll=clamp(roll,-limit,limit);
    }
    this.body.rotation.set(pitch+(suspension?.pitch??0),0,roll);
    if(this.road&&this.riding){this.clock+=dt;sprint(this.run,p,this.clock)}
    const skid=(suspension?.rear??0)>.025?0:this.sim.skid;
    if(skid>.09&&this.model.parent)this.trails??=new TireTrails(this.model.parent);
    const axle=this.hubs[2]?.hub.position;
    this.trails?.update(dt,p,this.terrain,Math.abs(axle?.x??.788),axle?.z??-1.528,skid,reduced);
    this.road?.update({...p,rearSpeed:this.sim.rearSpeed,throttle,engine:this.sim.engine,groundRoll:p.roll-clamp(p.speed*p.speed*Math.tan(p.steering)/3.3*.0015,-.035,.035)},dt,night,this.sim.braking,this.sim.gear,this.doorAngle,reduced);
    this.runningGear?.update();
    this.hydraulics?.updateCylinders();
    this.steeringWheel?.quaternion.setFromAxisAngle(this.steeringAxis,p.steering*5.5);
    this.cabin?.update(dt,p.steering,reduced);
    this.roadDriver?.update(dt,p.steering,reduced);
    const rear=this.road?.panels?.controls;
    this.passenger?.update(dt,p.steering,reduced,rear?.rearLeft.progress??0,rear?.rearRight.progress??0);
    this.travel+=Math.abs(p.speed)*dt;
    this.lenses.get('BrakeLens')?.emissive.setRGB(this.sim.braking?.95:.15,.005,.007);
    this.lenses.get('Headlamp')?.emissive.setRGB(.23+.75*night,.21+.67*night,.15+.51*night);
    this.lenses.get('ReverseLens')?.emissive.setScalar(this.sim.gear==='R'?.9:0);
  }
  private showOccupants(interior:boolean){
    if(this.roadDriver)this.roadDriver.driver.visible=!interior||this.seat!=='Driver';
    if(this.passenger)this.passenger.dog.visible=!interior||this.seat!=='Rear right';
    if(!this.cabin)return;
    this.cabin.driver.visible=!interior||this.seat!=='Driver';
    this.cabin.dog.visible=!interior||this.seat!=='Rear right';
  }
  private positionSeat(next:CarSeat){
    if(next===this.seat)return;
    if(next==='Cabin'){
      if(this.variant==='patrol'){
        this.interiorEye.position.set(-.61,1.29,.28);
        this.interiorAim.position.set(.32,1.135,.10);
      }else if(this.road){
        this.interiorEye.position.set(.54,1.15,-.65);
        this.interiorAim.position.set(-.28,1.02,-.85);
      }else{
        this.interiorEye.position.set(-.61,1.19,.57);
        this.interiorAim.position.set(.10,1.16,-.28);
      }
    }else{
      const seat=carSeats.find(s=>s.label===next)!;
      const [x,y,z]=this.variant==='patrol'
        ?next==='Driver'?[.43,1.389,.016]:next==='Passenger'?[-.43,1.37,.12]:[seat.chrysler[0],1.31,-.91]
        :this.road?seat.chrysler:seat.cadillac;
      this.interiorEye.position.set(x,y,z);
      this.interiorAim.position.set(x+Math.sin(seat.yaw),y-.14,z+Math.cos(seat.yaw));
    }
    this.seat=next;
  }
  camera(camera:T.PerspectiveCamera,inside:boolean,yaw:number,pitch:number,dt:number,snap:boolean,view:ThirdView='chase',seat:CarSeat=this.seat){
    const p=this.sim.pose,angle=p.heading+yaw;
    if(this.springView){
      if(this.riding&&!this.exiting&&Math.abs(p.speed)<.25){
        this.showOccupants(false);
        if(this.frameSpring(camera,this.springView))return;
        this.hydraulics!.feedback='Move away from the obstacle to use Spring cam.';
      }
      this.setSpringCamera();
    }
    if(this.restoreView){snap=true;this.restoreView=false;}
    const interior=inside&&!this.inspectTrunk;
    if(interior)this.positionSeat(seat);
    this.showOccupants(interior);
    const framing=cameraFraming(interior||this.inspectTrunk?'chase':view,'car');
    this.road?.interior(interior,this.seat==='Driver');
    if(this.inspectTrunk){
      // Keep the gauges and the complete speaker baffle in frame.
      // It shares the normal look controls and terrain obstruction clipping.
      this.aim.set(0,this.road?1.06:this.hydraulics?1.13:1.25,this.hydraulics?-2.43:-2.12);this.body.localToWorld(this.aim);
      const distance=this.road?2.04:Math.max(2.15,1.88/camera.aspect),viewAngle=angle+(this.road?.15:.08),height=clamp((this.road?.84:1.1)+pitch*2,.7,3.1);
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
      const d=7.1*framing.distanceScale,h=clamp(2.3+pitch*4,1.05,6.2)+framing.heightDelta;
      this.wanted.set(-Math.sin(angle)*d+Math.cos(angle)*framing.side,h,-Math.cos(angle)*d-Math.sin(angle)*framing.side);
      const length=this.wanted.length();this.wanted.normalize();
      const obstacle=this.terrain.raycastObstacle(this.aim,this.wanted,length,.15);
      this.wanted.multiplyScalar(obstacle===null?length:Math.max(1,obstacle-.2)).add(this.aim);
      this.wanted.y=Math.max(this.wanted.y,this.terrain.height(this.wanted.x,this.wanted.z,p.y)+.5);
      camera.position.lerp(this.wanted,snap?1:1-Math.exp(-dt*12));
    }
    // Retain enough horizontal coverage for both occupants when an iPad rotates.
    // Make room for the wide Fleetwood receiver beside the wheel and
    // the right-hand pedals. Preserve the eye point and road heading.
    const minFov=this.seat==='Cabin'?55:this.variant==='patrol'&&this.seat==='Driver'?75:!this.road&&this.seat==='Driver'
      ?clamp(T.MathUtils.radToDeg(2*Math.atan(.96/Math.max(.1,camera.aspect-.51))),68,98):68;
    const fov=interior?clamp(T.MathUtils.radToDeg(2*Math.atan(Math.tan(T.MathUtils.degToRad(41))/camera.aspect)),minFov,110):54+framing.fovDelta;
    if(camera.fov!==fov){camera.fov=fov;camera.updateProjectionMatrix();}
    camera.up.copy(T.Object3D.DEFAULT_UP);
    camera.lookAt(this.aim);
  }
  diagnostics(){return {vehicle:this.variant==='cadillac'?'silver-cadillac':this.variant,gear:this.sim.gear,speedMps:this.sim.pose.speed,distanceM:this.travel,
    wheelspin:this.sim.wheelspin,driftAngle:this.sim.driftAngle,skid:this.sim.skid,
    steeringRad:this.sim.pose.steering,wheelPhaseRad:this.road?[this.road.motion.x,this.road.motion.x,this.road.rearSpin,this.road.rearSpin]:this.hubs.map(w=>w.spin.rotation.x),driverDoorRad:this.door?.rotation.y??0,
    suspensionPitchRad:this.body.rotation.x,suspensionRollRad:this.body.rotation.z,braking:this.sim.braking,collision:this.sim.collided,
    hydraulics:this.switchHydraulics?.diagnostics(),access:this.access?.diagnostics()??this.road?.panels?.snapshot(),trunkInstallation:this.trunk?.diagnostics(),trunkView:this.inspectTrunk,
    ...(this.cabin?{occupants:this.cabin.diagnostics()}: {})};}
  private followPlate(){if(this.plateMount&&this.access)this.plateMount.quaternion.copy(this.access.trunkLid.quaternion);}
  dispose(){this.leave();this.removeGlass?.();this.plateMount?.removeFromParent();this.runningGear?.dispose();this.roadDriver?.dispose();this.passenger?.dispose();this.road?.dispose();this.trunk?.dispose();this.access?.dispose();this.cabin?.dispose();this.interiorEye.removeFromParent();this.interiorAim.removeFromParent();}
}
