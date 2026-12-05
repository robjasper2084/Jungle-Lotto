import {computeControlTransforms,type JetsonCockpitController} from './vendor/JetsonCockpitController.js';

const painted=new WeakMap<CanvasRenderingContext2D,string>();

// The game owns rotor motion. Reuse the package's control transforms without
// stepping its independent rotor integrator or inventing voltage telemetry.
export function instruments(controller:JetsonCockpitController,station:Record<string,unknown>,input:Record<string,number>,rpm:number,redraw:boolean){
 const {state,transforms}=computeControlTransforms(input,controller.state);
 controller.state=state;
 controller._applyControls(transforms);
 Object.assign(station,state,{entry:input.entry,speed_mps:input.speed_mps,altitude:input.proximity_m,rpm});
 controller.visualRpm=rpm;
 const ctx=controller.context;
 if(!redraw||!ctx)return;
 // Keep the exact horizon and bar values. Only the numerical readouts are
 // rounded, exactly as painted. Skip redundant 1024×512 texture uploads.
 const mph=String(Math.round(input.speed_mps*2.237)),motor=String(Math.round(rpm));
 const altitude=input.proximity_m.toFixed(input.proximity_m<100?1:0);
 const boost=Math.round(state.battery_level*100)+'%',access=input.entry<1;
 const frame=[state.flight_mode,state.attitude_pitch_deg,state.attitude_roll_deg,
  mph,motor,altitude,boost,access,access?input.entry:state.power].join('|');
 if(painted.get(ctx)===frame)return;
 const ink='#071728',mint='#77f8d4',amber='#ffbb5a',white='#eff8ff';
 const box=(x:number,y:number,w:number,h:number,color:string)=>{ctx.fillStyle=color;ctx.fillRect(x,y,w,h)};
 const label=(s:string,x:number,y:number,size:number,color=white)=>{
  ctx.font='bold '+size+'px monospace';ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.fillStyle=color;ctx.fillText(s,x,y);
 };
 box(0,0,1024,512,ink);
 label('JETSON ONE',170,43,44,mint);
 label(['ACCESS','READY','FLIGHT','BRAKE'][state.flight_mode],864,43,44,mint);
 ctx.save();ctx.beginPath();ctx.rect(275,90,474,316);ctx.clip();
 ctx.translate(512,250+state.attitude_pitch_deg*4);ctx.rotate(-state.attitude_roll_deg*Math.PI/180);
 box(-620,-620,1240,620,'#1b6ba1');box(-620,0,1240,620,'#734c37');box(-620,-2,1240,4,white);
 for(const i of [-2,-1,1,2])box(-35,i*46,70,3,white);
 ctx.restore();
 box(392,246,92,8,amber);box(540,246,92,8,amber);box(507,245,10,10,amber);
 label('MPH',138,124,39,mint);label(mph,138,199,84);
 label('RPM',138,307,34,mint);label(motor,138,367,55);
 label('ALT M',887,124,39,mint);label(altitude,887,199,72);
 label('BOOST',887,307,34,mint);label(boost,887,367,55);
 label(access?'LATCH':'POWER',138,460,42,access?amber:mint);
 box(275,448,701,25,'#22374c');box(275,448,701*(access?input.entry:state.power),25,access?amber:mint);
 controller._texture.needsUpdate=true;
 painted.set(ctx,frame);
}
