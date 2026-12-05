import * as T from 'three';
import {sample} from './carRoutes.mjs';
import {parkEase} from './autonomousRoadFleet.mjs';

/** Add only reserved bays to the world, with the same graded terrain as the
 * island roads. The shoulder is physically marked with asphalt; it is not
 * an invisible point on grass or an occupied bicycle lane. */
export function makeParkingBayScene(scene,terrain){
 const group=new T.Group();
 group.name='Belle Isle autonomous parking pull-offs';
 const asphalt=new T.MeshStandardMaterial({
  name:'Belle Isle parking pull-off asphalt',color:0x45494a,roughness:.94,
  metalness:0,polygonOffset:true,polygonOffsetFactor:-1,
 });
 const line=new T.MeshBasicMaterial({name:'Parking stall edge lines',color:0xd7d3bd,
  polygonOffset:true,polygonOffsetFactor:-2});
 const installed=new Set();
 scene.add(group);
 const indexGrid=(positions,indices,width,at)=>{
  let idx=positions.length/3;
  for(const p of [at(-width),at(width)])positions.push(...p);
  if(idx>=2)indices.push(idx-2,idx-1,idx,idx-1,idx+1,idx);
 };
 function ribbon(bay,start,end,halfWidth,material,name){
  const positions=[],indices=[],div=Math.ceil((end-start)/2);
  for(let i=0;i<=div;i++){
   const u=start+(end-start)*i/div;
   const q=sample(bay.path,Math.max(.1,Math.min(bay.path.length-.1,bay.s+u)),{});
   // The entire 30 m turn-in is paved. End bays stay parallel to the road.
   const t=parkEase(Math.max(0,Math.min(1,(u+30)/30)));
   const shift=bay.shift*t;
   indexGrid(positions,indices,halfWidth,side=>{
    const x=q.x-q.dz*(shift+side),z=q.z+q.dx*(shift+side);
    return [x,terrain.height(x,z)+.045,z];
   });
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mesh=new T.Mesh(geometry,material);
  mesh.name=name;mesh.castShadow=false;mesh.receiveShadow=material===asphalt;
  group.add(mesh);
  return mesh;
 }
 return {
  group,
  ensure(bay){
   if(!bay||installed.has(bay.id))return;
   installed.add(bay.id);
   ribbon(bay,-30,6,2.05,asphalt,'Paved parking pull-off '+bay.id);
   // Two subdued bay delimiters keep the parking position legible without
   // adding a glowing HUD asset or disrupting scene lighting.
   ribbon(bay,-5.6,-5.43,1.72,line,'Parking entry line '+bay.id);
   ribbon(bay,5.43,5.60,1.72,line,'Parking end line '+bay.id);
  },
  get count(){return installed.size;},
  dispose(){
   group.traverse(node=>{if(node.isMesh)node.geometry.dispose();});
   group.removeFromParent();
   asphalt.dispose();line.dispose();
   installed.clear();
  }
 };
}
