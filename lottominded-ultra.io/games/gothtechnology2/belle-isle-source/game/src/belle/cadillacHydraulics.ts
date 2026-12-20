import * as T from 'three';
import {CadillacHydraulicMotion} from './cadillacHydraulicMotion.ts';
import {hydraulicAxleHeight,lowriderRadius} from './cadillacWireWheels.ts';

const corners=['FL','FR','RL','RR'] as const;
// Signed clearance at a single front tire. Positive lifts the driver's side.
export type HydraulicPose={heave:number;pitch:number;roll:number;front:number;rear:number;threeWheelLift?:number};
export type ThreeWheelSide='left'|'right';
export type HydraulicSoundFrame={pressure:number;flow?:number;valve?:number;landing?:number};
const wheelbase=3.213,track=1.567,gravity=9.81;
const clamp=T.MathUtils.clamp;
// Effective corner mass (kg), spring stiffness (N/m), damping (N s/m).
// Rear pump and battery weight biases the supported mass rearward.
const springs=[[485,185000,16500],[485,185000,16500],[560,242000,20900],[560,242000,20900]];
const neutralLoad=springs.map(([mass])=>mass/2090);
export const hydraulicGroups=[
 {key:'0',label:'All wheels',short:'All',corners:[0,1,2,3]},
 {key:'4',label:'Front axle',short:'Front',corners:[0,1]},
 {key:'6',label:'Rear axle',short:'Rear',corners:[2,3]},
 {key:'7',label:'Front left',short:'FL',corners:[0]},
 {key:'9',label:'Front right',short:'FR',corners:[1]},
 {key:'1',label:'Rear left',short:'RL',corners:[2]},
 {key:'3',label:'Rear right',short:'RR',corners:[3]},
] as const;
export type HydraulicGroup=typeof hydraulicGroups[number]['key'];
export const hydraulicHoldKeys=['ShiftRight','PageUp','PageDown','Numpad8','Numpad2','KeyU','KeyO','KeyJ','KeyL'];
// Dashboard order matches the six handles in the Blender cabins.
export const dashSwitches=[hydraulicGroups[3],hydraulicGroups[4],hydraulicGroups[1],
  hydraulicGroups[2],hydraulicGroups[5],hydraulicGroups[6]] as const;
type WheelHub={hub:T.Object3D;spin:T.Object3D;front:boolean};
const cornerKeys=['KeyU','KeyO','KeyJ','KeyL'];

export class CadillacHydraulics {
  private readonly targets=[0,0,0,0];
  private readonly travel=[0,0,0,0];
  private readonly velocity=[0,0,0,0];
  private readonly loads=[...neutralLoad];
  private direction=0;
  private manualMask=0;
  private lift=0;
  threeWheel:ThreeWheelSide|null=null;
  feedback='';
  readonly audio:HydraulicSoundFrame={pressure:0};
  readonly handling={torque:1,steering:1};
  private readonly start=new T.Vector3();
  private readonly end=new T.Vector3();
  private readonly difference=new T.Vector3();
  private readonly inverseRoot=new T.Matrix4();
  private readonly up=new T.Vector3(0,1,0);
  private readonly motion=new CadillacHydraulicMotion();
  group:HydraulicGroup='0';
  readonly hubs:WheelHub[];
  private held=-1;
  private readonly directions=dashSwitches.map(()=>0);
  panelActive=false;
  private readonly cylinders:{chassis:T.Object3D;wheel:T.Object3D;sections:{part:T.Object3D;scale:number;fraction:number}[]}[];
  heave=0;
  pitch=0;
  roll=0;

  constructor(private readonly root:T.Object3D,private readonly body:T.Object3D,existing?:WheelHub[]){
    // The silver car already has steering hubs. Leave its door and audio rig intact.
    if(existing){this.hubs=existing;this.cylinders=[];return;}
    this.audio.flow=this.audio.valve=this.audio.landing=0;
    const requirePart=(name:string)=>{
      const part=root.getObjectByName(name);
      if(!part)throw Error('Hydraulic Cadillac part missing: '+name);
      return part;
    };
    this.hubs=corners.map(corner=>{
      const spin=requirePart('Wheel_'+corner);
      const hub=new T.Group();
      hub.name='HydraulicHub'+corner;
      hub.position.copy(spin.position);
      spin.parent!.add(hub);
      hub.add(spin);
      spin.position.set(0,0,0);
      hub.attach(requirePart('Hydraulic_'+corner+'_HubMount'));
      return {hub,spin,front:corner.startsWith('F')};
    });
    this.cylinders=corners.map(corner=>{
      const prefix='Hydraulic_'+corner+'_';
      const chassis=requirePart(prefix+'ChassisMount'),wheel=requirePart(prefix+'HubMount');
      body.attach(chassis);
      chassis.getWorldPosition(this.start);
      const rest=wheel.getWorldPosition(this.end).distanceTo(this.start);
      // Use the authored length for section scaling, then seat the lower
      // eye on the inboard knuckle so the ram clears the wheel and rotor.
      const side=Math.sign(wheel.parent!.position.x);
      wheel.position.set(-side*(corner.startsWith('R')?.210:.161),-.045,0);
      chassis.position.x=side*(corner.startsWith('R')?.570:.540);
      return {chassis,wheel,sections:['Barrel','Rod'].map((name,index)=>{
        const part=requirePart(prefix+name);
        return {part,scale:part.scale.y/rest,fraction:index===0?.32:.78};
      })};
    });
  }

