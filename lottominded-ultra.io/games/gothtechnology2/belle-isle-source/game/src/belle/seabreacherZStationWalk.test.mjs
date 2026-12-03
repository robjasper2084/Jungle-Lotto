import {test} from 'node:test';
import {advanceStationWalk,stationEntryAllowed,STATION_WALK_RADIUS} from './seabreacherZStationWalk.mjs';
function cases(){
 const ok=(v,m)=>{if(!v)throw Error(m);};
 return [
 ['station visit requires latched clear dock',()=>{ok(stationEntryAllowed({docked:'station',mode:'docked'}),'entry');ok(!stationEntryAllowed({mode:'hover'})&&!stationEntryAllowed({docked:'station',mode:'docked',emergency:'battery'}),'deny');}],
 ['walking stays inside furniture-free disk',()=>{let p={x:0,z:0,heading:0};for(let i=0;i<3000;i++){p=advanceStationWalk(p,{forward:i%3===0?-1:1,turn:i%2===0?1:-1},1/60);ok(Math.hypot(p.x,p.z)<=STATION_WALK_RADIUS+1e-9,'radius');}}],
 ['walking rejects nonfinite input and bounds elapsed time',()=>{const p=advanceStationWalk({x:NaN,z:0,heading:Infinity},{forward:Infinity,turn:NaN},Infinity);ok(p.x===0&&p.z===0&&p.heading===0,'invalid');const q=advanceStationWalk(p,{forward:1},99);ok(q.z<=.0400001,'bounded dt');}]
 ];
}
for(const [name,fn] of cases())test(name,fn);
