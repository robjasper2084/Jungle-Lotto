/** Exact contact identities are checked in the runtime that produced them.
 * The original app observer, collider queries and visible triangle sweeps are
 * unchanged. This module only reads their returned evidence. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';

const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const gamePath='lottominded-ultra.io/games/gothtechnology2/belle-isle-source/game/';
const proofBlob='4b6f69605447f032c6c27c2481018d6a6eb197ae';
const triangleBlob='565a7f689c4bdd4da9b335076f940d6f0e5c6b2d';
const bindingPaths=['src/belle/stagedLandmarkProof.ts','src/belle/visibleTriangleSweep.ts','scripts/staged-landmark-walk-proof.mjs','scripts/staged-landmark-walk-contact-identity.mjs'];
const poseKeys=['x','y','z','headingY'];
const pose=actor=>Object.fromEntries(poseKeys.map(key=>[key,actor?.[key]]));
const vector=value=>Array.isArray(value)&&value.length===3&&value.every(Number.isFinite);
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const site=(snapshot,id)=>{const value=snapshot.sites.find(item=>item.id===id);assert(value,'Missing observed site '+id);return value;};

/** This self-contained function is transmitted by Playwright as the actual
 * page.evaluate callback. No host Math result, normalization or pass boolean
 * supplies the direction. Both cheap motion reads and the expensive snapshot
 * occur synchronously in one browser turn, without advancing or setting state. */
export function readBrowserContactSnapshot(binding){
 const api=window.__stagedLandmarkProof;
 const before=api.motion(),snapshot=api.snapshot(),after=api.motion(),actor=snapshot.actor;
 const require=(condition,message)=>{if(!condition)throw Error('Browser contact identity: '+message);};
 const keys=['x','y','z','headingY'];
 const copyPose=value=>Object.fromEntries(keys.map(key=>[key,value?.[key]]));
 const exactVector=(value,expected)=>Array.isArray(value)&&value.length===3&&value.every((n,i)=>Number.isFinite(n)&&n===expected[i]);
 require(Number.isSafeInteger(snapshot.frames)&&snapshot.frames>0&&Number.isFinite(snapshot.time),'missing actual frame/time');
 require(actor&&keys.every(key=>Number.isFinite(actor[key])),'missing finite actual actor pose');
 for(const row of[before,after]){
  require(row.frames===snapshot.frames&&row.time===snapshot.time,'motion and snapshot do not share one frame/time');
  require(row.actor&&keys.every(key=>row.actor[key]===actor[key]),'motion and snapshot changed the actual actor pose');
 }
 const direction=[Math.sin(actor.headingY),0,Math.cos(actor.headingY)],probe=actor.forwardProbe;
 require(direction.every(Number.isFinite),'nonfinite browser trigonometry');
 require(probe&&probe.radius===.27&&probe.maxDistance===.7&&Array.isArray(probe.bodyHeights)&&probe.bodyHeights.length===3&&
  probe.bodyHeights.every((height,i)=>height===[.62,1.1,1.58][i])&&Array.isArray(probe.sweptHits)&&probe.sweptHits.length===3,'original collider query dimensions changed');
 require(probe.x===actor.x+direction[0]*probe.maxDistance&&probe.z===actor.z+direction[2]*probe.maxDistance,'collider endpoint changed the actual heading/origin');
 require(JSON.stringify(actor.directionalProbes?.forward)===JSON.stringify(probe),'forward collider receipts disagree');
 const sweeps=actor.visibleForwardSweeps;
 require(Array.isArray(sweeps)&&sweeps.length===3,'missing three original visible sweeps');
 for(let i=0;i<3;i++){
  const sweep=sweeps[i],height=probe.bodyHeights[i];
  require(sweep.height===height&&sweep.radius===probe.radius&&sweep.maxDistance===probe.maxDistance,'visible sweep dimensions changed');
  require(exactVector(sweep.origin,[actor.x,actor.y+height,actor.z]),'visible sweep changed the actual origin');
  require(exactVector(sweep.direction,direction),'visible sweep changed the actual browser heading');
 }
 return{...snapshot,contactIdentity:{version:1,binding:JSON.parse(JSON.stringify(binding)),frames:snapshot.frames,time:snapshot.time,
  pose:copyPose(actor),before:{frames:before.frames,time:before.time,pose:copyPose(before.actor)},after:{frames:after.frames,time:after.time,pose:copyPose(after.actor)},
  direction,probe:JSON.parse(JSON.stringify(probe)),sweeps:sweeps.map(sweep=>({height:sweep.height,radius:sweep.radius,maxDistance:sweep.maxDistance,
   origin:[...sweep.origin],direction:[...sweep.direction]}))}};
}