  reset(){
    this.held=-1;this.directions.fill(0);this.panelActive=false;
    this.targets.fill(0);this.travel.fill(0);this.group='0';
    this.velocity.fill(0);this.loads.splice(0,4,...neutralLoad);
    this.lift=this.direction=this.manualMask=this.audio.pressure=0;
    this.handling.torque=this.handling.steering=1;
    this.feedback='';this.threeWheel=null;
    this.heave=this.pitch=this.roll=0;
    this.motion.reset();
    if(this.cylinders.length)this.audio.flow=this.audio.valve=this.audio.landing=0;
  }

  beginSwitch(index:number,lower=false){
    if(!dashSwitches[index]||this.held!==-1)return false;
    this.panelActive=true;this.held=index;this.feedback='';
    if(this.threeWheel){this.threeWheel=null;this.targets.fill(0);}
    const {corners}=dashSwitches[index];
    const average=corners.reduce<number>((sum,i)=>sum+this.targets[i],0)/corners.length;
    this.directions[index]=lower||average>=.1399?-1:average<=-.1099?1:
      -this.directions[index]||(average<.015?1:-1);
    return true;
  }

  endSwitch(tap=false){
    const index=this.held;
    if(index===-1)return;
    // A quick tap completes the stroke. Releasing a held switch traps the
    // fluid at its current extension, including on focus or capture loss.
    if(tap)for(const i of dashSwitches[index].corners)this.targets[i]=this.directions[index]>0?.14:-.11;
    this.held=-1;
  }

  switchLevel(index:number){
    const {corners}=dashSwitches[index];
    return clamp((corners.reduce<number>((sum,i)=>sum+this.travel[i],0)/corners.length+.11)/.25,0,1);
  }

  stance(value:'low'|'cruise'|'raised'){
    this.feedback='';this.threeWheel=null;
    this.targets.fill(value==='low' ? -.11 : value==='raised' ? .14 : 0);
  }

  select(group:HydraulicGroup){
    this.group=group;this.feedback='';
  }

  toggleThreeWheel(side:ThreeWheelSide){
    if(this.threeWheel===side){this.stance('cruise');return true;}
    if(this.motion.active){
      this.feedback='Let the hop settle before lifting a front wheel.';
      return false;
    }
    this.threeWheel=side;this.feedback='';
    // Extend the two diagonal supports. The opposite rear corner squats.
    const left=side==='left';
    this.targets[0]=left?.115:.121;this.targets[1]=left?.121:.115;
    this.targets[2]=left?.14:-.018;this.targets[3]=left?-.018:.14;
    return true;
  }

  hop(front:boolean,speed:number){
    if(this.threeWheel||this.lift){this.feedback='Level all four wheels before hopping.';return false;}
    const offset=front?0:2;
    const travel=(this.travel[offset]+this.travel[offset+1])*.5;
    if(!Number.isFinite(speed)||Math.abs(speed)>2||!this.motion.start(front,travel)){this.feedback='Slow down and let the suspension settle.';return false;}
    this.feedback='';
    return true;
  }

  key(code:string,shift:boolean,repeat:boolean,speed:number){
    const group=hydraulicGroups.find(item=>code==='Numpad'+item.key);
    const level=code==='Numpad5'||code==='Digit5'||shift&&code==='KeyY';
    const side=code==='Digit7'?'left':code==='Digit9'?'right':null;
    const front=code==='NumpadAdd'||shift&&code==='KeyZ';
    const rear=code==='NumpadSubtract'||shift&&code==='KeyX';
    if(!group&&!level&&!front&&!rear&&!side)return false;
    if(!repeat){
      if(group)this.select(group.key);
      else if(side)this.toggleThreeWheel(side);
      else if(level)this.stance('cruise');
      else this.hop(front,speed);
    }
    return true;
  }

