import {instruments} from './jetsonInstruments.ts';
import * as T from 'three';
import type {HoverPose} from '../hoverController.ts';
import type {JetsonCockpitController} from './vendor/JetsonCockpitController.js';
import type {JetsonVariantSystem} from './vendor/JetsonVariantSystem.js';
import {createJetsonAccess} from './jetsonAccess.ts';
import {createJetsonPropulsion} from './jetsonPropulsion.ts';
import {trackJetsonHands} from './jetsonPilot.ts';
import {JETSON_SCALE,JETSON_PAD_POSITIONS} from './jetsonFootprint.ts';

export interface JetsonInput{
 open?:boolean; throttle?:number; steer?:number; reduced?:boolean;
 floor?:(x:number,z:number)=>number;
}
const axis=(x:number)=>T.MathUtils.clamp(x,-1,1);
const smooth=T.MathUtils.smoothstep;

export function createJetsonRide(model:T.Object3D,rider:T.Object3D,cockpit:JetsonCockpitController,variants:JetsonVariantSystem){
 variants.update(0);
 const station=model.getObjectByName('CTRL_Cockpit')!.userData;
 const hands=trackJetsonHands(model,rider);
 const access=createJetsonAccess(model),fans=createJetsonPropulsion(model);
 // Scale the instrument and bezel together around the base of the display,
 // leaving the pedestal and its attachment to the aircraft in place.
 const frame=model.getObjectByName('JETSON_ONE_ROOT')!;
 const panel=new T.Group();panel.name='Cockpit_Instrument';
 panel.position.copy(model.getObjectByName('Dash_Dynamic_Surface')!.position);
 frame.add(panel);
 for(const part of [...frame.children])if(/^(Dash_|Display_Button|Display_Housing)/.test(part.name))panel.attach(part);
 panel.scale.setScalar(1.55);panel.position.y+=.038;
 const panelY=panel.position.y;
 const webbing=new T.MeshStandardMaterial({color:0xe46732,roughness:.89});
 model.traverse(part=>{
  if(part instanceof T.Mesh&&part.name.startsWith('Shoulder_Harness_'))part.material=webbing;
 });
 model.scale.multiplyScalar(JETSON_SCALE);
 const belts=['L','R'].map(s=>model.getObjectByName('CTRL_Harness_'+s)!);
 const offsets=[0,0,0,0],probe=new T.Vector3();
 let closure=1,rotorRpm=0,pitch=0,roll=0,yaw=0,heading:number|undefined,displayClock=1;
 return {
  animated:[...access.animated,...fans.animated],
  get closure(){return closure;},
  get rotorRpm(){return rotorRpm;},
  board(){closure=rotorRpm=0;heading=undefined;pitch=roll=yaw=0;displayClock=1;},
  update(p:HoverPose,dt:number,demand:number,energy:number,brake:boolean,interval:number,input:JetsonInput={}){
   const before=closure;
   closure=T.MathUtils.clamp(closure+(input.open?-1:1)*dt/(input.reduced?.35:1.35),0,1);
   const entry=smooth(closure,0,1),locked=smooth(closure,.76,.95);
   // A small detent on the instrument mount accompanies latch engagement.
   panel.position.y=panelY-(input.reduced?0:.004*Math.sin(Math.PI*locked));
   const retract=1-smooth(closure,.12,.76);
   for(const belt of belts)belt.scale.setScalar(1-.7*retract);
   const floor=input.floor;
   let ground=floor?floor(p.x,p.z):p.y-.18-(p.rpm>.1?2:0);
   if(floor&&p.y-ground<2){
    for(let i=0;i<4;i++){
     const [x,z]=JETSON_PAD_POSITIONS[i];
     probe.set(x*JETSON_SCALE,-.18,z*JETSON_SCALE).applyQuaternion(model.parent!.quaternion);
     const h=floor(p.x+probe.x,p.z+probe.z);
     ground=Math.max(ground,h-probe.y-.18);
     offsets[i]=h-probe.y-.18;
    }
    for(let i=0;i<4;i++)offsets[i]-=ground;
   }else offsets.fill(0);
   const altitude=Math.max(0,p.y-ground-.18);
   access.update(1-entry,altitude,dt,offsets);
   const turn=heading===undefined||!dt?0:axis(-Math.sin(p.heading-heading)/dt);
   heading=p.heading;
   const blend=1-Math.exp(-12*dt);
   const steer=input.steer??turn;
   pitch+=blend*(axis(brake?-.65:(input.throttle??demand)+p.pitch*1.4)-pitch);
   yaw+=blend*(axis(steer)-yaw);
   roll+=blend*(axis(.52*steer-p.roll*1.8)-roll);
   const power=input.open?0:Math.min(1,Math.max(0,p.rpm*.64+demand*.16))*locked;
   const rpm=fans.update(power,pitch,roll,yaw,p.speed,dt,input.reduced);
   rotorRpm=rpm;
   displayClock+=dt;
   const redraw=displayClock>=interval||(before!==closure&&(closure===0||closure===1));
   if(redraw)displayClock=0;
   instruments(cockpit,station,{
    pitch,roll,yaw,power,entry,seat_compression:smooth(closure,0,.42)*(.74+.26*Math.abs(pitch)),
    harness_open:retract*.55,harness_locked:locked,pedal_adjust:brake?.16:0,
    battery_level:energy,proximity_m:altitude,speed_mps:Math.abs(p.speed),
    attitude_pitch_deg:-p.pitch*180/Math.PI,attitude_roll_deg:p.roll*180/Math.PI,
    flight_mode:closure<1?0:power>.06?(brake?3:2):1,
   },rpm,redraw);
   variants.update(input.reduced?0:dt);
   hands();
  },
  dispose(){access.dispose();fans.dispose();webbing.dispose();}
 };
}
