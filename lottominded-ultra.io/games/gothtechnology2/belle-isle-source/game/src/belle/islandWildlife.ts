import {wildlifeCoat} from './wildlifeCoat.ts';
import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {inside,segment,type ParkMap,type ParkTerrain} from './terrain.ts';
import {planDeerPreserve,createDeerHerd,stepDeer,deerPreserveFenceBoxes,DEER_BODY_RADIUS,DEER_AWARENESS,DEER_BEHAVIOR_STEP,DEER_GRAZE_PIVOT,DEER_GRAZE_ANGLE,DEER_TAIL_ANGLE,insideDeerPreserve,moveWithinPreserve,type WildlifePoint,type DeerPreserve} from './deerPreserve.ts';
import {NATIVE_BIRD_SPECIES,createNativeBirdMotion,nativeBirdMotionPose,startleNativeBird,wildlifeLod,type NativeBirdSpecies,type BirdRoute} from './islandWildlifePlan.ts';

type Tree={x:number;z:number;y?:number;scale?:number};
type Parts={ell:(color:number,x:number,y:number,z:number,sx:number,sy:number,sz:number,joint?:number,pivot?:number[],roll?:number)=>void;rod:(color:number,a:number[],b:number[],r:number,joint?:number,pivot?:number[])=>void;finish:()=>T.BufferGeometry};
function modelParts(low:boolean):Parts{
 const list:T.BufferGeometry[]=[],color=new T.Color();
 function part(g:T.BufferGeometry,c:number,joint=0,pivot=[0,0,0]){
  const geo=g.index?g.toNonIndexed():g;if(geo!==g)g.dispose();const count=geo.attributes.position.count,colors=new Float32Array(count*3),pivots=new Float32Array(count*3);color.set(c);
  for(let i=0;i<count;i++){color.toArray(colors,i*3);pivots.set(pivot,i*3);}
  geo.setAttribute('color',new T.BufferAttribute(colors,3));geo.setAttribute('faJoint',new T.Float32BufferAttribute(new Float32Array(count).fill(joint),1));geo.setAttribute('faPivot',new T.BufferAttribute(pivots,3));list.push(geo);
 }
 return {ell(c,x,y,z,sx,sy,sz,joint=0,pivot=[0,0,0],roll=0){const g=new T.SphereGeometry(1,low?6:12,low?4:8);g.scale(sx,sy,sz);g.rotateZ(roll);g.translate(x,y,z);part(g,c,joint,pivot);},
  rod(c,a,b,r,joint=0,pivot=[0,0,0]){const start=new T.Vector3(...a),end=new T.Vector3(...b),d=end.clone().sub(start);const g=new T.CylinderGeometry(r*.75,r,d.length(),low?4:7);g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),d.clone().normalize()));const mid=start.add(end).multiplyScalar(.5);g.translate(mid.x,mid.y,mid.z);part(g,c,joint,pivot);},
  finish(){const g=mergeGeometries(list)!;list.forEach(p=>p.dispose());g.computeBoundingSphere();return g;}};
}

/** Original species-specific procedural anatomy, with separate feather/wrist
 * and shoulder transforms. Shared geometry is submitted once per species LOD. */
