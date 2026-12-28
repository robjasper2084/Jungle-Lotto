import {wildlifeCoat} from './wildlifeCoat.ts';
import * as T from 'three';
import {featherMotion} from './flightFeathers.ts';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {inside,type ParkMap,type ParkTerrain} from './terrain.ts';
import {roadIndex} from './streetPlan.ts';
import {mappedCrossings} from './mappedCrossings.ts';
import {NatureSpatialIndex} from './natureSpatialIndex.ts';
import {createIslandSoundField,type SpatialField} from './islandSoundField.ts';
import type {BiomeEmitter} from './spatialAudioPolicy.ts';
const livingAudioFields=new WeakMap<T.Scene,()=>SpatialField>();
/** Lazily reuse this exact fauna instance; do not create another scene or fauna pool. */
export function getLivingIslandSoundField(scene:T.Scene){return livingAudioFields.get(scene)?.();}
import {LIVING_SPECIES,planLivingFauna,livingPose,perchPose,planUtilityAccess,type LivingSpecies,type LivingSite,type UtilitySite} from './livingIslandPlan.ts';
import habitat from './interiorHabitat.json' with {type:'json'};

function colored(g:T.BufferGeometry,color:number,wing=0){
 const mesh=g.index?g.toNonIndexed():g;if(mesh!==g)g.dispose();
 const c=new T.Color(color),n=mesh.getAttribute('position').count,colors=new Float32Array(n*3);
 for(let i=0;i<n;i++){colors[i*3]=c.r;colors[i*3+1]=c.g;colors[i*3+2]=c.b;}
 mesh.setAttribute('color',new T.BufferAttribute(colors,3));
 mesh.setAttribute('lifeWing',new T.Float32BufferAttribute(new Float32Array(n).fill(wing),1));
 return mesh;
}

