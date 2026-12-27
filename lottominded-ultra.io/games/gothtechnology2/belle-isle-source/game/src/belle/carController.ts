/** Original arcade cruiser physics. Metres, seconds and radians; forward is local +Z. */
export type CarGear = 'P' | 'R' | 'N' | 'D';
const footprintMargin=.23;
type CarObstacleRay=(origin:{x:number;y:number;z:number},direction:{x:number;y:number;z:number},max:number,half?:number)=>number|null;
type FootprintClearance=((x:number,z:number,referenceY:number,margin:number)=>boolean)&{raycast?:CarObstacleRay;obstructed?:(x:number,z:number,margin:number)=>unknown};
export interface CarGround {
  footprintClearance?(x:number,z:number,radius:number):FootprintClearance;
  height(x:number,z:number,referenceY?:number):number;
  land(x:number,z:number,referenceY?:number):boolean;
  obstructed(x:number,z:number,margin?:number):unknown;
  bridge(x:number,z:number):{active:boolean;t:number;side:number};
  raycastObstacle:CarObstacleRay;
}
export interface CarInput {gas:number;brake:number;steer:number;handbrake:boolean}
type Handling={torque:number;steering:number};
export interface CarPose {x:number;y:number;z:number;heading:number;speed:number;steering:number;pitch:number;roll:number;distance:number}
const clamp=(v:number,a:number,b:number)=>Math.max(a,Math.min(b,v));
const approach=(v:number,target:number,amount:number)=>v<target?Math.min(target,v+amount):Math.max(target,v-amount);
export const CAR={halfWidth:1.05,halfLength:2.95,wheelbase:3.3,topSpeed:28,reverseSpeed:7} as const;

// Keep full parking lock. At road speeds a fixed wheel rate used to get to
// full lock faster as the limit shrank, exaggerating even brief button taps.
function steerCar(current:number,axis:number,speed:number,grip:number,dt:number){
  const input=Math.sign(axis)*clamp((Math.abs(axis)-.06)/.94,0,1);
  const road=clamp((Math.abs(speed)-5)/20,0,1);
  const limit=.43*grip/(1+Math.abs(speed)*.085+road*road*2.3);
  const target=input===0?0:-input*(.52+.48*input*input)*limit;
  if(current===target)return current;
  // Return promptly on release or countersteer, then ease into the new
  // turn. Use the wheel angle itself so reset and replay have no hidden lag.
  const reversing=current*target<0;
  const centering=reversing||Math.abs(target)<Math.abs(current);
  const rate=centering?1.2-.54*road:.88-.61*road;
  const response=centering?26:16-6*road;
  const delta=Math.abs(target-current);
  const eased=delta*(1-Math.exp(-response*dt));
  return approach(current,reversing?0:target,Math.min(rate*dt,delta<.0005?delta:eased));
}

