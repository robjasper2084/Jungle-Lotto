import * as T from 'three';
import {localViewFrustum} from './localViewFrustum.ts';

/** The rigid fixture mesh is merged in part-major order (all posts, feet,
 * arms, then shades). Test each complete lamp once, including its overhang.
 * Keep every visible triangle in its original order in a single draw. */
export function cullStreetFixtures(mesh:T.Mesh,parts:T.BufferGeometry[],lamps:number){
 const g=mesh.geometry,source=g.index;
 if(!source||!lamps||parts.length%lamps||source.count<3000||g.groups.length)return;
 const boxes=Array.from({length:lamps},()=>new T.Box3());
 const lengths:number[]=[];
 let total=0;
 for(let i=0;i<parts.length;i++){
  const part=parts[i],length=part.index?.count;
  if(!length||length%3)return;
  if(i%lamps===0)lengths.push(length);
  if(length!==lengths[lengths.length-1])return;
  total+=length;
  part.computeBoundingBox();
  boxes[i%lamps].union(part.boundingBox!);
 }
 if(total!==source.count)return;
 for(const box of boxes)box.expandByScalar(.02);
 const flags=new Uint8Array(lamps);
 const buffer=new T.BufferAttribute(source.array.slice(),1).setUsage(T.DynamicDrawUsage);
 const before=mesh.onBeforeRender,after=mesh.onAfterRender;
 let count=0,selected=false;
 mesh.onBeforeRender=function(...args){
  before.apply(this,args);
  const [renderer,scene,camera,geometry,material]=args;
  if(geometry!==g||g.index!==source||g.drawRange.start!==0||g.drawRange.count!==Infinity||
     renderer.xr.isPresenting||camera instanceof T.ArrayCamera||scene.overrideMaterial||
     material!==mesh.material||!(material instanceof T.MeshStandardMaterial)||material.displacementMap||material.wireframe)return;
  const frustum=localViewFrustum(camera,mesh.matrixWorld);
  let changed=false;
  for(let i=0;i<lamps;i++){
   const visible=frustum.intersectsBox(boxes[i])?1:0;
   if(flags[i]!==visible){flags[i]=visible;changed=true;}
  }
  // No allocation or buffer upload for repeated views of the same lamps.
  if(changed){
   let offset=0;
   count=0;
   for(const length of lengths){
    for(let i=0;i<lamps;i++,offset+=length){
     if(!flags[i])continue;
     for(let j=0;j<length;j++)buffer.array[count++]=source.array[offset+j];
    }
   }
   if(count&&count!==source.count){
    buffer.clearUpdateRanges();buffer.addUpdateRange(0,count);buffer.needsUpdate=true;
   }
  }
  if(count===source.count)return;
  selected=true;
  if(count)g.setIndex(buffer);
  g.setDrawRange(0,count);
 };
 mesh.onAfterRender=function(...args){
  if(selected){
   if(g.index===buffer)g.setIndex(source);
   g.setDrawRange(0,Infinity);selected=false;
  }
  after.apply(this,args);
 };
}
