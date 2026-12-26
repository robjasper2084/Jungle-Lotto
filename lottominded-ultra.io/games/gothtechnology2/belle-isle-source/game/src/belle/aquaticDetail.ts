import * as T from 'three';
import {inside,type ParkMap,type ParkTerrain} from './terrain.ts';
import {newWaterSample,type DisplayedWaterSurface} from './displayedWater.ts';
import type {BeachShelf} from './shorelineDepth.ts';
import type {NativeFishSpecies} from './nativeFish.ts';

const tiles:Record<NativeFishSpecies,number>={shiner:0,perch:1,walleye:2,sturgeon:3};
export function skinCoordinates(species:NativeFishSpecies,g:T.BufferGeometry,bodyVertices:number){
 const {position,uv,color}=g.attributes,cell=tiles[species];
 const ry=species==='shiner'?.09:species==='sturgeon'?.10:.15;
 for(let i=0;i<position.count;i++){
  if(i>=bodyVertices){uv.setXY(i,.0045,1-.009);continue;}
  // Project from both flanks, with the head at the left and dorsal side up.
  const u=1-(position.getZ(i)+.33)/(species==='sturgeon'?.867:.78),v=.5+position.getY(i)/(2*ry);
  uv.setXY(i,((cell%2)+.05+.9*u)/4,((cell<2?1:0)+.05+.9*v)/2);
  color.setXYZ(i,.76+.24*color.getX(i),.76+.24*color.getY(i),.76+.24*color.getZ(i));
 }
}

export const isFloating=(tile:number)=>tile<2||tile===4||tile===5||tile===6;

type Habitat='pond'|'canal'|'lake'|'river';
type Patch={x:number;z:number;habitat:Habitat;tile:number;size:number;phase:number;bottom:number};
/** Keep the original order, including ties at the instance limit. The
 * candidate box spans the entire camera cell plus the full draw radius.
 * Exact distance, frustum and wave tests still run for every candidate. */
