import {localViewFrustum} from './localViewFrustum.ts';
import * as T from 'three';

// End index (exclusive) and the min/max corners in local coordinates.
export type GroundRange=[number,number,number,number,number,number,number];

/** Used by the offline asset builder. Joined road polygons do not overlap. */
export function orderPavementIndices(indices:number[],position:T.BufferAttribute|T.InterleavedBufferAttribute){
 const ranges:GroundRange[]=[];
 if(indices.length<3000)return ranges;
 const point=new T.Vector3(),cellSize=192;
 const cells=new Map<string,{x:number;z:number;indices:number[];box:T.Box3}>();
 for(let i=0;i<indices.length;i+=3){
  const a=indices[i],b=indices[i+1],c=indices[i+2];
  const x=Math.floor((position.getX(a)+position.getX(b)+position.getX(c))/(3*cellSize));
  const z=Math.floor((position.getZ(a)+position.getZ(b)+position.getZ(c))/(3*cellSize));
  const key=x+','+z;let cell=cells.get(key);
  if(!cell){cell={x,z,indices:[],box:new T.Box3()};cells.set(key,cell);}
  cell.indices.push(a,b,c);
  cell.box.expandByPoint(point.fromBufferAttribute(position,a));
  cell.box.expandByPoint(point.fromBufferAttribute(position,b));
  cell.box.expandByPoint(point.fromBufferAttribute(position,c));
 }
 let offset=0;
 for(const cell of [...cells.values()].sort((a,b)=>a.z-b.z||a.x-b.x)){
  for(const i of cell.indices)indices[offset++]=i;
  const {min,max}=cell.box;
  ranges.push([offset,Math.floor(min.x*100)/100,Math.floor(min.y*100)/100,Math.floor(min.z*100)/100,
   Math.ceil(max.x*100)/100,Math.ceil(max.y*100)/100,Math.ceil(max.z*100)/100]);
 }
 return ranges;
}

/** Trim the two ends of a large static index buffer for each camera. Any
 * offscreen geometry between visible runs is left in the single draw. */
export function limitGroundDrawRange(mesh:T.Mesh,bounds?:GroundRange[],compact=false){
 const g=mesh.geometry;if(!bounds?.length||!g.index||g.groups.length||g.drawRange.start!==0||g.drawRange.count!==Infinity)return;
 const ranges=bounds.map(([end,x,y,z,hx,hy,hz],i)=>({
  start:i?bounds[i-1][0]:0,end,box:new T.Box3(new T.Vector3(x,y,z),new T.Vector3(hx,hy,hz)).expandByScalar(.02)
 }));
 function select(camera:T.Camera){
  const frustum=localViewFrustum(camera,mesh.matrixWorld);
  let first=0,last=ranges.length-1;
  while(first<=last&&!frustum.intersectsBox(ranges[first].box))first++;
  while(last>=first&&!frustum.intersectsBox(ranges[last].box))last--;
  const start=first<=last?ranges[first].start:0;
  g.setDrawRange(start,first<=last?ranges[last].end-start:0);
 }
 // Island-wide joins have many invisible cells between the first and last
 // visible cells. Reuse a compact colour index until their membership changes.
 // The original index remains authoritative for shadows and road contact.
 const source=g.index,version=source.version;
 const packed=compact&&source.count>=18000?new T.BufferAttribute(source.array.slice(),1).setUsage(T.DynamicDrawUsage):undefined;
 const flags=new Uint8Array(ranges.length);
 const slices=packed?ranges.map(r=>source.array.subarray(r.start,r.end)):undefined;
 let packedCount=0;
 function selectVisible(camera:T.Camera){
  if(!packed||!slices||g.index!==source||source.version!==version){select(camera);return;}
  const frustum=localViewFrustum(camera,mesh.matrixWorld);
  let changed=false,first=-1,end=0,visible=0;
  for(let i=0;i<ranges.length;i++){
   const range=ranges[i],inside=frustum.intersectsBox(range.box)?1:0;
   if(flags[i]!==inside){flags[i]=inside;changed=true;}
   if(!inside)continue;
   if(first<0)first=range.start;
   end=range.end;
   visible+=range.end-range.start;
  }
  if(first<0){g.setDrawRange(0,0);return;}
  // Avoid uploads when trimming just the two ends already saves most of the work.
  if(end-first-visible<9000){g.setDrawRange(first,end-first);return;}
  if(changed){
   packedCount=0;
   for(let i=0;i<slices.length;i++){
    if(!flags[i])continue;
    packed.array.set(slices[i],packedCount);
    packedCount+=slices[i].length;
   }
   packed.clearUpdateRanges();packed.addUpdateRange(0,packedCount);packed.needsUpdate=true;
  }
  g.setIndex(packed);g.setDrawRange(0,packedCount);
 }
 const before=mesh.onBeforeRender,after=mesh.onAfterRender;
 mesh.onBeforeRender=function(...args){
  before.apply(this,args);
  const [renderer,scene,camera,geometry,material]=args;
  if(!packed||geometry!==g||renderer.xr?.isPresenting||camera instanceof T.ArrayCamera||
     scene.overrideMaterial||material!==mesh.material||('displacementMap' in material&&material.displacementMap)){
   select(camera);return;
  }
  selectVisible(camera);
 };
 mesh.onAfterRender=function(...args){
  if(packed&&g.index===packed)g.setIndex(source);
  g.setDrawRange(0,Infinity);
  after.apply(this,args);
 };
 if(mesh.castShadow){
  const beforeShadow=mesh.onBeforeShadow,afterShadow=mesh.onAfterShadow;
  mesh.onBeforeShadow=function(...args){beforeShadow.apply(this,args);select(args[3]);};
  mesh.onAfterShadow=function(...args){g.setDrawRange(0,Infinity);afterShadow.apply(this,args);};
 }
}
