import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {caughtFish} from './fishingModels.ts';
import {FISH} from './fishingPlan.ts';
import {createNativeFishResponses,applyNativeFishResponse,NATIVE_FISH_ENVIRONMENT_LIMITS,type NativeFishEnvironment,type NativeFishWake} from './nativeFishEnvironment.ts';

export type Shoal={x:number,z:number,y:number,kind:number,seed:number};
export type SwimFishEnvironment=NativeFishEnvironment&{
 /** These fixed site objects retain their identity when passed to update. */
 sites:readonly Shoal[];waterY:number;depth:number;
 surfaceHeight?:(x:number,z:number,simulationTime:number)=>number;
 allowsResponse?:(site:Shoal)=>boolean;
};
export type TrainingFishBounds={halfWidth:number;halfLength:number;floorDepth:number;habitatBounds:{minX:number;maxX:number;minZ:number;maxZ:number;minDepth:number;maxDepth:number}};
export type TrainingFishVessel={pose:{x:number;z:number;depth:number;heading:number};speed:number;alt?:number;heave?:number};
const SWIM_SCHOOL_RADIUS=2.22;

/** Calm authored basin, with one actual moving-craft disturbance. Every site
 * certifies its entire existing swim envelope, including the fish body and
 * shader tail movement; response sweeps cannot cross a wall or habitat. */
export function createTrainingFishEnvironment(bounds:TrainingFishBounds,sites:readonly Shoal[],surfaceHeight:(x:number,z:number,simulationTime:number)=>number){
 const source={x:0,z:0,dx:0,dz:1,length:14,width:1.7,power:0,waterY:0,y:0},wakes:NativeFishWake[]=[],safe=new Set<Shoal>();
 for(const site of sites){
  const body=.8*FISH[site.kind].cm/121*(site.kind%2?1.24:.968),radius=SWIM_SCHOOL_RADIUS+body;
  const top=site.y+.12+body,bottom=site.y-.12-NATIVE_FISH_ENVIRONMENT_LIMITS.maxDive-body,o=bounds.habitatBounds;
  const outsideHabitat=site.x+radius<o.minX||site.x-radius>o.maxX||site.z+radius<o.minZ||site.z-radius>o.maxZ||top< -o.maxDepth||bottom> -o.minDepth;
  if(Math.abs(site.x)+radius<bounds.halfWidth&&Math.abs(site.z)+radius<bounds.halfLength&&bottom> -bounds.floorDepth&&top<0&&outsideHabitat)safe.add(site);
 }
 const environment:SwimFishEnvironment={sites,waterY:0,depth:bounds.floorDepth,surfaceHeight,allowsResponse:site=>safe.has(site),wakes:()=>wakes};
 let clock=0;
 function update(vessel:TrainingFishVessel){
  const p=vessel.pose,speed=Math.abs(vessel.speed);
  if(!Number.isFinite(p.x)||!Number.isFinite(p.z)||!Number.isFinite(p.depth)||!Number.isFinite(p.heading)||!Number.isFinite(vessel.speed)||p.depth<0||p.depth>bounds.floorDepth||Math.abs(p.x)>=bounds.halfWidth||Math.abs(p.z)>=bounds.halfLength||(vessel.alt??0)>0||speed<.05){source.power=0;wakes.length=0;return;}
  const direction=vessel.speed<0?-1:1;source.x=p.x;source.z=p.z;source.y=(Number.isFinite(vessel.heave)?vessel.heave!:0)-p.depth;
  source.dx=Math.sin(p.heading)*direction;source.dz=Math.cos(p.heading)*direction;source.power=Math.min(1,speed/6);wakes[0]=source;wakes.length=1;
 }
 return {environment,update,advance(seconds:number,vessel:TrainingFishVessel,running=true,reduced=false){
  if(running&&!reduced&&Number.isFinite(seconds)&&seconds>0){clock+=Math.min(.05,seconds);update(vessel);}return clock;
 }};
}

