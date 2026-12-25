import type {DryRiverRows} from './landingWaterMask.ts';
import {Frustum,Matrix4,type Camera,type Mesh,type WebGLRenderer} from 'three';
/** Shared, bounded river patch topology. No per-frame geometry allocation. */
export const RIVER_PATCH_SIZE=400;
export const RIVER_PATCH_SEGMENTS=128;

/** Smooth water is a single flat plane. Keep every perimeter subdivision at
 * the ring seam and refer to the existing centre and boundary vertices. */
export function flatRiverPatchIndex(){
 const segments=RIVER_PATCH_SEGMENTS,stride=segments+1,centre=(segments/2)*(stride+1);
 const perimeter:number[]=[];
 for(let i=0;i<segments;i++)perimeter.push(i);
 for(let i=0;i<segments;i++)perimeter.push(i*stride+segments);
 for(let i=0;i<segments;i++)perimeter.push(segments*stride+segments-i);
 for(let i=0;i<segments;i++)perimeter.push((segments-i)*stride);
 const indices=new Uint16Array(perimeter.length*3);
 for(let i=0;i<perimeter.length;i++)indices.set([centre,perimeter[(i+1)%perimeter.length],perimeter[i]],i*3);
 return indices;
}

export function riverFarRing(size=RIVER_PATCH_SIZE,segments=RIVER_PATCH_SEGMENTS,outerHalf=9000){
 if(!Number.isFinite(size)||size<1||size>2000||!Number.isSafeInteger(segments)||segments<1||segments>256||!Number.isFinite(outerHalf)||outerHalf<=size/2||outerHalf>50000)throw Error('Invalid river ring dimensions');
 const positions:number[]=[],uv:number[]=[],indices:number[]=[],count=segments*4;
 // Every inner edge vertex is identical to the existing near PlaneGeometry grid.
 // Matching subdivisions avoid T-junction cracks without overlapping water sheets.
 for(const half of [size/2,outerHalf])for(let i=0;i<count;i++){
  const side=Math.floor(i/segments),t=i%segments/segments;
  const x=side===0?-half+2*half*t:side===1?half:side===2?half-2*half*t:-half;
  const z=side===0?-half:side===1?-half+2*half*t:side===2?half:half-2*half*t;
  positions.push(x,0,z);uv.push(x/8,z/8);
 }
 for(let i=0;i<count;i++){const next=(i+1)%count;indices.push(i,next,count+next,i,count+next,count+i);}
 return {positions,uv,indices};
}

/** Keep the original row-major indices. Cull only outside the full wave
 * envelope or where the entire visible row is already masked as dry. */
export function trimRiverWaveRows(mesh:Mesh,dry?:DryRiverRows){
 const geometry=mesh.geometry,grid=geometry.index;
 const clip=new Matrix4(),frustum=new Frustum();
 const half=RIVER_PATCH_SIZE/2,step=RIVER_PATCH_SIZE/RIVER_PATCH_SEGMENTS;
 const rowIndices=RIVER_PATCH_SEGMENTS*6;
 const before=mesh.onBeforeRender,after=mesh.onAfterRender;
 function dryRow(row:number,mask:DryRiverRows){
  const e=mesh.matrixWorld.elements,z0=row*step-half,z1=z0+step;
  const top=Math.floor((e[14]+z0*e[10]-mask.firstZ-.05)/mask.dz);
  const bottom=Math.ceil((e[14]+z1*e[10]-mask.firstZ+.05)/mask.dz);
  if(top<0||bottom>=mask.lo.length||mask.lo[top]>mask.hi[top])return false;
  let x0=-half,x1=half;
  // Project a conservative bound for this row. Each plane's best possible
  // Y and Z can be chosen independently, never shrinking the visible span.
  for(const plane of frustum.planes){
   const {x,y,z}=plane.normal;
   const support=plane.constant+Math.abs(y)*.21+Math.max(z*z0,z*z1)+.05;
   if(x>1e-8)x0=Math.max(x0,-support/x);
   else if(x< -1e-8)x1=Math.min(x1,-support/x);
  }
  const left=e[12]+x0*e[0]-.05,right=e[12]+x1*e[0]+.05;
  for(let i=top;i<=bottom;i++)if(!(left>=mask.lo[i]&&right<=mask.hi[i]))return false;
  return true;
 }
 function select(renderer:WebGLRenderer,camera:Camera){
  if(geometry.index!==grid||renderer.xr.isPresenting||renderer.getRenderTarget())return;
  clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(mesh.matrixWorld);
  frustum.setFromProjectionMatrix(clip,camera.coordinateSystem,camera.reversedDepth);
  let minZ=-half,maxZ=half;
  for(const plane of frustum.planes){
   const {x,y,z}=plane.normal;
   // Maximum modeled wave height is .092 + .052 + .056 metres. Pad it
   // and every plane test for differences between CPU and GPU precision.
   const support=plane.constant+Math.abs(x)*half+Math.abs(y)*.21+.05;
   if(!Number.isFinite(support)||!Number.isFinite(z))return;
   if(z>1e-8)minZ=Math.max(minZ,-support/z);
   else if(z < -1e-8)maxZ=Math.min(maxZ,-support/z);
  }
  let first=Math.max(0,Math.min(RIVER_PATCH_SEGMENTS,Math.floor((minZ+half)/step)-1));
  let end=Math.max(0,Math.min(RIVER_PATCH_SEGMENTS,Math.ceil((maxZ+half)/step)+1));
  const e=mesh.matrixWorld.elements;
  // Only axis-aligned, positively scaled patches have world-X/Z grid rows.
  if(dry&&e[0]>0&&e[10]>0&&e[2]===0&&e[4]===0&&e[6]===0&&e[8]===0){
   while(first<end&&dryRow(first,dry))first++;
   while(first<end&&dryRow(end-1,dry))end--;
  }
  geometry.setDrawRange(first*rowIndices,Math.max(0,end-first)*rowIndices);
 }
 mesh.onBeforeRender=function(...args){before.apply(this,args);select(args[0],args[2]);};
 mesh.onAfterRender=function(...args){geometry.setDrawRange(0,Infinity);after.apply(this,args);};
}
