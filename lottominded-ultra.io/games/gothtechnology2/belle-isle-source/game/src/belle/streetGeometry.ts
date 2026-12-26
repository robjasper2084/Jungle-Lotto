import * as T from 'three';
import type {StreetBox} from './streetPlan.ts';
import {CURB_PROFILE} from './curbProfile.ts';

/** Index the stock templates by the exact position and normal bits. Preserve
 * the non-indexed triangle order and every discontinuity at a hard edge. */
function streetTemplate(geometry:T.BufferGeometry,topOnly=false){
 const position=geometry.attributes.position,normal=geometry.attributes.normal;
 if(!(position instanceof T.BufferAttribute)||!(normal instanceof T.BufferAttribute))
  throw Error('Street templates require packed vertex attributes');
 const bits=(attribute:T.BufferAttribute)=>new Uint32Array(attribute.array.buffer,attribute.array.byteOffset,attribute.array.length);
 const positionBits=bits(position),normalBits=bits(normal),vertices:number[]=[],indices:number[]=[];
 const seen=new Map<string,number>();
 for(let i=0;i<position.count;i++){
  if(topOnly&&normal.getY(i)<.5)continue;
  const j=i*3;
  const key=[positionBits[j],positionBits[j+1],positionBits[j+2],normalBits[j],normalBits[j+1],normalBits[j+2]].join(',');
  let index=seen.get(key);
  if(index===undefined){index=vertices.length;seen.set(key,index);vertices.push(i);}
  indices.push(index);
 }
 return {position,normal,vertices,indices};
}

export type StreetTile={
 key:string;m:StreetBox['material'];p:Float32Array;n:Float32Array;indices:Uint16Array|Uint32Array;
 sphere:number[];
};

export function streetGeometry(tile:StreetTile){
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.BufferAttribute(tile.p,3));
 g.setAttribute('normal',new T.BufferAttribute(tile.n,3));
 g.setIndex(new T.BufferAttribute(tile.indices,1));
 if(tile.sphere.length)g.boundingSphere=new T.Sphere(new T.Vector3().fromArray(tile.sphere),tile.sphere[3]);
 else g.computeBoundingSphere();
 return g;
}

// Preserve tile insertion and box order. Count first so a worker never holds
// growable JS copies of the entire street network alongside its final buffers.
export function buildStreetTiles(boxes:StreetBox[]){
 const unit=new T.BoxGeometry(1,1,1).toNonIndexed();
 // Chamfer the upper edges rather than making curb runs look like sharp blocks.
 const section=new T.Shape();CURB_PROFILE.forEach(([x,y],i)=>i?section.lineTo(x,y):section.moveTo(x,y));section.closePath();
 const curbUnit=new T.ExtrudeGeometry(section,{depth:1,bevelEnabled:false,steps:1});curbUnit.translate(0,0,-.5);
 const solid=streetTemplate(unit),curb=streetTemplate(curbUnit),paint=streetTemplate(unit,true);
 const groups=new Map<string,{boxes:StreetBox[];vertices:number;indices:number}>();
 const template=(b:StreetBox)=>b.h<.03?paint:b.material==='curb'&&b.h>.03?curb:solid;
 for(const b of boxes){
  const key=Math.floor(b.x/256)+','+Math.floor(b.z/256)+','+b.material;
  let group=groups.get(key);
  if(!group){group={boxes:[],vertices:0,indices:0};groups.set(key,group);}
  const shape=template(b);
  group.boxes.push(b);group.vertices+=shape.vertices.length;group.indices+=shape.indices.length;
 }
 const result:StreetTile[]=[];
 for(const [key,group] of groups){
  const p=new Float32Array(group.vertices*3),n=new Float32Array(p.length);
  // Each unique template vertex is used. Three reserves 0xffff for primitive restart.
  const indices=group.vertices>65535?new Uint32Array(group.indices):new Uint16Array(group.indices);
  let v=0,k=0;
  for(const b of group.boxes){
   const {position:pos,normal:nor,vertices,indices:source}=template(b);
   const co=Math.cos(b.yaw),si=Math.sin(b.yaw),start=v/3;
   for(const index of source)indices[k++]=start+index;
   for(const i of vertices){
    const x=pos.getX(i)*b.w,y=pos.getY(i)*b.h,z=pos.getZ(i)*b.l,nx=nor.getX(i),nz=nor.getZ(i);
    p[v]=b.x+co*x+si*z;p[v+1]=b.y+y+(b.grade||0)*z;p[v+2]=b.z-si*x+co*z;
    const ny=nor.getY(i),normalZ=nz-(b.grade||0)*ny,normalLength=Math.hypot(nx,ny,normalZ);
    n[v]=(co*nx+si*normalZ)/normalLength;n[v+1]=ny/normalLength;n[v+2]=(-si*nx+co*normalZ)/normalLength;
    v+=3;
   }
  }
  const tile:StreetTile={key,m:group.boxes[0].material,p,n,indices,sphere:[]};
  const geometry=streetGeometry(tile),sphere=geometry.boundingSphere!;
  tile.sphere=[...sphere.center.toArray(),sphere.radius];
  geometry.dispose();
  result.push(tile);
 }
 unit.dispose();curbUnit.dispose();
 return result;
}

export type StreetSource={stride:number;materials:StreetBox['material'][];data:Float32Array};
export function decodeStreetTiles({data,stride,materials}:StreetSource){
 if(!Number.isSafeInteger(stride)||stride<9||data.length%stride)throw Error('Invalid street details stride');
 const boxes:StreetBox[]=[];
 for(let i=0;i<data.length;i+=stride)boxes.push({
  x:data[i],y:data[i+1],z:data[i+2],w:data[i+3],h:data[i+4],l:data[i+5],yaw:data[i+6],material:materials[data[i+7]],grade:data[i+8]
 });
 return {tiles:buildStreetTiles(boxes),count:boxes.length};
}
