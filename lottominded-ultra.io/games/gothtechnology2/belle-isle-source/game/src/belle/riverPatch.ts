import {inside,type Point} from './terrain.ts';
import {floralClock} from './activitiesPlan.ts';
import type {DryRiverRows,LandingWaterMap} from './landingWaterMask.ts';
import {BufferAttribute,BufferGeometry,DynamicDrawUsage,Frustum,Matrix4,type Camera,Mesh,type WebGLRenderer} from 'three';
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
  const start=Math.max(savedStart,first*rowIndices);
  geometry.setDrawRange(start,Math.max(0,Math.min(end*rowIndices,savedStart+savedCount)-start));
 }
 let savedStart=0,savedCount=Infinity;
 mesh.onBeforeRender=function(...args){
  before.apply(this,args);
  savedStart=geometry.drawRange.start;savedCount=geometry.drawRange.count;
  select(args[0],args[2]);
 };
 mesh.onAfterRender=function(...args){geometry.setDrawRange(savedStart,savedCount);after.apply(this,args);};
}

/** Camera-centred grid, world-fixed dry clock. The cut is rounded OUT to a
 * grid column and a group of four rows, so its half extent never exceeds
 * 50.1 + 4 * 3.125 m. Check the whole larger box, including all inland
 * water boundaries, once before enabling it on a particular map. */
