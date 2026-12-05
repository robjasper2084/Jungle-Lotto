// Controller adapter for a separately approved game-only geographic review.
// Approval must be supplied by the trusted game host, never by user-uploaded survey files.
import {createShorelineMask,createGeographicClearance} from './seabreacherZGeography.mjs';
import {createSurveyDepthAdapter} from './seabreacherZSurveyDepth.mjs';
import {SeabreacherZController} from './seabreacherZController.mjs';
const digest=s=>typeof s==='string'&&/^[0-9a-f]{64}$/.test(s);
export function prepareGeographicPilot({pack,map,identity,approval,obstacleClear}){
 if(!approval||!identity||!digest(identity.packSha256)||!digest(identity.mapSha256)||approval.packSha256!==identity.packSha256||approval.mapSha256!==identity.mapSha256||approval.scope!=='game-geographic-review'||!Array.isArray(approval.cells)||!approval.cells.length||!Array.isArray(approval.exclusions)||typeof obstacleClear!=='function')return null;
 const mask=createShorelineMask(pack,map,approval.exclusions);
 const clearance=createGeographicClearance(mask,approval.cells,obstacleClear);
 const env=createSurveyDepthAdapter(pack,{mapOrigin:map.origin,wetArea:mask.wetArea,clearVolume:clearance});
 const p=approval.spawn;
 if(!p||![p.x,p.z,p.heading].every(Number.isFinite))return null;
 const start={x:p.x,z:p.z,depth:0,heading:p.heading},water=env.sample(p.x,p.z);
 if(!water?.surfaceClear||!env.sweep(start,start)||water.bottomDepth<3)return null;
 const controller=new SeabreacherZController(p.x,p.z,p.heading);
 return {controller,env,mask,spawn:{...start}};
}
