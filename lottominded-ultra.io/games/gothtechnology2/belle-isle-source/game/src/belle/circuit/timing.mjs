import {DETROIT_CANDIDATE as course} from './hydrofestDetroitCourse.mjs';
export {course};
export const fresh=(best=0)=>({next:0,started:null,best,last:0,laps:0,miss:false});
export function advance(track,a,b,oldTime,time){
 const active=track.started!=null;
 if(!course.sweepAllowed(a,b)||Math.hypot(a.x-b.x,a.z-b.z)>15){
  return active?{...track,started:null,next:0,miss:true}:track;
 }
 const g=course.gates[track.next],offset=p=>(p.x-g.a.x)*g.forward.x+(p.z-g.a.z)*g.forward.z;
 const f=offset(a),t=offset(b);
 if(!(f<0&&t>=0))return track;
 const u=-f/(t-f),x=a.x+(b.x-a.x)*u,z=a.z+(b.z-a.z)*u;
 const lane=(x-g.a.x)*g.forward.z-(z-g.a.z)*g.forward.x;
 if(lane<0||lane>course.widthM)return track;
 const split=oldTime+(time-oldTime)*u;
 if(track.next)return {...track,next:(track.next+1)%course.gates.length};
 if(!active)return {...track,started:split,miss:false,next:1};
 const last=split-track.started;
 return {...track,next:1,started:split,last,best:track.best?Math.min(last,track.best):last,laps:track.laps+1};
}
export function progress(t,clock){
 if(!t||t.started==null)return t?.miss?'Off course · restart at G1':'Cross G1 to start';
 return 'G'+(t.next+1)+'/8 · '+Math.max(0,clock-t.started).toFixed(1)+'s'+(t.best?' · Best '+t.best.toFixed(1):'');
}
