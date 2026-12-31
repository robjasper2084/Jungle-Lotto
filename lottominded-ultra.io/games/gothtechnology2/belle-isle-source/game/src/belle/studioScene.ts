import * as T from 'three';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {cadillacHeroModel} from './cadillacHero.ts';
import {createActor} from './jeffersonWalkers.ts';
import {fromBridgeGrid,loadJeffersonArchitecture,unpack} from './jeffersonBlocks.ts';
import {studioMaterials,type StudioFinish} from './studioMaterials.ts';

type Track=number[][];
type Node={mesh?:number,parent?:number,group:number,keys:Track,visible?:Track,cycle?:number,spin?:Track,walker?:'man'|'woman'};
type Header={
 fps:number,frames:number,meshes:{n:number,ni:number,vb:number,ib:number,stride?:number,copy?:[number,number,number]}[],
 nodes:Node[],materials:StudioFinish[],cameras:{frame:number,node:number,fov:number}[],
 lights:{node:number,color:number[],type:string,energy:number,keys?:Track}[]
};
const path='./belle/approach/';
function split<A>(data:Uint8Array){
 const length=new DataView(data.buffer,data.byteOffset,data.byteLength).getUint32(0,true);
 if(length>data.length-4)throw Error('Missing scene directory');
 const header:A=JSON.parse(new TextDecoder().decode(data.subarray(4,4+length)));
 let offset=(length+7)&~3;
 return {header,read(size:number){
  if(size<1||offset+size>data.length)throw Error('Incomplete Jefferson scene');
  return data.subarray(offset,offset+=size);
 },end(){if(offset!==data.length)throw Error('Unexpected Jefferson scene length');}};
}
async function fetchBytes(name:string){
 const r=await fetch(T.DefaultLoadingManager.resolveURL(path+name));
 if(!r.ok)throw Error(name+' unavailable ('+r.status+')');
 return new Uint8Array(await r.arrayBuffer());
}
async function sceneTextures(){
 const file=split<{name:string,bytes:number,mime:string,width:number,height:number}[]>(await fetchBytes('textures.bin'));
 const textures=new Map<string,T.Texture>(),loader=new T.TextureLoader();
 await Promise.all(file.header.map(async d=>{
  const url=URL.createObjectURL(new Blob([file.read(d.bytes).slice()],{type:d.mime}));
  try{
   const t=await loader.loadAsync(url);
   if(t.image.width!==d.width||t.image.height!==d.height)throw Error('Invalid '+d.name);
   textures.set(d.name,t);
  }finally{URL.revokeObjectURL(url);}
 }));
 file.end();return textures;
}
function geometry(d:Header['meshes'][number],read:(n:number)=>Uint8Array){
 const {n,ni,vb,ib,stride=20}=d;
 const vertex=new Uint8Array(stride*n);
 const index=n>65535?new Uint32Array(ni):new Uint16Array(ni);
 MeshoptDecoder.decodeVertexBuffer(vertex,n,stride,read(vb));
 MeshoptDecoder.decodeIndexBuffer(new Uint8Array(index.buffer),ni,index.BYTES_PER_ELEMENT,read(ib));
 const xyz=new Float32Array(n*3),normal=new Int8Array(n*3),uv=new Float32Array(n*2),finish=new Uint8Array(n);
 const color=stride===24?new Uint8Array(n*3):undefined;
 const floats=new Float32Array(vertex.buffer),shorts=new Int16Array(vertex.buffer);
 for(let k=0,i=0;k<n;k++,i+=stride){
  for(let c=0;c<3;c++){
   xyz[3*k+c]=floats[i/4+c];normal[3*k+c]=vertex[i+12+c];
   if(color)color[3*k+c]=vertex[i+20+c];
  }
  uv[2*k]=shorts[i/2+8]/2048;uv[2*k+1]=shorts[i/2+9]/2048;
  finish[k]=vertex[i+15];
 }
 const g=new T.BufferGeometry();
 g.setIndex(new T.BufferAttribute(index,1));
 g.setAttribute('position',new T.BufferAttribute(xyz,3));
 g.setAttribute('normal',new T.BufferAttribute(normal,3,true));
 g.setAttribute('uv',new T.BufferAttribute(uv,2));
 g.setAttribute('finish',new T.BufferAttribute(finish,1));
 if(color)g.setAttribute('color',new T.BufferAttribute(color,3,true));
 g.computeBoundingSphere();return g;
}
export function frameIndex(track:Track,frame:number){
 let a=0,b=track.length;
 while(a+1<b){const m=(a+b)>>1;if(track[m][0]<=frame)a=m;else b=m;}
 return a;
}
function time(t:Track,f:number){
 const i=frameIndex(t,f),a=t[i],b=t[i+1]||a;
 return {a,b,u:a===b?0:Math.max(0,(f-a[0])/(b[0]-a[0]))};
}
const q=new T.Quaternion(),v=new T.Vector3(),spinAxis=new T.Vector3(1,0,0);
function pose(o:T.Object3D,d:Node,frame:number){
 const f=d.cycle?1+(frame-1)%d.cycle:frame;
 const {a,b,u}=time(d.keys,f);
 o.position.fromArray(a,1).lerp(v.fromArray(b,1),u);
 o.quaternion.fromArray(a,4).normalize().slerp(q.fromArray(b,4).normalize(),u);
 o.scale.fromArray(a,8).lerp(v.fromArray(b,8),u);
 if(d.spin){const s=time(d.spin,f);o.rotateOnAxis(spinAxis,T.MathUtils.lerp(s.a[1],s.b[1],s.u));}
 if(d.visible)o.visible=!!d.visible[frameIndex(d.visible,f)][1];
 o.updateMatrix();
}
export async function assembleStudio(scene:T.Scene,cam:T.PerspectiveCamera){
 const [buildings,textures,bytes,suit,hoodie]=await Promise.all([
  loadJeffersonArchitecture(cam),sceneTextures(),fetchBytes('rest.bin').then(unpack),
  cadillacHeroModel(),new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync('./exports/glb/DS_Hoodie_Woman_01/DS_Hoodie_Woman_01_LOD1.glb')
 ]);
 scene.add(buildings.root);
 const file=split<Header>(bytes),data=file.header;
 const loader=new T.TextureLoader();
 const extra=[...new Set(data.materials.map(m=>m.map).filter((k):k is string=>!!k&&!textures.has(k)))];
 await Promise.all(extra.map(async k=>textures.set(k,await loader.loadAsync(path+k+'.webp'))));
 const look=studioMaterials(data.materials,textures);
 const models:{g:T.BufferGeometry,m:T.Material[]}[]=[];
 for(const info of data.meshes){
  let g:T.BufferGeometry;
  if(info.copy){
   const [source,original,repaint]=info.copy,base=models[source].g;
   g=new T.BufferGeometry();
   for(const [attribute,value] of Object.entries(base.attributes)){
    if(attribute==='finish'){
     const ids=new Uint8Array(value.array);
     for(let i=0;i<ids.length;i++)if(ids[i]===original)ids[i]=repaint;
     g.setAttribute(attribute,new T.BufferAttribute(ids,1));
    }else g.setAttribute(attribute,value);
   }
   g.setIndex(base.index!.clone());g.boundingSphere=base.boundingSphere!.clone();
  }else g=geometry(info,file.read);
  models.push({g,m:look.bind(g)});
 }
 file.end();
 const grid=new T.Group(),[x,z]=fromBridgeGrid(0,0);
 grid.position.set(x,2,z);
 grid.rotation.set(-Math.PI/2,Math.atan2(338.97,612.26),0,'YXZ');
 scene.add(grid);
 grid.updateMatrix();grid.matrixAutoUpdate=false;
 const nodes=data.nodes.map(()=>new T.Group()),animated:number[]=[];
 data.nodes.forEach((d,i)=>{
  const o=nodes[i];o.matrixAutoUpdate=false;pose(o,d,1);
  if(d.keys.length>1||d.spin||d.visible)animated.push(i);
  (nodes[d.parent??-1]??grid).add(o);
 });
 grid.updateMatrixWorld(true);
 const visitors:{actor:ReturnType<typeof createActor>,o:T.Group}[]=[];
 // Batch repeated source geometries. Separate cells allow the renderer to cull
 // whole groves without dropping a single tree or switching to billboards.
 const sets=new Map<string,number[]>(),isMoving=(i:number):boolean=>{
  const p=data.nodes[i].parent;
  return animated.includes(i)||(p!=null&&p>=0&&isMoving(p));
 };
 for(let i=0;i<nodes.length;i++){
  const d=data.nodes[i],o=nodes[i];
  if(d.walker){
   const woman=d.walker==='woman',actor=createActor(woman?hoodie.scene:suit.scene,woman?1:0);
   actor.root.rotation.x=Math.PI/2;o.add(actor.root);visitors.push({actor,o});
  }
  if(d.mesh===undefined)continue;
  const e=o.matrixWorld.elements;
  const id=d.mesh+'/'+(d.group===10?[Math.floor(e[12]/104),Math.floor(e[14]/104)].join(','):d.group);
  const set=sets.get(id)??[];set.push(i);sets.set(id,set);
 }
 const moving:{batch:T.InstancedMesh,ids:number[]}[]=[];
 for(const ids of sets.values()){
  const d=data.nodes[ids[0]],{g,m}=models[d.mesh!];
  if(d.group===11||d.group===13||ids.length===1||ids.some(i=>data.nodes[i].visible)){
   for(const i of ids){
    const obj=new T.Mesh(g,m);obj.castShadow=d.group!==1;obj.receiveShadow=true;
    nodes[i].add(obj);
   }
   continue;
  }
  const batch=new T.InstancedMesh(g,m,ids.length);
  batch.castShadow=true;batch.receiveShadow=true;
  ids.forEach((i,k)=>batch.setMatrixAt(k,nodes[i].matrixWorld));
  batch.computeBoundingSphere();
  if(ids.some(isMoving)){
   if(d.group===10)batch.boundingSphere!.radius+=2;
   else batch.computeBoundingSphere();
   batch.instanceMatrix.setUsage(T.DynamicDrawUsage);moving.push({batch,ids});
  }
  scene.add(batch);
 }
 const solar=data.lights.find(l=>l.type==='SUN')!;
 const sun=new T.DirectionalLight();
 sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);
 sun.shadow.normalBias=.012;sun.shadow.bias=-.00005;
 sun.shadow.camera.near=.1;sun.shadow.camera.far=1700;
 scene.add(sun,sun.target);
 const lights=data.lights.filter(s=>s.type!=='SUN').map(s=>({s,distance:0,position:new T.Vector3().setFromMatrixPosition(nodes[s.node].matrixWorld)}));
 const local=Array.from({length:4},()=>new T.PointLight(0xffffff,0,22));
 scene.add(...local);
 const rotation=new T.Quaternion(),direction=new T.Vector3();
 function light(f:number){
  const sunKeys=time(solar.keys!,f);
  const {a,b,u}=sunKeys;
  sun.intensity=T.MathUtils.lerp(a[1],b[1],u);
  sun.color.setRGB(T.MathUtils.lerp(a[2],b[2],u),T.MathUtils.lerp(a[3],b[3],u),T.MathUtils.lerp(a[4],b[4],u));
  nodes[solar.node].getWorldQuaternion(rotation);
  direction.set(0,0,1).applyQuaternion(rotation);
  const range=T.MathUtils.clamp(cam.position.y*2,24,480);
  cam.getWorldDirection(sun.target.position).multiplyScalar(range*.61).add(cam.position);
  sun.position.copy(sun.target.position).addScaledVector(direction,800);
  const c=sun.shadow.camera;
  if(c.right!==range){c.left=c.bottom=-range;c.right=c.top=range;c.updateProjectionMatrix();}
  for(const lamp of lights)lamp.distance=lamp.position.distanceToSquared(cam.position);
  lights.sort((a,b)=>a.distance-b.distance);
  for(let i=0;i<local.length;i++){
   const lamp=local[i],{s,position}=lights[i];
   lamp.position.copy(position);lamp.color.fromArray(s.color);
   lamp.intensity=s.energy/(4*Math.PI);
   if(!s.keys?.length)continue;
   const k=time(s.keys,f);
   lamp.intensity=T.MathUtils.lerp(k.a[1],k.b[1],k.u)/(4*Math.PI);
   if(k.a.length>=5)lamp.color.setRGB(T.MathUtils.lerp(k.a[2],k.b[2],k.u),T.MathUtils.lerp(k.a[3],k.b[3],k.u),T.MathUtils.lerp(k.a[4],k.b[4],k.u));
  }
  const night=T.MathUtils.smoothstep(f,730,830);
  buildings.update(0,night,false,cam.position.x,cam.position.z);
  scene.environmentIntensity=1-.85*night;scene.backgroundIntensity=1-.95*night;
 }
 let prev=-1;
 function update(f:number){
  if(f===prev)return;
  prev=f;
  for(const i of animated)pose(nodes[i],data.nodes[i],f);
  grid.updateMatrixWorld();
  for(const {batch,ids} of moving){
   ids.forEach((i,k)=>batch.setMatrixAt(k,nodes[i].matrixWorld));
   batch.instanceMatrix.needsUpdate=true;
   if(data.nodes[ids[0]].group!==10)batch.computeBoundingSphere();
  }
  for(const {actor} of visitors)actor.root.position.z=actor.pose(((f-1)%24)/24,1);
  look.update(f);
  buildings.seconds.value=(f-1)/data.fps;
  buildings.motion.value=1;
 }
 function shot(f:number){
  let c=data.cameras[0];
  for(const cut of data.cameras)if(cut.frame<=f)c=cut;
  const o=nodes[c.node];
  cam.position.setFromMatrixPosition(o.matrixWorld);
  o.getWorldQuaternion(cam.quaternion);
  cam.fov=c.fov;cam.updateProjectionMatrix();
 }
 return {update,shot,light,cuts:data.cameras,frames:data.frames,fps:data.fps};
}