  update(dt:number,keys:ReadonlySet<string>,touchDirection=0,speed=0,steer=0,acceleration=0){
    dt=clamp(Number.isFinite(dt)?dt:0,0,.12);
    const raise=keys.has('PageUp')||keys.has('Numpad8')||touchDirection>0;
    const lower=keys.has('PageDown')||keys.has('Numpad2')||touchDirection<0;
    const direction=this.held>=0?this.directions[this.held]:Number(raise)-Number(lower);
    const single=this.held<0&&cornerKeys.some(key=>keys.has(key));
    const group:readonly number[]=this.held>=0?dashSwitches[this.held].corners:hydraulicGroups.find(item=>item.key===this.group)!.corners;
    let mask=0;
    for(let i=0;i<4;i++)if(single?keys.has(cornerKeys[i]):group.includes(i))mask|=1<<i;
    if(direction!==this.direction||(direction&&mask!==this.manualMask)){
      this.motion.close();
      this.feedback='';
      if(direction&&this.threeWheel){this.threeWheel=null;this.targets.fill(0);}
    }
    this.direction=direction;this.manualMask=mask;
    const red=this.cylinders.length>0;
    this.motion.advance(dt,speed);
    // Integrate at 120 Hz or faster, even on a slow display. Each ram has a
    // flow limit and its own spring, damper and load-dependent compression.
    const steps=Math.max(1,Math.ceil(dt*(red?240:120))),h=dt/steps;
    const lateral=speed*speed*Math.tan(steer)/wheelbase;
    let pump=0,dump=0;
    for(let step=0;step<steps;step++){
      const stroke=red?this.motion.stroke(h,direction):direction*h*.28;
      for(let i=0;i<4;i++){
        if(direction&&(mask&(1<<i)))this.targets[i]=clamp(this.targets[i]+stroke,-.11,.14);
        const [mass,k,damping]=springs[i];
        // Hydraulic preload carries 80% of the change in static load.
        const sag=.2*(this.loads[i]-neutralLoad[i])*2090*gravity/k;
        const error=this.targets[i]-this.travel[i]-sag;
        // Quicker compression, firmer rebound on the lowrider dampers.
        const damper=red?damping*(this.velocity[i]<0?.66:.78):damping;
        const force=k*error-damper*this.velocity[i];
        let v=clamp(this.velocity[i]+h*force/mass,-.56,.48);
        if(Math.abs(error)<.00004&&Math.abs(v)<.001){this.travel[i]=this.targets[i]-sag;v=0;}
        this.travel[i]=clamp(this.travel[i]+v*h,-.11,.14);
        if(this.travel[i]===.14&&v>0||this.travel[i]===-.11&&v<0)v=0;
        this.velocity[i]=v;
        if(v>.012)pump+=v*(.55+this.loads[i]);
        if(v<-.012)dump-=v;
      }
      // A rigid chassis gives equal diagonal sums. A short front ram
      // lifts its tire by the missing extension, leaving three contacts.
      const [fl,fr,rl,rr]=this.travel;
      const gap=fr+rl-rr-fl;
      const desired=this.threeWheel==='left'?clamp(gap,0,.18):this.threeWheel==='right'?clamp(gap,-.18,0):0;
      this.lift+=clamp(desired-this.lift,-.72*h,.72*h);
      this.balance(lateral,acceleration);
    }
    if(red){
      const flow=this.motion.active?this.motion.flow:clamp(pump/steps*1.28,0,1);
      const valve=this.motion.active?this.motion.valve:clamp(dump/steps,0,1);
      this.audio.flow=flow;
      this.audio.valve=valve;
      this.audio.landing=this.motion.landing;
      this.audio.pressure=flow>valve*.5?.24+.76*flow:valve?-(.2+.8*valve):0;
    }else if(pump>dump*.5)this.audio.pressure=clamp(.24+pump/steps*.64,0,1);
    else this.audio.pressure=dump>0?-clamp(.2+dump/steps*.48,0,1):0;
    const fl=this.travel[0]+Math.max(0,this.lift),fr=this.travel[1]+Math.max(0,-this.lift);
    const rl=this.travel[2],rr=this.travel[3];
    const front=this.motion.axle((fl+fr)*.5,true),rear=this.motion.axle((rl+rr)*.5,false);
    this.heave=(front+rear)*.5;
    this.pitch=(rear-front)/wheelbase;
    this.roll=(1-this.motion.blend)*(fl+rl-fr-rr)/(2*track);
    if(red){
      // A rigid chassis cannot follow all four ram heights independently.
      // Stop compression when the opposite sill reaches its rubber stop.
      // Project the measured sill and rear overhang onto the road normal.
      const drop=.875*Math.abs(Math.sin(this.roll)),r=Math.cos(this.roll);
      const c=Math.cos(this.pitch),s=Math.sin(this.pitch);
      const sill=(.243*r-drop)*c-1.146*Math.abs(s);
      const rearLip=(.283*r-drop)*c+2.076*s;
      this.heave=Math.max(this.heave,hydraulicAxleHeight-lowriderRadius+.008-Math.min(sill,rearLip));
    }
    const hop=this.motion.lift;
    if(hop>0){
      if(this.motion.front)this.handling.steering=0;
      else this.handling.torque=0;
    }
    return {front:this.motion.front?hop:0,rear:this.motion.front?0:hop,...(this.lift?{threeWheelLift:this.lift}:{})};
  }

