// Georeferenced game course candidate, NOT a certified Detroit Gold Cup chart.
import {HYDROFEST_2018_REFERENCE} from './hydrofestCourse.mjs';
import {HYDROPLANE_SPEC} from './hydroplaneDynamics.mjs';
const COURSE_LENGTH=2.72*1609.344,COURSE_TAU=2*Math.PI,COURSE_HULL=Math.hypot(HYDROPLANE_SPEC.lengthM,HYDROPLANE_SPEC.beamM)/2;
const COURSE_ORIGIN=Object.freeze([-83.00175,42.3468]),COURSE_AXES='x east, y up, z south; metres; river 0 m, island 2 m';
const courseClamp=(x,a,b)=>Math.min(b,Math.max(a,x));
const courseMod=(x,n)=>(x%n+n)%n;
const courseWrap=x=>Math.atan2(Math.sin(x),Math.cos(x));
const projectAnchor=(lat,lon)=>({x:111320*Math.cos(COURSE_ORIGIN[1]*Math.PI/180)*(lon-COURSE_ORIGIN[0]),z:-111320*(lat-COURSE_ORIGIN[1])});
const anchorA=projectAnchor(HYDROFEST_2018_REFERENCE.anchors[0].latitude,HYDROFEST_2018_REFERENCE.anchors[0].longitude),anchorB=projectAnchor(HYDROFEST_2018_REFERENCE.anchors[1].latitude,HYDROFEST_2018_REFERENCE.anchors[1].longitude);
const fitHeading=Math.atan2(anchorB.x-anchorA.x,anchorB.z-anchorA.z),fitDX=Math.sin(fitHeading),fitDZ=Math.cos(fitHeading);
// Fit axis follows event-boundary bearing; center is 1480 m along it and 140 m toward mainland.
export const DETROIT_FIT=Object.freeze({id:'detroit-map-candidate',name:'Detroit River — map-fitted candidate',radiusM:210,widthM:140,centerX:anchorA.x+1480*fitDX+140*fitDZ,centerZ:anchorA.z+1480*fitDZ-140*fitDX,heading:fitHeading,lengthM:COURSE_LENGTH,synthetic:false,surveyedBuoys:false,bathymetryVerified:false,sourceMapBlob:'e5c741279fe981b928c9fd4d58a72d72ae7cb017',minRequiredMarginM:25});
export function createCourse({id='training',name='Synthetic training oval',radiusM=440,widthM=140,centerX=0,centerZ=0,heading=0,synthetic=true,surveyedBuoys=false,bathymetryVerified=false,lengthM=COURSE_LENGTH}={}){
 if(![radiusM,widthM,centerX,centerZ,heading,lengthM].every(Number.isFinite)||radiusM<=widthM/2+COURSE_HULL||widthM<=2*COURSE_HULL||lengthM<=COURSE_TAU*radiusM)throw new RangeError('Invalid stadium course dimensions');
 const R=radiusM,S=(lengthM-COURSE_TAU*R)/2,H=S/2,ARC=Math.PI*R,cos=Math.cos(heading),sin=Math.sin(heading);
 const world=(x,z)=>({x:centerX+cos*x+sin*z,z:centerZ-sin*x+cos*z});
 const local=p=>({x:cos*(p.x-centerX)-sin*(p.z-centerZ),z:sin*(p.x-centerX)+cos*(p.z-centerZ)});
 function coursePoint(distance,lane=0){
  const s=courseMod(distance,lengthM),r=R+lane;let x,z,h,c=0;
  if(s<S){x=r;z=-H+s;h=0;}
  else if(s<S+ARC){const a=(s-S)/R;x=r*Math.cos(a);z=H+r*Math.sin(a);h=-a;c=-1/r;}
  else if(s<2*S+ARC){x=-r;z=H-(s-S-ARC);h=Math.PI;}
  else{const a=Math.PI+(s-2*S-ARC)/R;x=r*Math.cos(a);z=-H+r*Math.sin(a);h=-a;c=-1/r;}
  return {...world(x,z),heading:courseWrap(h+heading),curvature:c};
 }
 function courseDistance(p){
  const q=local(p);
  if(q.z>=-H&&q.z<=H)return q.x>=0?q.z+H:S+ARC+H-q.z;
  if(q.z>H)return S+R*Math.atan2(q.z-H,q.x);
  return 2*S+ARC+R*(courseMod(Math.atan2(q.z+H,q.x),COURSE_TAU)-Math.PI);
 }
 function sweepAllowed(a,b){
  if(![a.x,a.z,b.x,b.z].every(Number.isFinite))return false;
  const p=local({x:(a.x+b.x)/2,z:(a.z+b.z)/2}),dist=Math.hypot(p.x,p.z-courseClamp(p.z,-H,H));
  return Math.abs(dist-R)+Math.hypot(b.x-a.x,b.z-a.z)/2+COURSE_HULL<=widthM/2;
 }
 const gates=Object.freeze(Array.from({length:8},(_,i)=>{const p=coursePoint(i*lengthM/8),rx=Math.cos(p.heading),rz=-Math.sin(p.heading);return Object.freeze({a:Object.freeze({x:p.x-rx*widthM/2,z:p.z-rz*widthM/2}),b:Object.freeze({x:p.x+rx*widthM/2,z:p.z+rz*widthM/2}),forward:Object.freeze({x:Math.sin(p.heading),z:Math.cos(p.heading)})});}));
 return Object.freeze({id,name,lengthM,radiusM:R,straightM:S,widthM,hullRadiusM:COURSE_HULL,centerX,centerZ,heading,synthetic,surveyedBuoys,bathymetryVerified,coursePoint,courseDistance,sweepAllowed,gates,toLocal:local,toWorld:world});
}
export const TRAINING_COURSE=createCourse();
export const DETROIT_CANDIDATE=createCourse(DETROIT_FIT);
function shoreDistance(p,a,b){
 const x=b[0]-a[0],z=b[1]-a[1],l=x*x+z*z,t=l?courseClamp(((p.x-a[0])*x+(p.z-a[1])*z)/l,0,1):0;
 return Math.hypot(p.x-a[0]-t*x,p.z-a[1]-t*z);
}
function insideShore(p,r){
 let c=false;for(let i=0,j=r.length-1;i<r.length;j=i++){const a=r[i],b=r[j];if((a[1]>p.z)!==(b[1]>p.z)&&p.x<(b[0]-a[0])*(p.z-a[1])/(b[1]-a[1])+a[0])c=!c;}return c;
}
function validRing(r){return Array.isArray(r)&&r.length>=3&&r.every(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite));}
export function auditDetroitCourse(map){
 if(!map||map.axes!==COURSE_AXES||JSON.stringify(map.origin)!==JSON.stringify(COURSE_ORIGIN)||!validRing(map.mainland)||!validRing(map.island)||!Array.isArray(map.outerIslets)||!Array.isArray(map.landPolygons)||map.landPolygons.length===0||!map.bridge||!Number.isFinite(map.bridge.width)||map.bridge.width<=0)throw new Error('Incompatible Detroit source map');
 const bridge=[map.bridge.a,map.bridge.b];if(!bridge.every(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)))throw new Error('Invalid bridge geometry');
 // Treat outer land boundaries as solid even when they include inland lakes.
 const rings=[map.mainland,map.island,...map.outerIslets.map(i=>i.points),...map.landPolygons.map(p=>p[0])];
 if(!rings.every(validRing))throw new Error('Invalid land ring');
 const edges=rings.flatMap(r=>r.map((a,i)=>[a,r[(i+1)%r.length]]));
 const course=DETROIT_CANDIDATE,N=Math.ceil(course.lengthM/5),step=course.lengthM/N;
 let land=Infinity,bridgeClear=Infinity,allWater=true;
 for(let i=0;i<N;i++){
  const p=course.coursePoint(course.lengthM*i/N);
  if(rings.some(r=>insideShore(p,r)))allWater=false;
  for(const [a,b] of edges)land=Math.min(land,shoreDistance(p,a,b));
  bridgeClear=Math.min(bridgeClear,shoreDistance(p,...bridge)-map.bridge.width/2);
 }
 // Distance-to-obstacle is 1-Lipschitz: subtract half the sampled arc-length
 // interval and the entire corridor half width for a continuous lower bound.
 const landMargin=land-step/2-course.widthM/2,bridgeMargin=bridgeClear-step/2-course.widthM/2;
 return Object.freeze({passed:allWater&&landMargin>=DETROIT_FIT.minRequiredMarginM&&bridgeMargin>=DETROIT_FIT.minRequiredMarginM,allWater,samples:N,spacingM:step,landCenterlineMinM:land,bridgeCenterlineMinM:bridgeClear,landCorridorLowerBoundM:landMargin,bridgeCorridorLowerBoundM:bridgeMargin,minimumRequiredMarginM:DETROIT_FIT.minRequiredMarginM,surveyedBuoys:false,bathymetryVerified:false});
}