/** Bind the executed callback and verifier to the selected, committed checkout.
 * The native sparse checkout need not materialize app sources: git show reads
 * their exact selected blobs, which must still be the frozen original producer.
 * The report retains the transmitted callback text as well as its hash. */
export function readContactIdentityBinding(game,source){
 assert.match(source,/^[0-9a-f]{40}$/);
 const git=(...args)=>execFileSync('git',args,{cwd:game});
 assert.equal(git('rev-parse','HEAD').toString().trim(),source,'Contact identity checkout differs from the requested source');
 const files={};
 for(const path of bindingPaths){
  const bytes=git('show',source+':'+gamePath+path),blob=git('rev-parse',source+':'+gamePath+path).toString().trim();
  if(path.startsWith('scripts/'))assert(readFileSync(resolve(game,path)).equals(bytes),'Contact identity script differs from the committed source: '+path);
  files[path]={blob,sha256:hash(bytes)};
 }
 assert.equal(files['src/belle/stagedLandmarkProof.ts'].blob,proofBlob,'The original app contact producer changed');
 assert.equal(files['src/belle/visibleTriangleSweep.ts'].blob,triangleBlob,'The original visible triangle producer changed');
 return{version:1,source,browserCallbackSha256:hash(readBrowserContactSnapshot.toString()),files};
}

/** The host checks exact cross-links, not a browser-reported success boolean.
 * Exact trigonometric identity is established by the source-bound browser
 * callback above. A serialized receipt alone cannot re-establish that identity
 * in a different Math implementation; the native harness must execute it. */
export function assertBrowserContactIdentity(snapshot,binding){
 assert(binding?.version===1&&/^[0-9a-f]{40}$/.test(binding.source),'Missing selected contact identity source');
 assert.equal(binding.browserCallbackSha256,hash(readBrowserContactSnapshot.toString()),'Contact callback source differs from the executed verifier');
 assert.deepEqual(Object.keys(binding.files??{}).sort(),[...bindingPaths].sort(),'Contact identity source membership changed');
 for(const file of Object.values(binding.files))assert(/^[0-9a-f]{40}$/.test(file.blob)&&/^[0-9a-f]{64}$/.test(file.sha256),'Missing exact contact source identities');
 assert.equal(binding.files?.['src/belle/stagedLandmarkProof.ts']?.blob,proofBlob,'Contact observer source changed');
 assert.equal(binding.files?.['src/belle/visibleTriangleSweep.ts']?.blob,triangleBlob,'Visible triangle source changed');
 const receipt=snapshot.contactIdentity,actor=snapshot.actor;
 assert(receipt?.version===1,'Missing same-frame browser contact identity receipt');
 assert.deepEqual(receipt.binding,binding,'Browser contact identity is bound to a different source/callback');
 assert(Number.isSafeInteger(snapshot.frames)&&snapshot.frames>0&&Number.isFinite(snapshot.time),'Missing actual contact frame/time');
 assert.equal(receipt.frames,snapshot.frames,'Contact identity frame changed');assert.equal(receipt.time,snapshot.time,'Contact identity time changed');
 assert(actor&&poseKeys.every(key=>Number.isFinite(actor[key])),'Missing finite contact pose');
 assert.deepEqual(receipt.pose,pose(actor),'Contact identity changed the actual actor pose');
 for(const row of[receipt.before,receipt.after]){
  assert(row&&row.frames===snapshot.frames&&row.time===snapshot.time,'Browser motion identity is from a different frame/time');
  assert.deepEqual(row.pose,receipt.pose,'Browser motion identity changed the actual actor pose');
 }
 const direction=receipt.direction,probe=actor.forwardProbe;
 assert(vector(direction)&&direction[1]===0,'Invalid browser contact direction');
 assert.deepEqual(receipt.probe,probe,'Contact identity changed the observed collider query');
 assert.deepEqual(actor.directionalProbes?.forward,probe,'Forward collider receipts disagree');
 assert.equal(probe.x,actor.x+direction[0]*probe.maxDistance,'Collider endpoint changed the actual x origin/direction');
 assert.equal(probe.z,actor.z+direction[2]*probe.maxDistance,'Collider endpoint changed the actual z origin/direction');
 assert.equal(receipt.sweeps?.length,3,'Missing three browser sweep identities');
 assert.equal(actor.visibleForwardSweeps?.length,3,'Missing three actual visible sweeps');
 for(let i=0;i<3;i++){
  const sweep=actor.visibleForwardSweeps[i],identity=receipt.sweeps[i],height=probe.bodyHeights[i];
  assert.deepEqual(identity,{height:sweep.height,radius:sweep.radius,maxDistance:sweep.maxDistance,origin:sweep.origin,direction:sweep.direction},'Visible sweep differs from its browser identity');
  assert.equal(sweep.height,height);assert.equal(sweep.radius,probe.radius);assert.equal(sweep.maxDistance,probe.maxDistance);
  assert(vector(sweep.origin)&&sweep.origin.every((value,j)=>value===[actor.x,actor.y+height,actor.z][j]),'Visible identity changed the actual actor origin');
  assert(vector(sweep.direction)&&sweep.direction.every((value,j)=>value===direction[j]),'Visible identity changed the actual browser heading');
 }
 return direction;
}

