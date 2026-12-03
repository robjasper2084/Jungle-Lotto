// Game-only adapter for preprocessed, source-aligned bathymetry cells.
// Never treat training data or uncovered cells as real surveyed river depths.
// Cells contain conservative game-world depths after offline reprojection and datum conversion.
// The host must separately prove water coverage and collision clearance.
const finite=Number.isFinite;
const validHex=s=>typeof s==='string'&&/^[0-9a-f]{64}$/.test(s);
export function createSurveyDepthAdapter(pack,host){
 if(!pack||pack.schema!==1||pack.coordinateFrame!=='belle-map-xz-metres'||pack.verticalFrame!=='depth-below-local-game-water'||!Array.isArray(pack.mapOrigin)||pack.mapOrigin.length!==2||!pack.mapOrigin.every(finite)||!host||!Array.isArray(host.mapOrigin)||host.mapOrigin.length!==2||!pack.mapOrigin.every((v,i)=>v===host.mapOrigin[i])||typeof host.wetArea!=='function'||typeof host.clearVolume!=='function')throw Error('Unverified coordinate or collision contract');
 if(!Array.isArray(pack.sources)||!pack.sources.length||!pack.sources.every(s=>s&&typeof s.id==='string'&&s.id.length>0&&typeof s.url==='string'&&s.url.startsWith('https://')&&validHex(s.sha256)&&typeof s.horizontalDatum==='string'&&s.horizontalDatum.length>0&&typeof s.verticalDatum==='string'&&s.verticalDatum.length>0&&typeof s.transform==='string'&&s.transform.length>0))throw Error('Missing source provenance');
 const {cellSize,originX,originZ,cols,rows,cells}=pack;
 if(![cellSize,originX,originZ].every(finite)||cellSize<=0||cellSize>5||!Number.isSafeInteger(cols)||!Number.isSafeInteger(rows)||cols<1||rows<1||cols*rows>1000000||!Array.isArray(cells)||cells.length!==cols*rows)throw Error('Invalid bounded grid');
 const depth=new Float32Array(cells.length);depth.fill(NaN);
 for(let i=0;i<cells.length;i++){
  const c=cells[i];if(c===null)continue;
  if(!c||!finite(c.minDepth)||!finite(c.uncertainty)||c.minDepth<=0||c.uncertainty<0||!Number.isInteger(c.source)||c.source<0||c.source>=pack.sources.length)throw Error('Invalid surveyed cell');
  // Round down to millimetres with a small float-storage reserve.
  depth[i]=Math.max(0,Math.floor((c.minDepth-c.uncertainty-.001)*1000)/1000);
 }
 const radius=3,halfHeight=1.5;
 // Conservative axis-aligned coverage envelope; all intersecting cells required.
 function boundsDepth(x0,z0,x1,z1){
  if(![x0,z0,x1,z1].every(finite))return null;
  const xlo=Math.floor((Math.min(x0,x1)-radius-originX)/cellSize),xhi=Math.floor((Math.max(x0,x1)+radius-originX)/cellSize);
  const zlo=Math.floor((Math.min(z0,z1)-radius-originZ)/cellSize),zhi=Math.floor((Math.max(z0,z1)+radius-originZ)/cellSize);
  if(xlo<0||zlo<0||xhi>=cols||zhi>=rows||(xhi-xlo+1)*(zhi-zlo+1)>4096)return null;
  let result=Infinity;
  for(let z=zlo;z<=zhi;z++)for(let x=xlo;x<=xhi;x++){const d=depth[z*cols+x];if(!finite(d)||d<=0)return null;result=Math.min(result,d);}
  const envelope={minX:Math.min(x0,x1)-radius,maxX:Math.max(x0,x1)+radius,minZ:Math.min(z0,z1)-radius,maxZ:Math.max(z0,z1)+radius};
  if(host.wetArea(envelope)!==true)return null;
  return {depth:result,envelope};
 }
 const validPose=p=>p&&[p.x,p.z,p.depth,p.heading].every(finite)&&p.depth>=0;
 const sample=(x,z)=>{
  const r=boundsDepth(x,z,x,z);if(!r)return undefined;
  return {wet:true,bottomDepth:r.depth,surfaceClear:host.clearVolume({...r.envelope,minDepth:-halfHeight,maxDepth:r.depth})===true,fishNear:host.fishNear?.(x,z)===true};
 };
 const sweep=(a,b)=>{
  if(!validPose(a)||!validPose(b))return false;
  const r=boundsDepth(a.x,a.z,b.x,b.z);if(!r||Math.max(a.depth,b.depth)+halfHeight>r.depth)return false;
  return host.clearVolume({...r.envelope,minDepth:Math.min(a.depth,b.depth)-halfHeight,maxDepth:Math.max(a.depth,b.depth)+halfHeight})===true;
 };
 return {sample,sweep};
}