/** Original procedural preview models. Not claimed as scanned wildlife assets. */
export function createLivingGeometry(kind:LivingSpecies){
 const parts:T.BufferGeometry[]=[];
 const ell=(c:number,x:number,y:number,z:number,sx:number,sy:number,sz:number,wing=0,roll=0)=>{
  const detail=(kind==='cottontail'||kind==='squirrel')&&(sy>.075||sz>.085);
  const g=new T.SphereGeometry(1,detail?12:8,detail?9:6);g.scale(sx,sy,sz);g.rotateZ(roll);g.translate(x,y,z);parts.push(colored(g,c,wing));
 };
 const bird=kind==='cardinal'||kind==='chickadee';
 if(bird){
  const cardinal=kind==='cardinal',back=cardinal?0xb12e26:0x7f8581,breast=cardinal?0xc73b2d:0xd8d1bb,head=cardinal?0xb72920:0x292c2b;
  ell(back,0,.10,0,.060,.065,.101);ell(breast,0,.105,.046,.053,.055,.066);
  ell(head,0,.178,.058,.041,.043,.046);
  if(cardinal){ell(0x29211f,0,.165,.092,.032,.029,.020);ell(back,0,.225,.042,.018,.043,.023);}
  else ell(0xe4e3d9,0,.169,.077,.041,.019,.036);
  ell(cardinal?0xd98b42:0x343835,0,.178,.109,.014,.010,.028);
  ell(back,0,.093,-.135,.032,.011,.093);
  for(const s of [-1,1]){
   ell(0x1d211f,s*.035,.183,.081,.006,.007,.008);
   ell(0x665444,s*.020,.027,.009,.005,.027,.006);
   ell(back,s*.048,.111,-.023,.024,.038,.087,s);
  }
 }else{
  const squirrel=kind==='squirrel',body=squirrel?0x88694f:0x96816d,belly=squirrel?0xdcccb2:0xe2d6c1;
  // Continuous profiles along the back and face keep the muzzle tapered
  // and blend the pale throat into the cheek instead of a separate cap.
  const profile=(rings:[number,number,number,number][],base:number)=>{
   const g=new T.BufferGeometry(),pos=[],indices=[],uv=[],sides=16;
   for(let i=0;i<rings.length;i++){
    const [z,y,w,h]=rings[i];
    for(let j=0;j<sides;j++){
     const theta=j*Math.PI*2/sides;
     pos.push(w*Math.cos(theta),y+h*Math.sin(theta),z);uv.push(j/sides,i/rings.length);
     const a=i*sides+j,b=i*sides+(j+1)%sides;
     if(i)indices.push(a-sides,b-sides,a,b-sides,b,a);
    }
   }
   g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
   g.setIndex(indices);g.computeVertexNormals();
   const surface=colored(g,base),n=surface.attributes.normal,color=surface.attributes.color;
   const patch=new T.Color(),pale=new T.Color(belly);
   for(let i=0;i<n.count;i++){
    patch.set(base).lerp(pale,T.MathUtils.smoothstep(-n.getY(i),.40,.95));
    color.setXYZ(i,patch.r,patch.g,patch.b);
   }
   parts.push(surface);
  };
  profile([[-.252,.16,.002,.002],[-.226,.17,.082,.096],[-.165,.17,.123,.144],
   [-.084,.174,.127,.153],[.012,.182,.108,.122],[.078,.196,.089,.106],[.127,.207,.065,.082],[.157,.21,.01,.01]],body);
  profile([[.051,.267,.004,.004],[.083,.27,.069,.082],[.129,.273,.087,.098],[.17,.267,.084,.091],
   [.205,.257,.067,.074],[.24,.242,.049,.047],[.269,.237,.03,.028],[.281,.242,.006,.009]],body);
  for(const s of [-1,1]){
   ell(0x57402c,s*.064,.286,.193,.010,.014,.018);
   ell(0x241b16,s*.067,.287,.197,.012,.013,.015);
   ell(0xf6ede4,s*.076,.292,.205,.0028,.0028,.0028);
   const earHeight=squirrel?.354:.40,angle=-s*(squirrel?.16:.22);
   ell(0x544639,s*.053,earHeight,.10,squirrel?.028:.031,squirrel?.047:.117,squirrel?.017:.022,4,angle);
   ell(body,s*.053,earHeight-.007,.105,squirrel?.027:.029,squirrel?.046:.112,.021,4,angle);
   ell(squirrel?0xbb9180:0xd0a698,s*.055,earHeight+.01,.119,.018,squirrel?.028:.089,.011,4,angle);
   ell(body,s*.06,.109,.108,.029,.093,.036,2);
   ell(0xbfa98d,s*.059,.022,.138,.027,.021,.06,2);
   ell(body,s*.076,.119,-.133,.062,.109,.111,3);
   ell(0xbfa98d,s*.084,.026,-.055,.038,.024,.093,3);
  }
  ell(squirrel?0x3a2a25:0x715048,0,.249,.274,.014,.011,.011,6);
  if(squirrel){
   const spine=new T.CatmullRomCurve3([new T.Vector3(0,.15,-.19),new T.Vector3(0,.197,-.318),
    new T.Vector3(0,.339,-.355),new T.Vector3(0,.45,-.309),new T.Vector3(0,.462,-.163),new T.Vector3(0,.405,-.095)]);
   const tail=new T.TubeGeometry(spine,22,1,12),p=tail.attributes.position;
   for(let i=0;i<p.count;i++){
    const u=Math.floor(i/13)/22,at=spine.getPointAt(u),radius=.019*(1-u)+.078*Math.sin(u*Math.PI)**.76;
    p.setXYZ(i,p.getX(i)*radius*.84,at.y+(p.getY(i)-at.y)*radius,at.z+(p.getZ(i)-at.z)*radius);
   }
   tail.computeVertexNormals();parts.push(colored(tail,0x917356,5));
  }else ell(0xe1dacc,0,.16,-.256,.053,.053,.055,5);
 }
 const geometry=mergeGeometries(parts)!;parts.forEach(g=>g.dispose());
 geometry.computeBoundingSphere();return geometry;
}

