import {test} from 'node:test';
import {SeabreacherZController,SEABREACHER_Z_GAME_CONFIG as CONFIG} from './seabreacherZController.mjs';
function testCases(){
 const water=(over={})=>({wet:true,bottomDepth:18,surfaceClear:true,...over});
 const env=(sample=()=>water(),sweep=()=>true,dock)=>({sample,sweep,dock});
 const run=(c,seconds,input,e)=>{for(let i=0;i<Math.round(seconds*60);i++)c.advance(1/60,input,e);return c.snapshot();};
 const check=(v,msg)=>{if(!v)throw Error(msg);};
 const cases=[
 ["descend and hold",()=>{const c=new SeabreacherZController(),e=env();run(c,8,{dive:1},e);const a=run(c,12,{},e);check(a.pose.depth>5&&a.pose.depth<7,"dive range");check(a.mode==='hover'&&Math.abs(a.verticalSpeed)<.025,"hover");check(a.foreBallast>0&&a.aftBallast>0,"dual ballast");}],
 ["depth limit and bed clearance",()=>{const c=new SeabreacherZController();const a=run(c,40,{dive:1},env(()=>water({bottomDepth:4})));check(a.pose.depth<=2.500001&&a.pose.depth>2.4,"bed limit");}],
 ["electric horizontal movement",()=>{const c=new SeabreacherZController();const a=run(c,3,{throttle:1},env());check(a.pose.z>5&&a.speed<=CONFIG.maxSpeed,"thrust");}],
 ["unknown bathymetry blocks movement",()=>{const c=new SeabreacherZController();const a=run(c,3,{throttle:1,dive:1},env(()=>({wet:true})));check(a.pose.depth===0&&a.pose.z===0&&a.distress,"fail closed");}],
 ["swept hull collision",()=>{const c=new SeabreacherZController();const a=run(c,2,{throttle:1},env(undefined,()=>false));check(a.pose.z===0&&a.collision,"collision");}],
 ["emergency ascends to surface",()=>{const c=new SeabreacherZController(),e=env();run(c,6,{dive:1},e);const a=run(c,15,{emergency:true,throttle:1,dive:1},e);check(a.pose.depth===0&&a.emergency==='manual'&&a.mode==='emergency-surface'&&a.distress,"surfacing");}],
 ["overhead obstruction blocks ascent",()=>{const c=new SeabreacherZController();const before=run(c,6,{dive:1},env()).pose.depth;const a=run(c,3,{deadMan:true},env(()=>water({surfaceClear:false})));check(a.pose.depth===before&&a.mode==='emergency-hold'&&a.distress,"obstructed emergency");}],
 ["pressure and oxygen fault",()=>{for(const fault of ['pressureFault','oxygenFault']){const c=new SeabreacherZController();run(c,4,{dive:1},env());const a=run(c,10,{},env(()=>water({[fault]:true})));check(a.pose.depth===0&&a.emergency===fault.replace('Fault',''),"fault response");}}],
 ["low battery overrides dive",()=>{const c=new SeabreacherZController();run(c,4,{dive:1},env());c.battery=.1;const a=run(c,10,{dive:1},env());check(a.pose.depth===0&&a.emergency==='battery',"battery");}],
 ["dock requires clearance, matching heading and range",()=>{const c=new SeabreacherZController();const d=()=>({id:'review-habitat',x:0,z:0,depth:0,heading:0});let a=run(c,1,{dock:true},env(undefined,()=>false,d));check(a.docked===null,"blocked dock");a=run(c,1,{dock:true},env(undefined,()=>true,d));check(a.docked==='review-habitat',"dock");a=run(c,1,{releaseDock:true},env(undefined,()=>true,d));check(a.docked===null,"release");}],
 ["passive wildlife observation",()=>{const c=new SeabreacherZController();let a=run(c,1,{observe:true},env(()=>water({fishNear:true})));check(a.light==='dim'&&a.fishDetected,"dim near fish");a=run(c,1,{},env());check(a.light==='off'&&!a.fishDetected,"off");}],
 ["invalid commands and time",()=>{const c=new SeabreacherZController();let a=c.advance(NaN,{throttle:1},env());check(a.pose.z===0,"invalid dt");a=run(c,1,{throttle:NaN,dive:Infinity,steer:NaN},env());check(a.pose.depth===0&&a.pose.z===0&&Number.isFinite(a.pose.heading),"finite pose");}],
 ["independent ballast trim",()=>{const c=new SeabreacherZController();const a=run(c,2,{trim:1},env());check(a.foreBallast>a.aftBallast&&a.pitch<0,"independent fore/aft trim");}],
 ["snapshots do not mutate controller",()=>{const c=new SeabreacherZController();const a=c.snapshot();a.pose.depth=99;check(c.snapshot().pose.depth===0,"snapshot isolation");}]
 ];
 return cases;
}
for(const [name,fn] of testCases())test(name,fn);
