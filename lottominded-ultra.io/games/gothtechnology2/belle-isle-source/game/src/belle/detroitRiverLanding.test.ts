import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as T from 'three';
import {inside,ParkTerrain,type Point,type ParkMap} from './terrain.ts';
import {BANK_RUN,WING_INNER,WING_END} from './macArthurGrade.ts';
import {maskDistrictGround} from './detroitWaterMask.ts';
import {trimRiverWaveRows,RIVER_PATCH_SEGMENTS as n,RIVER_PATCH_SIZE as size} from './riverPatch.ts';

const map:ParkMap=JSON.parse(await readFile(new URL('../../public/belle/map.json',import.meta.url),'utf8'));
const {a,b,length}=map.bridge,ux=(b[0]-a[0])/length,uz=(b[1]-a[1])/length;
function mask(input?:ParkMap){
 const material=new T.MeshPhysicalMaterial(),rows=maskDistrictGround([material],input);
 const shader={vertexShader:T.ShaderLib.physical.vertexShader,fragmentShader:T.ShaderLib.physical.fragmentShader,
  uniforms:{}} as Parameters<T.Material['onBeforeCompile']>[0];
 material.onBeforeCompile(shader,null!);
 const texture=shader.uniforms.detroitDry.value as T.DataTexture;
 assert.ok(texture.image.data instanceof Uint8Array);
 const {data,width,height}=texture.image,bounds=shader.uniforms.detroitBounds.value as T.Vector4;
 const dx=bounds.z/width,dz=bounds.w/height;
 function sample(x:number,z:number){
  const px=(x-bounds.x)/dx-.5,pz=(z-bounds.y)/dz-.5;
  if(px<0||pz<0||px>=width-1||pz>=height-1)return 0;
  const i=Math.floor(px),j=Math.floor(pz),u=px-i,v=pz-j,k=i+j*width;
  return ((data[k]*(1-u)+data[k+1]*u)*(1-v)+(data[k+width]*(1-u)+data[k+width+1]*u)*v)/255;
 }
 const dispose=()=>{material.dispose();texture.dispose();};
 return {rows,sample,dispose,shader,data,width,height,bounds,dx,dz};
}

