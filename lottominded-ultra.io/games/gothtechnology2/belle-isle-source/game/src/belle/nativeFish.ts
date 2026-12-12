import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {inside,segment,type ParkMap,type ParkTerrain} from './terrain.ts';
import {getDisplayedWater} from './displayedWater.ts';
import type {BeachShelf} from './shorelineDepth.ts';
import {DETROIT_RIVER_REALISM_ENABLED} from './detroitRiverEnvironment.ts';
import {createAquaticDetail,skinCoordinates} from './aquaticDetail.ts';
import {createNativeFishResponses,applyNativeFishResponse,type NativeFishEnvironment} from './nativeFishEnvironment.ts';

export const NATIVE_FISH={
 shiner:{name:'Emerald shiner',length:.16,count:24,speed:.34,beat:8.4},
 perch:{name:'Yellow perch',length:.30,count:12,speed:.23,beat:5.1},
 walleye:{name:'Walleye',length:.78,count:2,speed:.16,beat:3.4},
 sturgeon:{name:'Lake sturgeon',length:1.85,count:1,speed:.095,beat:1.7}
} as const;
export type NativeFishSpecies=keyof typeof NATIVE_FISH;
export type FishSchool={id:string;species:NativeFishSpecies;x:number;z:number;waterY:number;depth:number;radius:number;count:number;phase:number;cruiseDepth?:number};
type FishTerrain=Pick<ParkTerrain,'land'|'obstructed'|'bridge'>;
/** Counts and swimming loops are art direction, never a local wildlife census.
 * Only fully contained mapped water disks are admitted, including body length. */