// One instanced draw per species. Reuse the fishing models' anatomy and
// markings, dropping fin rays and reducing tessellation at swimming scale.
export function swimFish(scene:T.Scene,environment?:SwimFishEnvironment){
 const time={value:0},dummy=new T.Object3D();
 const habitats=environment?.sites.map(site=>({x:site.x,y:site.y,z:site.z,waterY:environment.waterY,depth:environment.depth,radius:SWIM_SCHOOL_RADIUS,phase:site.seed}));
 const responses=environment&&habitats?createNativeFishResponses(habitats,environment):undefined,sites=environment?new Map(environment.sites.map((site,i)=>[site,i])):undefined;
 const pose={x:0,y:0,z:0,yaw:0};
 const coat=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.46});
 coat.onBeforeCompile=s=>{
  s.uniforms.swimTime=time;
  s.vertexShader='uniform float swimTime;\n'+s.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
   transformed.z+=pow(max(0.,.14-position.x),2.)*.24*sin(swimTime*11.+position.x*6.+instanceMatrix[3].x);
  `);
 };
 const source=caughtFish(true).group;
 let banks:T.InstancedMesh[];
 try{
  banks=source.children.map((fish,i)=>{
   const parts:T.BufferGeometry[]=[];
   try{
    fish.scale.setScalar(1);fish.updateMatrixWorld(true);
    fish.traverse(o=>{
     if(!(o instanceof T.Mesh))return;
     const g:T.BufferGeometry=o.geometry.index?o.geometry.toNonIndexed():o.geometry.clone();
     g.applyMatrix4(o.matrixWorld);g.deleteAttribute('uv');
     if(!g.hasAttribute('color')){
      const c=new Float32Array(g.attributes.position.count*3);
      for(let k=0;k<c.length;k+=3)o.material.color.toArray(c,k);
      g.setAttribute('color',new T.BufferAttribute(c,3));
     }
     parts.push(g);
    });
    const mesh=new T.InstancedMesh(mergeGeometries(parts)!,coat,60);
    mesh.name=FISH[i].name+' · swimming';mesh.count=0;scene.add(mesh);
    return mesh;
   }finally{
    // mergeGeometries owns fresh buffers; transformed construction copies are private.
    for(const geometry of parts)geometry.dispose();
   }
  });
 }finally{
  // This private hierarchy never enters the scene. Its materials may reference
  // shared skin textures, which remain owned by their existing asset cache.
  const geometries=new Set<T.BufferGeometry>(),materials=new Set<T.Material>();
  source.traverse(object=>{
   if(object instanceof T.Mesh||object instanceof T.Line){
    geometries.add(object.geometry);
    for(const material of Array.isArray(object.material)?object.material:[object.material])materials.add(material);
   }
  });
  for(const geometry of geometries)geometry.dispose();
  for(const material of materials)material.dispose();
 }
 let last=-Infinity;
 return (t:number,groups:Shoal[])=>{
  time.value=t;
  responses?.advance(t);
  if(groups.length&&Math.abs(t-last)<1/15)return;
  last=groups.length?t:-Infinity;
  for(const m of banks)m.count=0;
  for(const group of groups){const {x,z,y,kind,seed}=group;
   const m=banks[kind],large=kind%2===1;
   const slot=sites?.get(group),habitat=slot===undefined?undefined:habitats![slot],response=slot===undefined?undefined:responses!.offsets[slot];
   const responsive=!!response&&(response.x!==0||response.z!==0||response.dive!==0||response.alarm!==0)&&(environment!.allowsResponse?.(group)??true);
   for(let i=0,n=large?2:12;i<n&&m.count<60;i++){
    const a=t*(large?.14:.29)+seed+i*.129+.17*Math.sin(i*3.8);
    const r=1.4+(i%3)*.35+.12*Math.sin(t*.5+i);
    dummy.position.set(x+Math.cos(a)*r,y+.12*Math.sin(i*1.4+t*.66),z+Math.sin(a)*r);
    dummy.rotation.set(0,-a-Math.PI/2,.05*Math.cos(t*.66+i*1.4));
    dummy.scale.setScalar(FISH[kind].cm/121*(large?1.24:.70+.067*(i%5)));
    if(responsive){
     pose.x=dummy.position.x;pose.y=dummy.position.y;pose.z=dummy.position.z;pose.yaw=dummy.rotation.y;
     applyNativeFishResponse(pose,habitat!,response!,-Math.PI/2);
     const body=.8*dummy.scale.x,surface=environment!.surfaceHeight?.(pose.x,pose.z,t)??environment!.waterY;
     const low=environment!.waterY-environment!.depth+body+.06,high=surface-body-.06;
     if(Number.isFinite(surface)&&low<=high){pose.y=Math.max(low,Math.min(high,pose.y));dummy.position.set(pose.x,pose.y,pose.z);dummy.rotation.y=pose.yaw;}
    }
    dummy.updateMatrix();m.setMatrixAt(m.count++,dummy.matrix);
   }
  }
  for(const m of banks){
   m.visible=m.count>0;
   if(m.visible){m.instanceMatrix.needsUpdate=true;m.computeBoundingSphere()}
  }
 };
}
