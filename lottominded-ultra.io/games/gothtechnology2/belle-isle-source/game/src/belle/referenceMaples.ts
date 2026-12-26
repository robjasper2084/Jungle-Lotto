import * as T from 'three';
import {mapleOutline} from './distantMaple.ts';

export type MapleSite={x:number;z:number;h:number;r:number};
export const perTree=2400;
export const leafTileKey=(p:{x:number;z:number})=>Math.floor(p.x/32)+','+Math.floor(p.z/32);
export function mapleSites(rand:()=>number,inside:(x:number,z:number)=>boolean,clear:(x:number,z:number,pad:number)=>boolean,count:number){
 const sites:MapleSite[]=[];
 for(let i=0;i<6000&&sites.length<count;i++){
  const x=-170+rand()*490,z=1220+rand()*450;
  if(!inside(x,z)||!clear(x,z,3.5)||sites.some(p=>Math.hypot(x-p.x,z-p.z)<11))continue;
  if(x<-130&&Math.abs(z-1491)<65)continue;
  sites.push({x,z,h:11+rand()*7,r:5.2+rand()*2.5});
 }
 return sites;
}
export function mapleLeafGeometry(){
 const leafShape=new T.Shape();mapleOutline.forEach(([x,y],i)=>i?leafShape.lineTo(x,y):leafShape.moveTo(x,y));leafShape.closePath();const leafGeo=new T.ShapeGeometry(leafShape);leafGeo.rotateX(-Math.PI/2);const pos=leafGeo.attributes.position;for(let i=0;i<pos.count;i++)pos.setY(i,Math.abs(pos.getX(i))*.13);leafGeo.computeVertexNormals();
 return leafGeo;
}
export function mapleTones(){
 return [0xeaae25,0x76933b,0xc28019,0x9f9b2f,0xf1b730,0x658441].map(hex=>new T.Color().setHex(hex));
}
export function mapleBranches(p:MapleSite,y:number,index:number,rand:()=>number){
 const base=new T.Vector3(p.x,y,p.z),tip=base.clone().add(new T.Vector3((rand()-.5)*.8,p.h*.85,(rand()-.5)*.8));
 const lobes:T.Vector3[]=[];
 for(let j=0;j<9;j++){
  const a=j/9*Math.PI*2+index*.8;
  lobes.push(base.clone().add(new T.Vector3(Math.cos(a)*p.r*.54,p.h*.67+rand()*p.h*.24,Math.sin(a)*p.r*.54)));
 }
 lobes.push(base.clone().add(new T.Vector3(0,p.h*.94,0)));
 return {base,tip,lobes};
}
/** Fill a contiguous tile run directly. Keep the renderer’s XYZ Euler to
 * quaternion conversion and matrix composition, with one float32 rounding
 * per component. No scene node changes or callbacks for individual leaves. */
export function fillMapleLeaves(batch:T.InstancedMesh,count:number,lobes:T.Vector3[],radius:number,tones:T.Color[],index:number,rand:()=>number){
 const matrices=batch.instanceMatrix.array;
 if(!batch.instanceColor)batch.setColorAt(0,tones[0]);
 const colors=batch.instanceColor!.array;
 const rotation=new T.Euler(),q=new T.Quaternion(),pose=new T.Matrix4(),position=new T.Vector3(),scale=new T.Vector3();
 for(let j=0;j<count;j++){
  const c=lobes[j%lobes.length],a=rand()*Math.PI*2,vy=rand()*2-1,s=Math.sqrt(1-vy*vy),r=Math.pow(rand(),.48)*radius*.65;
  position.set(c.x+Math.cos(a)*s*r,c.y+vy*r*.76,c.z+Math.sin(a)*s*r);
  rotation.set((rand()-.5)*1.5,rand()*Math.PI*2,(rand()-.5)*1.3);
  q.setFromEuler(rotation,false);
  scale.setScalar(1+rand()*1.2);
  pose.compose(position,q,scale).toArray(matrices,batch.count*16);
  const tone=tones[(index+Math.floor(rand()*2.3))%tones.length],tint=.82+rand()*.33,k=batch.count++*3;
  colors[k]=tone.r*tint;colors[k+1]=tone.g*tint;colors[k+2]=tone.b*tint;
 }
}

export type CanopySource={seed:number;sites:(MapleSite&{y:number})[]};
export type CanopyTile={matrix:Float32Array;color:Float32Array;sphere:number[]};
export type CanopyResult={tiles:Map<string,CanopyTile>;seeds:number[]};

export function buildCanopies(input:CanopySource):CanopyResult{
 const {sites}=input;
 let seed=input.seed;
 const rand=()=>{seed=Math.imul(seed,1664525)+1013904223|0;return(seed>>>0)/4294967296;};
 const sizes=new Map<string,number>(),batches=new Map<string,T.InstancedMesh>();
 for(const p of sites)sizes.set(leafTileKey(p),(sizes.get(leafTileKey(p))??0)+perTree);
 const geometry=mapleLeafGeometry(),material=new T.MeshStandardMaterial(),tones=mapleTones();
 for(const [key,size] of sizes){
  const batch=new T.InstancedMesh(geometry,material,size);
  batch.count=0;batches.set(key,batch);
 }
 const seeds:number[]=[],tiles=new Map<string,CanopyTile>();
 for(const [index,p] of sites.entries()){
  const {lobes}=mapleBranches(p,p.y,index,rand);
  // Each inner crown consumes exactly three draws for its rotation.
  for(const _ of lobes){rand();rand();rand();}
  fillMapleLeaves(batches.get(leafTileKey(p))!,perTree,lobes,p.r,tones,index,rand);
  seeds.push(seed);
 }
 for(const [key,batch] of batches){
  batch.computeBoundingSphere();
  const {center,radius}=batch.boundingSphere!;
  tiles.set(key,{matrix:batch.instanceMatrix.array as Float32Array,color:batch.instanceColor!.array as Float32Array,sphere:[...center.toArray(),radius]});
 }
 return {tiles,seeds};
}
