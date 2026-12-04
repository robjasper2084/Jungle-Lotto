// Walk inside the fictional observation dome; coordinates relative to its centre.
export const STATION_WALK_RADIUS=1.0;
const clamp=(x,a,b)=>Math.min(b,Math.max(a,Number.isFinite(x)?x:0));
export function advanceStationWalk(state,input={},dt=0){
 const step=clamp(dt,0,.05),angle=Number.isFinite(state?.heading)?state.heading:0;
 const heading=Math.atan2(Math.sin(angle+clamp(input.turn,-1,1)*step*1.25),Math.cos(angle+clamp(input.turn,-1,1)*step*1.25));
 const x=(Number.isFinite(state?.x)?state.x:0)+Math.sin(heading)*clamp(input.forward,-1,1)*step*.8;
 const z=(Number.isFinite(state?.z)?state.z:0)+Math.cos(heading)*clamp(input.forward,-1,1)*step*.8;
 const r=Math.hypot(x,z),scale=r>STATION_WALK_RADIUS?STATION_WALK_RADIUS/r:1;
 return {x:x*scale,z:z*scale,heading};
}
export function stationEntryAllowed(snapshot){return typeof snapshot?.docked==='string'&&snapshot.docked.length>0&&!snapshot.emergency&&snapshot.mode==='docked';}