test('dry apron coverage keeps the original district, near/far shader and in-water bridge crossings',t=>{
 const before=mask(),after=mask(map);
 t.after(()=>{before.dispose();after.dispose();});
 assert.equal(before.shader.vertexShader,after.shader.vertexShader);
 assert.equal(before.shader.fragmentShader,after.shader.fragmentShader);
 assert.equal(before.height,after.height);assert.equal(before.dx,after.dx);assert.equal(before.dz,after.dz);
 for(let j=0;j<before.height;j++){
  assert.deepEqual(after.data.subarray(j*after.width,j*after.width+before.width),
   before.data.subarray(j*before.width,(j+1)*before.width));
 }
 // Check each new sample's full bilinear support against the low-altitude
 // navigation query. A bridge deck or a path above water cannot make it dry.
 const terrain=new ParkTerrain(map);
 for(let j=0;j<after.height;j++)for(let i=before.width;i<after.width;i++){
  if(after.data[j*after.width+i]===0)continue;
  const x=after.bounds.x+(i+.5)*after.dx,z=after.bounds.y+(j+.5)*after.dz;
  for(const sx of [-1,0,1])for(const sz of [-1,0,1]){
   assert(terrain.land(x+sx*after.dx,z+sz*after.dz,0,[]),'Hidden water must lie under mapped ground');
  }
 }
 for(const [end,dir] of [[a,-1],[b,1]] as const){
  for(let s=-4;s<=94;s+=2)for(let w=-14;w<=14;w+=2){
   const x=end[0]+dir*s*ux+w*uz,z=end[1]+dir*s*uz-w*ux;
   assert.equal(before.sample(x,z),0);
   assert.equal(after.sample(x,z),1,'Every abutment corner must be fully masked');
  }
 }
 // The bank now reaches ten metres into the first span, beyond the
 // previous apron test. Check the actual bilinear mask at both trail
 // edges and across the new fill, including the strip behind each pier.
 for(const [end,dir] of [[a,-1],[b,1]] as const)for(const sign of [-1,1]){
  for(let s=-BANK_RUN;s<=0;s+=.25)for(let side=WING_INNER;side<=WING_END;side+=.25){
   const x=end[0]+dir*s*ux+sign*side*uz,z=end[1]+dir*s*uz-sign*side*ux;
   assert(terrain.land(x,z,0,[]),'slope lies within the mapped shore');
   const dry=after.sample(x,z);
   // The outer flat corners approach the bilinear shore transition.
   // Even there the shader must discard every river sample. Require
   // full saturation everywhere within the actual elliptical hill.
   assert(dry>.45,'river shader discards every sample across the footprint');
   if(Math.hypot(s/BANK_RUN,(side-WING_INNER)/(WING_END-WING_INNER))<=1){
    assert.equal(dry,1,'dry mask covers each raised hill to its toe');
   }
  }
 }
 for(let s=0;s<=length;s+=2)for(let w=-90;w<=90;w+=3){
  const x=a[0]+s*ux+w*uz,z=a[1]+s*uz-w*ux;
  if(!inside(x,z,map.mainland)&&!inside(x,z,map.island))assert.equal(after.sample(x,z),0,'Open channel must stay wet');
 }
 // Probe both mapped shores, not a fixed rectangle or deck footprint.
 for(const ring of [map.mainland,map.island,...map.water.map(w=>w.points)]){
  for(let i=0,j=ring.length-1;i<ring.length;j=i++){
   const p=ring[j],q=ring[i],count=Math.ceil(Math.hypot(q[0]-p[0],q[1]-p[1])/.25);
   for(let k=0;k<count;k++){
    const x=p[0]+(q[0]-p[0])*k/count,z=p[1]+(q[1]-p[1])*k/count;
    if(x>-400&&x<825&&z>-160&&z<1100)assert.equal(after.sample(x,z),0,'Preserve the moving water and wet edge');
   }
  }
 }
});

// Independently intersect each row with the six camera planes allowing the
// entire wave envelope. This also covers triangles whose vertices are offscreen.
function visibleRow(row:number,frustum:T.Frustum){
 const z0=row*size/n-size/2,z1=z0+size/n;
 let points:Point[]=[[-size/2,z0],[size/2,z0],[size/2,z1],[-size/2,z1]];
 for(const plane of frustum.planes){
  const {x,y,z}=plane.normal;
  const distance=([px,pz]:Point)=>px*x+pz*z+Math.abs(y)*.21+plane.constant;
  const output:Point[]=[];
  for(let i=0,j=points.length-1;i<points.length;j=i++){
   const p=points[j],q=points[i],da=distance(p),db=distance(q);
   if((da<0)!==(db<0))output.push([p[0]+(q[0]-p[0])*da/(da-db),p[1]+(q[1]-p[1])*da/(da-db)]);
   if(db>=0)output.push(q);
  }
  points=output;
 }
 return points;
}

