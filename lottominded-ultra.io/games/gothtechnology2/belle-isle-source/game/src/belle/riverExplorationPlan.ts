/** Blender-authored game terrain, not surveyed Detroit River bathymetry.
 * The exported grid is the sole authority for both visible and collision beds.
 * Author/reviewer model: GPT-6 Astra Pro. */
export type RiverBedTile={id:string;name:string;originX:number;originZ:number;cols:number;rows:number;heights:readonly number[]};
export type RiverBedField={version:1;baseHeight:number;step:number;tiles:readonly RiverBedTile[]};
export type RiverBedBounds={minX:number;maxX:number;minZ:number;maxZ:number};
const finite=Number.isFinite;
const extent=(t:RiverBedTile,s:number)=>({maxX:t.originX+(t.cols-1)*s,maxZ:t.originZ+(t.rows-1)*s});

/** Validate once at load. Do not silently accept an unrenderable collision field. */
export function validateRiverBedField(field:RiverBedField){
 if(field?.version!==1||!finite(field.baseHeight)||field.baseHeight>=0||!finite(field.step)||field.step<=0||field.step>8||!Array.isArray(field.tiles))throw Error('Invalid riverbed field');
 const ids=new Set<string>();
 for(const t of field.tiles){
  if(!t.id||ids.has(t.id)||![t.originX,t.originZ].every(finite)||![t.cols,t.rows].every(n=>Number.isSafeInteger(n)&&n>=2&&n<=1025)||t.heights.length!==t.cols*t.rows)throw Error('Invalid riverbed tile '+t.id);
  ids.add(t.id);
  if([t.originX,t.originZ].some(v=>Math.abs(v/field.step-Math.round(v/field.step))>1e-6))throw Error('Riverbed tile is not grid aligned: '+t.id);
  for(let j=0;j<t.rows;j++)for(let i=0;i<t.cols;i++){
   const h=t.heights[j*t.cols+i];
   if(!finite(h)||h>field.baseHeight+1e-5||h<-500)throw Error('Invalid riverbed elevation: '+t.id);
   if((i===0||j===0||i===t.cols-1||j===t.rows-1)&&Math.abs(h-field.baseHeight)>1e-5)throw Error('Riverbed tile has an open boundary: '+t.id);
  }
 }
 for(let i=0;i<field.tiles.length;i++)for(let j=i+1;j<field.tiles.length;j++){
  const a=field.tiles[i],b=field.tiles[j],ae=extent(a,field.step),be=extent(b,field.step);
  if(Math.min(ae.maxX,be.maxX)>Math.max(a.originX,b.originX)&&Math.min(ae.maxZ,be.maxZ)>Math.max(a.originZ,b.originZ))throw Error('Riverbed tiles overlap: '+a.id+'/'+b.id);
 }
 return field;
}

export function tileAtRiverPoint(field:RiverBedField,x:number,z:number){
 if(!finite(x)||!finite(z))return undefined;
 return field.tiles.find(t=>{const e=extent(t,field.step);return x>=t.originX&&x<=e.maxX&&z>=t.originZ&&z<=e.maxZ;});
}

/** Exact interpolation on the exported a-d-b / b-d-c triangles (diagonal b-d).
 * Bilinear interpolation differs on non-planar cells and would bury the hull. */
export function sampleRiverBedHeight(field:RiverBedField,x:number,z:number){
 if(!finite(x)||!finite(z))return NaN;
 const t=tileAtRiverPoint(field,x,z);if(!t)return field.baseHeight;
 const gx=(x-t.originX)/field.step,gz=(z-t.originZ)/field.step;
 const i=Math.min(t.cols-2,Math.floor(gx)),j=Math.min(t.rows-2,Math.floor(gz)),u=gx-i,v=gz-j,k=j*t.cols+i;
 const a=t.heights[k],b=t.heights[k+1],d=t.heights[k+t.cols],c=t.heights[k+t.cols+1];
 return u+v<=1?a+(b-a)*u+(d-a)*v:c+(d-c)*(1-u)+(b-c)*(1-v);
}

/** Shallowest vertex of every intersected triangle's cell. A deliberately
 * conservative broad phase over the entire swept, hull-expanded rectangle.
 * The 3 cm reserve preserves the existing 5.49 m open-water collision floor. */
export function conservativeRiverBedDepth(field:RiverBedField,b:RiverBedBounds,reserve=.03):number|null{
 if(![b.minX,b.maxX,b.minZ,b.maxZ,reserve].every(finite)||b.minX>b.maxX||b.minZ>b.maxZ||reserve<0)return null;
 const contained=field.tiles.some(t=>{const e=extent(t,field.step);return b.minX>=t.originX&&b.maxX<=e.maxX&&b.minZ>=t.originZ&&b.maxZ<=e.maxZ;});
 let highest=contained?-Infinity:field.baseHeight;
 for(const t of field.tiles){
  const e=extent(t,field.step);
  if(b.maxX<t.originX||b.minX>e.maxX||b.maxZ<t.originZ||b.minZ>e.maxZ)continue;
  const i0=Math.max(0,Math.floor((b.minX-t.originX)/field.step)),i1=Math.min(t.cols-1,Math.ceil((b.maxX-t.originX)/field.step));
  const j0=Math.max(0,Math.floor((b.minZ-t.originZ)/field.step)),j1=Math.min(t.rows-1,Math.ceil((b.maxZ-t.originZ)/field.step));
  for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++)highest=Math.max(highest,t.heights[j*t.cols+i]);
 }
 return finite(highest)?Math.max(0,-highest-reserve):null;
}
