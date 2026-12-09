/** MacArthur bridge joint repair: use the existing approach grade, and trim only
 * the measured overlap of the connected pavement at the two modeled deck ends.
 * The lower riverside trail remains outside these narrow ownership windows. */
const smooth=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t);};
export function bridgeApproachFrame(bridge){
 const [ax,az]=bridge.a,[bx,bz]=bridge.b,L=bridge.length,dx=bx-ax,dz=bz-az;
 if(![ax,az,bx,bz,L,bridge.width].every(Number.isFinite)||L<=10||bridge.width!==26||Math.abs(Math.hypot(dx,dz)-L)>1e-6)throw Error('Unreviewed MacArthur bridge geometry');
 const ux=dx/L,uz=dz/L;
 const project=(x,z)=>({s:((x-ax)*dx+(z-az)*dz)/L,side:(x-ax)*uz-(z-az)*ux});
 const world=(s,side)=>[ax+ux*s+uz*side,az+uz*s-ux*side];
 return {L,ux,uz,project,world};
}
// Identical to ParkTerrain's existing approach grade outside the bridge span.
// Clamp the derivative at the joint instead of sampling the lower deck level.
export function approachGrade(frame,end,s,side){
 const ramp=end===0?smooth((Math.min(s,0)+180)/180):1-smooth((Math.max(s,frame.L)-frame.L)/110);
 return 2+4*ramp*(1-smooth((Math.abs(side)-13)/25));
}
export function approachMesh(bridge,start,end,height){
 const frame=bridgeApproachFrame(bridge),atMain=start<0,station=atMain?0:frame.L,out=atMain?-1:1;
 const vertices=[],uv=[],indices=[],rows=40,cols=32,edge=[];
 for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++){
  const s=start+(end-start)*j/rows,w=-38+76*i/cols,[x,z]=frame.world(s,w),seam=atMain?j===rows:j===0;
  // A side vertex exactly at the deck boundary can select the low ground by
  // floating-point roundoff. Take its approach-side limit, not the deck branch.
  const y=(seam?height(...frame.world(station+out*.002,w)):height(x,z))+.006;
  vertices.push(x,y,z);uv.push(x/8,z/8);
  if(seam)edge.push({w,x,y,z});
  if(j&&i){const k=j*(cols+1)+i;indices.push(k,k-cols-2,k-1,k,k-cols-1,k-cols-2);}
 }
 const topVertexCount=vertices.length/3,topIndexCount=indices.length;
 // Close the exposed vertical end of the original raised earth sheet. Do not
 // extend it into the neighboring bridge spans or alter the terrain sampler.
 const bottoms=edge.map(p=>Math.min(p.y,height(...frame.world(station-out*.002,p.w),2)));
 for(let i=1;i<edge.length;i++){
  const a=edge[i-1],b=edge[i],ay=bottoms[i-1],by=bottoms[i];
  if(Math.max(a.y-ay,b.y-by)<=.01)continue;
  const k=vertices.length/3;
  for(const [p,y] of [[a,ay],[a,a.y],[b,b.y],[b,by]]){vertices.push(p.x,y,p.z);uv.push(p.w/8,y/8);}
  if(atMain)indices.push(k,k+2,k+1,k,k+3,k+2);else indices.push(k,k+1,k+2,k,k+2,k+3);
 }
 return {vertices,uv,indices,topVertexCount,topIndexCount};
}

/** Process the original packed 8-float pavement format offline, before gzip.
 * Preserve every original vertex byte, append only corrected seam vertices,
 * and retain the original index order outside the two reviewed joint windows.
 * Refuse new geometry crossing an inner/side window edge instead of deleting it. */