export function planNativeFish(map:ParkMap,terrain:FishTerrain,shelf:BeachShelf){
 const schools:FishSchool[]=[];
 const accept=(species:NativeFishSpecies,x:number,z:number,waterY:number,radius:number,depthAt:(x:number,z:number)=>number|null)=>{
  if(schools.length>=32||schools.some(s=>Math.hypot(s.x-x,s.z-z)<(species==='perch'||species==='shiner'?36:10)))return false;
  const reach=radius+NATIVE_FISH[species].length*.65+.25;let depth=Infinity;
  if(terrain.obstructed(x,z,reach))return false;
  if(waterY===0){
   const landRings=[map.island,map.mainland,...(map.outerIslets??[]).map(p=>p.points)];
   if(landRings.some(r=>r.some((p,i)=>segment(x,z,p,r[(i+1)%r.length]).d<reach)))return false;
  }
  for(let i=-1;i<32;i++){
   const a=i*Math.PI/16,px=x+(i<0?0:Math.cos(a)*reach),pz=z+(i<0?0:Math.sin(a)*reach),d=depthAt(px,pz);
   if(d===null||d<(species==='sturgeon'?2.4:.65)||terrain.land(px,pz,waterY-.1)||terrain.obstructed(px,pz,.25)||terrain.bridge(px,pz).active)return false;
   depth=Math.min(depth,d);
  }
  schools.push({id:'native-fish-'+schools.length,species,x,z,waterY,depth,radius,count:NATIVE_FISH[species].count,phase:schools.length*2.399963});return true;
 };
 for(const p of shelf.profiles){
  let along=0;
  for(const e of p.waterside){const dx=e.b[0]-e.a[0],dz=e.b[1]-e.a[1],len=Math.hypot(dx,dz);if(len<.1)continue;
   const steps=Math.max(1,Math.ceil(len/27));
   for(let j=0;j<steps;j++){const t=(j+.5)/steps,x=e.a[0]+dx*t,z=e.a[1]+dz*t;
    for(const side of [-1,1]){
     const px=x+dz/len*side*15,pz=z-dx/len*side*15,species:NativeFishSpecies=along%3===0?'perch':'shiner';
     if(along<12&&accept(species,px,pz,0,3.8,(x,z)=>shelf.sample(x,z)?.depth??null))along++;
    }
   }
  }
  // Rare larger fish remain in the deeper authored outer beach shelf.
  for(const species of ['sturgeon','walleye'] as const){let placed=false;
   for(const e of p.waterside){if(placed)break;const dx=e.b[0]-e.a[0],dz=e.b[1]-e.a[1],len=Math.hypot(dx,dz);if(len<3)continue;
    for(const side of [-1,1])if(accept(species,(e.a[0]+e.b[0])/2+dz/len*side*28,(e.a[1]+e.b[1])/2-dx/len*side*28,0,2.8,(x,z)=>shelf.sample(x,z)?.depth??null)){placed=true;break;}
   }
  }
 }
 for(const w of map.water??[]){
  // Retain the koi pond's curated non-native ornamental fish population.
  if(inside(1336,1149,w.points)||w.points.length<3)continue;
  const wet=(x:number,z:number)=>inside(x,z,w.points)&&!w.holes.some(h=>inside(x,z,h));
  const depth=(x:number,z:number)=>wet(x,z)?.83:null;
  let admitted=0;
  for(let i=1;i<w.points.length&&admitted<2;i+=Math.max(1,Math.floor(w.points.length/18))){
   const a=w.points[i-1],b=w.points[i],dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);if(len<.1)continue;
   for(const side of [-1,1]){const x=(a[0]+b[0])/2+dz/len*side*9,z=(a[1]+b[1])/2-dx/len*side*9;
    // Exact edge distance rejects narrow peninsulas or tiny unsampled holes.
    const reach=4.1;if([w.points,...w.holes].some(r=>r.some((p,j)=>segment(x,z,p,r[(j+1)%r.length]).d<reach)))continue;
    if(accept(admitted?'shiner':'perch',x,z,1.05,3.4,depth))admitted++;
   }
  }
 }
 return schools;
}
export type NativeFishPose={x:number;y:number;z:number;yaw:number;scale:number};
export function nativeFishPose(s:FishSchool,index:number,time:number,out:NativeFishPose={x:0,y:0,z:0,yaw:0,scale:0}){
 const species=NATIVE_FISH[s.species],phase=s.phase+index*2.399963,ring=.34+.62*((index*7%13)/13);
 const a=time*species.speed+s.phase,r=s.radius*.54,offset=s.radius*.38*ring;
 const x=s.x+Math.cos(a)*r+Math.cos(phase)*offset,z=s.z+Math.sin(a)*r*.72+Math.sin(phase)*offset;
 const below=s.cruiseDepth!==undefined?s.cruiseDepth+.23*Math.sin(phase+a*.6):s.species==='sturgeon'?Math.min(s.depth-.4,2.35):Math.min(s.depth-.20,.42+(index%4)*.055);
 out.x=x;out.y=s.waterY-below+Math.sin(a*1.4+phase)*.035;out.z=z;out.yaw=Math.atan2(-Math.sin(a),Math.cos(a)*.72);out.scale=species.length*(.87+(index%5)*.055);return out;
}
export function createNativeFishGeometry(species:NativeFishSpecies,lod:number,river=true){
 const segments=lod===0?20:lod===1?10:6,rows=lod===0?12:lod===1?6:4;
 const long=species==='sturgeon',slim=species==='shiner',body=new T.SphereGeometry(1,segments,rows);
 body.scale(slim?.065:long?.10:.095,slim?.09:long?.10:.15,.39);body.translate(0,0,.06);
 const pos=body.attributes.position,color=new Float32Array(pos.count*3),c=new T.Color(),dark=new T.Color(long?0x49534e:slim?0x427a6b:0x596c31),flank=new T.Color(long?0x9b9c85:slim?0xa8c7c1:species==='perch'?0xb3aa51:0x9caa73),belly=new T.Color(0xc5c6ae);
 for(let i=0;i<pos.count;i++){const y=pos.getY(i),z=pos.getZ(i);c.copy(flank).lerp(y>0?dark:belly,Math.min(1,Math.abs(y)/.12));if(species==='perch'&&Math.sin(z*48)>.55)c.lerp(dark,.7);c.toArray(color,i*3);}
 body.setAttribute('color',new T.BufferAttribute(color,3));
 if(river&&long){
  // Continue the skin over the tapered rostrum, keeping the eyes behind the taper.
  for(let i=0;i<pos.count;i++){
   const t=T.MathUtils.smoothstep(pos.getZ(i),.35,.46);
   pos.setXYZ(i,pos.getX(i)*(1-.38*t),pos.getY(i)*(1-.55*t)-.023*t,pos.getZ(i)+.087*t*t);
  }
  body.computeVertexNormals();
 }
 const parts=[body.toNonIndexed()];body.dispose();
 const fin=(points:number[],hex:number)=>{const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(points,3));g.computeVertexNormals();const colors=new Float32Array(points.length);for(let i=0;i<points.length/3;i++)new T.Color(hex).toArray(colors,i*3);g.setAttribute('color',new T.BufferAttribute(colors,3));g.setAttribute('uv',new T.Float32BufferAttribute(new Float32Array(points.length/3*2),2));parts.push(g);};
 if(!river){
  const tailTop=long?.25:.19,finColor=long?0x737e71:slim?0x8eaaa0:0xa68e4d;
  fin([0,0,-.29,0,tailTop,-.57,0,.015,-.47,0,0,-.29,0,.015,-.47,0,-.15,-.54],finColor);
  if(lod<2){for(const side of [-1,1])fin([side*.055,-.025,.15,side*.21,-.08,-.04,side*.065,-.07,-.11],finColor);
   fin([0,.1,.17,0,.26,-.05,0,.09,-.25],finColor);
   for(const side of [-1,1]){const eye=new T.SphereGeometry(.016,lod?6:10,lod?4:6);eye.scale(.4,1,1);eye.translate(side*.046,.038,.36);const n=eye.attributes.position.count,colors=new Float32Array(n*3);for(let i=0;i<n;i++)new T.Color(0x101e1c).toArray(colors,i*3);eye.setAttribute('color',new T.BufferAttribute(colors,3));parts.push(eye.toNonIndexed());eye.dispose();}
  }
  if(long&&lod<2){for(let j=0;j<8;j++){const z=.29-j*.075;fin([-.025,.08,z-.02,0,.135,z,.025,.08,z+.02],0xc3c4aa);}fin([0,-.05,.38,0,-.06,.62,.03,-.03,.39],0xa6aa91);}
 }else{
  const finColor=long?0x737e71:slim?0x8eaaa0:species==='perch'?0xb4763b:0x958551;
  const height=slim?.09:long?.10:.15,width=slim?.065:long?.10:.095;
  // Fan the rays from a shared root inside the body. Offsetting the centre
  // gives the membrane a small fold that catches light as the fish turns.
  const fan=(base:number[],edge:number[][],tint:number)=>{
   for(let i=1;i<edge.length;i++){
    const [a,b]=[edge[i-1],edge[i]],mid=a.map((v,k)=>(v+b[k])*.5+(k===0?.0018:0));
    fin([...base,...a,...mid],tint);fin([...base,...mid,...b],new T.Color(tint).multiplyScalar(.73).getHex());
   }
  };
  if(lod===0){
   const reach=long?.20:slim?.118:.145;
   fan([0,0,-.245],[[0,.044,-.32],[0,reach*.84,-.505],[0,reach,-.565],[0,reach*.69,-.54],[0,.032,-.478],[0,.006,-.467],[0,-.056,-.49],[0,-.118,-.544],[0,-.11,-.506],[0,-.036,-.32]],finColor);
   const top=height*(long?1.35:1.54),offset=long?-.14:0;
   fan([0,height*.45,offset],[[0,height*.67,.15+offset],[0,top,.086+offset],[0,top*.94,.04+offset],[0,top*.82,-.018+offset],[0,top*.63,-.106+offset],[0,height*.48,-.163+offset]],dark.getHex());
   if(!slim&&!long)fan([0,.05,-.134],[[0,.115,-.075],[0,.176,-.118],[0,.157,-.18],[0,.135,-.218],[0,.061,-.244]],finColor);
   for(const side of [-1,1]){
    fan([side*width*.91,-.018,.163],[[side*width,-.012,.14],[side*.148,-.044,.062],[side*.17,-.085,-.018],[side*.156,-.092,-.038],[side*.137,-.093,-.033],[side*width,-.057,.107]],finColor);
    fan([side*.02,-height*.62,.018],[[side*.05,-height*.82,.02],[side*.069,-height*1.22,-.054],[side*.072,-height*1.23,-.092],[side*.026,-height*.64,-.086]],finColor);
   }
  }else{
   fin([0,0,-.25,0,long?.20:.145,-.57,0,.015,-.47,0,0,-.25,0,.015,-.47,0,-.13,-.54],finColor);
   if(lod===1){
    for(const side of [-1,1])fin([side*.055,-.025,.15,side*.17,-.08,-.04,side*.065,-.07,-.11],finColor);
    fin([0,height*.50,.17,0,height*1.54,.02,0,height*.45,-.19],finColor);
   }
  }
  if(lod<2)for(const side of [-1,1]){
   const eyeY=height*.28,eyeX=width*Math.sqrt(1-.28**2-(.28/.39)**2);
   const eye=new T.SphereGeometry(slim?.016:.021,lod?6:10,lod?4:6);
   eye.scale(.54,1,1);eye.translate(side*eyeX,eyeY,.34);
   const n=eye.attributes.position.count,colors=new Float32Array(n*3);
   for(let i=0;i<n;i++)new T.Color(Math.abs(eye.attributes.position.getX(i))>eyeX+.006?0x08161a:0xcfad64).toArray(colors,i*3);
   eye.setAttribute('color',new T.BufferAttribute(colors,3));parts.push(eye.toNonIndexed());eye.dispose();
  }
  if(long&&lod<2){
   for(let j=0;j<8;j++){const z=.29-j*.075,y=height*Math.sqrt(1-((z-.06)/.39)**2);fin([-.02,y-.02,z-.03,0,y+.019,z,.02,y-.02,z+.022],0xc3c4aa);}
  }
 }
 const geometry=mergeGeometries(parts)!;
 if(river)geometry.userData.bodyVertices=parts[0].attributes.position.count;
 parts.forEach(g=>g.dispose());geometry.computeBoundingSphere();geometry.boundingSphere!.radius+=.08;return geometry;
}