// Both species use the existing instance phase and joint channels.
// A single rotation per articulated vertex deforms both normals and skin.
export function smallMammalMaterial(clock:{value:number}){
 const m=new T.MeshLambertMaterial({vertexColors:true});
 m.onBeforeCompile=shader=>{
  shader.uniforms.foragingTime=clock;
  shader.vertexShader=`attribute float lifeWing;attribute vec2 lifeFlap;uniform float foragingTime;
   vec3 foragePivot;mat2 forageRotation;
   void foragePose(){
    float t=foragingTime+lifeFlap.y;
    float hop=lifeFlap.x;
    float angle=0.;foragePivot=vec3(0.);
    if(lifeWing==2.){foragePivot=vec3(0.,.148,.12);angle=-.83*hop;}
    if(lifeWing==3.){foragePivot=vec3(0.,.18,-.13);angle=1.04*hop;}
    if(lifeWing==4.){
     foragePivot=vec3(0.,.32,.117);
     angle=-.24*hop+.26*pow(max(0.,sin(t*2.31+sign(position.x))),24.);
    }
    if(lifeWing==5.){foragePivot=vec3(0.,.17,-.19);angle=.14*sin(t*3.25)-.31*hop;}
    if(lifeWing==6.){foragePivot=vec3(0.,.24,.22);angle=.065*sin(18.*t);}
    forageRotation=mat2(cos(angle),sin(angle),-sin(angle),cos(angle));
   }
  `+shader.vertexShader.replace('#include <beginnormal_vertex>',`#include <beginnormal_vertex>
    foragePose();objectNormal.yz=forageRotation*objectNormal.yz;`).replace('#include <begin_vertex>',`#include <begin_vertex>
    transformed.yz=foragePivot.yz+forageRotation*(position.yz-foragePivot.yz);`);
 };
 m.customProgramCacheKey=()=> 'small-mammal-bound-v1';
 wildlifeCoat(m,'small');
 return m;
}

