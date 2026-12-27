import * as T from 'three';
import {addFingerCurl} from './hoverGrip.ts';

type Grip={elbow:T.Bone;wrist:T.Bone;side:number;index:number;toGrip:T.Matrix4;weight:(i:number)=>number};

/** Refit the end of each sleeve once. The original seated skin has a
 * single hand bone per side and no articulated digits. The new vertices
 * share that bone, the suit's original UV atlas and its single draw. */
export function fitHoverHands(mesh:T.SkinnedMesh,grips:Grip[]){
 const g=mesh.geometry,source=g.attributes;
 const positions:number[]=[],normals:number[]=[],uv:number[]=[],indices:number[]=[],joints:number[]=[],weights:number[]=[],colors:number[]=[];
 const keep=new Map<number,number>();
 const p=new T.Vector3();
 // Keep the original jacket including all vertices on its elbow seam.
 // Cut before the stretched strip which previously connected the palm.
 const count=source.position.count;
 const removed=new Uint8Array(count);
 for(let i=0;i<count;i++)for(const grip of grips)if(grip.weight(i)>.34)removed[i]=1;
 // Tailor the last part of each sleeve in the seated pose. The two
 // sides have different bind axes. Blend the jacket down to the wrist
 // instead of preserving the open, offset cuff of the scanned surface.
 mesh.updateMatrixWorld(true);
 const radial=new T.Vector3(),point=new T.Vector3();
 const sleeve=new Map<number,{point:T.Vector3;joint:number}>();
 for(const {side,elbow,wrist} of grips){
  const end=wrist.getWorldPosition(new T.Vector3());
  const axis=elbow.getWorldPosition(new T.Vector3()).sub(end).normalize();
  const joint=mesh.skeleton.bones.indexOf(elbow);
  const toBind=mesh.bindMatrix.clone().invert().multiply(mesh.skeleton.boneInverses[joint].clone().invert()).multiply(elbow.matrixWorld.clone().invert());
  for(let i=0;i<count;i++){
   if(removed[i]||side*source.position.getX(i)<0)continue;
   mesh.getVertexPosition(i,point).applyMatrix4(mesh.matrixWorld).sub(end);
   const along=point.dot(axis);
   if(along>.127)continue;
   radial.copy(point).addScaledVector(axis,-along);
   const taper=1-T.MathUtils.smoothstep(along,.008,.127);
   const radius=T.MathUtils.lerp(radial.length(),.035+.10*Math.max(0,along),taper);
   const centre=Math.max(.001,along);
   point.copy(end).addScaledVector(axis,centre).add(radial.setLength(radius));
   sleeve.set(i,{point:point.clone().applyMatrix4(toBind),joint});
  }
 }
 const raw=g.index;
 for(let i=0;i<(raw?.count??count);i+=3){
  const tri=[0,1,2].map(j=>raw?raw.getX(i+j):i+j);
  if(tri.some(v=>removed[v]))continue;
  for(const v of tri){
   if(!keep.has(v)){
    keep.set(v,positions.length/3);
    const fit=sleeve.get(v);
    for(let j=0;j<3;j++){
     positions.push(fit?fit.point.getComponent(j):source.position.getComponent(v,j));normals.push(source.normal.getComponent(v,j));colors.push(source.color.getComponent(v,j));
    }
    uv.push(source.uv.getX(v),source.uv.getY(v));
    for(let j=0;j<4;j++){
     joints.push(fit?fit.joint:source.skinIndex.getComponent(v,j));weights.push(fit?Number(j===0):source.skinWeight.getComponent(v,j));
    }
   }
   indices.push(keep.get(v)!);
  }
 }
 const ends=grips.map(({side,index,toGrip})=>{
  const fromGrip=toGrip.clone().invert();
  // Dimensions are in millimetres before the exported bike scale of .75.
  // The ungloved rider samples the existing hand texture. The uniform
  // enables the same per-vertex tint used by the police riding gloves.
  function vertex(x:number,y:number,z:number,tone:number,cloth=false){
   p.set(x+(cloth?0:side*10*T.MathUtils.smoothstep(z,-158,-84)),y,z).multiplyScalar(.001).applyMatrix4(fromGrip);
   positions.push(p.x,p.y,p.z);
   joints.push(index,0,0,0);weights.push(1,0,0,0);
   if(cloth){uv.push(.0909+.005*tone,.2327);colors.push(1,1,1);}
   else{const shade=T.MathUtils.clamp(tone,0,1);
    uv.push(.879+.011*shade+.002*Math.sin(.04*x),.377-.015*shade+.002*Math.sin(.095*z));
    colors.push(.033,.117,.26);}
  }
  function loft(rows:number,n:number,ring:(row:number,c:number,s:number)=>void){
   const base=positions.length/3;
   for(let r=0;r<rows;r++)for(let k=0;k<n;k++){
    const a=k*2*Math.PI/n;
    ring(r,Math.cos(a),Math.sin(a));
    if(!r)continue;
    const i=base+r*n+k,j=base+r*n+(k+1)%n;
    indices.push(i-n,j-n,i,j-n,j,i);
   }
   const end=base+(rows-1)*n;
   for(let i=1;i<n-1;i++)indices.push(base,base+i+1,base+i,end,end+i,end+i+1);
  }
  // Tapered cuff overlaps the original jacket as the throttle rotates.
  const cuff=[[-221,57,52,27],[-191,60,53,25],[-174,60,55,23],[-170,60,55,23],[-164,58,53,22],[-153,55,50,21],
   [-148,55,50,21],[-144,53,48,21],[-141,48,42,21]];
  loft(cuff.length,20,(i,c,s)=>{
   const [z,w,h,y]=cuff[i];
   vertex(c*w,y+h*s,z,i%2,true);
  });
  const palm=[[-173,39,31,21],[-145,41,33,22],[-126,43,31,24],[-106,48,31,28],
   [-87,54,30,30],[-65,61,29,32],[-41,64,26,34],[-20,63,22,37],[-6,60,17,39],[4,54,12,39]];
  loft(palm.length,40,(i,c,s)=>{
   const [z,w,h,y]=palm[i];
   const round=(x:number)=>Math.sign(x)*Math.abs(x)**.78;
   // Extensor tendons fan from the wrist toward the knuckle heads.
   const x=round(c)*w,ref=x/(1-.36*T.MathUtils.clamp(-z/130,0,1));
   const ridge=Math.pow(Math.max(0,-Math.cos(ref*Math.PI/16)),2)*Math.max(0,s)*Math.min(1,i/4);
   vertex(x,y+h*round(s)+ridge*2.4,z,.27+.18*s+.11*Math.sin(i*.9)+ridge*.2);
  });
  // Opposed thumb curls below the inside of the rubber sleeve.
  const thumb=[[-35,26,-112,19],[-48,19,-91,23],[-59,11,-74,21],[-65,-1,-58,19],
   [-64,-15,-43,17],[-56,-27,-31,16],[-43,-34,-20,15],[-32,-37,-13,14],
   [-20,-38,-9,11],[-15,-38,-7,6],[-13,-38,-6,1]];
  const path=thumb.map(([x,y,z])=>new T.Vector3(x*side,y,z));
  const tangent=new T.Vector3(),across=new T.Vector3(),up=new T.Vector3(),axis=new T.Vector3(1,0,0);
  loft(path.length,14,(i,c,s)=>{
   tangent.subVectors(path[Math.min(i+1,path.length-1)],path[Math.max(i-1,0)]).normalize();
   up.crossVectors(tangent,axis).normalize();across.crossVectors(up,tangent);
   const radius=thumb[i][3];
   p.copy(path[i]).addScaledVector(across,c*radius).addScaledVector(up,s*radius);
   vertex(p.x,p.y,p.z,i>=7&&s<-.6?.95:.35+.19*s);
  });
  const start=positions.length/3;
  // Each finger has a distinct reach, raised knuckle, tapered pads,
  // crease at each joint and a rounded tip. Keep the inner radius on
  // the 22 mm bar as the lever morph closes around it.
  const angles=[-.77,-.52,-.24,.02,.23,.55,.81,1.04,1.25,1.40,1.53,1.68,1.95,2.16,2.27,2.4,2.68,2.92,3.06,3.14,3.19];
  const radii=[16,17,17,18,17,16,15,15,15,15.3,14,14.7,14,13,12.6,13,12.5,11,8,5,1];
  for(let f=0;f<4;f++){
   const reach=[1,1.06,1.02,.88][f],size=[1,1,.96,.88][f];
   loft(angles.length,14,(i,c,s)=>{
    const a=angles[i]*reach,r=radii[i]*size;
    const x=side*((f-1.5)*31.5+(f===3?1:0)-(f-.5)*.9*Math.sin(a));
    const lift=i<5?[2,4,7,6,2][i]:0;
    const dist=23.5+radii[Math.min(i,16)]*size+lift+s*r;
    const nail=i>=15&&i<=18&&s>.66;
    const tone=nail?.95:i===10||i===14?0:.32+.16*s+.17*Math.cos(i*.74);
    vertex(x+c*r*.92,Math.cos(a)*dist,Math.sin(a)*dist,tone);
   });
  }
  return {side,toGrip,start,end:positions.length/3};
 });
 g.setIndex(indices);
 g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
 g.setAttribute('skinIndex',new T.Uint16BufferAttribute(joints,4));
 g.setAttribute('skinWeight',new T.Float32BufferAttribute(weights,4));
 g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
 g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
 g.deleteAttribute('normal');g.computeVertexNormals();
 // Preserve the smooth authored shading across the shared elbow boundary.
 const normal=g.attributes.normal;
 for(const [v,i] of keep)if(!sleeve.has(v))normal.setXYZ(i,normals[3*i],normals[3*i+1],normals[3*i+2]);
 g.computeBoundingSphere();g.computeBoundingBox();
 for(const {side,toGrip,start,end} of ends)addFingerCurl(mesh,side>0?'right':'left',toGrip,i=>i>=start&&i<end?1:0);
}