export function repairBridgePavement(meta,bytes,bridge){
 const frame=bridgeApproachFrame(bridge),{L,project,world}=frame;
 if(meta.stride!==8||bytes.byteLength!==meta.bytes)throw Error('Unexpected pavement format');
 const windows=[{end:0,lo:0,hi:5,out:-1},{end:L,lo:L-2,hi:L,out:1}],sideLimit=16;
 const chunks=[],groups=[],receipts=[];let offset=0,total=0;
 for(const part of meta.groups){
  const original=new Float32Array(bytes.buffer,bytes.byteOffset+part.offset,part.vertices*8),appended=[],idx=[],p=Array.from({length:part.vertices},(_,i)=>project(original[i*8],original[i*8+2]));
  const copyCache=new Map(),edgeCache=new Map();let clipped=0,removed=0,retriangulated=0,corrected=0;
  const point=id=>id<part.vertices?original.subarray(id*8,id*8+8):appended.slice((id-part.vertices)*8,(id-part.vertices+1)*8);
  const add=(x,z,w)=>{x=Math.fround(x);z=Math.fround(z);const h=(x,z)=>{const p=project(x,z);return approachGrade(frame,w.end,p.s,p.side)+.065;};
   const y=h(x,z),dx=(h(x+.15,z)-h(x-.15,z))/.3,dz=(h(x,z+.15)-h(x,z-.15))/.3,n=Math.hypot(dx,1,dz),id=part.vertices+appended.length/8;
   appended.push(...[x,y,z,-dx/n,1/n,-dz/n,x/8,z/8].map(Math.fround));return id;};
  const correctedId=(id,w)=>{const q=p[id];if(Math.abs(q.s-w.end)>.2||Math.abs(q.side)>sideLimit)return id;
   const key=id+':'+w.end;if(!copyCache.has(key)){const v=point(id);copyCache.set(key,add(v[0],v[2],w));corrected++;}return copyCache.get(key);};
  const cut=(a,b,w)=>{const key=Math.min(a,b)+':'+Math.max(a,b)+':'+w.end;if(edgeCache.has(key))return edgeCache.get(key);
   const f=(w.end-p[a].s)/(p[b].s-p[a].s),side=p[a].side+(p[b].side-p[a].side)*f,id=add(...world(w.end,side),w);edgeCache.set(key,id);return id;};
  const ranges=[],oldRanges=part.ranges||[];let rangeIndex=0,rangeStart=0,range=oldRanges.length?[...oldRanges[0]]:null;
  const emit=ids=>{const [a,b,c]=ids.map(point),area=(b[2]-a[2])*(c[0]-a[0])-(b[0]-a[0])*(c[2]-a[2]);if(area<=1e-7)return false;
   idx.push(...ids);if(range)for(const q of [a,b,c])for(let k=0;k<3;k++){range[1+k]=Math.min(range[1+k],Math.floor(q[k]*100)/100);range[4+k]=Math.max(range[4+k],Math.ceil(q[k]*100)/100);}return true;};
  for(let i=0;i<part.indices.length;i+=3){
   const ids=part.indices.slice(i,i+3),ps=ids.map(id=>p[id]),lo=Math.min(...ps.map(q=>q.s)),hi=Math.max(...ps.map(q=>q.s)),left=Math.min(...ps.map(q=>q.side)),right=Math.max(...ps.map(q=>q.side));
   const w=windows.find(w=>hi>w.lo&&lo<w.hi&&right>-sideLimit&&left<sideLimit);
   if(w){
    if(left< -sideLimit||right>sideLimit||(w.out<0?hi>w.hi:lo<w.lo))throw Error('Unreviewed pavement crosses bridge repair window: '+part.kind+' '+i);
    clipped++;const outside=id=>w.out*(p[id].s-w.end)>=0,poly=[];
    for(let j=0;j<3;j++){const a=ids[j],b=ids[(j+1)%3],ao=outside(a),bo=outside(b);if(ao)poly.push(correctedId(a,w));if(ao!==bo)poly.push(cut(a,b,w));}
    let count=0;for(let j=1;j+1<poly.length;j++)if(emit([poly[0],poly[j],poly[j+1]]))count++;
    if(count===0)removed++;else retriangulated+=count;
   }else{
    // Preserve all unaffected faces verbatim. Only normals/grade on the
    // exterior 20cm seam margin can need the same corrected boundary sampler.
    const fixed=ids.map(id=>{const q=p[id],w=windows.find(w=>w.out*(q.s-w.end)>=0&&Math.abs(q.s-w.end)<=.2&&Math.abs(q.side)<=sideLimit);return w?correctedId(id,w):id;});
    if(fixed.every((id,j)=>id===ids[j]))idx.push(...ids);else if(!emit(fixed))throw Error('Exterior pavement repair inverted a face');
   }
   if(range&&i+3===oldRanges[rangeIndex][0]){if(idx.length>rangeStart){range[0]=idx.length;ranges.push(range);}rangeStart=idx.length;rangeIndex++;range=oldRanges[rangeIndex]?[...oldRanges[rangeIndex]]:null;}
  }
  if(oldRanges.length&&rangeIndex!==oldRanges.length)throw Error('Incomplete pavement range ownership');
  const size=original.byteLength+appended.length*4,out=new Uint8Array(size);out.set(new Uint8Array(original.buffer,original.byteOffset,original.byteLength));new Float32Array(out.buffer,original.byteLength).set(appended);
  chunks.push(out);groups.push({...part,offset,vertices:part.vertices+appended.length/8,indices:idx,ranges});offset+=size;total+=idx.length/3;
  receipts.push({kind:part.kind,originalTriangles:part.indices.length/3,clipped,removed,retriangulated,correctedVertices:corrected,addedVertices:appended.length/8,retainedTriangles:idx.length/3});
 }
 const output=new Uint8Array(offset);let pos=0;for(const c of chunks){output.set(c,pos);pos+=c.byteLength;}
 return {meta:{...meta,groups,triangles:total,bytes:offset},bytes:output,receipts};
}
