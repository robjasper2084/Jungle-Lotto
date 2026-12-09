/** Monotonic running-time observations are independent of the clamped motion
 * step. A modal/focus pause clears only the previous timestamp, never a pet
 * command, lock, route, or coat state. */
export class DogBehaviorClock {
 private previous:number|undefined;
 sample(seconds:number){
  if(!Number.isFinite(seconds))return 0;
  const elapsed=this.previous===undefined?0:Math.max(0,seconds-this.previous);this.previous=seconds;return elapsed;
 }
 pause(){this.previous=undefined;}
}
