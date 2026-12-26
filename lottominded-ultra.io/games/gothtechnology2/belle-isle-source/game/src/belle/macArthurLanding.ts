import * as T from 'three';
import type {GroundRange} from './groundDrawRange.ts';
import type {ParkMap,ParkTerrain,Point} from './terrain.ts';
import {BANK_RUN,BANK_STEPS,PIER_HALF_WIDTH,RETURN_LENGTH,WING_DEPTH,WING_END,WING_INNER,approachRise} from './macArthurGrade.ts';

/** The existing flat-land cutouts are the outer edges. No second lawn under
 * the ramp. Keep the island's central samples for the Floral Clock hill.
 * On the Detroit side the level cross-section needs only its two edges. */
export function macArthurLanding(bridge:ParkMap['bridge'],terrain:Pick<ParkTerrain,'height'>,island:boolean){
 const ux=(bridge.b[0]-bridge.a[0])/bridge.length,uz=(bridge.b[1]-bridge.a[1])/bridge.length;
 const origin=island?bridge.b:bridge.a,inland=island?1:-1;
 const world=(distance:number,w:number):Point=>[origin[0]+ux*distance*inland+uz*w,origin[1]+uz*distance*inland-ux*w];
 const shoulder=[13,...Array.from({length:19},(_,i)=>WING_INNER+i*(WING_END-WING_INNER)/18),
  ...Array.from({length:8},(_,i)=>WING_END+(i+1)*1.5)];
 const crown=island?Array.from({length:11},(_,i)=>-13+(i+1)*26/12):[];
 const widths=[...shoulder.map(w=>-w).reverse(),...crown,...shoulder];
 const depth=island?110:180,rows=40;
 const distances=Array.from({length:BANK_STEPS},(_,i)=>-BANK_RUN*(BANK_STEPS-i)/BANK_STEPS);
 for(let i=0;i<=16;i++)distances.push(i*RETURN_LENGTH/16);
 for(let i=1;i<=rows;i++)if(depth*i/rows>RETURN_LENGTH)distances.push(depth*i/rows);
 if(!island)distances.reverse();
 const vertices:number[]=[],uv:number[]=[],indices:number[]=[],ranges:GroundRange[]=[];
 const box=new T.Box3(),point=new T.Vector3();
 let previous:number[]=[],start=0;
 for(let j=0;j<distances.length;j++){
  const d=distances[j],row:number[]=[];
  for(let i=0;i<widths.length;i++){
   const w=widths[i],side=Math.abs(w);
   // Only the two cutouts beside the pier extend under the span. Share
   // the entire seam row, including the corner vertices of the cheek.
   if(d<0&&(side<WING_INNER||side>WING_END))continue;
   const [x,z]=world(d,w);
   const y=d<=0?2+approachRise(d,w,island):d===depth||side===38?2:terrain.height(x,z);
   row[i]=vertices.length/3;
   vertices.push(Math.fround(x),Math.fround(y),Math.fround(z));uv.push(x/8,z/8);
   if(row[i-1]!==undefined&&previous[i]!==undefined&&previous[i-1]!==undefined){
    indices.push(row[i],previous[i-1],row[i-1],row[i],previous[i],previous[i-1]);
   }
  }
  previous=row;
  // Keep short contiguous strips in the one grass draw. Bound only the
  // indexed triangles, since the first rows no longer span the full width.
  if(j>0&&(j%8===0||j===distances.length-1)){
   box.makeEmpty();
   for(let i=start;i<indices.length;i++)box.expandByPoint(point.fromArray(vertices,3*indices[i]));
   const {min,max}=box;
   start=indices.length;ranges.push([start,min.x,min.y,min.z,max.x,max.y,max.z]);
  }
 }
 const ground=geometry(vertices,uv,indices);
 // Return the narrow stone cheeks along the inside of each bank. The
 // outside top edge shares every hill station. The mitred inside corner
 // leaves the existing chain-link fence and the low route in place.
 const wings=[-1,1].map(sign=>{
  const positions:number[]=[],tex:number[]=[],faces:number[]=[];
  const inner=WING_INNER-WING_DEPTH;
  const section=(d:number,w:number,offset:number)=>{
   const h=2+approachRise(d,w,island);
   const top=world(d,sign*w),face=world(d-offset,sign*Math.min(w,inner));
   return {top:[top[0],h,top[1]],lip:[face[0],h,face[1]],foot:[face[0],2,face[1]]};
  };
  let last=section(0,PIER_HALF_WIDTH,WING_DEPTH);
  for(let i=0;i<=BANK_STEPS;i++){
   const d=-BANK_RUN*i/BANK_STEPS,next=section(d,WING_INNER,i===0?WING_DEPTH:0);
   const k=positions.length/3;
   positions.push(...last.foot,...last.lip,...next.foot,...next.lip,
    ...last.lip,...last.top,...next.lip,...next.top);
   const u=i===0?0:(WING_INNER-PIER_HALF_WIDTH-d-BANK_RUN/BANK_STEPS)/4;
   const v=(WING_INNER-PIER_HALF_WIDTH-d)/4;
   tex.push(u,0,u,last.lip[1]/4-.5,v,0,v,next.lip[1]/4-.5,u,0,u,WING_DEPTH/4,v,0,v,WING_DEPTH/4);
   const triangle=(a:number,b:number,c:number)=>{
    if(sign===inland)faces.push(k+a,k+b,k+c);else faces.push(k+a,k+c,k+b);
   };
   triangle(0,1,2);
   if(i<BANK_STEPS)triangle(2,1,3);
   triangle(4,5,6);triangle(6,5,7);
   last=next;
  }
  return geometry(positions,tex,faces);
 });
 return {ground,wings,ranges};
}

function geometry(position:number[],uv:number[],indices:number[]){
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.Float32BufferAttribute(position,3));
 g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
 g.setIndex(indices);
 g.computeVertexNormals();
 return g;
}
