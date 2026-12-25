import * as T from 'three';
import type {GroundRange} from './groundDrawRange.ts';
import type {ParkMap,ParkTerrain,Point} from './terrain.ts';
import {PIER_HALF_WIDTH,RETURN_LENGTH,WING_DEPTH,WING_END,wingRise} from './macArthurGrade.ts';

/** The existing flat-land cutouts are the outer edges. No second lawn under
 * the ramp. Keep the island's central samples for the Floral Clock hill.
 * On the Detroit side the level cross-section needs only its two edges. */
export function macArthurLanding(bridge:ParkMap['bridge'],terrain:Pick<ParkTerrain,'height'>,island:boolean){
 const ux=(bridge.b[0]-bridge.a[0])/bridge.length,uz=(bridge.b[1]-bridge.a[1])/bridge.length;
 const origin=island?bridge.b:bridge.a,inland=island?1:-1;
 const world=(distance:number,w:number):Point=>[origin[0]+ux*distance*inland+uz*w,origin[1]+uz*distance*inland-ux*w];
 const shoulder=[...Array.from({length:14},(_,i)=>13+i),...Array.from({length:8},(_,i)=>WING_END+(i+1)*1.5)];
 const crown=island?Array.from({length:11},(_,i)=>-13+(i+1)*26/12):[];
 const widths=[...shoulder.map(w=>-w).reverse(),...crown,...shoulder];
 const depth=island?110:180,rows=40,cols=widths.length-1;
 const distances=[...Array.from({length:16},(_,i)=>i*RETURN_LENGTH/16),RETURN_LENGTH];
 // Keep every existing longitudinal station inland of the return.
 for(let i=1;i<=rows;i++)if(depth*i/rows>RETURN_LENGTH)distances.push(depth*i/rows);
 if(!island)distances.reverse();
 const vertices:number[]=[],uv:number[]=[],indices:number[]=[];
 for(let j=0;j<distances.length;j++)for(let i=0;i<=cols;i++){
  const d=distances[j],w=widths[i],[x,z]=world(d,w);
  const y=d===0?2+wingRise(w):d===depth||i===0||i===cols?2:terrain.height(x,z);
  vertices.push(x,y,z);uv.push(x/8,z/8);
  if(j&&i){const k=j*(cols+1)+i;indices.push(k,k-cols-2,k-1,k,k-cols-1,k-cols-2);}
 }
 const ground=geometry(vertices,uv,indices);
 // Index order is longitudinal. Bound short, contiguous strips using the
 // actual Float32 vertices (including the shared end rows) so every camera
 // can trim work outside its frustum with no extra materials or draw calls.
 const ranges:GroundRange[]=[];
 const p=ground.getAttribute('position'),box=new T.Box3(),point=new T.Vector3();
 for(let j=0;j<distances.length;j++){
  for(let i=0;i<=cols;i++)box.expandByPoint(point.fromBufferAttribute(p,j*(cols+1)+i));
  if(j>0&&(j%8===0||j===distances.length-1)){
   const {min,max}=box;
   ranges.push([j*cols*6,min.x,min.y,min.z,max.x,max.y,max.z]);
   box.makeEmpty();
   for(let i=0;i<=cols;i++)box.expandByPoint(point.fromBufferAttribute(p,j*(cols+1)+i));
  }
 }
 // The model's 24.4 m end pier leaves 80 cm behind either sidewalk.
 // Key the wings into its two sides. A battered wall and projecting coping
 // retain the fill down to the lower trail. No grass faces below the grade.
 const wings=[-1,1].map(sign=>{
  const positions:number[]=[],tex:number[]=[],faces:number[]=[];
  const stations=[PIER_HALF_WIDTH,...shoulder.filter(w=>w<=WING_END)];
  for(let i=0;i<stations.length;i++){
   const width=stations[i],rise=wingRise(width),scale=Math.min(1,rise/.5);
   const profile=[[WING_DEPTH,0],[.14,rise-.24*scale],[WING_DEPTH,rise-.18*scale],
    [WING_DEPTH,rise-.055*scale],[.18,rise],[0,rise]];
   for(let j=0;j<profile.length-1;j++){
    const k=positions.length/3;
    for(const [out,h] of [profile[j],profile[j+1]]){
     const [x,z]=world(-out*scale,sign*width);
     positions.push(x,2+h,z);tex.push(width/4,(2+h+out*scale)/4);
    }
    // Separate bevel normals. At the toe the entire cross-section tapers to
    // one point, so omit the second, zero-area triangle from each strip.
    if(i>0){
     const prev=k-2*(profile.length-1);
     if(sign===inland){
      faces.push(prev,prev+1,k);
      if(rise>0)faces.push(k,prev+1,k+1);
     }else{
      faces.push(prev,k,prev+1);
      if(rise>0)faces.push(k,k+1,prev+1);
     }
    }
   }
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
