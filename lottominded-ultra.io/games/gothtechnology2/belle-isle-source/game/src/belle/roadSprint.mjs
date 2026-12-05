// Fixed timing lines perpendicular to MacArthur. A jump or leaving the deck cancels the run.
export function sprint(state,p,t){
 const x=p.x-94.62,z=p.z-161.41,s=.48436*x+.87486*z,side=.87486*x-.48436*z;
 const old=state.s;state.s=s;
 if(Math.abs(side)>10||p.y<4||Math.abs(s-old)>16||s<154||s>690){state.start=null;return}
 if(old==null||s<=old)return;
 if(old<160&&s>=160){state.start=t;state.last=0}
 if(old<660&&s>=660&&state.start!=null){
  state.last=t-state.start;state.start=null;state.best=Math.min(state.last,state.best||Infinity);
 }
}
export const runLabel=(r,t)=>r?.start!=null?'500 m · '+(t-r.start).toFixed(1)+'s · '+Math.max(0,Math.round(660-r.s))+' m left':r?.last?'Finish '+r.last.toFixed(2)+'s · Best '+r.best.toFixed(2)+'s':r?.s>=0&&r.s<160?'Bridge sprint · '+Math.ceil(160-r.s)+' m to start':'Drive';