/** Original assertContact body below, conserved by an exact source projection.
 * Only the direction source changes to the exact browser identity above. */
export function assertBrowserContact({before,after,trace,id,axis},binding){
 const browserDirection=assertBrowserContactIdentity(after,binding);
 assert(trace.length>=9,'Insufficient contact trajectory');
 const tail=trace.slice(-8),travel=distance(before.actor,after.actor);
 assert(travel>1.5,'No meaningful approach movement preceded the contact');
 assert(['u','v'].includes(axis),'Missing the authored obstacle normal');
 const tangent=axis==='u'?'v':'u',firstLocal=site(tail[0],id).local;
 const normalTravel=Math.abs(site(after,id).local[axis]-site(before,id).local[axis]);
 assert(normalTravel>1.5,'No meaningful movement toward the obstacle normal');
 assert(tail.at(-1).frames-tail[0].frames>=7,'The actor did not continue receiving real frames at contact');
 const normalMaximum=Math.max(...tail.map(s=>Math.abs(site(s,id).local[axis]-firstLocal[axis])));
 const tangentMaximum=Math.max(...tail.map(s=>Math.abs(site(s,id).local[tangent]-firstLocal[tangent])));
 assert(normalMaximum<.05,'The existing collision did not stop penetration under held movement input');
 assert(tangentMaximum<.8,'Tangential movement exceeded the sampled wall-contact region');
 assert(tail.every(s=>s.actor.onFoot),'Contact was not measured on foot');
 const probe=after.actor.forwardProbe;
 assert.equal(probe.radius,.27,'Collision evidence changed the existing body radius');
 assert.deepEqual(probe.bodyHeights,[.62,1.1,1.58],'Collision evidence changed the standing sweep heights');
 assert.equal(probe.maxDistance,.7,'Collision evidence changed the forward sweep length');
 assert.equal(probe.sweptHits.length,3,'Missing original terrain sweep heights');
 const visualSweeps=after.actor.visibleForwardSweeps;
 assert.equal(visualSweeps?.length,3,'Missing same-radius visible triangle sweeps');
 for(let i=0;i<3;i++){
  const visual=visualSweeps[i],height=probe.bodyHeights[i];
  assert.equal(visual.height,height);assert.equal(visual.radius,probe.radius);assert.equal(visual.maxDistance,probe.maxDistance);
  const origin=[after.actor.x,after.actor.y+height,after.actor.z],direction=browserDirection;
  assert(visual.origin?.length===3&&visual.origin.every((v,j)=>v===origin[j]),'Visible sweep moved the actual actor origin');
  assert(visual.direction?.length===3&&visual.direction.every((v,j)=>v===direction[j]),'Visible sweep changed the actual heading');
  assert.deepEqual(visual.unsupportedMeshes,[],'Visible triangle coverage contains unsupported geometry');
  assert(Number.isSafeInteger(visual.checkedTriangles)&&visual.checkedTriangles>=0);
  if(visual.hit){
   const hit=visual.hit;assert(visual.checkedTriangles>0&&Number.isFinite(hit.distance)&&hit.distance>=0&&hit.distance<=probe.maxDistance,'Invalid forward visible sphere hit');
   assert(['face','edge','vertex','initial-overlap'].includes(hit.feature)&&typeof hit.mesh==='string'&&hit.mesh.length>0);
   assert(Number.isSafeInteger(hit.faceIndex)&&hit.faceIndex>=0&&hit.vertexIndices?.length===3&&hit.vertexIndices.every(v=>Number.isSafeInteger(v)&&v>=0));
   assert(hit.triangle?.length===3&&hit.triangle.every(p=>p.length===3&&p.every(Number.isFinite))&&hit.point?.length===3&&hit.point.every(Number.isFinite));
   const subtract=(a,b)=>a.map((v,j)=>v-b[j]),dot=(a,b)=>a.reduce((sum,v,j)=>sum+v*b[j],0);
   const [a,b,c]=hit.triangle,u=subtract(b,a),v=subtract(c,a),w=subtract(hit.point,a),uu=dot(u,u),uv=dot(u,v),vv=dot(v,v),wu=dot(w,u),wv=dot(w,v),den=uu*vv-uv*uv;
   const beta=(wu*vv-wv*uv)/den,gamma=(wv*uu-wu*uv)/den;
   const reconstructed=a.map((x,j)=>x+beta*u[j]+gamma*v[j]);
   assert(den>0&&beta>=-1e-9&&gamma>=-1e-9&&beta+gamma<=1+1e-9&&Math.hypot(...subtract(hit.point,reconstructed))<1e-7,'Visible contact point is outside its actual finite triangle');
   const separation=Math.hypot(...hit.point.map((v,j)=>v-(origin[j]+direction[j]*hit.distance)));
   assert(hit.feature==='initial-overlap'?hit.distance===0&&separation<=probe.radius+1e-7:Math.abs(separation-probe.radius)<1e-7,'Visible evidence is not a real same-radius swept-sphere contact');
  }
 }
 const pairs=probe.sweptHits.flatMap((hit,i)=>{
  if(hit===null||!Number.isFinite(hit)||hit<0||hit>probe.maxDistance)return[];
  const visual=visualSweeps[i];
  return visual.hit?[{height:probe.bodyHeights[i],sweptHit:hit,visual,
   surfaceDifferenceMetres:Math.abs(visual.hit.distance-hit)}]:[];
 });
 assert(probe.blocked||probe.sweptHits.some(hit=>hit!==null&&Number.isFinite(hit)&&hit<=probe.maxDistance),'No real terrain obstruction ahead at the stop');
 assert(pairs.some(pair=>pair.surfaceDifferenceMetres<=.35),'The visible surface and existing collision contact differ by more than 0.35m, or a visible surface is missing');
 return{id,source:'native held W, advancing actor frames, existing terrain sweep and same-radius visible triangle sweeps',
  movedMetres:travel,obstacleNormalAxis:axis,normalTravelMetres:normalTravel,plateauFrames:tail.at(-1).frames-tail[0].frames,
  normalMaximumMetres:normalMaximum,tangentialMaximumMetres:tangentMaximum,probe,visualPairs:pairs,visibleForwardSurfaces:after.actor.visibleForwardSurfaces,
  surfaceAgreementToleranceMetres:.35,scope:'This sampled contact only; not complete architectural collider parity'};
}
