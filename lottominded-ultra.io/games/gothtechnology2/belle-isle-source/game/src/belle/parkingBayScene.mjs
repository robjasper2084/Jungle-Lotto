import * as T from 'three';
import {sample} from './carRoutes.mjs';
import {parkEase} from './autonomousRoadFleet.mjs';

/** The only parking geometry in the world is for occupied/reserved real bays.
 * All asphalt shares one draw submission; the restrained bay lines share one.
 * No vegetation mesh, material, resolution or collision asset is replaced. */
export function makeParkingBayScene(scene,terrain){
 const group=new T.Group();
 group.name='Belle Isle autonomous parking pull-offs';
 const asphalt=new T.MeshStandardMaterial({
  name:'Belle Isle parking pull-off asphalt',color:0x45494a,roughness:.94,
  metalness:0,polygonOffset:true,polygonOffsetFactor:-1,
 });
 const line=new T.MeshBasicMaterial({name:'Parking stall edge lines',color:0xd7d3bd,
  polygonOffset:true,polygonOffsetFactor:-2});
 const bays=new Map();
 let rebuildCount=0;
 scene.add(group);
 function appendStrip(positions,indices,bay,start,end,halfWidth){
  const div=Math.max(1,Math.ceil((end-start)/2)),offset=positions.length/3;
  for(let i=0;i<=div;i++){
   const u=start+(end-start)*i/div;
   const q=sample(bay.path,Math.max(.1,Math.min(bay.path.length-.1,bay.s+u)),{});
   const t=parkEase(Math.max(0,Math.min(1,(u+30)/30)));
   const shift=bay.shift*t;
   for(const side of [-halfWidth,halfWidth]){
    const x=q.x-q.dz*(shift+side),z=q.z+q.dx*(shift+side);
    positions.push(x,terrain.height(x,z)+.045,z);
   }
   if(i){
    const a=offset+(i-1)*2;
    indices.push(a,a+1,a+2,a+1,a+3,a+2);
   }
  }
 }
 function mesh(points,indices,material,name){
  if(!indices.length)return;
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(points,3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const object=new T.Mesh(geometry,material);
  object.name=name;object.castShadow=false;object.receiveShadow=material===asphalt;
  group.add(object);
 }
 function rebuild(){
  rebuildCount++;
  for(const object of [...group.children]){
   if(object.isMesh)object.geometry.dispose();
   group.remove(object);
  }
  const paved=[],pavedIndices=[],stripes=[],stripeIndices=[];
  for(const bay of bays.values()){
   appendStrip(paved,pavedIndices,bay,-30,6,2.05);
   appendStrip(stripes,stripeIndices,bay,-5.6,-5.43,1.72);
   appendStrip(stripes,stripeIndices,bay,5.43,5.60,1.72);
  }
  mesh(paved,pavedIndices,asphalt,'Terrain-conforming paved parking pull-offs');
  mesh(stripes,stripeIndices,line,'Marked autonomous parking stalls');
 }
 return {
  group,
  ensure(bay){
   if(!bay||bays.has(bay.id))return;
   bays.set(bay.id,bay);
   rebuild();
  },
  // Initialization knows every scheduled reservation at once. Register in
  // the same insertion order as repeated ensure() calls, but build both
  // original mesh buffers only after the final reservation. Materials,
  // vertex/index order, normals, draw calls and runtime ensure() stay intact.
  ensureMany(reservations){
   let changed=false;
   for(const bay of reservations){
    if(!bay||bays.has(bay.id))continue;
    bays.set(bay.id,bay);changed=true;
   }
   if(changed)rebuild();
  },
  get count(){return bays.size;},
  get rebuildCount(){return rebuildCount;},
  dispose(){
   for(const node of group.children)if(node.isMesh)node.geometry.dispose();
   group.removeFromParent();asphalt.dispose();line.dispose();bays.clear();
  }
 };
}
