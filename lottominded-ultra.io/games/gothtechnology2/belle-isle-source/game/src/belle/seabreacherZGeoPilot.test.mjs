import {test} from 'node:test';
import {prepareGeographicPilot} from './seabreacherZGeoPilot.mjs';
function cases(){
 const origin=[-83.00175,42.3468],ring=(x,z,w,h)=>[[x,z],[x+w,z],[x+w,z+h],[x,z+h]],identity={packSha256:'a'.repeat(64),mapSha256:'b'.repeat(64)};
 const fixture=()=>({identity:{...identity},pack:{schema:1,coordinateFrame:'belle-map-xz-metres',verticalFrame:'depth-below-local-game-water',mapOrigin:[...origin],originX:0,originZ:0,cols:16,rows:16,cellSize:5,sources:[{id:'synthetic-fixture',url:'https://example.invalid/fixture',sha256:'c'.repeat(64),horizontalDatum:'fixture',verticalDatum:'fixture',transform:'fixture'}],cells:Array.from({length:256},()=>({minDepth:10,uncertainty:.25,source:0}))},map:{origin:[...origin],island:ring(100,100,10,10),mainland:ring(-40,-40,10,10),outerIslets:[],landPolygons:[],buildings:[],water:[],bridge:{a:[120,120],b:[140,120],width:2}},approval:{...identity,scope:'game-geographic-review',cells:Array.from({length:256},(_,i)=>i),exclusions:[],spawn:{x:30,z:30,heading:0}},obstacleClear:()=>true});
 const a=(v,m)=>{if(!v)throw Error(m);};
 const run=(p,s,input)=>{for(let i=0;i<Math.round(s*60);i++)p.controller.advance(1/60,input,p.env);return p.controller.snapshot();};
 return [
 ['unapproved data cannot instantiate geographic pilot',()=>{const f=fixture();delete f.approval;a(prepareGeographicPilot(f)===null,'no approval');}],
 ['identity mismatch rejects stale approval',()=>{const f=fixture();f.approval.mapSha256='d'.repeat(64);a(!prepareGeographicPilot(f),'stale identity');}],
 ['approved fixture drives controller at geographic coordinates',()=>{const p=prepareGeographicPilot(fixture());a(!!p,'spawn');run(p,8,{dive:1});const s=run(p,5,{throttle:1});a(s.pose.depth>5&&s.pose.depth<7&&s.pose.z>40&&s.pose.x===30&&!s.emergency,'actual controller navigation');}],
 ['dynamic obstacle blocks swept movement and ascent',()=>{const f=fixture();let blocked=false;f.obstacleClear=()=>!blocked;const p=prepareGeographicPilot(f);run(p,5,{dive:1});blocked=true;const before=p.controller.snapshot();const after=run(p,2,{emergency:true,throttle:1});a(after.pose.depth===before.pose.depth&&after.mode==='emergency-hold','live clearance');}],
 ['mapped exclusion invalidates approved cell set',()=>{const f=fixture();f.approval.exclusions=[ring(29,29,2,2)];let rejected=false;try{prepareGeographicPilot(f)}catch{rejected=true}a(rejected,'reef exclusion');}],
 ['no-data hole in approved cell set cannot be used',()=>{const f=fixture();f.pack.cells[6*16+6]=null;let rejected=false;try{prepareGeographicPilot(f)}catch{rejected=true}a(rejected,'unknown cell');}]
 ];
}
for(const [name,fn] of cases())test(name,fn);
