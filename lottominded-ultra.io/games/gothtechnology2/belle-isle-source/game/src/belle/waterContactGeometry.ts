import * as T from 'three';
import {WATER_CELL,type DisplayedWaterSurface} from './displayedWater.ts';
/** Grid-aligned ambient foam uses the exact existing river triangle topology.
 * Its shader can displace grid vertices directly, with no approximate wave
 * plane, render target, new sampler, or per-frame geometry allocation. */
export class WaterWakeGrid{
 readonly geometry=new T.BufferGeometry();private positions:Float32Array;private indices:Uint32Array;private key='';
 readonly capacity:number;
 constructor(length:number,breadth:number,adaptive=false){
  const side=Math.ceil(Math.hypot(length,breadth)/((adaptive?.64:1)*WATER_CELL))+4;this.capacity=side*side;
  this.positions=new Float32Array(this.capacity*3);this.indices=new Uint32Array((side-1)*(side-1)*6);
  this.geometry.setAttribute('position',new T.BufferAttribute(this.positions,3).setUsage(T.DynamicDrawUsage));this.geometry.setIndex(new T.BufferAttribute(this.indices,1).setUsage(T.DynamicDrawUsage));this.geometry.setDrawRange(0,0);
 }
 private columns=0;
 private rows=0;
 private updateTopology(cols:number,rows:number){
  // Translation changes the positions only. A flat quad uses the same
  // winding and diagonal as the smallest displaced patch.
  if(cols===this.columns&&rows===this.rows)return;
  let count=0;
  for(let row=0;row<rows-1;row++)for(let col=0;col<cols-1;col++){
   const a=row*cols+col,b=a+cols;
   this.indices[count++]=a;this.indices[count++]=b;this.indices[count++]=a+1;
   this.indices[count++]=a+1;this.indices[count++]=b;this.indices[count++]=b+1;
  }
  this.columns=cols;this.rows=rows;
  this.geometry.setDrawRange(0,count);
  const index=this.geometry.getIndex()!;
  index.clearUpdateRanges();index.addUpdateRange(0,count);index.needsUpdate=true;
 }
 update(x:number,z:number,heading:number,length:number,breadth:number,surface:DisplayedWaterSurface){
  const frame=surface.snapshot(),scale=frame.scale??1,cell=WATER_CELL*scale,s=Math.sin(heading),c=Math.cos(heading),half=breadth*.5;
  const xa=x+c*half,xb=x-c*half,za=z-s*half,zb=z+s*half,dx=s*length,dz=c*length;
  const minX=Math.min(xa,xb,xa-dx,xb-dx),maxX=Math.max(xa,xb,xa-dx,xb-dx),minZ=Math.min(za,zb,za-dz,zb-dz),maxZ=Math.max(za,zb,za-dz,zb-dz);
  const flat=frame.flat||maxX<frame.centreX-198*scale||minX>frame.centreX+198*scale||maxZ<frame.centreZ-198*scale||minZ>frame.centreZ+198*scale;
  let used=4;
  if(flat){
   const key='flat:'+minX+','+maxX+','+minZ+','+maxZ;if(key===this.key)return;this.key=key;
   this.positions.set([minX,.012,minZ,maxX,.012,minZ,minX,.012,maxZ,maxX,.012,maxZ]);this.updateTopology(2,2);
  }else{
   const ox=frame.centreX-200*scale,oz=frame.centreZ-200*scale,ix=Math.floor((minX-ox)/cell),iz=Math.floor((minZ-oz)/cell);
   const cols=Math.ceil((maxX-ox)/cell)-ix+1,rows=Math.ceil((maxZ-oz)/cell)-iz+1;
   used=cols*rows;
   const key=[ox,oz,cell,ix,iz,cols,rows].join(',');if(key===this.key)return;this.key=key;
   if(cols*rows>this.capacity)throw Error('Ambient wake exceeds its fixed contact grid');
   for(let row=0;row<rows;row++)for(let col=0;col<cols;col++){const k=(row*cols+col)*3;this.positions[k]=ox+(ix+col)*cell;this.positions[k+1]=.012;this.positions[k+2]=oz+(iz+row)*cell;}
   this.updateTopology(cols,rows);
  }
  const position=this.geometry.getAttribute('position') as T.BufferAttribute;
  position.clearUpdateRanges();position.addUpdateRange(0,used*3);position.needsUpdate=true;
 }
}

/** X, Z, U, V and opacity. Each wake triangle is clipped into the actual
 * water triangles before height sampling, so interpolation cannot cut through
 * a crest or bridge above a trough. Buffers and clipping scratch stay bounded. */