export function createNativeBirdGeometry(species:NativeBirdSpecies,low=false){
 const p=modelParts(low),heron=species==='great-blue-heron',king=species==='belted-kingfisher';
 const back=heron?0x768993:king?0x526f83:0x22272a,light=heron?0xc5c6b7:king?0xe7e5d4:0x252628;
 const bodyY=heron?.70:.13,bodyLength=heron?.32:king?.13:.10,bodyWidth=heron?.16:king?.07:.052;
 p.ell(back,0,bodyY,0,bodyWidth,heron?.19:.075,bodyLength);
 p.ell(light,0,bodyY-.025,bodyLength*.45,bodyWidth*.85,heron?.14:.064,bodyLength*.62);
 const neckY=heron?1.01:.205,headZ=heron?.28:.09,headY=heron?1.27:.235;
 if(heron){p.rod(0xb5b9b1,[0,.76,.17],[0,1.06,.11],.055);p.rod(0xc7c9bd,[0,1.06,.11],[0,1.24,.28],.046);p.ell(0x39454c,0,1.12,.17,.019,.10,.03);}
 p.ell(back,0,headY,headZ,heron?.075:king?.046:.037,heron?.08:.045,heron?.11:.048);
 if(king){for(let i=0;i<(low?2:5);i++)p.ell(back,0,headY+.038+i*.005,headZ-.014-i*.008,.015,.033,.015,0,[0,0,0],.18);p.ell(light,0,.18,.08,.066,.016,.069);}
 p.ell(heron?0xd4b476:king?0x45494a:0x303534,0,headY-.01,headZ+(heron?.14:.057),heron?.024:.012,heron?.018:.009,heron?.15:king?.065:.034);
 for(const side of [-1,1]){
  p.ell(heron?0xe0cc72:0x161b1e,side*(heron?.062:.033),headY+.009,headZ+(heron?.059:.026),heron?.012:.006,heron?.014:.007,heron?.014:.007);
  if(!low)p.ell(0x070b0e,side*(heron?.071:.038),headY+.01,headZ+(heron?.06:.029),heron?.005:.003,heron?.007:.004,heron?.006:.003);
  p.rod(heron?0x5c5f52:0x54514a,[side*(heron?.07:.02),bodyY-.07,0],[side*(heron?.075:.022),heron?.27:.028,.025],heron?.014:.004);
  p.rod(heron?0x5c5f52:0x54514a,[side*(heron?.075:.022),heron?.27:.028,.025],[side*(heron?.075:.022),.008,.075],heron?.009:.003);
  const pivot=[side*bodyWidth*.7,bodyY+.035,-bodyLength*.12],span=heron?.82:king?.26:.25;
  p.ell(back,side*(bodyWidth+span*.28),bodyY+.025,-bodyLength*.12,span*.34,heron?.052:.018,bodyLength*.75,side<0?1:2,pivot);
  const feathers=low?3:7;
  for(let i=0;i<feathers;i++){
   const f=i/Math.max(1,feathers-1);p.ell(heron?0x414e58:king?0x425c70:0x141b20,side*(bodyWidth+span*(.49+f*.40)),bodyY+.02,-bodyLength*(.12+f*.9),span*.23,heron?.023:.009,bodyLength*(.48-f*.19),side<0?3:4,pivot,side*.15);
  }
  if(!heron&&!king){p.ell(0xbb3424,side*(bodyWidth+.035),bodyY+.04,.013,.05,.017,.043,side<0?1:2,pivot);p.ell(0xdfb758,side*(bodyWidth+.048),bodyY+.041,-.024,.046,.012,.012,side<0?1:2,pivot);}
 }
 p.ell(back,0,bodyY-.035,-bodyLength*1.36,bodyWidth*.7,heron?.035:.011,bodyLength*.64,5,[0,bodyY,-bodyLength*.72]);
 return p.finish();
}