test('every newly omitted visible row falls inside the dry mask, from underwater to aerial turns',t=>{
 const shore=mask(map);t.after(shore.dispose);
 const geometry=new T.PlaneGeometry(size,size,n,n).rotateX(-Math.PI/2),material=new T.MeshBasicMaterial();
 const original=new T.Mesh(geometry,material),repaired=new T.Mesh(geometry.clone(),material),scene=new T.Scene();
 t.after(()=>{geometry.dispose();repaired.geometry.dispose();material.dispose();});
 trimRiverWaveRows(original);trimRiverWaveRows(repaired,shore.rows);
 const renderer={xr:{isPresenting:false},getRenderTarget:()=>null} as unknown as T.WebGLRenderer;
 const camera=new T.PerspectiveCamera(58,1.6,.1,6000);
 const frustum=new T.Frustum(),view=new T.Matrix4();
 const starts=[a,b,[394,712],[402,717],[(a[0]+b[0])/2,(a[1]+b[1])/2]];
 for(const [x,z] of starts){
  let removed=0;
  for(const [y,scale,pitch] of [[-3,.64,.4],[3,.64,-.18],[18,.83,-.24],[80,1,-1]]){
   for(let turn=0;turn<16;turn++){
    const yaw=turn*Math.PI/8+Math.atan2(ux,uz);
    camera.position.set(x,y,z);camera.lookAt(x+Math.sin(yaw),y+pitch,z+Math.cos(yaw));camera.updateMatrixWorld();
    const cx=Math.round(x/2)*2,cz=Math.round(z/2)*2;
    const range=(mesh:typeof original)=>{
     mesh.position.set(cx,0,cz);mesh.scale.set(scale,1,scale);mesh.updateMatrixWorld();
     mesh.onBeforeRender(renderer,scene,camera,mesh.geometry,material,null!);
     const {start,count}=mesh.geometry.drawRange;
     mesh.onAfterRender(renderer,scene,camera,mesh.geometry,material,null!);
     assert.deepEqual(mesh.geometry.drawRange,{start:0,count:Infinity});
     return [start/(6*n),(start+count)/(6*n)];
    };
    const [first,end]=range(original),[from,to]=range(repaired);
    assert(from>=first&&to<=end);
    frustum.setFromProjectionMatrix(view.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(repaired.matrixWorld));
    for(let row=first;row<end;row++){
     if(row>=from&&row<to)continue;
     removed++;
     const visible=visibleRow(row,frustum);
     if(!visible.length)continue;
     const xs=visible.map(p=>cx+scale*p[0]),zs=visible.map(p=>cz+scale*p[1]);
     for(const pz of [Math.min(...zs),Math.max(...zs)])for(const px of [Math.min(...xs),Math.max(...xs)])
      assert.equal(shore.sample(px,pz),1,'No visible channel may be omitted');
    }
   }
  }
  if(x===starts.at(-1)![0])assert.equal(removed,0,'Midstream grid is unchanged');
  else assert(removed>0,'Landing or bridge approach must omit hidden geometry');
 }
 // A secondary view can have a different frustum. Keep the original grid
 // for offscreen/reflection targets and stereo views.
 for(const [xr,target] of [[false,true],[true,false]]){
  const alternate={xr:{isPresenting:xr},getRenderTarget:()=>target?{}:null} as unknown as T.WebGLRenderer;
  repaired.onBeforeRender(alternate,scene,camera,repaired.geometry,material,null!);
  assert.deepEqual(repaired.geometry.drawRange,{start:0,count:Infinity});
  repaired.onAfterRender(alternate,scene,camera,repaired.geometry,material,null!);
 }
});

import {floralClock} from './activitiesPlan.ts';
import {createWater} from './water.ts';
import {createWater as previewWater} from './waterPreview.ts';
import {cutClockRiver} from './riverPatch.ts';

