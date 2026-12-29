// Local MacArthur island-landing repair for the generated pavement and dry-land assets.
// The separate authored bridge deck already owns the span. Ground approach ways
// share its OSM endpoints a fraction of a metre before the abutment, which used
// to generate 2 m -> 6 m cliffs when sampled as a ground-level underpass.
export function islandLandingFrame(bridge){
 const ux=(bridge.b[0]-bridge.a[0])/bridge.length,uz=(bridge.b[1]-bridge.a[1])/bridge.length;
 return {world:(s,w)=>[bridge.b[0]+ux*s+uz*w,bridge.b[1]+uz*s-ux*w],
  local:(x,z)=>{const dx=x-bridge.b[0],dz=z-bridge.b[1];return [dx*ux+dz*uz,dx*uz-dz*ux];},half:bridge.width/2};
}
const smooth=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t);};
// Same local grade as ParkTerrain.height on the island side of the abutment.
// Only seam vertices (well outside the Floral Clock hill) use this sampler.
const apronHeight=(s,w)=>2+4*(1-smooth(Math.max(0,s)/110))*(1-smooth((Math.abs(w)-13)/25));
function normal(frame,x,z){
 const height=(a,b)=>apronHeight(...frame.local(a,b)),step=.15;
 const dx=(height(x+step,z)-height(x-step,z))/(2*step),dz=(height(x,z+step)-height(x,z-step))/(2*step),n=Math.hypot(dx,1,dz);
 return [-dx/n,1/n,-dz/n];
}
function inside(point,ring){
 let yes=false;
 for(let i=0,j=ring.length-1;i<ring.length;j=i++){
  const a=ring[j],b=ring[i];
  if((a[1]>point[1])!==(b[1]>point[1])&&point[0]<(b[0]-a[0])*(point[1]-a[1])/(b[1]-a[1])+a[0])yes=!yes;
 }
 return yes;
}
function area(ring){return ring.reduce((sum,p,i)=>{const q=ring[(i+1)%ring.length];return sum+p[0]*q[1]-q[0]*p[1];},0)/2;}
function touchesFootprint(frame,a,b){
 const p=frame.local(...a),q=frame.local(...b);let low=0,high=1;
 for(const [i,min,max] of [[0,0,110],[1,-38,38]]){
  const d=q[i]-p[i];
  if(Math.abs(d)<1e-10){if(p[i]<min||p[i]>max)return false;continue;}
  const t=(min-p[i])/d,u=(max-p[i])/d;
  low=Math.max(low,Math.min(t,u));high=Math.min(high,Math.max(t,u));
  if(low>high)return false;
 }
 return true;
}
/** The grade replaces, rather than sits above, the flat land in this footprint.
 * Refuse to cut a shore, pond or existing hole if the mapped landing changes. */
export function cutIslandLandingFlatLand(map,dryLand){
 const frame=islandLandingFrame(map.bridge);
 const ring=[[0,-38],[110,-38],[110,38],[0,38],[0,-38]].map(p=>frame.world(...p));
 const owners=dryLand.map((p,i)=>({p,i})).filter(({p})=>ring.every(q=>inside(q,p[0])&&!p.slice(1).some(h=>inside(q,h)))&&
  !p.some(r=>r.some((q,i)=>touchesFootprint(frame,q,r[(i+1)%r.length]))));
 if(owners.length!==1)throw Error('MacArthur island landing must occupy one uninterrupted dry-land polygon');
 const {p,i}=owners[0],hole=area(ring)*area(p[0])>0?ring.slice().reverse():ring;
 return dryLand.map((part,j)=>i===j?[...part,hole]:part);
}
/** Correct only the measured ground-level caps at the island abutment.
 * Preserve all other packed vertex bits, triangle order, materials and ranges.
 * Clip rather than lift the caps: the real span and lower trail remain separate. */