export function createWhiteTailedDeerGeometry(low=false){
 const p=modelParts(low),coat=0x8d6750,under=0xc9b49b,dark=0x3c302b;
 p.ell(coat,0,1.02,-.05,.29,.34,.69);p.ell(under,0,.87,.12,.23,.19,.46);p.ell(0x77604d,0,1.30,-.13,.24,.11,.47);
 // Fold the neck from its low chest attachment. A pivot at shoulder height
 // cannot bring this muzzle to grass without stretching the head.
 const headPivot=[...DEER_GRAZE_PIVOT];
 p.ell(coat,0,1.05,.40,.18,.24,.22,14,headPivot);
 p.ell(coat,0,1.37,.46,.18,.34,.24,14,headPivot,-.12);p.ell(under,0,1.27,.63,.13,.21,.10,14,headPivot);
 p.ell(coat,0,1.63,.67,.16,.17,.27,14,headPivot);p.ell(0xa08066,0,1.56,.86,.105,.10,.22,14,headPivot);p.ell(dark,0,1.55,1.04,.087,.059,.053,14,headPivot);
 for(const side of [-1,1]){
  p.ell(0x302a24,side*.145,1.68,.75,.022,.026,.027,14,headPivot);
  if(!low)p.ell(0xe3d8b7,side*.163,1.68,.755,.005,.010,.009,14,headPivot);
  p.ell(coat,side*.19,1.83,.59,.085,.20,.045,14,headPivot,-side*.48);
  p.ell(0xd1b9a1,side*.192,1.83,.625,.048,.15,.015,14,headPivot,-side*.48);
  for(const front of [false,true]){
   const z=front?.44:-.51,x=side*.20,joint=10+(front?0:2)+(side>0?1:0),pivot=[x,1.0,z];
   p.ell(coat,x,.80,z,.085,.25,.12,joint,pivot);p.rod(coat,[x,.78,z],[x,.41,z+(front?-.05:.11)],.042,joint,pivot);
   p.rod(0x6d5242,[x,.41,z+(front?-.05:.11)],[x,.10,z+.03],.026,joint,pivot);p.ell(dark,x,.066,z+.07,.043,.065,.074,joint,pivot);
  }
 }
 const tailPivot=[0,1.15,-.66];p.ell(coat,0,1.10,-.79,.09,.18,.10,15,tailPivot);p.ell(0xe8e0c7,0,1.09,-.866,.071,.145,.025,15,tailPivot);
 return p.finish();
}

const deform=`attribute float faJoint;attribute vec3 faPivot;attribute vec4 faPose;
mat3 faRotateX(float a){float c=cos(a),s=sin(a);return mat3(1.,0.,0.,0.,c,s,0.,-s,c);}
mat3 faRotateZ(float a){float c=cos(a),s=sin(a);return mat3(c,s,0.,-s,c,0.,0.,0.,1.);}
mat3 faRotation(){
 if(faJoint>=10.&&faJoint<14.){float pair=mod(faJoint,2.)==0.?0.:3.14159265;float rear=faJoint>=12.?3.14159265:0.;return faRotateX(sin(faPose.x+pair+rear)*min(1.,faPose.y/3.7)*.62);}
 if(faJoint==14.)return faRotateX(faPose.z*${DEER_GRAZE_ANGLE.toFixed(2)});
 if(faJoint==15.)return faRotateX(faPose.w*${DEER_TAIL_ANGLE.toFixed(2)});
 if(faJoint>=1.&&faJoint<=4.){float side=mod(faJoint,2.)==1.?-1.:1.;float flap=faPose.x+(faJoint>=3.?faPose.y:0.);return faRotateZ(side*flap);}
 if(faJoint==5.)return faRotateX(faPose.w);
 return mat3(1.);
}
`;
function faunaMaterial(name:string){
 const m=new T.MeshStandardMaterial({name,vertexColors:true,roughness:.86,metalness:0,side:T.DoubleSide});
 m.onBeforeCompile=shader=>{shader.vertexShader=deform+shader.vertexShader.replace('#include <beginnormal_vertex>',`#include <beginnormal_vertex>
 objectNormal=faRotation()*objectNormal;`).replace('#include <begin_vertex>',`#include <begin_vertex>
 if(faJoint>=1.&&faJoint<=4.){float extension=mix(.16,1.,smoothstep(0.,.15,faPose.z));transformed.x=faPivot.x+(transformed.x-faPivot.x)*extension;transformed.z-=.05*(1.-extension);}
 transformed=faPivot+faRotation()*(transformed-faPivot);`);};
 m.customProgramCacheKey=()=> 'native-fauna-articulation-v1';return m;
}