// Inspect the submitted vertices, including every strip, independently of
// material visibility, depth tests and the district fragment mask.
function verifyClock(near:T.Mesh,far:T.Mesh){
 const [cx,cz]=floralClock.center;
 let area=0;
 for(const mesh of [near,...near.children as T.Mesh[],far]){
  if(!mesh.visible)continue;
  mesh.updateWorldMatrix(true,false);
  const g=mesh.geometry,p=g.attributes.position,idx=g.index,m=mesh.matrixWorld.elements;
  const {start,count}=g.drawRange,end=Math.min(start+count,idx?.count??p.count);
  const x=(i:number)=>m[12]-cx+m[0]*p.getX(idx?idx.getX(i):i);
  const z=(i:number)=>m[14]-cz+m[10]*p.getZ(idx?idx.getX(i):i);
  for(let i=start;i<end;i+=3){
   const a=x(i),b=x(i+1),c=x(i+2),d=z(i),e=z(i+1),f=z(i+2);
   assert(Math.max(a,b,c)<-50||Math.min(a,b,c)>50||Math.max(d,e,f)<-50||Math.min(d,e,f)>50,
    mesh.name+' triangle reaches the clock');
   const up=(e-d)*(c-a)-(b-a)*(f-d);
   assert(up>0);area+=up/2;
  }
 }
 // No other hole: total area is the 18 km sheet less the outward-rounded
 // box. Allow float32 world-coordinate rounding on the outer triangles.
 const step=size/n*near.scale.x;
 const extent=(offset:number,pitch:number)=>(Math.ceil((offset+50.1)/pitch)-Math.floor((offset-50.1)/pitch))*pitch;
 const removed=extent(cx-near.position.x,step)*extent(cz-near.position.z,4*step);
 assert(Math.abs(18000**2-area-removed)<1,'unexpected missing water '+(18000**2-area)+' vs '+removed);
}

for(const preview of [false,true])test((preview?'preview':'game')+' cuts all clock triangles, including reflected, distant and calm views',t=>{
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(),terrain=new ParkTerrain(map);
 const renderer={capabilities:{getMaxAnisotropy:()=>1},xr:{isPresenting:false},getRenderTarget:()=>({})} as unknown as T.WebGLRenderer;
 const polygon=()=>new T.PlaneGeometry(1,1);
 const water=preview?previewWater(scene,renderer,map,terrain,polygon,{riverRealism:true}):createWater(scene,renderer,map,terrain,polygon);
 const near=scene.getObjectByName('Detroit River rolling waves') as T.Mesh;
 const far=scene.getObjectByName('Detroit River distant water') as T.Mesh;
 t.after(()=>scene.traverse(o=>{if(o instanceof T.Mesh){o.geometry.dispose();o.material.dispose();}}));
 const index=near.geometry.index,strip=(near.children[0] as T.Mesh).geometry.index;
 for(const q of ['ultra','smooth','high']){
  water.setQuality(q);
  for(const [x,z] of [[0,0],[468,844],[668,844],[268,844],[468,644],[468,1044],[668,1044],[716,598],[4000,4000]]){
   camera.position.set(x,3,z);water.update(1,camera);scene.updateMatrixWorld();
   near.onBeforeRender(renderer,scene,camera,near.geometry,near.material as T.Material,null!);
   verifyClock(near,far);
   near.onAfterRender(renderer,scene,camera,near.geometry,near.material as T.Material,null!);
   if(q!=='smooth')assert.equal(near.geometry.index,index);
   assert.equal((near.children[0] as T.Mesh).geometry.index,strip);
   assert.equal(strip!.version,0);
  }
 }
});

test('adaptive grid spacing keeps the clock dry without touching the live shoreline',()=>{
 const near=new T.Mesh(new T.PlaneGeometry(size,size,n,n).rotateX(-Math.PI/2)),far=new T.Mesh();
 const [x,z]=floralClock.center;
 assert.equal(cutClockRiver(near,far,{...map,water:[{...map.water[0],points:[[x-80,z],[x+80,z],[x+80,z+80]]}]}),undefined);
 const refresh=cutClockRiver(near,far,map)!;
 for(const s of [.64,.73,.83571,.99,1])for(const [u,v] of [[0,0],[1,1],[-1,-1],[1,-1],[-1,1],[0,1.25],[1.35,0]]){
  near.position.set(Math.round(x+u*200*s),0,Math.round(z+v*200*s));near.scale.set(s,1,s);far.position.copy(near.position);
  refresh();verifyClock(near,far);
 }
 near.traverse(m=>{if(m instanceof T.Mesh)m.geometry.dispose();});far.geometry.dispose();
});