  private balance(lateral:number,acceleration:number){
    // Project the center of mass onto the support triangle. Reserve a small
    // rear load under braking and cornering for predictable arcade handling.
    const amount=clamp(Math.abs(this.lift)/.025,0,1);
    const cgHeight=.54+this.heave;
    const front=clamp(neutralLoad[0]*2-acceleration*cgHeight/(gravity*wheelbase),.37,.48);
    const left=clamp(.5-(Math.sin(this.roll)+lateral/gravity)*cgHeight/track,
      this.lift>0?.30:front+.03,this.lift>0?1-front-.03:.70);
    const loadedLeft=this.lift<0?front:0;
    this.loads[0]=T.MathUtils.lerp(neutralLoad[0],loadedLeft,amount);
    this.loads[1]=T.MathUtils.lerp(neutralLoad[1],front-loadedLeft,amount);
    this.loads[2]=T.MathUtils.lerp(neutralLoad[2],left-loadedLeft,amount);
    this.loads[3]=T.MathUtils.lerp(neutralLoad[3],1-left-front+loadedLeft,amount);
    const traction=clamp(Math.min(this.loads[2],this.loads[3])/.20,0,1);
    this.handling.torque=1-amount*(.22+.22*(1-traction));
    this.handling.steering=1-amount*(.13+.16*clamp(Math.abs(lateral)/4,0,1));
  }

  get selectedHeight(){
    const corners:readonly number[]=hydraulicGroups.find(item=>item.key===this.group)!.corners;
    return corners.reduce((total,index)=>total+this.travel[index],0)/corners.length;
  }

  diagnostics(){return {group:this.group,travelM:[...this.travel],heaveM:this.heave,threeWheel:this.threeWheel,
    frontLiftM:this.lift,frontHopM:this.motion.front?this.motion.lift:0,rearHopM:this.motion.front?0:this.motion.lift,
    loads:this.motion.lift?(this.motion.front?[0,0,.5,.5]:[.5,.5,0,0]):[...this.loads],...this.handling};}

  springFocus(front:boolean,point:T.Vector3){
    // The dressed spring travels between the chassis perch and the hub eye.
    // Reuse the two world transforms from the current cylinder update.
    const {chassis,wheel}=this.cylinders[front?0:3];
    point.setFromMatrixPosition(chassis.matrixWorld)
      .lerp(this.end.setFromMatrixPosition(wheel.matrixWorld),.5).applyMatrix4(this.inverseRoot);
  }

  updateCylinders(){
    // Update the mounts without posing every occupant bone before cabin animation.
    this.body.updateWorldMatrix(true,false);
    this.inverseRoot.copy(this.root.matrixWorld).invert();
    for(let i=0;i<this.cylinders.length;i++){
      const {chassis,wheel,sections}=this.cylinders[i];
      const {hub}=this.hubs[i];
      // Include the hub mount and tires for bounds checks before the next render.
      hub.updateWorldMatrix(hub.parent!==this.root,true);
      chassis.updateWorldMatrix(false,false);
      this.start.setFromMatrixPosition(chassis.matrixWorld).applyMatrix4(this.inverseRoot);
      this.end.setFromMatrixPosition(wheel.matrixWorld).applyMatrix4(this.inverseRoot);
      this.difference.subVectors(this.end,this.start);
      const length=this.difference.length();
      if(length<.01)continue;
      this.difference.multiplyScalar(1/length);
      for(const {part,scale,fraction} of sections){
        part.position.copy(this.start).lerp(this.end,fraction);
        part.quaternion.setFromUnitVectors(this.up,this.difference);
        part.scale.y=scale*length;
      }
    }
  }
}