function planBirdRoutes(map:ParkMap,terrain:ParkTerrain,trees:readonly Tree[]){
 const routes:BirdRoute[]=[],cells=new Set<string>();const waterEdges=[map.island,...map.water.map(w=>w.points)].flatMap(points=>points.slice(1).map((b,i)=>({a:points[i],b})));
 const nature=map.landmarks.find(l=>l.id==='368859182');
 const ordered=trees.filter(t=>inside(t.x,t.z,map.island)).map((t,i)=>({t,i})).sort((a,b)=>{
  const pa=nature&&Math.hypot(a.t.x-nature.x,a.t.z-nature.z)<150?0:1,pb=nature&&Math.hypot(b.t.x-nature.x,b.t.z-nature.z)<150?0:1;return pa-pb||a.i-b.i;});
 for(const {t,i} of ordered){
  if(routes.length>=24)break;
  const cell=Math.floor(t.x/170)+','+Math.floor(t.z/170);if(cells.has(cell)||terrain.obstructed(t.x+.65,t.z,.8))continue;
  const species=NATIVE_BIRD_SPECIES[routes.length%3];
  if(species!=='red-winged-blackbird'&&!waterEdges.some(e=>segment(t.x,t.z,e.a,e.b).d<65))continue;
  const other=trees.find(u=>u!==t&&Math.hypot(u.x-t.x,u.z-t.z)>16&&Math.hypot(u.x-t.x,u.z-t.z)<42&&terrain.land(u.x,u.z)&&!terrain.obstructed(u.x+.65,u.z,.8));if(!other)continue;
  const nearBuildings=map.buildings.filter(b=>b.points.some(q=>segment(q[0],q[1],[t.x,t.z],[other.x,other.z]).d<10));
  // Birds do not descend through buildings at either perch. A conservative
  // clear corridor avoids relying on a visually high arc alone.
  if(nearBuildings.length)continue;
  routes.push({id:i,species,a:{x:t.x+.65,y:(t.y??terrain.height(t.x,t.z))+2.6,z:t.z},b:{x:other.x+.65,y:(other.y??terrain.height(other.x,other.z))+2.6,z:other.z},phase:routes.length*1.17,clearance:species==='great-blue-heron'?10:6});cells.add(cell);
 }
 return routes;
}

/** Frame the whole ordinary two-perch circuit. A stand beside only perch A
 * lets the launch arc leave the top of the unchanged third-person view and
 * puts perch B behind the camera. This changes only the visible Guide visit,
 * never the birds' route, clock, culling or camera settings. */
function birdRouteInspection(route:BirdRoute|undefined,terrain:ParkTerrain){
 if(!route)return null;
 const dx=route.b.x-route.a.x,dz=route.b.z-route.a.z,length=Math.hypot(dx,dz);if(!Number.isFinite(length)||length===0)return null;
 const center={x:(route.a.x+route.b.x)/2,z:(route.a.z+route.b.z)/2},distance=Math.max(24,length*.9,route.clearance*4);
 // Perches extend east from their trunks. Prefer the east side of the circuit
 // so the support trunk is behind the bird from the observer's position.
 const normal={x:-dz/length,z:dx/length},east=normal.x>=0?1:-1;
 for(const side of [east,-east]){
  const x=center.x+normal.x*distance*side,z=center.z+normal.z*distance*side;
  if(!terrain.land(x,z)||terrain.obstructed(x,z,1.35)||terrain.raycastCamera({x,y:terrain.height(x,z)+.1,z},{x:0,y:1,z:0},1.8,.6)!==null)continue;
  return {x,z,heading:Math.atan2(center.x-x,center.z-z),look:{x:center.x,y:(route.a.y+route.b.y)/2+route.clearance*.5,z:center.z},species:route.species};
 }
 return null;
}

