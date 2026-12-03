import {test} from 'node:test';
import {createTrainingBasin} from './seabreacherZTrainingBasin.mjs';
function cases(){
 const e=createTrainingBasin(),p=(x,z,depth=0,heading=0)=>({x,z,depth,heading}),a=(v,msg)=>{if(!v)throw Error(msg);};
 const c=[
 ['finite authored water volume',()=>{a(e.sample(0,0)?.bottomDepth===14,'depth');a(!e.sample(28,0)&&!e.sample(NaN,0),'closed edge');}],
 ['sweep cannot cross habitat at depth',()=>{a(!e.sweep(p(0,8,8),p(20,8,8)),'swept obstacle');a(e.sweep(p(0,8,0),p(20,8,0)),'surface passage');}],
 ['bounds protect hull and floor',()=>{a(!e.sweep(p(0,0),p(27.1,0)),'side');a(!e.sweep(p(0,0,11),p(0,0,12.6)),'bed');a(!e.sweep(p(0,0),p(0,0,-1)),'above surface');}],
 ['dock exterior standoff is clear',()=>{const d=e.dock();a(e.sweep(p(8,15,8),d),'dock');a(e.sample(d.x,d.z).surfaceClear,'surface path');a(!e.sweep(d,p(8,10,8)),'approach limit');}],
 ['unknown and nonfinite poses reject',()=>{a(!e.sweep(p(NaN,0),p(0,0))&&!e.sweep(p(0,0),p(0,0,0,Infinity)),'bad pose');}],
 ['passive observation and overhead check',()=>{a(e.sample(-9,4).fishNear,'fish');a(!e.sample(8,8).surfaceClear,'overhead');}]
 ];return c;
}
for(const [name,fn] of cases())test(name,fn);