// Player-only tuning in m/s, m/s² and watts per kilogram. The electric
// unit maintains launch torque longer before it becomes power limited.
// Autonomous patrols stay under the road traffic manager's limits.
const machE={topSpeed:100*.44704,launch:8.4,powerPerKg:210,wheelbase:2.985};
export class CarController {
  pose:CarPose;
  gear:CarGear='P';
  engine=false;
  engineLoad=0;
  cruise=0;
  braking=false;
  collided=false;
  wheelspin=0;
  driftAngle=0;
  private locked=false;
  get skid(){return Math.max(this.wheelspin,Math.abs(this.driftAngle)/.56,this.locked?.68:0);}
  get rearSpeed(){return this.locked?0:this.pose.speed+this.wheelspin*23;}
  clearSlip(){this.wheelspin=this.driftAngle=0;this.locked=false;}
  private reverseHold=0;
  private autoReverse=false;
  readonly terrain:CarGround;
  private readonly drive?:typeof machE;
  readonly topSpeed:number;
  constructor(terrain:CarGround,spawn:{x:number;z:number;heading:number},vehicle?:string) {
    this.drive=vehicle==='patrol'?machE:undefined;
    this.topSpeed=this.drive?.topSpeed??CAR.topSpeed;
    this.terrain=terrain;
    this.pose={...spawn,y:terrain.height(spawn.x,spawn.z),speed:0,steering:0,pitch:0,roll:0,distance:0};
  }
  /** A grid over the entire body catches corners, small obstacles, and shore edges. */
  valid(x:number,z:number,heading:number,referenceY=this.pose.y,clearance?:FootprintClearance):boolean {
    const s=Math.sin(heading),c=Math.cos(heading);
    for(const localZ of [-2.95,-1.5,0,1.5,2.95])for(const localX of [-1.05,0,1.05]){
      const px=x+c*localX+s*localZ,pz=z-s*localX+c*localZ;
      const clear=clearance?clearance(px,pz,referenceY,footprintMargin):
        this.terrain.land(px,pz,referenceY)&&!this.terrain.obstructed(px,pz,footprintMargin);
      if(!clear)return false;
      const b=this.terrain.bridge(px,pz);
      if(b.active&&referenceY>=4&&Math.abs(b.side)>11.4)return false;
      if(Math.abs(this.terrain.height(px,pz,referenceY)-referenceY)>1.3)return false;
    }
    return true;
  }
  reset(x:number,z:number,heading:number) {
    const y=this.terrain.height(x,z);
    if(!this.valid(x,z,heading,y))return false;
    this.pose={x,y,z,heading,speed:0,steering:0,pitch:0,roll:0,distance:this.pose.distance};
    this.clearSlip();this.braking=this.collided=false;
    this.gear='P';this.engineLoad=0;this.cruise=0;this.autoReverse=false;this.reverseHold=0;return true;
  }
  selectGear(gear:CarGear) {
    if(Math.abs(this.pose.speed)>.5)return false;
    this.clearSlip();this.pose.speed=0;this.gear=gear;this.cruise=0;this.autoReverse=false;this.reverseHold=0;return true;
  }
  toggleEngine(){this.engine=!this.engine;this.cruise=0;this.clearSlip();}
  toggleCruise(){
    if(this.cruise){this.cruise=0;return false;}
    if(this.engine&&this.gear==='D'&&this.pose.speed>2){this.cruise=this.pose.speed;return true;}
    return false;
  }
  cancelCruise(){this.cruise=0;this.reverseHold=0;}
  /** Fixed-size substeps prevent tunnelling and make braking independent of display FPS. */
  advance(seconds:number,input:CarInput,handling?:Handling) {
    const elapsed=clamp(Number.isFinite(seconds)?seconds:0,0,.12);
    // Idle substeps sample the same footprint. Steering and slope settling
    // still advance through the full elapsed time.
    const stationary=this.pose.speed===0&&input.gas===0&&input.brake===0&&this.cruise===0;
    const steps=stationary?1:Math.max(1,Math.ceil(elapsed/(1/120))),dt=elapsed/steps;
    this.collided=false;
    if(input.brake>.02||input.handbrake||Math.abs(input.steer)>.8)this.cruise=0;
    // Include every corner even at full speed and steering lock. The query
    // lasts only for this synchronous advance so new obstacles take effect immediately.
    const width=Math.max(Math.hypot(CAR.halfLength,CAR.halfWidth)+footprintMargin,CAR.halfLength+CAR.halfWidth+.15);
    const reach=this.topSpeed*elapsed+width+1e-8;
    const clearance=this.terrain.footprintClearance?.(this.pose.x,this.pose.z,reach);
    for(let i=0;i<steps;i++){
      this.step(dt,input,clearance,handling);
      if(this.collided){this.clearSlip();break;}
    }
    return this.pose;
  }
  private step(dt:number,input:CarInput,clearance?:FootprintClearance,handling?:Handling) {
    const p=this.pose;
    let gas=clamp(input.gas,0,1),brake=clamp(input.brake,0,1);
    if(this.autoReverse){
      if(gas>.02){
        if(p.speed<-.25){brake=Math.max(brake,gas);gas=0;}
        else{this.gear='D';this.autoReverse=false;}
      }else if(brake>.02){gas=brake;brake=0;}
    }else if(this.gear==='D'&&brake>.02&&!gas&&Math.abs(p.speed)<.25&&!input.handbrake){
      this.reverseHold+=dt;
      if(this.reverseHold>.45){this.gear='R';this.autoReverse=true;gas=brake;brake=0;}
    }else this.reverseHold=0;
    if(!this.engine||this.gear==='N'||this.gear==='P')gas=0;
    if(this.cruise&&this.engine&&this.gear==='D')gas=Math.max(gas,clamp((this.cruise-p.speed)*.8+.07,0,1));
    // The reverse hold and cruise controller can supply gas independently
    // of the accelerator key. Keep sound in step with the effective input.
    this.engineLoad=gas;
    if(this.gear==='P')brake=1;
    this.braking=brake>.02||input.handbrake||this.gear==='P';
    const wheelbase=this.drive?.wheelbase??CAR.wheelbase;
    p.steering=steerCar(p.steering,input.steer,p.speed,handling?.steering??1,dt);
    if(this.drive){const limit=Math.atan2(10.5*wheelbase,p.speed*p.speed);p.steering=clamp(p.steering,-limit,limit);}
    // Pin the front brakes at a standstill. At speed, steering into
    // the handbrake breaks rear traction while momentum carries the car.
    const forward=this.engine&&this.gear==='D';
    const burnout=forward&&input.handbrake&&gas>.3&&Math.abs(p.speed)<.8;
    const sideways=forward&&input.handbrake&&p.speed>4&&Math.abs(input.steer)>.18;
    const lock=clamp(-input.steer,-1,1);
    const slip=sideways?lock*.56*clamp((p.speed-4)/4,0,1):0;
    const countersteer=lock*this.driftAngle<0;
    this.driftAngle=approach(this.driftAngle,slip,dt*(countersteer?2.8:sideways?1.85:1.15));
    this.wheelspin=approach(this.wheelspin,burnout?gas:0,dt*(burnout?3:gas>0?1.45:4));
    this.locked=input.handbrake&&Math.abs(p.speed)>3&&gas<.1;
    const sign=this.gear==='R'?-1:1,top=sign<0?CAR.reverseSpeed:CAR.topSpeed;
    const thrust=this.drive&&sign>0
      ?Math.min(this.drive.launch,this.drive.powerPerKg/Math.max(1,Math.abs(p.speed)))
      :3.15*(handling?.torque??1)*Math.max(.15,1-Math.abs(p.speed)/top);
    let next=p.speed+sign*gas*(.72+.28*gas)*thrust*dt;
    const resistance=.16+Math.abs(p.speed)*.025+p.speed*p.speed*.0014;
    const handDrag=sideways?3.8:input.handbrake?13:0;
    next=burnout?0:approach(next,0,(resistance+brake*8.5+handDrag)*dt);
    next=clamp(next,-CAR.reverseSpeed,this.topSpeed);
    if(Math.abs(next)<.025&&!gas)next=0;
    if(Math.abs(next)<.25)this.driftAngle=0;
    const yawRate=next/wheelbase*Math.tan(p.steering)+this.driftAngle*1.32;
    const heading=p.heading+yawRate*dt;
    const mid=p.heading+yawRate*dt*.5-this.driftAngle;
    const nx=p.x+Math.sin(mid)*next*dt,nz=p.z+Math.cos(mid)*next*dt;
    if(!this.valid(nx,nz,heading,p.y,clearance)){
      p.speed=0;this.cruise=0;this.collided=true;return;
    }
    if(Math.abs(next)>.01){
      const dir={x:Math.sin(mid)*Math.sign(next),y:0,z:Math.cos(mid)*Math.sign(next)};
      const origin={x:p.x,y:p.y+.65,z:p.z},length=CAR.halfLength+Math.abs(next*dt)+.15;
      const hit=clearance?.raycast?clearance.raycast(origin,dir,length,CAR.halfWidth):this.terrain.raycastObstacle(origin,dir,length,CAR.halfWidth);
      if(hit!==null&&hit<=CAR.halfLength+Math.abs(next*dt)+.08){p.speed=0;this.cruise=0;this.collided=true;return;}
    }
    p.x=nx;p.z=nz;p.heading=heading;p.speed=next;p.distance+=Math.abs(next*dt);
    p.y=this.terrain.height(nx,nz,p.y);
    const s=Math.sin(heading),c=Math.cos(heading);
    const front=this.terrain.height(nx+s*1.65,nz+c*1.65,p.y),back=this.terrain.height(nx-s*1.65,nz-c*1.65,p.y);
    const left=this.terrain.height(nx+c*.85,nz-s*.85,p.y),right=this.terrain.height(nx-c*.85,nz+s*.85,p.y);
    p.pitch=approach(p.pitch,-Math.atan2(front-back,3.3),dt*.5);
    p.roll=approach(p.roll,Math.atan2(left-right,1.7)+clamp(yawRate*next*.0015,-.035,.035),dt*.35);
  }
  exitPoint(){
    if(Math.abs(this.pose.speed)>.5)return null;
    const p=this.pose,c=Math.cos(p.heading),s=Math.sin(p.heading);
    // Check the curb on the parked road, including beneath Jefferson.
    const margin=.5,clear=this.terrain.footprintClearance?.(p.x,p.z,3.8+margin+.01);
    for(const [lx,lz]of [[1.8,-.35],[-1.8,-.35],[0,-3.8],[0,3.8]]){
      const x=p.x+c*lx+s*lz,z=p.z-s*lx+c*lz;
      const safe=clear?clear(x,z,p.y,margin):this.terrain.land(x,z,p.y)&&!this.terrain.obstructed(x,z,margin);
      if(safe&&Math.abs(this.terrain.height(x,z,p.y)-p.y)<.6){
        const b=this.terrain.bridge(x,z);if(b.active&&p.y>=4&&Math.abs(b.side)>11.2)continue;
        return{x,y:this.terrain.height(x,z,p.y),z,heading:p.heading};
      }
    }
    return null;
  }
}
