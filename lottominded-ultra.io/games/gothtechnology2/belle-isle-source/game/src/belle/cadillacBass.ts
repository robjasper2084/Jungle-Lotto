import * as T from 'three';

/** Bass energy drives a visible pressure pulse and a faster plate flutter.
 * Keep both below the display's Nyquist rate at 30 fps. Audio follows the
 * actual sub waveform. Neither effect moves the vehicle or its wheel hubs. */
export class CadillacBass {
  private phase=0;
  private level=0;
  private readonly plateZ:number;
  private readonly plateTilt:number;
  lid=0;
  cone=0;
  private readonly plate?:T.Object3D;
  constructor(plate?:T.Object3D){
    this.plate=plate;
    this.plateZ=plate?.position.z??0;
    this.plateTilt=plate?.rotation.x??0;
  }
  update(input:number,dt:number,open:number){
    const bass=Number.isFinite(input)?T.MathUtils.clamp(input,0,1):0;
    if(!bass&&!this.level)return false;
    const attack=Math.max(0,bass-this.level);
    this.level=bass;
    const step=Number.isFinite(dt)?T.MathUtils.clamp(dt,0,.067):0;
    this.phase=bass?(this.phase+step*(8.6+1.8*bass)*Math.PI*2)%(Math.PI*40):0;
    const pressure=bass*Math.sin(this.phase)+.45*attack;
    const load=1-.82*open;
    const pulse=T.MathUtils.clamp(pressure,-1,1);
    this.cone=pulse;
    this.lid=load*(.0065*pulse+.003*bass);
    if(this.plate){
      // The top screws hold, the lower edge lifts off the plate bracket.
      const chatter=load*bass*Math.sin(1.35*this.phase+.5);
      this.plate.position.z=this.plateZ-.0025*(load*bass+chatter);
      this.plate.rotation.x=this.plateTilt+.034*chatter;
    }
    return true;
  }
}
