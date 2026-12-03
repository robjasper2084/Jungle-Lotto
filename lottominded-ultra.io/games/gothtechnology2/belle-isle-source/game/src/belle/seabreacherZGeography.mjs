// Source-aligned geographic review for the game, not navigational guidance.
// All geometry uses the same X-east/Z-south metres as map.json.
const finite=Number.isFinite;
const EPS=1e-7;
export function surveyCellDepth(c){
 if(c===null)return null;
 if(!c||!finite(c.minDepth)||!finite(c.uncertainty)||c.minDepth<=0||c.uncertainty<0)throw Error('Invalid survey depth');
 const d=Math.floor((c.minDepth-c.uncertainty-.001)*1000)/1000;
 return d>0?d:null;
}
export function validateReviewGrid(pack){
 if(!pack||pack.schema!==1||pack.coordinateFrame!=='belle-map-xz-metres'||pack.verticalFrame!=='depth-below-local-game-water'||!Array.isArray(pack.mapOrigin)||pack.mapOrigin.length!==2||!pack.mapOrigin.every(finite))throw Error('Unregistered survey grid');
 const {cols,rows,cellSize,originX,originZ,cells}=pack;
 if(!Number.isSafeInteger(cols)||!Number.isSafeInteger(rows)||cols<1||rows<1||cols*rows>1000000||!finite(cellSize)||cellSize<=0||cellSize>5||!finite(originX)||!finite(originZ)||!Array.isArray(cells)||cells.length!==cols*rows)throw Error('Invalid survey grid');
 return {cols,rows,cellSize,originX,originZ};
}
const point=p=>Array.isArray(p)&&p.length===2&&p.every(finite);
function ringBounds(r){
 if(!Array.isArray(r)||r.length<3||!r.every(point))throw Error('Invalid map polygon');
 let minX=Infinity,maxX=-Infinity,minZ=Infinity,maxZ=-Infinity;
 for(const [x,z] of r){minX=Math.min(minX,x);maxX=Math.max(maxX,x);minZ=Math.min(minZ,z);maxZ=Math.max(maxZ,z);}
 return {minX,maxX,minZ,maxZ};
}
const overlap=(a,b)=>a.minX<=b.maxX+EPS&&a.maxX>=b.minX-EPS&&a.minZ<=b.maxZ+EPS&&a.maxZ>=b.minZ-EPS;
const inRect=(p,b)=>p[0]>=b.minX-EPS&&p[0]<=b.maxX+EPS&&p[1]>=b.minZ-EPS&&p[1]<=b.maxZ+EPS;
function segmentRect(a,b,r){
 let lo=0,hi=1;
 for(const [axis,min,max] of [[0,r.minX-EPS,r.maxX+EPS],[1,r.minZ-EPS,r.maxZ+EPS]]){
  const d=b[axis]-a[axis];
  if(Math.abs(d)<EPS){if(a[axis]<min||a[axis]>max)return false;continue;}
  const t=(min-a[axis])/d,u=(max-a[axis])/d;
  lo=Math.max(lo,Math.min(t,u));hi=Math.min(hi,Math.max(t,u));if(lo>hi)return false;
 }
 return true;
}
function inside(p,r){
 let result=false;
 for(let i=0,j=r.length-1;i<r.length;j=i++){
  const a=r[i],b=r[j];
  if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])result=!result;
 }
 return result;
}
export function polygonTouchesRect(r,b){
 for(let i=0;i<r.length;i++)if(inRect(r[i],b)||segmentRect(r[i],r[(i+1)%r.length],b))return true;
 return [[b.minX,b.minZ],[b.minX,b.maxZ],[b.maxX,b.minZ],[b.maxX,b.maxZ]].some(p=>inside(p,r));
}
function bridgeRing(b){
 if(!b||!point(b.a)||!point(b.b)||!finite(b.width)||b.width<=0)throw Error('Missing bridge geometry');
 const [x,z]=b.a,[u,v]=b.b,len=Math.hypot(u-x,v-z);
 if(len<=0)throw Error('Invalid bridge');
 const h=b.width/2+1,nx=-(v-z)/len*h,nz=(u-x)/len*h,tx=(u-x)/len*h,tz=(v-z)/len*h;
 return [[x-tx+nx,z-tz+nz],[u+tx+nx,v+tz+nz],[u+tx-nx,v+tz-nz],[x-tx-nx,z-tz-nz]];
}
function clubRect(u0,u1,v0,v1){
 const heading=-2.757994,c=Math.cos(heading),s=Math.sin(heading);
 return [[u0,v0],[u1,v0],[u1,v1],[u0,v1]].map(([u,v])=>[657.085+c*u+s*v,737.947-s*u+c*v]);
}
export function mappedExclusions(map,additional=[]){
 if(!map||!Array.isArray(map.island)||!Array.isArray(map.mainland)||!Array.isArray(map.outerIslets)||!Array.isArray(map.landPolygons)||!Array.isArray(map.buildings)||!Array.isArray(map.water)||!Array.isArray(additional))throw Error('Incomplete map geometry');
 const rings=[map.island,map.mainland,...map.outerIslets.map(x=>x.points),...map.landPolygons.flatMap(poly=>{if(!Array.isArray(poly)||!poly.length)throw Error('Invalid land polygon');return [poly[0]];}),...map.buildings.map(b=>b.points),...map.water.map(w=>w.points),bridgeRing(map.bridge),clubRect(-24,-22,13,31),clubRect(22,24,13,31),clubRect(-34,28,-30,14.2),...additional];
 return rings.map(r=>({ring:r.map(p=>[...p]),bounds:ringBounds(r)}));
}
export function createShorelineMask(pack,map,additional=[]){
 const g=validateReviewGrid(pack);
 if(!Array.isArray(map?.origin)||!pack.mapOrigin.every((v,i)=>v===map.origin[i]))throw Error('Map origin mismatch');
 const {cols,rows,cellSize:s,originX:x,originZ:z}=g,blocked=new Uint8Array(cols*rows),exclusions=mappedExclusions(map,additional);
 for(const p of exclusions){
  const b=p.bounds,gridBounds={minX:x,maxX:x+cols*s,minZ:z,maxZ:z+rows*s};
  if(!overlap(b,gridBounds))continue;
  const l=Math.max(0,Math.floor((b.minX-x-EPS)/s)),r=Math.min(cols-1,Math.floor((b.maxX-x+EPS)/s)),t=Math.max(0,Math.floor((b.minZ-z-EPS)/s)),u=Math.min(rows-1,Math.floor((b.maxZ-z+EPS)/s));
  for(let row=t;row<=u;row++)for(let col=l;col<=r;col++){
   const index=row*cols+col;if(blocked[index])continue;
   const rect={minX:x+col*s,maxX:x+(col+1)*s,minZ:z+row*s,maxZ:z+(row+1)*s};
   if(polygonTouchesRect(p.ring,rect))blocked[index]=1;
  }
 }
 const covered=new Uint8Array(cols*rows);let surveyed=0,excluded=0,wetCandidates=0;
 for(let i=0;i<covered.length;i++)if(surveyCellDepth(pack.cells[i])!==null){surveyed++;if(blocked[i])excluded++;else{covered[i]=1;wetCandidates++;}}
 function indexes(b){
  if(!b||![b.minX,b.maxX,b.minZ,b.maxZ].every(finite)||b.minX>b.maxX||b.minZ>b.maxZ)return null;
  const l=Math.floor((b.minX-x-EPS)/s),r=Math.floor((b.maxX-x+EPS)/s),t=Math.floor((b.minZ-z-EPS)/s),u=Math.floor((b.maxZ-z+EPS)/s);
  if(l<0||t<0||r>=cols||u>=rows||(r-l+1)*(u-t+1)>4096)return null;
  const ids=[];for(let row=t;row<=u;row++)for(let col=l;col<=r;col++)ids.push(row*cols+col);return ids;
 }
 const wetArea=b=>{const ids=indexes(b);return !!ids&&ids.every(i=>covered[i]===1);};
 return {wetArea,indexes,isExcluded:i=>blocked[i]===1,isCovered:i=>covered[i]===1,receipt:Object.freeze({surveyed,excluded,wetCandidates,total:cols*rows})};
}
// Only independently reviewed full-column clearance and a current game obstacle query
// can authorize movement. Neither survey coverage nor this mask is a clearance receipt.
export function createGeographicClearance(mask,approvedCells,obstacleClear){
 if(!Array.isArray(approvedCells)||typeof obstacleClear!=='function')return ()=>false;
 const approved=new Set(approvedCells);
 if(approved.size!==approvedCells.length||approvedCells.some(i=>!Number.isSafeInteger(i)||!mask.isCovered(i)))throw Error('Invalid reviewed clearance cells');
 return b=>{
  if(!b||!finite(b.minDepth)||!finite(b.maxDepth)||b.minDepth>b.maxDepth)return false;
  const ids=mask.indexes(b);
  return !!ids&&mask.wetArea(b)&&ids.every(i=>approved.has(i))&&obstacleClear({...b})===true;
 };
}
// Chunked stepped render surface at the same conservative cell heights as collision.
// Shared edges between observed cells get a riser; missing cells are never bridged.
export function buildSurveyRiverbed(pack,mask,chunkSize=24){
 const {cols,rows,cellSize:s,originX:x,originZ:z}=validateReviewGrid(pack);
 if(!Number.isInteger(chunkSize)||chunkSize<4||chunkSize>64)throw Error('Invalid chunk size');
 const depths=pack.cells.map((c,i)=>mask&&!mask.isCovered(i)?null:surveyCellDepth(c));
 const chunks=[];
 for(let row0=0;row0<rows;row0+=chunkSize)for(let col0=0;col0<cols;col0+=chunkSize){
  const positions=[],colors=[],indices=[],ox=x+col0*s,oz=z+row0*s;let cells=0;
  const quad=(points,d)=>{
   const j=positions.length/3,shade=Math.max(.55,1-d/35);
   for(const [px,py,pz] of points){positions.push(px-ox,py,pz-oz);colors.push(.36*shade,.41*shade,.30*shade);}
   indices.push(j,j+1,j+2,j,j+2,j+3);
  };
  for(let row=row0;row<Math.min(rows,row0+chunkSize);row++)for(let col=col0;col<Math.min(cols,col0+chunkSize);col++){
   const i=row*cols+col,d=depths[i];if(d===null)continue;
   const a=x+col*s,b=z+row*s,h=-d;cells++;
   quad([[a,h,b],[a,h,b+s],[a+s,h,b+s],[a+s,h,b]],d);
   if(col+1<cols&&depths[i+1]!==null&&depths[i+1]!==d){const k=-depths[i+1];quad([[a+s,h,b],[a+s,k,b],[a+s,k,b+s],[a+s,h,b+s]],Math.min(d,-k));}
   if(row+1<rows&&depths[i+cols]!==null&&depths[i+cols]!==d){const k=-depths[i+cols];quad([[a,h,b+s],[a,k,b+s],[a+s,k,b+s],[a+s,h,b+s]],Math.min(d,-k));}
  }
  if(cells)chunks.push({x:ox,z:oz,cells,positions:new Float32Array(positions),colors:new Float32Array(colors),indices:new Uint32Array(indices)});
 }
 return chunks;
}
