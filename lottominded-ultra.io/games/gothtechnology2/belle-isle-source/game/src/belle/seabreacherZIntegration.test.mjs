import {test} from 'node:test';
import {SeabreacherZController} from './seabreacherZController.mjs';
import {createTrainingBasin,SEABREACHER_TRAINING_BASIN as B} from './seabreacherZTrainingBasin.mjs';
function cases(){
 const e=createTrainingBasin(),run=(c,sec,input)=>{for(let i=0;i<sec*60;i++)c.advance(1/60,input,e);return c.snapshot();};
 const ok=(v,msg)=>{if(!v)throw Error(msg);};
 return [
 ['normal spawn can descend and cruise for 90 simulated seconds',()=>{const c=new SeabreacherZController(0,-14,0);run(c,10,{dive:1});run(c,4,{throttle:1});const a=run(c,76,{});ok(a.pose.depth>7.5&&a.pose.depth<8.1&&a.mode==='hover'&&!a.emergency,'sustained simulated dive');}],
 ['normal descent cannot exceed authored bottom allowance',()=>{const c=new SeabreacherZController(0,-14,0);const a=run(c,40,{dive:1});ok(a.pose.depth<=12.000001&&a.pose.depth>11.9,'depth cap');}],
 ['submarine stops before habitat and boundary',()=>{const c=new SeabreacherZController(8,-10,0);run(c,10,{dive:1});const a=run(c,15,{throttle:1});ok(a.pose.z<=2.60001&&a.collision,'habitat collision');const d=new SeabreacherZController(0,-14,0);const b=run(d,40,{throttle:1});ok(b.pose.z<=B.halfLength-B.hullRadius&&b.collision,'basin limit');}],
 ['designated station standoff latches and releases at matching depth',()=>{const c=new SeabreacherZController(B.dock.x,B.dock.z,0);run(c,10,{dive:1});run(c,8,{});const a=run(c,1,{dock:true});ok(a.docked===B.dock.id&&a.pose.depth===B.dock.depth,'dock latch');const b=run(c,1,{releaseDock:true});ok(b.docked===null,'release');}],
 ['dead-man signal at dock disengages and surfaces within clear column',()=>{const c=new SeabreacherZController(B.dock.x,B.dock.z,0);run(c,10,{dive:1});run(c,8,{});run(c,1,{dock:true});const a=run(c,20,{deadMan:true});ok(a.docked===null&&a.pose.depth===0&&a.mode==='emergency-surface','recovery');}]
 ];
}
for(const [name,fn] of cases())test(name,fn);