export function cutClockRiver(near:Mesh,far:Mesh,map:LandingWaterMap,dry?:DryRiverRows){
 const [cx,cz]=floralClock.center;
 function clear(ring:Point[]){
  for(let i=0,j=ring.length-1;i<ring.length;j=i++){
   const a=ring[i],b=ring[j];
   if(Math.max(a[0],b[0])>=cx-63&&Math.min(a[0],b[0])<=cx+63&&
      Math.max(a[1],b[1])>=cz-63&&Math.min(a[1],b[1])<=cz+63)return false;
  }
  return true;
 }
 if(!inside(cx,cz,map.island)||!clear(map.island)||map.water.some(w=>inside(cx,cz,w.points)||!clear(w.points)))return;
 const n=RIVER_PATCH_SEGMENTS,step=RIVER_PATCH_SIZE/n,half=RIVER_PATCH_SIZE/2,outer=9000;
 const grid=near.geometry,original=grid.index!;
 function part(index:BufferAttribute){
  const g=new BufferGeometry();
  for(const name in grid.attributes)g.setAttribute(name,grid.attributes[name]);
  g.setIndex(index);
  const m=new Mesh(g,near.material);
  m.renderOrder=near.renderOrder;m.frustumCulled=false;m.name='Detroit River wave strip';near.add(m);
  return m;
 }
 // Full rows above and below, two column-major strips in between.
 // The side strips share the same immutable index and vertex buffers.
 // Four-row rounding limits the largest band to 56 rows at 2 m spacing.
 const offsets:number[]=[];
 let count=0;
 for(let h=4;h<=56;h+=4){offsets[h]=count;count+=h*n*6;}
 const indices=new Uint16Array(count);
 let at=0;
 for(let h=4;h<=56;h+=4)for(let col=0;col<n;col++)for(let row=0;row<h;row++){
  const a=row*(n+1)+col,b=a+n+1;
  indices[at++]=a;indices[at++]=b;indices[at++]=a+1;
  indices[at++]=b;indices[at++]=b+1;indices[at++]=a+1;
 }
 const sides=new BufferAttribute(indices,1),left=part(sides),right=part(sides),bottom=part(original);
 trimRiverWaveRows(bottom,dry);
 // The flat outer sheet has up to five intervals per axis, split at the
 // near patch edges and the dry box. Keep all 512 seam subdivisions. In
 // calm mode the same sheet can also fill the flat interior around the cut.
 const g=far.geometry;
 const capacity=(4*5*5+4*n)*3;
 const pos=new BufferAttribute(new Float32Array(capacity*3),3).setUsage(DynamicDrawUsage);
 const normal=new BufferAttribute(new Float32Array(capacity*3),3);
 for(let i=0;i<capacity;i++)normal.setY(i,1);
 g.setIndex(null);g.setAttribute('position',pos);g.setAttribute('normal',normal);
 g.setAttribute('uv',new BufferAttribute(new Float32Array(capacity*2),2));
 far.frustumCulled=false;
 const xs=new Float64Array(6),zs=new Float64Array(6);
 function axis(a:Float64Array,h:number,low:number,high:number){
  a[0]=-outer;a[1]=-h;a[2]=h;a[3]=outer;
  a[4]=Math.max(-outer,Math.min(outer,low));a[5]=Math.max(-outer,Math.min(outer,high));a.sort();
 }
 let length=0,mx=0,mz=0;
 function edge(x:number,z:number,u:number,v:number,split:boolean,spacing:number){
  const pieces=split?Math.round((Math.abs(x-u)+Math.abs(z-v))/spacing):1;
  for(let i=0;i<pieces;i++){
   pos.setXYZ(length++,mx,0,mz);
   pos.setXYZ(length++,x+(u-x)*i/pieces,0,z+(v-z)*i/pieces);
   pos.setXYZ(length++,x+(u-x)*(i+1)/pieces,0,z+(v-z)*(i+1)/pieces);
  }
 }
 let lastInteriorScale=NaN;
 let prevX0=NaN,prevX1=NaN,prevZ0=NaN,prevZ1=NaN,oldScale=NaN,oldFlat=false;
 function update(){
  const x=near.position.x,z=near.position.z,s=near.scale.x,flat=grid.index!==original;
  const h=half*s,d=step*s;
  const x0=Math.floor((cx-x-50.1+h)/d),x1=Math.ceil((cx-x+50.1+h)/d);
  const z0=4*Math.floor((cz-z-50.1+h)/(4*d)),z1=4*Math.ceil((cz-z+50.1+h)/(4*d));
  if(prevX0===x0&&prevX1===x1&&prevZ0===z0&&prevZ1===z1&&s===oldScale&&flat===oldFlat)return;
  prevX0=x0;prevX1=x1;prevZ0=z0;prevZ1=z1;oldScale=s;oldFlat=flat;
  const cut=x0<n&&x1>0&&z0<n&&z1>0;
  bottom.visible=left.visible=right.visible=false;
  if(cut&&!flat){
   const top=Math.max(0,z0),end=Math.min(n,z1),rows=end-top;
   grid.setDrawRange(0,top*n*6);
   bottom.geometry.setDrawRange(end*n*6,(n-end)*n*6);
   bottom.visible=end<n;left.visible=x0>0;right.visible=x1<n;
   left.position.z=right.position.z=top*step;
   left.geometry.setDrawRange(offsets[rows],Math.max(0,x0)*rows*6);
   right.geometry.setDrawRange(offsets[rows]+Math.max(0,x1)*rows*6,Math.max(0,n-x1)*rows*6);
  }else grid.setDrawRange(0,cut?0:Infinity);
  // A cut wholly inside the moving wave grid cannot change the flat
  // ring, so walking across the hill never uploads the same ring again.
  const insideGrid=cut&&!flat&&x0>=0&&z0>=0&&x1<=n&&z1<=n;
  if(insideGrid&&lastInteriorScale===s)return;
  lastInteriorScale=insideGrid?s:NaN;
  const a=insideGrid?0:x0*d-h,b=insideGrid?0:x1*d-h,c=insideGrid?0:z0*d-h,e=insideGrid?0:z1*d-h;
  axis(xs,h,a,b);axis(zs,h,c,e);length=0;
  const fill=flat&&cut;
  for(let i=0;i<5;i++)for(let j=0;j<5;j++){
   const l=xs[i],r=xs[i+1],t=zs[j],u=zs[j+1];
   if(l===r||t===u||(l>=a&&r<=b&&t>=c&&u<=e))continue;
   const innerX=l>=-h&&r<=h,innerZ=t>=-h&&u<=h;
   if(!fill&&innerX&&innerZ)continue;
   mx=(l+r)/2;mz=(t+u)/2;
   edge(l,t,l,u,!fill&&innerZ&&Math.abs(l)===h,d);
   edge(l,u,r,u,!fill&&innerX&&Math.abs(u)===h,d);
   edge(r,u,r,t,!fill&&innerZ&&Math.abs(r)===h,d);
   edge(r,t,l,t,!fill&&innerX&&Math.abs(t)===h,d);
  }
  pos.needsUpdate=true;g.setDrawRange(0,length);
 }
 update();
 return update;
}