type Pool={mesh:T.InstancedMesh;pose:T.InstancedBufferAttribute;bounds:T.Box3};
function createPool(geometry:T.BufferGeometry,material:T.Material,count:number,name:string):Pool{
 const pose=new T.InstancedBufferAttribute(new Float32Array(count*4),4).setUsage(T.DynamicDrawUsage);geometry.setAttribute('faPose',pose);
 const mesh=new T.InstancedMesh(geometry,material,count);mesh.name=name;mesh.count=0;mesh.visible=false;mesh.frustumCulled=true;mesh.castShadow=false;mesh.receiveShadow=true;mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);mesh.boundingSphere=new T.Sphere();
 return {mesh,pose,bounds:new T.Box3()};
}
function createPreserveFence(p:DeerPreserve,height:(x:number,z:number)=>number){
 const parts=modelParts(true),wire:number[]=[];const corners=[[p.minX,p.minZ],[p.maxX,p.minZ],[p.maxX,p.maxZ],[p.minX,p.maxZ]],base=height(p.center.x,p.center.z);
 for(let edge=0;edge<4;edge++){
  const a=corners[edge],b=corners[(edge+1)%4],length=Math.hypot(b[0]-a[0],b[1]-a[1]),count=Math.ceil(length/2.5);
  for(let j=0;j<=count;j++){const u=j/count,x=a[0]+(b[0]-a[0])*u,z=a[1]+(b[1]-a[1])*u;parts.rod(0x655a46,[x,base,z],[x,base+p.fenceHeight+.08,z],.055);}
  for(const y of [.4,1.1,p.fenceHeight])parts.rod(0x737b70,[...a.slice(0,1),base+y,a[1]],[b[0],base+y,b[1]],.018);
  for(let j=0;j<=Math.ceil(length/.25);j++){const u=j/Math.ceil(length/.25),x=a[0]+(b[0]-a[0])*u,z=a[1]+(b[1]-a[1])*u;wire.push(x,base+.1,z,x,base+p.fenceHeight,z);}
  for(let j=1;j<10;j++){const y=base+j*.22;wire.push(a[0],y,a[1],b[0],y,b[1]);}
 }
 const gx=p.gate.x,gz=p.gate.z,gw=p.gate.width*.5;
 for(const x of [gx-gw,gx+gw])parts.rod(0x9b927c,[x,base,gz-.03],[x,base+p.fenceHeight+.15,gz-.03],.09);
 parts.rod(0x9b927c,[gx-gw,base+.2,gz-.035],[gx+gw,base+p.fenceHeight-.1,gz-.035],.028);
 parts.ell(0xd4b85e,gx+gw-.15,base+1.1,gz-.08,.045,.04,.03);
 const material=new T.MeshStandardMaterial({name:'Weathered timber wildlife fence',vertexColors:true,roughness:.86}),geometry=parts.finish();geometry.deleteAttribute('faJoint');geometry.deleteAttribute('faPivot');
 const mesh=new T.Mesh(geometry,material);mesh.name='Nature Center authored deer preserve · closed gate';mesh.receiveShadow=true;mesh.castShadow=false;
 const wireGeometry=new T.BufferGeometry();wireGeometry.setAttribute('position',new T.Float32BufferAttribute(wire,3));wireGeometry.computeBoundingSphere();const wireMaterial=new T.LineBasicMaterial({color:0x778278,transparent:true,opacity:.52});const lines=new T.LineSegments(wireGeometry,wireMaterial);lines.name='Deer preserve wildlife mesh fence';
 const group=new T.Group();group.name='Authored Nature Center deer habitat';group.add(mesh,lines);return group;
}