export function aquaticCandidates<P extends {x:number;z:number}>(patches:P[]){
 const size=64;
 let cx=NaN,cz=NaN,radius=NaN,near=patches;
 return (x:number,z:number,range:number)=>{
  const ix=Math.floor(x/size),iz=Math.floor(z/size);
  if(ix!==cx||iz!==cz||radius!==range){
   cx=ix;cz=iz;radius=range;
   const left=cx*size-range,right=(cx+1)*size+range,back=cz*size-range,front=(cz+1)*size+range;
   near=patches.filter(p=>p.x>=left&&p.x<=right&&p.z>=back&&p.z<=front);
  }
  return near;
 };
}
export function planAquaticPatches(map:ParkMap,terrain:ParkTerrain,surface:DisplayedWaterSurface,shelf?:BeachShelf){
 const patches:Patch[]=[];
 let seed=914273;
 const unit=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
 const clear=(x:number,z:number,inland:boolean)=>{
  if(surface.datum(x,z)!==(inland?1.05:0)||!surface.isWater(x,z)||terrain.bridge(x,z).active||terrain.obstructed(x,z,.5))return false;
  return !patches.some(p=>(x-p.x)**2+(z-p.z)**2<.22);
 };
 for(const polygon of map.waterSources??map.water){
  if(/basin/i.test(polygon.name))continue;
  const habitat=/pond/i.test(polygon.name)?'pond':/lake/i.test(polygon.name)?'lake':'canal';
  const ring=polygon.points,step=Math.max(1,Math.ceil(ring.length/16));
  for(let j=0;j<ring.length;j+=step){
   const [x,z]=ring[j],[x2,z2]=ring[(j+1)%ring.length],dx=x2-x,dz=z2-z,len=Math.hypot(dx,dz);
   if(len<.35)continue;
   const side=inside(x+dx*.5+dz/len,z+dz*.5-dx/len,ring)?1:-1;
   const size=habitat==='pond'?6:4;
   for(let i=0;i<size;i++){
    const along=.5+(unit()-.5)*Math.min(1,3/len),r=(.72+unit()*1.8)*side;
    const px=x+along*dx+r*dz/len,pz=z+along*dz-r*dx/len;
    if(!inside(px,pz,ring)||polygon.holes.some(h=>inside(px,pz,h))||!clear(px,pz,true))continue;
    const pad=unit()<(habitat==='pond'?.86:habitat==='lake'?.24:.52);
    const tile=pad?Number(unit()<(habitat==='pond'?.4:.16)):habitat==='lake'?2:3;
    patches.push({x:px,z:pz,habitat,tile,size:pad?.29+unit()*.24:.56+unit()*.22,phase:unit()*6.28,bottom:1.05-.83});
   }
  }
 }
 // The moving channel stays clear. Only submerged ribbon grass grows on mapped river shelves.
 if(shelf)for(const profile of shelf.profiles){
  let clusters=0;
  for(const e of profile.waterside){
   if(clusters>=12)break;
   const dx=e.b[0]-e.a[0],dz=e.b[1]-e.a[1],length=Math.hypot(dx,dz);
   if(length<1)continue;
   for(const side of [-1,1]){
    const x=(e.a[0]+e.b[0])*.5+side*dz/length*10,z=(e.a[1]+e.b[1])*.5-side*dx/length*10;
    const wet=shelf.sample(x,z);
    if(!wet||wet.depth<.65||!clear(x,z,false))continue;
    clusters++;
    for(let i=0;i<5;i++){
     const px=x+unit()*2-1,pz=z+unit()*2-1,d=shelf.sample(px,pz)?.depth;
     if(d&&d>.65&&clear(px,pz,false))patches.push({x:px,z:pz,habitat:'river',tile:2,size:Math.min(d-.14,.78+unit()*.45),phase:unit()*6.28,bottom:-d});
    }
   }
  }
 }
 // Small, detached leaves in the lee of sheltered colonies. Keep their full
 // drift footprint in navigable water. Do not add debris on the river course.
 const stemCount=patches.length;
 for(let i=0;i<stemCount;i+=3){
  const p=patches[i];if(p.tile>1)continue;
  const x=p.x+.67*Math.cos(p.phase),z=p.z+.67*Math.sin(p.phase);
  if(!clear(x,z,true)||![-.15,.15].every(a=>[-.15,.15].every(b=>surface.datum(x+a,z+b)===1.05&&surface.isWater(x+a,z+b))))continue;
  patches.push({x,z,habitat:p.habitat,tile:4,size:.12+.09*unit(),phase:p.phase+1,bottom:0});
 }
 // Cells 0..3 come from the first atlas half, 4 is a small floating leaf,
 // 5..8 are the alternate sheet. Never plant duckweed in moving water.
 for(const p of patches){
  if(p.tile===4)continue;
  const t=p.phase/(Math.PI*2);
  if(p.tile<2){
   if(p.habitat==='pond'&&t<.24){p.tile=6;p.size*=.52;}
   else if(t>.64)p.tile=5;
  }else if(p.habitat==='lake'&&t>.29)p.tile=7;
  else if(p.habitat==='canal'&&t>.44)p.tile=8;
  else if(p.habitat==='river'&&t<.18)p.tile=7;
 }
 return patches;
}