// Stable world cells populate open water outside the authored beach shelf.
// Recycling the distant row leaves nearby schools on their original paths.
const cellSize=9,cellCount=5,riverSlots=cellCount*cellCount;
export function openRiverSchool(ix:number,iz:number):FishSchool{
 const hash=(Math.imul(ix,73856093)^Math.imul(iz,19349663))>>>0;
 const species:NativeFishSpecies=hash%13===0?'sturgeon':hash%3===0?'perch':hash%7===0?'shiner':'walleye';
 return {id:'channel-'+ix+'-'+iz,species,x:(ix+.5)*cellSize,z:(iz+.5)*cellSize,
  depth:5.52,waterY:0,radius:3.4,count:Math.min(10,NATIVE_FISH[species].count),phase:(hash%628)*.01,
  cruiseDepth:species==='sturgeon'?3.75:species==='shiner'?1.15:1.65+(hash%19)*.095};
}
export function addNativeFish(
 scene:T.Scene,map:ParkMap,terrain:ParkTerrain,shelf:BeachShelf|undefined,
 environmentOrRiver?:NativeFishEnvironment|boolean,
 river=typeof environmentOrRiver==='boolean'?environmentOrRiver:DETROIT_RIVER_REALISM_ENABLED
){
 const schools=shelf?planNativeFish(map,terrain,shelf):[],surface=getDisplayedWater(scene),dummy=new T.Object3D(),frustum=new T.Frustum(),matrix=new T.Matrix4(),time={value:0};
 const permanent=schools.length;
 const environment=typeof environmentOrRiver==='object'?environmentOrRiver:undefined;
 // Channel schools are recreated as the camera crosses cells. Only the authored
 // schools participate in the fixed-step response and own persistent offsets.
 const responses=environment?createNativeFishResponses(schools.slice(0,permanent),environment):undefined;
 const pose:NativeFishPose={x:0,y:0,z:0,yaw:0,scale:0};
 const detail=river&&surface&&typeof document!=='undefined'?createAquaticDetail(scene,map,terrain,surface,shelf):undefined;
 const pools=(Object.keys(NATIVE_FISH) as NativeFishSpecies[]).flatMap(species=>{
  const plannedCapacity=schools.filter(s=>s.species===species).reduce((n,s)=>n+s.count,0);
  const createMaterial=(maps?:typeof detail)=>{
   const material=new T.MeshStandardMaterial({name:NATIVE_FISH[species].name+' · wet scales',vertexColors:true,roughness:.34,metalness:.09,side:T.DoubleSide});
   material.onBeforeCompile=shader=>{shader.uniforms.fishTime=time;shader.vertexShader='uniform float fishTime;attribute float fishPhase;\n'+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>\nfloat tailWeight=smoothstep(.10,.55,-position.z);transformed.x+=sin(fishTime*${NATIVE_FISH[species].beat.toFixed(2)}+fishPhase-position.z*6.)*.068*tailWeight;`);};
   if(maps){
    material.map=maps.scales;material.normalMap=maps.relief;material.normalScale.setScalar(.55);
    const tail=material.onBeforeCompile;
    material.onBeforeCompile=(shader,renderer)=>{
     tail.call(material,shader,renderer);
     shader.vertexShader=shader.vertexShader.replace('#include <uv_vertex>',`#include <uv_vertex>
      float atlasOffset=.5*step(.5,fract(fishPhase*.618034));
      vMapUv.x+=atlasOffset;
      vNormalMapUv.x+=atlasOffset;`);
    };
   }
   material.customProgramCacheKey=()=>river?'native-fish-tail-v2-'+species+(material.map?'-scales':''):'native-fish-tail-v1-'+species;
   return material;
  };
  // The atlases apply only to LOD 0. All unmapped LODs share their species material.
  const sharedMaterial=createMaterial(),detailedMaterial=detail?createMaterial(detail):undefined;
  return [0,1,2].map(lod=>{
   const reserve=river&&lod===0?riverSlots*Math.min(10,NATIVE_FISH[species].count):0;
   const capacity=Math.max(1,plannedCapacity+reserve);
   const geometry=createNativeFishGeometry(species,lod,river),phase=new T.InstancedBufferAttribute(new Float32Array(capacity),1).setUsage(T.DynamicDrawUsage);geometry.setAttribute('fishPhase',phase);
   if(detailedMaterial&&lod===0)skinCoordinates(species,geometry,geometry.userData.bodyVertices);
   const material=lod===0?(detailedMaterial??sharedMaterial):sharedMaterial;
   const mesh=new T.InstancedMesh(geometry,material,capacity);mesh.name=NATIVE_FISH[species].name+' · LOD '+lod;mesh.count=0;mesh.visible=false;mesh.frustumCulled=true;mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);mesh.boundingSphere=new T.Sphere(new T.Vector3(),0);scene.add(mesh);
   return {species,lod,mesh,phase,phaseDirty:false};
  });
 });
 const envelopes=schools.map(s=>new T.Sphere(new T.Vector3(s.x,s.waterY-s.depth*.5,s.z),Math.hypot(s.radius+NATIVE_FISH[s.species].length,s.depth)+.4));
 const stats={plannedFish:schools.reduce((n,s)=>n+s.count,0),plannedSchools:schools.length,visible:0,schools:0,draws:0,triangles:0,species:[...new Set(schools.map(s=>NATIVE_FISH[s.species].name))],visibleSpecies:[] as string[],culledSchools:0,poseUpdates:0,clock:0};
 let quality='high',previous:number|undefined,lastPose=-Infinity,wasRunning=false;
 const eye=new T.Vector3();const selections=new Int8Array(permanent+(river?riverSlots:0)).fill(-1);let viewKey='',channelKey='';
 function selectChannel(){
  if(!river||!surface)return false;
  const cx=Math.floor(eye.x/cellSize),cz=Math.floor(eye.z/cellSize);
  const key=eye.y<.22&&!surface.datum(eye.x,eye.z)?cx+','+cz:'';
  if(key===channelKey)return false;
  channelKey=key;schools.length=envelopes.length=permanent;
  if(key)for(let dx=-2;dx<=2;dx++)for(let dz=-2;dz<=2;dz++){
   const s=openRiverSchool(cx+dx,cz+dz);
   if(shelf?.sample(s.x,s.z)||surface.datum(s.x,s.z)||!surface.isWater(s.x,s.z)||
      terrain.bridge(s.x,s.z).active||terrain.obstructed(s.x,s.z,4.5))continue;
   schools.push(s);
   envelopes.push(new T.Sphere(new T.Vector3(s.x,-s.cruiseDepth!,s.z),s.radius+NATIVE_FISH[s.species].length));
  }
  stats.plannedSchools=schools.length;stats.plannedFish=schools.reduce((n,s)=>n+s.count,0);
  return true;
 }
 return {stats,schools,setQuality(q:string){quality=q;viewKey='';},
  update(now:number,x:number,z:number,camera:T.Camera,running=true,reduced=false){
   const dt=previous===undefined?0:now-previous;previous=now;
   if(running&&wasRunning&&dt>0&&dt<=.5)time.value+=reduced?dt*.25:dt;wasRunning=running;
   responses?.advance(time.value);
   stats.clock=time.value;camera.updateMatrixWorld();matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);frustum.setFromProjectionMatrix(matrix);camera.getWorldPosition(eye);
   detail?.update(time.value,eye,frustum,quality);
   const range=quality==='smooth'?40:quality==='automatic'?95:125;let changed=selectChannel();
   for(let i=0;i<schools.length;i++){
    const d=eye.distanceTo(envelopes[i].center),lod=d<28?0:d<65?1:2;
    const selection=d<(i>=permanent?18:range+envelopes[i].radius)&&frustum.intersectsSphere(envelopes[i])?lod:-1;
    if(selection!==selections[i])changed=true;selections[i]=selection;
   }
   const key=quality+':'+running+':'+reduced;
   if(!changed&&key===viewKey&&time.value-lastPose<1/30)return;viewKey=key;lastPose=time.value;stats.poseUpdates++;stats.visible=stats.schools=stats.draws=stats.triangles=stats.culledSchools=0;stats.visibleSpecies=[];
   for(const p of pools){p.mesh.count=0;p.mesh.boundingSphere!.makeEmpty();p.phaseDirty=false;}
   for(let si=0;si<schools.length;si++){const s=schools[si],lod=selections[si];if(lod<0){stats.culledSchools++;continue;}const pool=pools.find(p=>p.species===s.species&&p.lod===lod)!;let visible=0;
    const response=responses?.offsets[si],responsive=!!response&&(response.x!==0||response.z!==0||response.dive!==0||response.alarm!==0)&&!terrain.obstructed(s.x,s.z,s.radius+NATIVE_FISH[s.species].length*.65+.25);
    for(let i=0;i<s.count;i++){const p=nativeFishPose(s,i,time.value,pose),baseX=p.x,baseY=p.y,baseZ=p.z,baseYaw=p.yaw;
     if(responsive)applyNativeFishResponse(p,s,response!);
     let wet=s.waterY===0?shelf?.sample(p.x,p.z):undefined;
     // Preserve the original pose if a changed shelf or water-body boundary
     // rejects a response. Environmental effects never remove a fish.
     if(responsive&&((s.waterY===0&&!wet)||(surface&&surface.datum(p.x,p.z)!==s.waterY))){p.x=baseX;p.y=baseY;p.z=baseZ;p.yaw=baseYaw;wet=s.waterY===0?shelf?.sample(p.x,p.z):undefined;}
     if(s.cruiseDepth!==undefined){
      if(wet||!surface?.isWater(p.x,p.z)||surface.datum(p.x,p.z)||terrain.bridge(p.x,p.z).active)continue;
     }else if(s.waterY===0&&!wet)continue;
     if(river&&(p.x-eye.x)**2+(p.y-eye.y)**2+(p.z-eye.z)**2<.6)continue;
     // Never intersect the modeled sediment, wave trough or another water body.
     const level=surface?.height(p.x,p.z)??s.waterY,bodyRadius=NATIVE_FISH[s.species].length*.17;
     p.y=Math.min(p.y,level-bodyRadius-.06);p.y=Math.max(p.y,s.waterY-(wet?.depth??s.depth)+bodyRadius+.06);
     dummy.position.set(p.x,p.y,p.z);dummy.rotation.set(0,p.yaw,0);dummy.scale.setScalar(p.scale);dummy.updateMatrix();pool.mesh.setMatrixAt(pool.mesh.count,dummy.matrix);
     // Phase is constant while a pool keeps the same occupants. Compare the
     // stored Float32 value so rounding cannot create spurious upload work.
     const phase=s.phase+i*2.399963;
     if(pool.phase.getX(pool.mesh.count)!==Math.fround(phase)){pool.phase.setX(pool.mesh.count,phase);pool.phaseDirty=true;}
     pool.mesh.count++;visible++;
    }
    if(visible){pool.mesh.boundingSphere!.union(envelopes[si]);stats.schools++;stats.visible+=visible;if(!stats.visibleSpecies.includes(NATIVE_FISH[s.species].name))stats.visibleSpecies.push(NATIVE_FISH[s.species].name);}
   }
   for(const p of pools){p.mesh.visible=p.mesh.count>0;if(p.mesh.visible){p.mesh.instanceMatrix.needsUpdate=true;if(p.phaseDirty)p.phase.needsUpdate=true;stats.draws++;stats.triangles+=p.mesh.count*p.mesh.geometry.attributes.position.count/3;}}
  },
  dispose(){detail?.dispose();for(const p of pools){p.mesh.removeFromParent();p.mesh.dispose();p.mesh.geometry.dispose();}for(const material of new Set(pools.map(p=>p.mesh.material)))material.dispose();}
 };
}
