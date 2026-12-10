// Deliberate, hold-to-breach assist. The existing HydroZ swept controller
// still owns movement, actual breach eligibility, and all clearance checks.
export class BasinLeapInput {
 constructor(){this.reset()}
 reset(){this.held=false;this.armed=false;this.reason=''}
 apply(input,s,requested,blocked=false){
  if(blocked||s.emergency||s.docked||input.emergency||input.deadMan){
   this.reset();return input;
  }
  if(!requested){this.reset();return input}
  if(!this.held){
   this.armed=s.pose.depth>=4&&!s.alt&&!s.recovery;
   this.reason=this.armed?'':'Dive to at least 4 m, then release and hold Dolphin leap.';
  }
  this.held=true;
  if(s.alt||s.recovery){this.armed=false;this.reason=''}
  return this.armed?{...input,throttle:1,dive:-1,trim:-.86}:input;
 }
}
