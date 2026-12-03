/** Reviewed camera preferences, not visibility or collision verdicts.
 * The existing legal candidate pool, native walking and all acceptance checks
 * remain authoritative. No point is inserted and no endpoint is forced. */
import assert from 'node:assert/strict';

const target=Object.freeze({min:Object.freeze([1309.7413963424447,2,1134.1169007121584]),max:Object.freeze([1355.2156806327953,27.875,1215.9966598702301]),center:Object.freeze([1332.47853848762,14.9375,1175.0567802911942])});
// The restored curved Conservatory has different full-model bounds. Keep its
// framing and route checks on the observed geometry used by the actual camera.
const restoredTarget=Object.freeze({
 min:Object.freeze([1309.7413963424447,2,1133.611130351419]),
 max:Object.freeze([1356.4806396512674,27.899999618530273,1215.1227850131181]),
 center:Object.freeze([1333.111017996856,14.949999809265137,1174.3669576822685]),
});
const preferences=Object.freeze({
 phone:Object.freeze({front:Object.freeze({x:1254.5335473956352,z:1397.1117891992094}),rear:Object.freeze({x:1364.5335473956352,z:917.1117891992094})}),
 desktop:Object.freeze({front:Object.freeze({x:1311.9329451076728,z:1338.511186911247}),rear:Object.freeze({x:1349.9329451076728,z:1038.511186911247})}),
});
const angle=x=>Math.atan2(Math.sin(x),Math.cos(x));
const frontBearing=Math.atan2(-Math.cos(.313),Math.sin(.313))+Math.PI/4;

export function matchesConservatoryViewBounds(bounds){
 return [target,restoredTarget].some(candidate=>['min','max','center'].every(key=>{
  const coordinates=bounds?.[key];
  return Array.isArray(coordinates)&&coordinates.length===3&&[0,1,2].every(i=>Object.hasOwn(coordinates,i)&&Object.is(coordinates[i],candidate[key][i]));
 }));
}

export function conservatoryViewPreference(observation,layout,bearing){
 if(observation?.id!=='107310050'||!matchesConservatoryViewBounds(observation.target)||!preferences[layout]||!Number.isFinite(bearing))return null;
 const side=Math.abs(angle(bearing-frontBearing))<1e-12?'front':Math.abs(angle(bearing-frontBearing-Math.PI))<1e-12?'rear':null;
 if(!side)return null;
 return {version:1,id:observation.id,layout,side,point:{...preferences[layout][side]},rankingOnly:true,visualAcceptance:null,
  source:'Finite source-geometry study of retained bb3ba89f02b553d9d1065eed2fc087f0e22e013f observations; future scenery/LOD, alpha coverage and actual native PNG remain unverified.',
  scope:'Prefer proximity within the unchanged legal camera pool. Retain every candidate, its original bound score and every ground/body/stopping/search/native-input gate.'};
}

/** Reorder only. Stable ties retain the complete prior obstruction/distance
 * ordering; unknown site bounds or bearings leave that order untouched. */
export function preferConservatoryViewCandidates(candidates,points,observation,layout,bearing){
 const preference=conservatoryViewPreference(observation,layout,bearing);if(!preference)return null;
 assert(Array.isArray(candidates)&&candidates.length<=200000&&Array.isArray(points),'Invalid bounded camera candidate pool');
 const seen=new Set(),ranked=candidates.map((candidate,order)=>{
  assert(Number.isSafeInteger(candidate.i)&&candidate.i>=0&&candidate.i<points.length&&!seen.has(candidate.i),'Invalid or duplicate camera candidate');seen.add(candidate.i);
  const point=points[candidate.i];assert(Number.isFinite(point?.x)&&Number.isFinite(point?.z),'Invalid camera candidate point');
  const distance=Math.hypot(point.x-preference.point.x,point.z-preference.point.z);assert(Number.isFinite(distance),'Invalid camera preference distance');
  return {candidate,order,distance};
 });
 ranked.sort((a,b)=>a.distance-b.distance||a.order-b.order);
 for(let i=0;i<ranked.length;i++)candidates[i]=ranked[i].candidate;
 return {...preference,candidateCount:candidates.length,nearestLegalCandidate:ranked.length?{index:ranked[0].candidate.i,point:{...points[ranked[0].candidate.i]},distance:ranked[0].distance}:null};
}