export function createAquaticDetail(scene:T.Scene,map:ParkMap,terrain:ParkTerrain,surface:DisplayedWaterSurface,shelf?:BeachShelf){
 const loader=new T.TextureLoader();
 const scales=loader.load(new URL('./aquatic/scales.webp',import.meta.url).href);
 const relief=loader.load(new URL('./aquatic/relief.webp',import.meta.url).href);
 const flora=loader.load(new URL('./aquatic/flora.webp',import.meta.url).href);
 const flex=loader.load(new URL('./aquatic/flex.webp',import.meta.url).href);
 scales.colorSpace=flora.colorSpace=T.SRGBColorSpace;
 const patches=planAquaticPatches(map,terrain,surface,shelf),capacity=192;
 const candidates=aquaticCandidates(patches);
 const shoreMaps=[flora,flex] as const;
 const approach=aquaticCandidates(patches);
 let warmShore:((maps:typeof shoreMaps)=>void)|undefined;
 const geom=new T.PlaneGeometry(1,1,6,6);
 const cell=new T.InstancedBufferAttribute(new Float32Array(capacity*2),2).setUsage(T.DynamicDrawUsage);
 geom.setAttribute('plantCell',cell);
 const material=new T.MeshLambertMaterial({map:flora,alphaTest:.52,side:T.DoubleSide});
 const clock={value:0};
 material.onBeforeCompile=s=>{
  s.uniforms.plantTime=clock;s.uniforms.leafFlex={value:flex};
  s.vertexShader='uniform sampler2D leafFlex; uniform float plantTime; attribute vec2 plantCell; varying vec3 blade;\n'+s.vertexShader
   .replace('#include <uv_vertex>',`#include <uv_vertex>
   blade=vec3(uv,plantCell.x);
   float variant=step(4.5,plantCell.x);
   float tile=plantCell.x-5.*variant;
   vMapUv=tile>3.5 ? vec2(.55,.61)+uv*vec2(.28,.31)
    :(vec2(mod(tile,2.),1.-floor(tile*.5))+.006+uv*.988)*.5;
   vMapUv.x=(vMapUv.x+variant)*.5;`)
   .replace('#include <begin_vertex>',`#include <begin_vertex>
   float cycle=plantTime*.62831853;
   float sway=sin(cycle*2.+plantCell.y+uv.y*1.2);
   if(tile>1.5 && tile<3.5){
    transformed.x+=sway*.16*uv.y*uv.y;
    transformed.z+=sin(cycle+plantCell.y)*uv.y*.09;
   }else{
    float relief=texture2D(leafFlex,vMapUv).r;
    transformed.z+=(.018+relief*.05)*dot(position.xy,position.xy)*(1.+sway);
   }`);
  s.fragmentShader='varying vec3 blade;\n'+s.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
    if(abs(blade.z-4.)<.4){
     if(abs(blade.x-.5) > .31*sin(blade.y*3.141593)*(1.+.10*sin(blade.y*25.)))discard;
     diffuseColor.rgb*=vec3(1.15,.64,.28);
    }`);
 };
 material.customProgramCacheKey=()=>'freshwater-plant-sway-v1';
 const mesh=new T.InstancedMesh(geom,material,capacity);
 mesh.name='Lily pads, eelgrass and pondweed';mesh.count=0;mesh.visible=false;mesh.frustumCulled=false;
 mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);scene.add(mesh);
 const sample=newWaterSample(),dummy=new T.Object3D(),normal=new T.Vector3(),front=new T.Vector3(0,0,1);
 const point=new T.Vector3(),hits:{patch:Patch;d:number}[]=[];
 let previous=-Infinity;
 return {
  patches,mesh,scales,relief,shoreMaps,
  warmShoreOnApproach(warm:(maps:typeof shoreMaps)=>void){warmShore=warm;},
  update(time:number,eye:T.Vector3,view:T.Frustum,quality:string,running=true){
   clock.value=time;
   if(time!==previous&&time-previous<1/30)return;
   previous=time;hits.length=0;
   // Warm once, 95 m before the largest draw radius, even facing away.
   // Keep this query separate so the draw candidate cache stays intact.
   // Covered launch cameras also visit the island landing. Only the
   // moving world should request speculative shoreline uploads.
   if(running&&warmShore&&flora.image&&flex.image){
    const lead=160;
    if(approach(eye.x,eye.z,lead).some(p=>(p.x-eye.x)**2+(p.z-eye.z)**2<=lead**2)){
     const warm=warmShore;warmShore=undefined;warm(shoreMaps);
    }
   }
   const range=quality==='smooth'?20:quality==='high'?65:40;
   for(const patch of candidates(eye.x,eye.z,range)){
    point.set(patch.x,isFloating(patch.tile)?1.05:patch.bottom+patch.size*.5,patch.z);
    const d=eye.distanceToSquared(point);
    if(d<range*range&&view.planes.every(p=>p.distanceToPoint(point)>-1))hits.push({patch,d});
   }
   if(hits.length>capacity)hits.sort((a,b)=>a.d-b.d);
   mesh.count=Math.min(capacity,hits.length);mesh.visible=mesh.count>0;
   for(let i=0;i<mesh.count;i++){
    const {x,z,size,phase,tile}=hits[i].patch;
    if(isFloating(tile)){
     const angle=phase+time*Math.PI/5;
     const px=tile===4?x+.105*Math.cos(angle):x,pz=tile===4?z+.075*Math.sin(angle):z;
     surface.sample(px,pz,sample);
     normal.set(sample.normalX,sample.normalY,sample.normalZ).normalize();
     dummy.position.set(px,sample.height+.014,pz);
     dummy.quaternion.setFromUnitVectors(front,normal);dummy.rotateZ(phase+(tile===4?.35:.035)*Math.sin(angle));
    }else{
     dummy.position.set(x,hits[i].patch.bottom+size*.46,z);dummy.rotation.set(0,phase,0);
    }
    dummy.scale.setScalar(size);dummy.updateMatrix();mesh.setMatrixAt(i,dummy.matrix);cell.setXY(i,tile,phase);
   }
   if(mesh.visible){mesh.instanceMatrix.needsUpdate=true;cell.needsUpdate=true;}
  },
  dispose(){mesh.removeFromParent();mesh.dispose();geom.dispose();material.dispose();scales.dispose();relief.dispose();flora.dispose();flex.dispose();}
 };
}