export function addLivingFauna(scene:T.Scene,map:ParkMap,terrain:ParkTerrain,trees:readonly {x:number;z:number;y?:number;scale?:number}[]){
 const occupied=roadIndex(map.roads),treeIndex=new NatureSpatialIndex(trees);
 const restricted=map.areas.filter(a=>['beach','pitch','track','pedestrian','playground','golf_course','garden','swimming_pool','marina','fitness_station','outdoor_seating'].includes(a.kind));
 const clear=(x:number,z:number)=>inside(x,z,map.island)&&terrain.land(x,z)&&!terrain.bridge(x,z).active&&
  !terrain.obstructed(x,z,.5)&&!occupied(x,z,'',.75)&&!treeIndex.within(x,z,.85).length&&
  !restricted.some(a=>inside(x,z,a.points)&&!a.holes?.some(h=>inside(x,z,h)));
 const sites=planLivingFauna(habitat.birds,clear),index=new NatureSpatialIndex(sites);
 const material=new T.MeshLambertMaterial({vertexColors:true});
 const beat={value:0},clock={value:0},fur=smallMammalMaterial(clock);
 // Perching pairs share the same instanced meshes as the foraging birds.
 const visitors=[
  {species:'cardinal' as const,phase:0,x:3076.8,z:10.65,endX:3084.5,endZ:19},
  {species:'chickadee' as const,phase:7,x:3079.2,z:10.65,endX:3071.5,endZ:19}
 ];
 const targets:{id:string;x:number;z:number}[]=[];
 scene.userData.birdTargets=targets;
 featherMotion(material,beat);
 const dummy=new T.Object3D(),capacity=8;
 const pools=LIVING_SPECIES.map(kind=>{
  const geo=createLivingGeometry(kind),flap=new T.InstancedBufferAttribute(new Float32Array(capacity*2),2).setUsage(T.DynamicDrawUsage);
  geo.setAttribute('lifeFlap',flap);
  const mesh=new T.InstancedMesh(geo,kind==='squirrel'||kind==='cottontail'?fur:material,capacity);mesh.name='Living Island preview '+kind;
  mesh.visible=false;mesh.count=0;mesh.frustumCulled=true;mesh.castShadow=false;mesh.receiveShadow=false;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);scene.add(mesh);return {kind,mesh,flap};
 });
 const stats={total:sites.length,visible:0,draws:0,bySpecies:Object.fromEntries(LIVING_SPECIES.map(k=>[k,sites.filter(s=>s.species===k).length])),maxDraws:4,intervalMs:125};
 let audioBirds:BiomeEmitter[]|undefined,field:SpatialField|undefined;
 livingAudioFields.set(scene,()=>{audioBirds??=[];return field??=createIslandSoundField(map,terrain,trees.map(t=>({x:t.x,z:t.z,y:t.y??terrain.height(t.x,t.z),scale:t.scale??1})),()=>audioBirds??[]);});
 const close:{pool:typeof pools[number];slot:number;site:LivingSite}[]=[];
 let gateVisible=false;
 let last=-Infinity,lastX=Infinity,lastZ=Infinity,limit=6,range=110;
 return {stats,setQuality(q:string){limit=q==='smooth'?3:q==='high'?8:6;range=q==='smooth'?75:q==='high'?135:110;last=-Infinity;},
  update(time:number,x:number,z:number){
   if(![time,x,z].every(Number.isFinite))return;
   clock.value=time;beat.value=(time*38)%(Math.PI*2);
   const skip=time>=last&&time-last<.125&&Math.hypot(x-lastX,z-lastZ)<10;
   // Keep the site search at 8 Hz. Only close animals need the
   // intermediate poses to show all the beats of a short bound.
   if(skip){
    for(const {pool,slot,site} of close){
     const pose=livingPose(site,time);
     if(!clear(pose.x,pose.z))continue;
     const y=terrain.height(pose.x,pose.z);if(!Number.isFinite(y))continue;
     dummy.position.set(pose.x,y+pose.up+.005,pose.z);dummy.rotation.set(-.28*pose.flap,pose.yaw,0,'YXZ');
     dummy.scale.setScalar(1);dummy.updateMatrix();pool.mesh.setMatrixAt(slot,dummy.matrix);
     pool.flap.setXY(slot,pose.up/(site.species==='squirrel'?.063:.12),site.phase);
     pool.mesh.instanceMatrix.needsUpdate=pool.flap.needsUpdate=true;
    }
    if(!gateVisible)return;
    for(let i=0;i<visitors.length;i++){
     const site=visitors[i],p=pools[i],pose=perchPose(site,time);
     dummy.position.set(pose.x,terrain.height(site.x,site.z)+pose.up+.005,pose.z);
     dummy.rotation.set(0,pose.yaw,pose.flight*.12,'XYZ');dummy.scale.setScalar(i===1?.78:1);
     dummy.updateMatrix();p.mesh.setMatrixAt(0,dummy.matrix);
     p.flap.setXY(0,Math.min(1,pose.flight*3),site.phase);
     p.mesh.instanceMatrix.needsUpdate=p.flap.needsUpdate=true;
    }
    return;
   }
   last=time;lastX=x;lastZ=z;close.length=0;
   if(audioBirds)audioBirds.length=0;
   targets.length=0;targets.push(...(scene.userData.coastalTargets||[]));
   for(const p of pools)p.mesh.count=0;
   const nearby=index.within(x,z,range).sort((a,b)=>Math.hypot(a.x-x,a.z-z)-Math.hypot(b.x-x,b.z-z));
   const preserve=!!scene.userData.preserveBounds&&Math.hypot(x-3078,z-13)<75;
   gateVisible=preserve;
   for(const site of preserve?[...visitors,...nearby]:nearby){
    const p=pools[LIVING_SPECIES.indexOf(site.species)];if(p.mesh.count>=limit)continue;
    const visitsGate='endX' in site;
    const bird=site.species==='cardinal'||site.species==='chickadee';
    let pose=visitsGate?perchPose(site,time):livingPose(site,time);
    // Recheck the actual moving point: site-envelope tests alone cannot prove a narrow obstacle is absent.
    if(!visitsGate&&!clear(pose.x,pose.z))continue;
    if(bird){
     const dog=scene.userData.chasingDog;
     const flush=dog?T.MathUtils.smoothstep(7-Math.hypot(pose.x-dog.x,pose.z-dog.z),0,5):0;
     if(visitsGate){
      const wait=7-(((time+site.phase)%10+10)%10);
      if(flush>.15&&wait>0){site.phase=(site.phase+wait)%20;pose=perchPose(site,time)}
     }else{
      pose.up+=flush*3;
      pose.flight=Math.max(pose.flight,flush);
     }
     targets.push({id:site.species+':'+site.x+':'+site.z,x:pose.x,z:pose.z});
    }
    const y=terrain.height(pose.x,pose.z);if(!Number.isFinite(y))continue;
    const pitch=!bird&&'flap' in pose?-.28*Number(pose.flap):0;
    dummy.position.set(pose.x,y+pose.up+.005,pose.z);
    dummy.rotation.set(pitch,pose.yaw,pose.flight*.12,bird?'XYZ':'YXZ');
    if(!bird&&!visitsGate&&Math.hypot(pose.x-x,pose.z-z)<24)close.push({pool:p,slot:p.mesh.count,site});
    dummy.scale.setScalar(site.species==='chickadee'?.78:1);dummy.updateMatrix();
    p.flap.setXY(p.mesh.count,bird?Math.min(1,pose.flight*3):pose.up/(site.species==='squirrel'?.063:.12),site.phase);p.mesh.setMatrixAt(p.mesh.count++,dummy.matrix);
    if(audioBirds&&(site.species==='cardinal'||site.species==='chickadee'))audioBirds.push({id:site.species+':'+site.x+':'+site.z,kind:'birds',x:pose.x,y:y+pose.up+.18,z:pose.z});
   }
   stats.visible=stats.draws=0;
   for(const p of pools){p.mesh.visible=p.mesh.count>0;if(p.mesh.visible){p.mesh.computeBoundingSphere();p.mesh.boundingSphere!.radius+=gateVisible?1.2:.2;p.mesh.instanceMatrix.needsUpdate=true;p.flap.needsUpdate=true;stats.visible+=p.mesh.count;stats.draws++;}}
  }};
}

