import {JEFFERSON_DRY,JEFFERSON_END} from './jeffersonDryLand.ts';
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
export function trimRiverWaveRows(mesh:Mesh,dry?:DryRiverRows,rowOffsets?:Uint32Array){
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
  const start=Math.max(savedStart,rowOffsets?rowOffsets[first]:first*rowIndices);
  const finish=rowOffsets?rowOffsets[end]:end*rowIndices;
  geometry.setDrawRange(start,Math.max(0,Math.min(finish,savedStart+savedCount)-start));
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
 const n=RIVER_PATCH_SEGMENTS,step=RIVER_PATCH_SIZE/n,outer=9000;
 const grid=near.geometry,original=grid.index!;
 function part(name:string,index?:BufferAttribute){
  const g=new BufferGeometry();
  if(index){
   for(const name in grid.attributes)g.setAttribute(name,grid.attributes[name]);
   g.setIndex(index);
  }
  const m=new Mesh(g,near.material);
  m.renderOrder=near.renderOrder;m.frustumCulled=false;m.name='Detroit River · '+name;near.add(m);
  return m;
 }
 // Locate the actual coast, including bends within a single wave cell.
 // The fixed inland limits are on uninterrupted dry land on this map.
 const detroit=landingCoast(map.mainland,48,155,117,1);
 const island=landingCoast(map.island,360,538,815,-1);
 if(island)island.inland=914;
 const aligned=detroit&&island&&map.bridge.a[0]===94.62&&map.bridge.a[1]===161.41&&
  map.bridge.b[0]===433.59&&map.bridge.b[1]===773.67;
 const streets=aligned?JEFFERSON_DRY:[];
 const streetEdges=new Float64Array(streets.length+1);
 // Wet gaps between two distinct dry intervals in the same wave row.
 const gaps=new Map<number,number[]>();
 const banks=[detroit,island].filter(b=>b!==undefined);
 const bottom=part('southern wave rows',original);
 trimRiverWaveRows(bottom,dry);
 // Keep the original, immutable wave grid for the full rows above and
 // below a landing. Only repack indices in rows that straddle a dry area.
 const packed=new Uint16Array(n*n*6);
 const band=part('split wave rows',new BufferAttribute(packed,1).setUsage(DynamicDrawUsage));
 const first=new Int16Array(n),end=new Int16Array(n);
 const source=original.array;
 const rowOffsets=new Uint32Array(n+1);
 trimRiverWaveRows(band,dry,rowOffsets);
 // A small extra strip carries only the wet portion of shoreline cells.
 // It uses the same moving wave shader as the patch, even under the span.
 const lip=part('shoreline cells');
 const surface=(g:BufferGeometry,capacity:number)=>{
  const p=new BufferAttribute(new Float32Array(capacity*3),3).setUsage(DynamicDrawUsage);
  const norm=new BufferAttribute(new Float32Array(capacity*3),3);
  for(let i=0;i<capacity;i++)norm.setY(i,1);
  g.setIndex(null);g.setAttribute('position',p);g.setAttribute('normal',norm);
  g.setAttribute('uv',new BufferAttribute(new Float32Array(capacity*2),2));
  return p;
 };
 const coast=surface(lip.geometry,4096),sheet=surface(far.geometry,16384);
 far.frustumCulled=false;
 const finish=(attr:BufferAttribute,count:number)=>{
  if(count>attr.count)throw Error('River cut exceeds allocated strip');
  if(count){attr.clearUpdateRanges();attr.addUpdateRange(0,count*attr.itemSize);attr.needsUpdate=true;}
 };
 let lastX=NaN,lastZ=NaN,oldScale=NaN,oldFlat=false;
 // All river vertices lie on y=0 before displacement. Reuse that component
 // from the zeroed buffers and write only the changing coordinates.
 const wavePositions=coast.array,flatPositions=sheet.array;
 const k=n/2;
 function update(){
  const x=near.position.x,z=near.position.z,s=near.scale.x,flat=grid.index!==original;
  if(x===lastX&&z===lastZ&&s===oldScale&&flat===oldFlat)return;
  lastX=x;lastZ=z;oldScale=s;oldFlat=flat;
  const d=step*s,limit=outer/d;
  const x0=Math.floor((cx-x-50.1)/d),x1=Math.ceil((cx-x+50.1)/d);
  const z0=4*Math.floor((cz-z-50.1)/(4*d)),z1=4*Math.ceil((cz-z+50.1)/(4*d));
  for(const bank of banks){
   bank.left=Math.ceil((bank.min-x)/d);
   bank.right=Math.floor((bank.max-x)/d);
   bank.back=bank.dir*Math.ceil(bank.dir*(bank.inland-z)/d);
  }
  first.fill(n);end.fill(0);gaps.clear();
  for(let i=0;i<streets.length;i++){
   const xEdge=streets[i][0];
   streetEdges[i]=xEdge===155?Math.floor((xEdge-x)/d):Math.ceil((xEdge-x)/d);
  }
  streetEdges[streets.length]=Math.floor((JEFFERSON_END-x)/d);
  let ringCount=0,lipCount=0,top=n,base=0;
  const vertex=(px:number,pz:number,wave=false)=>{
   const out=wave?wavePositions:flatPositions;
   const i=3*(wave?lipCount++:ringCount++),unit=wave?step:d;
   out[i]=px*unit;out[i+2]=pz*unit;
  };
  // A shoreline bend can project to the exact same Float32 coordinate
  // as a grid edge. Cull only triangles that collapse after conversion.
  function shoreVertex(px:number,pz:number,wave:boolean){
   vertex(px,pz,wave);
   const count=wave?lipCount:ringCount;
   if(count%3)return;
   const p=wave?wavePositions:flatPositions,i=3*(count-3);
   const up=(p[i+5]-p[i+2])*(p[i+6]-p[i])-(p[i+3]-p[i])*(p[i+8]-p[i+2]);
   if(up<=0){if(wave)lipCount-=3;else ringCount-=3;}
  }
  // Subdivide the flat sheet exactly at the moving patch perimeter. Keep
  // front faces upward on both banks and leave no duplicate calm layer.
  const slab=(l:number,r:number,t:number,b:number)=>{
   if(t>=b)return;
   const touches=!flat&&(l===k||r===-k)&&b> -k&&t<k;
   if(!touches){
    // Emit the two triangles directly for the undivided part of each strip.
    const i=ringCount*3,p=flatPositions;
    p[i]=p[i+3]=p[i+12]=l*d; p[i+6]=p[i+9]=p[i+15]=r*d;
    p[i+2]=p[i+8]=p[i+11]=t*d; p[i+5]=p[i+14]=p[i+17]=b*d;
    ringCount+=6;
    return;
   }
   const side=l===k?l:r,opposite=l===k?r:l;
   for(let a=t;a<b;){
    const next=a< -k?-k:a<k?Math.min(b,a+1):b;
    vertex(opposite,t);vertex(side,l===k?a:next);vertex(side,l===k?next:a);
    a=next;
   }
   vertex(l===k?l:r,b);vertex(l===k?r:l,l===k?b:t);vertex(l===k?r:l,l===k?t:b);
  };
  // Coordinates below are in wave cells relative to the camera grid.
  // Each bank has one connected dry interval per column. Snap its front
  // outward and fill only the water up to the surveyed shoreline.
  function bankColumn(bank:NonNullable<ReturnType<typeof landingCoast>>,l:number,r:number){
   const {dir,points}=bank;
   const a=x+l*d,b=x+r*d;
   const sample=(j:number,u:number)=>{
    const p=points[j-1],q=points[j];
    return (p[1]+(q[1]-p[1])*(u-p[0])/(q[0]-p[0])-z)/d;
   };
   let j=1;
   while(j<points.length-1&&points[j][0]<=a)j++;
   const start=j,za=sample(j,a);
   let peak=dir*za;
   while(j<points.length-1&&points[j][0]<b){
    peak=Math.max(peak,dir*(points[j][1]-z)/d);j++;
   }
   peak=Math.max(peak,dir*sample(j,b));
   const front=dir*Math.ceil(peak);
   let left=l,from=za;
   for(let i=start;i<=j;i++){
    const right=i===j?r:(points[i][0]-x)/d;
    const to=sample(i,i===j?b:points[i][0]);
    // Clip each row to the straight segment. The last partial cell is
    // either a trapezoid or one triangle touching the waterline.
    for(let row=front;dir*(row-from)>0||dir*(row-to)>0;row-=dir){
     const wave=!flat&&l>=-k&&r<=k&&row-dir*.5> -k&&row-dir*.5<k;
     const cut=(level:number)=>left+(right-left)*(level-from)/(to-from);
     const p=dir*(row-from)>0?left:cut(row),q=dir*(row-to)>0?right:cut(row);
     const h0=dir*(row-from),h1=dir*(row-to);
     const mid=(h0>1)!==(h1>1)?cut(row-dir):q;
     const draw=(u:number,v:number,hu:number,hv:number)=>{
      if(v-u<1e-8)return;
      const lead=dir>0?v:u,tail=dir>0?u:v;
      const lh=dir>0?hv:hu,th=dir>0?hu:hv;
      if(lh>1e-8){
       shoreVertex(lead,row,wave);shoreVertex(lead,row-dir*lh,wave);shoreVertex(tail,row,wave);
      }
      if(th>1e-8){
       shoreVertex(tail,row,wave);shoreVertex(lead,row-dir*lh,wave);shoreVertex(tail,row-dir*th,wave);
      }
     };
     const ha=Math.min(1,Math.max(0,h0)),hb=Math.min(1,Math.max(0,h1));
     if(mid>p&&mid<q){draw(p,mid,ha,1);draw(mid,q,1,hb);}
     else draw(p,q,ha,hb);
    }
    left=right;from=to;
   }
   return front;
  }
  function wet(l:number,r:number,t:number,b:number,column:boolean){
   if(column){slab(l,r,t,Math.min(-k,b));slab(l,r,Math.max(k,t),b);}
   else slab(l,r,t,b);
  }
  function omit(l:number,r:number,lo:number,hi:number){
   const t=Math.max(0,lo+k),b=Math.min(n,hi+k);
   if(t>=b)return;
   top=Math.min(top,t);base=Math.max(base,b);
   for(let row=t;row<b;row++){
    if(end[row]&&end[row]<l+k){
     let rowGaps=gaps.get(row);
     if(!rowGaps)gaps.set(row,rowGaps=[]);
     rowGaps.push(end[row],l+k);
    }
    first[row]=Math.min(first[row],l+k);
    end[row]=r+k;
   }
  }
  let street=-1;
  for(let l=-limit;l<limit;){
   let r=l>=-k&&l<k?l+1:l< -k?-k:limit;
   let lo=limit,hi=-limit;
   for(const bank of banks){
    if(l<bank.left)r=Math.min(r,bank.left);
    else if(l<bank.right){
     r=Math.min(r,l+1);
     const front=bankColumn(bank,l,r);
     lo=Math.min(front,bank.back);hi=Math.max(front,bank.back);
    }
   }
   // The enlarged island return contains the whole clock. Retain the
   // independent clock cut on maps without the matching shoreline.
   if(!aligned){
    if(l<x0)r=Math.min(r,x0);
    else if(l<x1){r=Math.min(r,x1);lo=Math.min(lo,z0);hi=Math.max(hi,z1);}
   }
   while(street<streets.length&&streetEdges[street+1]<=l)street++;
   if(street<streets.length)r=Math.min(r,streetEdges[street+1]);
   const column=!flat&&l>=-k&&r<=k;
   let start=-limit;
   if(street>=0&&street<streets.length){
    const run=streets[street];
    const north=Math.floor((run[1]-z)/d),south=Math.ceil((run[2]-z)/d);
    if(south>=lo){
     lo=Math.min(north,lo);hi=Math.max(south,hi);
    }else{
     // East Jefferson and the island can share X, never merge across Z.
     if(column)omit(l,r,north,south);
     wet(l,r,start,north,column);start=south;
    }
   }
   if(lo<hi){
    if(column)omit(l,r,lo,hi);
    wet(l,r,start,lo,column);wet(l,r,hi,limit,column);
   }else wet(l,r,start,limit,column);
   l=r;
  }
  let count=0;
  rowOffsets.fill(0,0,top);
  for(let row=top;row<base;row++){
   rowOffsets[row]=count;
   const i=row*n*6;
   const a=first[row]*6,b=end[row]*6;
   if(a){packed.set(source.subarray(i,i+a),count);count+=a;}
   const wetGaps=gaps.get(row);
   if(wetGaps)for(let j=0;j<wetGaps.length;j+=2){
    const left=wetGaps[j]*6,right=wetGaps[j+1]*6;
    packed.set(source.subarray(i+left,i+right),count);count+=right-left;
   }
   if(b&&b<n*6){packed.set(source.subarray(i+b,i+n*6),count);count+=n*6-b;}
  }
  rowOffsets.fill(count,base);
  grid.setDrawRange(0,flat?0:top*n*6);
  bottom.visible=base>0&&base<n;
  bottom.geometry.setDrawRange(base*n*6,(n-base)*n*6);
  band.visible=count>0;band.geometry.setDrawRange(0,count);finish(band.geometry.index!,count);
  lip.visible=lipCount>0;lip.geometry.setDrawRange(0,lipCount);finish(coast,lipCount);
  far.geometry.setDrawRange(0,ringCount);finish(sheet,ringCount);
 }
 update();
 return update;
}

// Intersect each approach with the real shoreline. Decline ambiguous
// sections if a future map introduces a second coast through the cut.
function landingCoast(ring:Point[],min:number,max:number,inland:number,dir:number){
 if(!ring?.length)return;
 const points:Point[]=[];
 for(let i=0;i<ring.length;i++){
  const a=ring[i],b=ring[(i+1)%ring.length];
  if(Math.max(a[0],b[0])<=min||Math.min(a[0],b[0])>=max)continue;
  if(Math.max(dir*(a[1]-inland),dir*(b[1]-inland))<=0||Math.min(Math.abs(a[1]-inland),Math.abs(b[1]-inland))>160)continue;
  if(!points.length)points.push(a);
  else if(points[points.length-1]!==a)return;
  points.push(b);
 }
 if(points.length<2)return;
 if(points[0][0]>points[1][0])points.reverse();
 if(points[0][0]>min||points[points.length-1][0]<max||points.some((p,i)=>i&&points[i-1][0]>=p[0]))return;
 return {points,min,max,dir,inland,left:0,right:0,back:0};
}
