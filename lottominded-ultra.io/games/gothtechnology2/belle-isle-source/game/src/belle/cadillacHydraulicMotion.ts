// Axle clearances are measured from the road. The ram accelerates the
// sprung mass first, then both tires on that axle coast under gravity.
const gravity=9.81,fullLift=.46;
const fullSpeed=Math.sqrt(2*gravity*fullLift);
const preload=.105,launch=.205,rebound=.065,settle=.5;
const mix=(a:number,b:number,u:number)=>a+(b-a)*u;
const smooth=(u:number)=>u<=0?0:u>=1?1:u*u*(3-2*u);

export class CadillacHydraulicMotion {
  private time=settle;
  private contact=0;
  private launchSpeed=0;
  private queued=false;
  private reboundStart:number|null=null;
  private spool=0;
  private compression=0;
  private recoil=0;
  private sprung=0;
  front=false;
  lift=0;
  blend=0;
  flow=0;
  valve=0;
  landing=0;

  get active(){return this.time<this.contact+settle;}

  reset(){
    this.time=settle;
    this.contact=this.launchSpeed=0;
    this.queued=false;
    this.reboundStart=null;
    this.spool=this.lift=this.blend=this.compression=this.recoil=this.sprung=0;
    this.flow=this.valve=this.landing=0;
  }

  start(front:boolean,travel:number){
    if(this.active){
      // Latch one deliberate tap near contact. Never fire the other axle
      // mid-hop, build up a queue or interrupt a launch already in progress.
      const land=this.time-this.contact;
      if(this.queued||front!==this.front||land<-.145||land>=rebound)return false;
      this.queued=true;
      return true;
    }
    // A dumped axle spends part of the first stroke taking up slack. Zero
    // (cruise) and positive travel deliver the full 46 cm hop.
    const stroke=.4+.6*smooth((travel+.11)/.11);
    this.front=front;
    this.time=0;
    this.reboundStart=null;
    this.launchSpeed=fullSpeed*Math.sqrt(stroke);
    this.contact=launch+2*this.launchSpeed/gravity;
    return true;
  }

  // Changing direction or switching banks has to open a fresh valve.
  // Releasing the button traps fluid immediately.
  close(){this.spool=0;}
  stroke(dt:number,direction:number){
    if(!direction)return 0;
    const rise=direction>0;
    this.spool=Math.min(1,this.spool+dt/(rise?.050:.028));
    return (rise?.32:-.38)*dt*smooth(this.spool);
  }

  // The planted wheel stops, while the sprung mass retains its impact
  // velocity. The damped response has a slightly stiffer rear axle.
  private compressionAt(seconds:number){
    const rate=this.front?19:20.8;
    return .08-this.launchSpeed/rate*Math.exp(-12*seconds)*Math.sin(rate*seconds);
  }

  advance(dt:number,speed:number){
    const before=this.time;
    this.time=Math.min(this.contact+settle,before+dt);
    this.landing=before<this.contact&&this.time>=this.contact?this.launchSpeed/fullSpeed:0;
    this.flow=this.valve=this.lift=this.blend=this.compression=this.recoil=0;
    if(!this.active)return;
    if(this.queued){
      if(!(Math.abs(speed)<=2))this.queued=false;
      else if(this.time>=this.contact+rebound){
        // Fire from compression with no stance reset or unbounded energy
        // gain. Carry the unused frame time into the following stroke.
        this.reboundStart=this.compressionAt(rebound);
        this.time=preload+(this.time-this.contact-rebound);
        this.launchSpeed=fullSpeed;
        this.contact=launch+2*fullSpeed/gravity;
        this.queued=false;
      }
    }
    const t=this.time,air=t-launch,land=t-this.contact;
    if(air<0){
      // A cubic Hermite tangent matches the upward speed at takeoff.
      this.compression=smooth(t/preload);
      this.flow=.55+.45*this.compression;
      const u=Math.max(0,(t-preload)/(launch-preload));
      this.recoil=u*u*(u-1)*this.launchSpeed*(launch-preload);
      this.blend=this.reboundStart===null?smooth(u):1;
      this.sprung=this.reboundStart===null?.08:mix(this.reboundStart,.08,smooth(u));
      return;
    }
    this.blend=1-smooth((land-.21)/(settle-.21));
    if(land<0){
      this.sprung=.08;
      this.lift=Math.max(0,air*(this.launchSpeed-.5*gravity*air));
      this.flow=1-smooth(air/.045);
      const descent=air-this.launchSpeed/gravity;
      this.valve=.62*smooth(descent/.055)*(1-smooth((descent-.085)/.105));
      return;
    }
    this.sprung=this.compressionAt(land);
    this.valve=.74*(1-smooth(land/.24));
  }

  axle(stance:number,isFront:boolean){
    if(!this.active)return stance;
    const compressed=mix(stance,Math.max(-.11,Math.min(0,stance-.035)),this.compression);
    if(this.front!==isFront)return mix(compressed,.14,this.blend);
    return this.lift+mix(compressed,this.sprung,this.blend)+this.recoil;
  }
}