export function repairIslandLandingPavement(map,meta,bytes){
 if(meta.stride!==8||bytes.byteLength!==meta.bytes)throw Error('Unexpected pavement layout');
 const frame=islandLandingFrame(map.bridge),groups=[],chunks=[],repairs=[];
 let offset=0,triangles=0;
 for(const part of meta.groups){
  const input=new Float32Array(bytes.buffer,bytes.byteOffset+part.offset,part.vertices*8);
  let packed=input,indices=part.indices,ranges=part.ranges;
  if(part.kind==='asphalt'||part.kind==='concrete'){
   const locals=Array.from({length:part.vertices},(_,i)=>frame.local(input[i*8],input[i*8+2]));
   const cap=locals.map(([s,w],i)=>s>=-1&&s<0&&Math.abs(w)<=frame.half+1&&Math.abs(input[i*8+1]-2.065)<.01);
   let affected=0;
   for(let i=0;i<indices.length;i+=3){
    const ids=indices.slice(i,i+3);if(!ids.some(v=>cap[v]))continue;
    if(ids.some(v=>{const [s,w]=locals[v];return !cap[v]&&(s<0||s>1||Math.abs(w)>frame.half+1||input[v*8+1]<5.9);}))
     throw Error('Unexpected MacArthur cap adjacency; refusing to alter other pavement');
    affected++;
   }
   if(affected){
    const original=packed,copy=new Float32Array(original.length);new Uint32Array(copy.buffer).set(new Uint32Array(original.buffer,original.byteOffset,original.length));
    const appended=[],edges=new Map(),out=[],outRanges=[];
    // The original height finite difference sampled the low side for normals
    // within 15 cm of the seam. Replace only that local upper-surface normal.
    let normals=0;
    for(let i=0;i<part.vertices;i++){
     const [s,w]=locals[i],k=i*8;
     if(s<0||s>.22||Math.abs(w)>frame.half+1||Math.abs(original[k+1]-apronHeight(s,w)-.065)>.03)continue;
     copy.set(normal(frame,original[k],original[k+2]),k+3);normals++;
    }
    const row=i=>i<part.vertices?copy.subarray(i*8,i*8+8):appended[i-part.vertices];
    function seam(a,b){
     const key=a<b?a+':'+b:b+':'+a;if(edges.has(key))return edges.get(key);
     const [sa,wa]=locals[a],[sb,wb]=locals[b],t=sa/(sa-sb),w=wa+(wb-wa)*t,[x,z]=frame.world(0,w);
     const vertex=Float32Array.from([x,apronHeight(0,w)+.065,z,...normal(frame,x,z),x/8,z/8]);
     const id=part.vertices+appended.length;appended.push(vertex);edges.set(key,id);return id;
    }
    let rangeIndex=0,range=part.ranges?.[0]?.slice(),lastRangeEnd=0,removedSlivers=0;
    function append(a,b,c){
     const p=row(a),q=row(b),r=row(c);
     const cy=(q[2]-p[2])*(r[0]-p[0])-(q[0]-p[0])*(r[2]-p[2]);
     // Match the offline builder's Float32 upward-winding/sliver contract.
     if(Math.abs(cy)<1e-7){removedSlivers++;return;}
     if(cy<0)[b,c]=[c,b];out.push(a,b,c);
     if(range)for(const v of [p,q,r])for(let k=0;k<3;k++){
      range[1+k]=Math.min(range[1+k],Math.floor(v[k]*100)/100);
      range[4+k]=Math.max(range[4+k],Math.ceil(v[k]*100)/100);
     }
    }
    for(let i=0;i<indices.length;i+=3){
     const ids=indices.slice(i,i+3);
     if(!ids.some(v=>cap[v]))out.push(...ids);
     else{
      const polygon=[];
      for(let j=0;j<3;j++){
       const a=ids[j],b=ids[(j+1)%3];if(!cap[a])polygon.push(a);
       if(cap[a]!==cap[b])polygon.push(seam(a,b));
      }
      for(let j=1;j+1<polygon.length;j++)append(polygon[0],polygon[j],polygon[j+1]);
     }
     if(range&&i+3===part.ranges[rangeIndex][0]){
      if(out.length>lastRangeEnd){range[0]=out.length;outRanges.push(range);lastRangeEnd=out.length;}
      range=part.ranges[++rangeIndex]?.slice();
     }
    }
    if(part.ranges?.length&&rangeIndex!==part.ranges.length)throw Error('Incomplete pavement range remap');
    packed=new Float32Array(copy.length+appended.length*8);
    new Uint32Array(packed.buffer).set(new Uint32Array(copy.buffer));
    for(let i=0;i<appended.length;i++)packed.set(appended[i],copy.length+i*8);
    repairs.push({kind:part.kind,affected,addedVertices:appended.length,normals,removedSlivers,before:indices.length/3,after:out.length/3});
    indices=out;ranges=part.ranges?.length?outRanges:part.ranges;
   }
  }
  const chunk=new Uint8Array(packed.buffer,packed.byteOffset,packed.byteLength);chunks.push(chunk);
  groups.push({...part,offset,vertices:packed.length/8,indices,ranges});
  offset+=chunk.byteLength;triangles+=indices.length/3;
 }
 if(!repairs.length)return {meta,bytes,repairs};
 const output=new Uint8Array(offset);let cursor=0;
 for(const chunk of chunks){output.set(chunk,cursor);cursor+=chunk.byteLength;}
 return {meta:{...meta,groups,triangles,bytes:offset},bytes:output,repairs};
}