export function addIslandWildlife(scene:T.Scene,map:ParkMap,terrain:ParkTerrain,trees:readonly Tree[]=[]){
 const clear=(x:number,z:number)=>terrain.land(x,z)&&!terrain.obstructed(x,z,.5)&&!map.roads.some(r=>r.points.slice(1).some((b,i)=>segment(x,z,r.points[i],b).d<r.width/2+1));
 const preserve=planDeerPreserve(map,clear),herd=preserve?createDeerHerd(preserve):[],fenceBoxes=preserve?deerPreserveFenceBoxes(preserve,(x,z)=>terrain.height(x,z)):[];
 terrain.boxes.push(...fenceBoxes);
 const deerObstacles=preserve?trees.filter(t=>t.x>=preserve.minX-1&&t.x<=preserve.maxX+1&&t.z>=preserve.minZ-1&&t.z<=preserve.maxZ+1).map(t=>({x:t.x,z:t.z,radius:Math.max(.3,(t.scale??1)*.38)})):[];
 const previousHerd=herd.map(deer=>({...deer}));
 const root=new T.Group();root.name='Native island wildlife · bounded and instanced';scene.add(root);
 const fence=preserve?createPreserveFence(preserve,(x,z)=>terrain.height(x,z)):undefined;if(fence)root.add(fence);
 const birdMaterial=faunaMaterial('Native bird feather surfaces'),deerMaterial=faunaMaterial('White-tailed deer fur coat');
 wildlifeCoat(deerMaterial,'deer');
 const birdPools=NATIVE_BIRD_SPECIES.map(species=>[false,true].map(low=>createPool(createNativeBirdGeometry(species,low),birdMaterial,12,`${species} · ${low?'distant':'near'} LOD`)));
 const deerPools=[false,true].map(low=>createPool(createWhiteTailedDeerGeometry(low),deerMaterial,6,`White-tailed deer · ${low?'distant':'near'} LOD`));
 for(const pools of [...birdPools,deerPools])for(const p of pools)root.add(p.mesh);
 const routes=planBirdRoutes(map,terrain,trees),birdMotion=routes.map(()=>createNativeBirdMotion()),lastBirdLod=new Uint8Array(routes.length),lastDeerLod=new Uint8Array(herd.length);
 // The authored perches physically meet the sampled tree trunks. Two merged
 // support twigs prevent an idle bird floating beside an approximate branch.
 const perches=modelParts(true);for(const route of routes)for(const p of [route.a,route.b])perches.rod(0x665543,[p.x-.65,p.y-.22,p.z],[p.x+.13,p.y-.015,p.z],.026);
 const perchGeometry=routes.length?perches.finish():null,perchMaterial=new T.MeshStandardMaterial({vertexColors:true,roughness:.95});const perchMesh=perchGeometry?new T.Mesh(perchGeometry,perchMaterial):undefined;if(perchMesh){perchMesh.name='Native bird timber perches';root.add(perchMesh);}
 const dummy=new T.Object3D(),point=new T.Vector3(),frustum=new T.Frustum(),screen=new T.Matrix4(),sphere=new T.Sphere();let lastTime:number|undefined,simulationTime=0,accumulator=0,lastMatrices=-Infinity,capacity=12,disposed=false,simulationRunning=false;
 const previousView=new T.Vector3(Infinity,Infinity,Infinity),previousRotation=new T.Quaternion();let previousCamera:T.Camera|undefined;
 const stats={birds:routes.length,deer:herd.length,preserve:preserve?.provenance??'Unavailable: mapped habitat clearance failed',visibleBirds:0,perched:0,flying:0,wingPhase:0,visibleDeer:0,near:0,far:0,draws:0,culled:0,maxDraws:11,simulationHz:15,matrixHz:30,modeCounts:{idle:0,grazing:0,alert:0,fleeing:0},species:[...NATIVE_BIRD_SPECIES],states:herd,fenceColliders:fenceBoxes.length,navigationObstacles:deerObstacles.length};
 function place(p:Pool,x:number,y:number,z:number,yaw:number,pitch:number,roll:number,scale:number,pose:readonly number[],radius:number){
  const i=p.mesh.count;if(i>=p.mesh.instanceMatrix.count)return;
  dummy.position.set(x,y,z);dummy.rotation.set(pitch,yaw,roll);dummy.scale.setScalar(scale);dummy.updateMatrix();p.mesh.setMatrixAt(i,dummy.matrix);p.pose.setXYZW(i,pose[0],pose[1],pose[2],pose[3]);p.mesh.count++;
  point.set(x-radius,y-radius,z-radius);p.bounds.expandByPoint(point);point.set(x+radius,y+radius,z+radius);p.bounds.expandByPoint(point);
 }
 const birdInspection=birdRouteInspection(routes[0],terrain);
 return {preserve,stats,birdInspection,
  getTargets(){return Object.freeze([...herd.map(deer=>Object.freeze({id:'deer:'+deer.id,kind:'deer' as const,x:deer.x,y:terrain.height(deer.x,deer.z),z:deer.z,vx:simulationRunning?Math.sin(deer.heading)*deer.speed:0,vz:simulationRunning?Math.cos(deer.heading)*deer.speed:0,radius:DEER_BODY_RADIUS})),...routes.map((route,index)=>{const pose=nativeBirdMotionPose(route,birdMotion[index],simulationTime);return Object.freeze({id:'bird:'+route.id,kind:'bird' as const,x:pose.x,y:pose.y,z:pose.z,vx:simulationRunning?pose.vx:0,vy:simulationRunning?pose.vy:0,vz:simulationRunning?pose.vz:0,eligible:pose.y-terrain.height(pose.x,pose.z)<=3.2,state:pose.state,radius:route.species==='great-blue-heron'?1:.35});})]);},inspection:preserve?{x:preserve.center.x,z:preserve.minZ-15,heading:0,look:{x:preserve.center.x,z:preserve.center.z}}:null,
  snapshot(){const insideCount=preserve?herd.filter(d=>insideDeerPreserve(preserve,d.x,d.z)).length:0;return {deer:{total:herd.length,insideCount,escapes:herd.length-insideCount,visible:stats.visibleDeer,bounds:preserve?{minX:preserve.minX,maxX:preserve.maxX,minZ:preserve.minZ,maxZ:preserve.maxZ}:null,awareness:{...DEER_AWARENESS},states:{...stats.modeCounts},animals:herd.map(d=>({id:d.id,x:d.x,z:d.z,mode:d.mode,head:d.head,tail:d.tail}))},birds:{total:routes.length,startles:birdMotion.reduce((sum,bird)=>sum+bird.startles,0),visible:stats.visibleBirds,perched:stats.perched,flying:stats.flying,wingPhase:stats.wingPhase},draws:stats.draws,culled:stats.culled,near:stats.near,far:stats.far,gateClosed:preserve?.gate.closed??false};},setQuality(q:string){capacity=q==='smooth'?6:q==='high'?12:9;lastMatrices=-Infinity;},
  update(time:number,x:number,z:number,camera:T.Camera,options:{running?:boolean;reduced?:boolean;threats?:readonly WildlifePoint[]}={}){
   if(disposed||![time,x,z].every(Number.isFinite))return;
   const elapsed=lastTime===undefined?0:Math.max(0,Math.min(.05,time-lastTime));lastTime=time;simulationRunning=options.running!==false;
   if(options.running!==false){simulationTime+=elapsed;accumulator+=elapsed;const threats=options.threats??[{x,z}];while(accumulator>=DEER_BEHAVIOR_STEP){for(let i=0;i<herd.length;i++)Object.assign(previousHerd[i],herd[i]);if(preserve)for(const deer of herd)stepDeer(deer,preserve,DEER_BEHAVIOR_STEP,threats,herd,simulationTime,deerObstacles);for(let i=0;i<routes.length;i++)startleNativeBird(routes[i],birdMotion[i],simulationTime,threats);accumulator-=DEER_BEHAVIOR_STEP;}}
   // Camera selection runs for every view (including split-screen); only the
   // six-animal fixed-step state runs once for a shared time value.
   camera.updateMatrixWorld();
   if(time>=lastMatrices&&time-lastMatrices<1/30&&previousCamera===camera&&previousView.distanceToSquared(camera.position)<4&&Math.abs(previousRotation.dot(camera.quaternion))>.999)return;
   previousCamera=camera;previousView.copy(camera.position);previousRotation.copy(camera.quaternion);screen.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);frustum.setFromProjectionMatrix(screen);
   stats.perched=stats.flying=stats.wingPhase=0;stats.visibleBirds=stats.visibleDeer=stats.near=stats.far=stats.draws=stats.culled=0;for(const k of ['idle','grazing','alert','fleeing'] as const)stats.modeCounts[k]=0;for(const d of herd)stats.modeCounts[d.mode]++;
   for(const pools of [...birdPools,deerPools])for(const p of pools){p.mesh.count=0;p.bounds.makeEmpty();}
   for(let i=0;i<routes.length;i++){
    const route=routes[i],pose=nativeBirdMotionPose(route,birdMotion[i],simulationTime,options.reduced),distance=Math.hypot(camera.position.x-pose.x,camera.position.y-pose.y,camera.position.z-pose.z),lod=wildlifeLod(distance,lastBirdLod[i]);lastBirdLod[i]=lod;
    sphere.center.set(pose.x,pose.y+.45,pose.z);sphere.radius=route.species==='great-blue-heron'?1.55:.6;
    if(lod===2||!frustum.intersectsSphere(sphere)||stats.visibleBirds>=capacity){stats.culled++;continue;}
    const pool=birdPools[NATIVE_BIRD_SPECIES.indexOf(route.species)][lod];place(pool,pose.x,pose.y,pose.z,pose.yaw,pose.pitch,pose.bank,1,[pose.wing,pose.wrist,pose.flight,pose.tail],sphere.radius);stats.visibleBirds++;if(pose.state==='perched')stats.perched++;else stats.flying++;stats.wingPhase+=pose.wing;if(lod===0)stats.near++;else stats.far++;
   }
   for(let i=0;i<herd.length;i++){
    const deer=herd[i],previous=previousHerd[i],alpha=Math.min(1,accumulator/DEER_BEHAVIOR_STEP);
    // Render interpolation stays smooth between 15 Hz decisions. Its swept
    // position still respects the same fence and trunk body envelope.
    const visual=preserve?moveWithinPreserve(preserve,previous,(deer.x-previous.x)*alpha,(deer.z-previous.z)*alpha,DEER_BODY_RADIUS,deerObstacles):deer;
    const heading=previous.heading+Math.atan2(Math.sin(deer.heading-previous.heading),Math.cos(deer.heading-previous.heading))*alpha,y=terrain.height(visual.x,visual.z),distance=Math.hypot(camera.position.x-visual.x,camera.position.y-y,camera.position.z-visual.z),lod=wildlifeLod(distance,lastDeerLod[i]);lastDeerLod[i]=lod;
    sphere.center.set(visual.x,y+1,visual.z);sphere.radius=2.05;if(lod===2||!frustum.intersectsSphere(sphere)){stats.culled++;continue;}
    const scale=i===3?.78:1,walk=options.reduced?0:previous.walk+(deer.walk-previous.walk)*alpha;
    place(deerPools[lod],visual.x,y,visual.z,heading,0,0,scale,[walk,previous.speed+(deer.speed-previous.speed)*alpha,previous.head+(deer.head-previous.head)*alpha,previous.tail+(deer.tail-previous.tail)*alpha],2.05);stats.visibleDeer++;if(lod===0)stats.near++;else stats.far++;
   }
   for(const pools of [...birdPools,deerPools])for(const p of pools){p.mesh.visible=p.mesh.count>0;if(p.mesh.visible){p.bounds.getBoundingSphere(p.mesh.boundingSphere!);p.mesh.instanceMatrix.needsUpdate=true;p.pose.needsUpdate=true;stats.draws++;}}
   if(fence&&preserve){sphere.center.set(preserve.center.x,terrain.height(preserve.center.x,preserve.center.z)+1,preserve.center.z);sphere.radius=20;fence.visible=Math.hypot(x-preserve.center.x,z-preserve.center.z)<240&&frustum.intersectsSphere(sphere);if(fence.visible)stats.draws+=2;}
   if(perchMesh){perchMesh.visible=stats.visibleBirds>0;if(perchMesh.visible)stats.draws++;}
   lastMatrices=time;
  },
  dispose(){if(disposed)return;disposed=true;for(const b of fenceBoxes){const i=terrain.boxes.indexOf(b);if(i>=0)terrain.boxes.splice(i,1);}root.removeFromParent();const materials=new Set<T.Material>(),geometries=new Set<T.BufferGeometry>();root.traverse(o=>{const m=o as T.Mesh;if(m.geometry)geometries.add(m.geometry);if(m.material)for(const mat of Array.isArray(m.material)?m.material:[m.material])materials.add(mat);});for(const g of geometries)g.dispose();for(const m of materials)m.dispose();if(!perchMesh)perchMaterial.dispose();}
 };
}
