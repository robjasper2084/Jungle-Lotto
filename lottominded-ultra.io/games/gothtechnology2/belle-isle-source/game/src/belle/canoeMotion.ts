// Hull-local metres. +X is port. The solo paddler uses a port-side J
// stroke, a wide sweep to turn right and a draw or backstroke to turn left.
// The drive, heel and wake share one phase with this pose.
type Input={strokePhase:number;effort:number;strokeTurn:number;strokeReach:number;rideTime:number;pose:{roll:number;pitch:number}};
const mix=(a:number,b:number,t:number)=>a+(b-a)*t;
const clamp=(v:number)=>Math.max(0,Math.min(1,v));
export class CanoeMotion{
 // Top grip position and blade orientation. The blade runs along local +X.
 x=0;y=0;z=0;drop=0;rake=0;feather=0;shaft=0;
 lean=0;twist=0;bank=0;look=0;nod=0;reach=0;lift=0;load=0;
 private strength=-1;
 reset(){this.strength=-1;}
 sample(sim:Input,reduced:boolean,dt:number){
  // Limit transitions from a stroke to the lap in seconds, even when
  // input is released at full extension. Repeated renders consume no time.
  const target=clamp(sim.effort);
  if(this.strength<0)this.strength=target;
  const step=dt*3.4;
  this.strength+=Math.max(-step,Math.min(step,target-this.strength));
  const phase=sim.strokePhase,s=Math.sin(phase),c=Math.cos(phase);
  const e=this.strength,turn=sim.strokeTurn,dir=sim.strokeReach;
  const drive=Math.max(0,s),air=Math.max(0,-s),arc=c*dir;
  const breath=reduced?0:Math.sin(sim.rideTime*1.86)*(1-e);
  const bob=reduced?0:Math.sin(sim.rideTime*.84+.3)*(1-e);
  const correction=drive*(1-c)*.5;
  // Swing the shaft clear of the rail on recovery. Bury the spoon on
  // the pull and roll its working face outwards near the finish.
  const angle=.912+.131*drive-.221*air-.056*turn*drive;
  const pitch=-.402*arc+.035*dir-.046*turn*c;
  this.drop=mix(.135,angle,e);
  this.rake=e*pitch;
  this.feather=e*(.57*air*air-.36*correction+.52*turn*drive);
  const depth=.229*drive-.207*air-.021;
  this.x=mix(-.297+.006*bob,.045-.023*arc+.045*drive+.007*turn,e);
  this.y=mix(.769+.008*breath,1.491*Math.sin(angle)*Math.cos(pitch)-depth,e);
  this.z=mix(.136+.006*breath,reduced?.122:.188+.016*arc+.006*air,e);
  this.shaft=-.144-(.065*air+.018*arc)*e;
  this.load=e*drive;
  // The pelvis stays planted. Rotate the rib cage against the loaded
  // shoulder, reach through the collarbones and keep eyes on the course.
  const a=reduced?0:e;
  this.lean=.07+.014*breath+a*(.09+.123*arc+.035*drive)-(reduced?0:.32*sim.pose.pitch);
  this.twist=a*(-.355*arc+.066*s-.08*turn);
  this.bank=a*(-.106-.054*drive+.054*turn)-(reduced?0:.49*sim.pose.roll);
  this.look=.01*bob+a*(.074*arc-.27*turn+.074);
  this.nod=.011*breath+a*(.037+.046*arc);
  this.reach=a*(.133*arc+.05*drive);
  this.lift=.011*breath+a*(.124*air+.065*arc-.064*drive);
  return this;
 }
}