// Preserve both levels of the Jefferson approach, including the lower path.
// Only split the measured mixed-height triangles at the abutment plane.
export function repairMainlandLandingPavement(map,meta,bytes){
 if(meta.stride!==8||bytes.byteLength!==meta.bytes)throw Error('Unexpected pavement layout');
 const bridge=map.bridge,ux=(bridge.b[0]-bridge.a[0])/bridge.length,uz=(bridge.b[1]-bridge.a[1])/bridge.length;
 const local=(x,z)=>[(x-bridge.a[0])*ux+(z-bridge.a[1])*uz,(x-bridge.a[0])*uz-(z-bridge.a[1])*ux];
 const world=(s,w)=>[bridge.a[0]+ux*s+uz*w,bridge.a[1]+uz*s-ux*w];
 const grade=(s,w)=>2+4*smooth((s+180)/180)*(1-smooth((Math.abs(w)-13)/25));
 const normal=(x,z)=>{const h=(x,z)=>grade(...local(x,z)),step=.15,dx=(h(x+step,z)-h(x-step,z))/(2*step),dz=(h(x,z+step)-h(x,z-step))/(2*step),n=Math.hypot(dx,1,dz);return [-dx/n,1/n,-dz/n];};
 const groups=[],chunks=[],repairs=[];let offset=0,triangles=0;
 for(const part of meta.groups){
  const raw=new Float32Array(bytes.buffer,bytes.byteOffset+part.offset,part.vertices*8);
  let packed=raw,indices=part.indices,ranges=part.ranges;
  if(part.kind==='asphalt'||part.kind==='concrete'){
   const coords=Array.from({length:part.vertices},(_,i)=>local(raw[i*8],raw[i*8+2]));
   const mixed=new Set(),touched=new Set();
   for(let i=0;i<indices.length;i+=3){
    const ids=indices.slice(i,i+3),points=ids.map(v=>[...coords[v],raw[v*8+1]]);
    if(Math.max(...points.map(q=>q[0]))<-5||Math.min(...points.map(q=>q[0]))>5||Math.min(...points.map(q=>Math.abs(q[1])))>18||Math.max(...points.map(q=>q[2]))-Math.min(...points.map(q=>q[2]))<=2)continue;
    if(!points.every(([s,w,y])=>Math.abs(s)<1&&Math.abs(w)<14&&(s<0?y>5.9:Math.abs(y-2.065)<.01)))throw Error('Unexpected Jefferson abutment pavement adjacency');
    if(!points.some(q=>q[0]<0)||!points.some(q=>q[0]>=0))throw Error('Unexpected Jefferson pavement level');
    mixed.add(i);ids.forEach(v=>touched.add(v));
   }
   if(mixed.size){
    const copy=new Float32Array(raw.length);new Uint32Array(copy.buffer).set(new Uint32Array(raw.buffer,raw.byteOffset,raw.length));
    let normals=0;for(const id of touched){const [s]=coords[id],k=id*8;if(Math.abs(s)>.22)continue;copy.set(s<0?normal(raw[k],raw[k+2]):[0,1,0],k+3);normals++;}
    const appended=[],edges=new Map(),out=[],outRanges=[];
    const row=i=>i<part.vertices?copy.subarray(i*8,i*8+8):appended[i-part.vertices];
    function seam(a,b,upper){
     const key=(a<b?a+':'+b:b+':'+a)+':'+upper;
     if(edges.has(key))return edges.get(key);
     const [sa,wa]=coords[a],[sb,wb]=coords[b],t=sa/(sa-sb),w=wa+(wb-wa)*t,[x,z]=world(0,w);
     const vertex=Float32Array.from([x,(upper?grade(0,w):2)+.065,z,...(upper?normal(x,z):[0,1,0]),x/8,z/8]);
     const id=part.vertices+appended.length;appended.push(vertex);edges.set(key,id);return id;
    }
    let rangeIndex=0,range=part.ranges?.[0]?.slice(),lastRangeEnd=0,slivers=0,maxAreaError=0;
    const projected=(a,b,c)=>{const p=row(a),q=row(b),r=row(c);return (q[2]-p[2])*(r[0]-p[0])-(q[0]-p[0])*(r[2]-p[2]);};
    function append(a,b,c){
     const cy=projected(a,b,c);
     if(Math.abs(cy)<1e-7){slivers++;return 0;}
     if(cy<0)[b,c]=[c,b];out.push(a,b,c);
     if(range)for(const id of [a,b,c]){const v=row(id);for(let k=0;k<3;k++){range[1+k]=Math.min(range[1+k],Math.floor(v[k]*100)/100);range[4+k]=Math.max(range[4+k],Math.ceil(v[k]*100)/100);}}
     return Math.abs(cy)/2;
    }
    for(let i=0;i<indices.length;i+=3){
     const ids=indices.slice(i,i+3);
     if(!mixed.has(i))out.push(...ids);
     else{
      let area=0;
      for(const upper of [true,false]){
       const belongs=id=>upper?coords[id][0]<0:coords[id][0]>=0,polygon=[];
       for(let j=0;j<3;j++){const a=ids[j],b=ids[(j+1)%3];if(belongs(a))polygon.push(a);if(belongs(a)!==belongs(b))polygon.push(seam(a,b,upper));}
       for(let j=1;j+1<polygon.length;j++)area+=append(polygon[0],polygon[j],polygon[j+1]);
      }
      const error=Math.abs(area-Math.abs(projected(...ids))/2);maxAreaError=Math.max(maxAreaError,error);
      if(error>.001)throw Error('Jefferson pavement projected area changed');
     }
     if(range&&i+3===part.ranges[rangeIndex][0]){
      if(out.length>lastRangeEnd){range[0]=out.length;outRanges.push(range);lastRangeEnd=out.length;}
      range=part.ranges[++rangeIndex]?.slice();
     }
    }
    if(part.ranges?.length&&rangeIndex!==part.ranges.length)throw Error('Incomplete Jefferson pavement ranges');
    packed=new Float32Array(copy.length+appended.length*8);new Uint32Array(packed.buffer).set(new Uint32Array(copy.buffer));
    for(let i=0;i<appended.length;i++)packed.set(appended[i],copy.length+i*8);
    repairs.push({kind:part.kind,affected:mixed.size,addedVertices:appended.length,normals,slivers,maxAreaError,before:indices.length/3,after:out.length/3});
    indices=out;ranges=part.ranges?.length?outRanges:part.ranges;
   }
  }
  const chunk=new Uint8Array(packed.buffer,packed.byteOffset,packed.byteLength);chunks.push(chunk);
  groups.push({...part,offset,vertices:packed.length/8,indices,ranges});offset+=chunk.byteLength;triangles+=indices.length/3;
 }
 if(!repairs.length)return {meta,bytes,repairs};
 const output=new Uint8Array(offset);let cursor=0;for(const chunk of chunks){output.set(chunk,cursor);cursor+=chunk.byteLength;}
 return {meta:{...meta,groups,triangles,bytes:offset},bytes:output,repairs};
}