/** Cosmetic access plates fitted to sampled pavement, not raised collision solids. */
export function addIslandUtilityAccess(scene:T.Scene,map:ParkMap,terrain:ParkTerrain,singleDraw=false){
 const occupied=roadIndex(map.roads),crossings=mappedCrossings(map);
 const surface=(x:number,z:number)=>terrain.roadContact.height(x,z,terrain.height(x,z));
 const clear=(s:UtilitySite)=>{
  if(crossings.some(c=>Math.hypot(c.point[0]-s.x,c.point[1]-s.z)<9)||
    (map.traffic||[]).some(c=>Math.hypot(c.p[0]-s.x,c.p[1]-s.z)<9))return false;
  const center=surface(s.x,s.z);
  for(let i=-1;i<16;i++){
   const a=i*Math.PI/8,d=i<0?0:s.radius*1.42,x=s.x+Math.cos(a)*d,z=s.z+Math.sin(a)*d;
   const base=terrain.height(x,z),y=surface(x,z);
   if(!inside(x,z,map.island)||!terrain.land(x,z)||terrain.bridge(x,z).active||terrain.obstructed(x,z,.4)||
     occupied(x,z,s.roadId,.35)||!Number.isFinite(y)||y<=base+.002||Math.abs(y-center)>.025)return false;
  }
  return true;
 };
 const sites=planUtilityAccess(map.roads,clear),groups=new Map<string,T.BufferGeometry[]>();
 const mat=new T.MeshStandardMaterial({color:0xffffff,vertexColors:true,roughness:.78,metalness:.42,name:'Utility access cover marking'});
 function add(s:UtilitySite,g:T.BufferGeometry,c:number){
  g.rotateX(-Math.PI/2);g.translate(s.x,0,s.z);
  const p=g.getAttribute('position');
  for(let i=0;i<p.count;i++)p.setY(i,surface(p.getX(i),p.getZ(i))+.003);
  g.computeVertexNormals();
  const geo=colored(g,c);geo.deleteAttribute('lifeWing');
  const key=Math.floor(s.x/256)+','+Math.floor(s.z/256),list=groups.get(key)||[];list.push(geo);groups.set(key,list);
 }
 for(const s of sites){
  if(s.kind==='road-cover'){
   add(s,new T.CircleGeometry(s.radius*.82,24),0x515653);
   add(s,new T.RingGeometry(s.radius*.82,s.radius,24),0x333a37);
  }else{
   add(s,new T.PlaneGeometry(s.radius*1.7,s.radius*1.7),0x636863);
  }
 }
 // The whole island has only a few thousand plate triangles. On Metal a
 // single opaque draw is cheaper than separate submissions for every tile.
 // Keep the original tile and vertex order, elevations, normals and tints.
 const batches=(singleDraw||scene.userData.batchOpaqueLandmarks===true)&&groups.size?[Array.from(groups.values()).flat()]:groups.values();
 for(const list of batches){
  const geometry=mergeGeometries(list)!;list.forEach(g=>g.dispose());geometry.computeBoundingSphere();
  const mesh=new T.Mesh(geometry,mat);mesh.name='Preview pavement utility access';mesh.receiveShadow=true;scene.add(mesh);
 }
 return {roadCovers:sites.filter(s=>s.kind==='road-cover').length,walkAccess:sites.filter(s=>s.kind==='walk-access').length,tiles:groups.size,
  provenance:'Art-directed map-constrained preview; not surveyed access-point locations.'};
}
