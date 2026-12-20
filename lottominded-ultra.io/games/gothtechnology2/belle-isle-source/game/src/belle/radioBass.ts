export const bassLimit=6;
export function bassDb(value:number){
 return Number.isFinite(value)?Math.max(-bassLimit,Math.min(bassLimit,Math.round(value))):0;
}

/** Neutral by default. Feed the EQ through the existing compressor and speaker bus. */
export class RadioBass{
 readonly shelf:BiquadFilterNode;
 private readonly context:AudioContext;
 constructor(context:AudioContext,db:number){
  this.context=context;
  this.shelf=context.createBiquadFilter();
  this.shelf.type='lowshelf';this.shelf.frequency.value=120;
  this.shelf.gain.value=bassDb(db);
 }
 setGain(db:number){this.shelf.gain.setTargetAtTime(bassDb(db),this.context.currentTime,.025);}
 dispose(){this.shelf.disconnect();}
}