export type ContactVertex=readonly[number,number,number,number,number];
export class WaterContactStrip{
 readonly geometry=new T.BufferGeometry();readonly capacity:number;
 private positions:Float32Array;private uv:Float32Array;private alpha:Float32Array;
 private first=new Float64Array(16*5);private second=new Float64Array(16*5);private polygon=new Float64Array(16*5);
 private surface?:DisplayedWaterSurface;private vertices=0;private omitted=0;
 constructor(triangles=8192){
  this.capacity=triangles;this.positions=new Float32Array(triangles*9);this.uv=new Float32Array(triangles*6);this.alpha=new Float32Array(triangles*3);
  this.geometry.setAttribute('position',new T.BufferAttribute(this.positions,3).setUsage(T.DynamicDrawUsage));this.geometry.setAttribute('uv',new T.BufferAttribute(this.uv,2).setUsage(T.DynamicDrawUsage));this.geometry.setAttribute('opacity',new T.BufferAttribute(this.alpha,1).setUsage(T.DynamicDrawUsage));this.geometry.setDrawRange(0,0);
 }
 begin(surface:DisplayedWaterSurface){this.surface=surface;this.vertices=0;this.omitted=0;}
 private clip(input:Float64Array,count:number,output:Float64Array,a:number,b:number,offset:number){
  let n=0;
  for(let i=0;i<count;i++){
   const p=((i+count-1)%count)*5,q=i*5,dp=a*input[p]+b*input[p+1]+offset,dq=a*input[q]+b*input[q+1]+offset,ip=dp>=-1e-9,iq=dq>=-1e-9;
   if(ip!==iq){const t=dp/(dp-dq);for(let k=0;k<5;k++)output[n*5+k]=input[p+k]+(input[q+k]-input[p+k])*t;n++;}
   if(iq){for(let k=0;k<5;k++)output[n*5+k]=input[q+k];n++;}
  }
  return n;
 }
 private emit(polygon:Float64Array,count:number){
  const surface=this.surface!;
  for(let i=1;i<count-1;i++){
   const a=0,b=i*5,c=(i+1)*5;
   if(Math.abs((polygon[b]-polygon[a])*(polygon[c+1]-polygon[a+1])-(polygon[b+1]-polygon[a+1])*(polygon[c]-polygon[a]))<1e-10)continue;
   if(this.vertices+3>this.capacity*3){this.omitted++;continue;}
   for(let vertex=0;vertex<3;vertex++){const k=vertex===0?a:vertex===1?b:c,n=this.vertices++,x=polygon[k],z=polygon[k+1];this.positions[n*3]=x;this.positions[n*3+1]=surface.height(x,z)+.012;this.positions[n*3+2]=z;this.uv[n*2]=polygon[k+2];this.uv[n*2+1]=polygon[k+3];this.alpha[n]=polygon[k+4];}
  }
 }
 triangle(a:ContactVertex,b:ContactVertex,c:ContactVertex){
  const surface=this.surface!;if(!surface)throw Error('Begin a contact strip before adding faces');
  this.polygon.set(a,0);this.polygon.set(b,5);this.polygon.set(c,10);
  const frame=surface.snapshot(),scale=frame.scale??1,cell=WATER_CELL*scale,minX=Math.min(a[0],b[0],c[0]),maxX=Math.max(a[0],b[0],c[0]),minZ=Math.min(a[1],b[1],c[1]),maxZ=Math.max(a[1],b[1],c[1]);
  const level=surface.datum(a[0],a[1]);
  // A trailing ribbon cannot span the dry elevation change between river and
  // lagoon. Terrain depth also rejects foam below actual banks and piers.
  if(surface.datum(b[0],b[1])!==level||surface.datum(c[0],c[1])!==level)return;
  if(frame.flat||level===1.05||maxX<frame.centreX-198*scale||minX>frame.centreX+198*scale||maxZ<frame.centreZ-198*scale||minZ>frame.centreZ+198*scale){this.emit(this.polygon,3);return;}
  const ox=frame.centreX-200*scale,oz=frame.centreZ-200*scale;
  for(let iz=Math.floor((minZ-oz)/cell);iz<=Math.floor((maxZ-oz)/cell);iz++)for(let ix=Math.floor((minX-ox)/cell);ix<=Math.floor((maxX-ox)/cell);ix++){
   const x=ox+ix*cell,z=oz+iz*cell;
   let n=this.clip(this.polygon,3,this.first,1,0,-x);if(n<3)continue;
   n=this.clip(this.first,n,this.second,-1,0,x+cell);if(n<3)continue;
   n=this.clip(this.second,n,this.first,0,1,-z);if(n<3)continue;
   n=this.clip(this.first,n,this.second,0,-1,z+cell);if(n<3)continue;
   const low=this.clip(this.second,n,this.first,-1,-1,x+z+cell);if(low>=3)this.emit(this.first,low);
   const high=this.clip(this.second,n,this.first,1,1,-x-z-cell);if(high>=3)this.emit(this.first,high);
  }
 }
 finish(){this.geometry.setDrawRange(0,this.vertices);if(this.vertices)for(const name of ['position','uv','opacity']){const attr=this.geometry.getAttribute(name) as T.BufferAttribute;attr.clearUpdateRanges();attr.addUpdateRange(0,this.vertices*attr.itemSize);attr.needsUpdate=true;}}
 diagnostics(){return{triangles:this.vertices/3,capacity:this.capacity,omittedTriangles:this.omitted,contactOffset:.012};}
 dispose(){this.geometry.dispose();}
}
