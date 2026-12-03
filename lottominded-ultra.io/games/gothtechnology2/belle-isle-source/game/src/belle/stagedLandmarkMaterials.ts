import * as T from 'three';
import type {StudyDefinition} from './stagedLandmarkStudies.ts';

// The study GLBs contain positions and indices only. Give each masonry face
// independent UVs so a corner can turn without stretching the brick courses.
function mapMasonry(mesh:T.Mesh,tilesPerMetre:number){
 const geometry=mesh.geometry.index?mesh.geometry.toNonIndexed():mesh.geometry;
 const positions=geometry.getAttribute('position'),uv=new Float32Array(positions.count*2);
 const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3(),normal=new T.Vector3();
 for(let i=0;i<positions.count;i+=3){
  a.fromBufferAttribute(positions,i);b.fromBufferAttribute(positions,i+1);c.fromBufferAttribute(positions,i+2);
  normal.crossVectors(b.sub(a),c.sub(a));
  const top=Math.abs(normal.y)>=Math.max(Math.abs(normal.x),Math.abs(normal.z));
  const side=Math.abs(normal.x)>Math.abs(normal.z);
  for(let j=i;j<i+3;j++){
   const x=positions.getX(j),y=positions.getY(j),z=positions.getZ(j);
   uv[2*j]=(top?x:side?-Math.sign(normal.x)*z:Math.sign(normal.z)*x)*tilesPerMetre;
   uv[2*j+1]=(top?z:-y)*tilesPerMetre;
  }
 }
 geometry.setAttribute('uv',new T.BufferAttribute(uv,2));
 if(!geometry.hasAttribute('normal'))geometry.computeVertexNormals();
 mesh.geometry=geometry;
}

// The north entrance is a distinct part of the original authored landmark.
// Keep its native stonework, windows, lettering, steps and hipped copper canopy
// at their measured positions within the staged site's coordinate frame.
const northFinishes=new Map([
 ['Weathered red brick',37.45],['Aquarium aged limestone',37.45],
 ['Aquarium aged window frames',37.70],['Aquarium facade dark glass',37.45],
 ['Aquarium carved recess',37.45],['Aquarium inscription limestone',37.45],
 ['Aquarium entrance patinated copper',30],['Patinated bronze',36.85],
]);
const entrances=new WeakMap<readonly T.Object3D[],T.Group>();

function copyNorthFaces(source:T.Mesh,toSite:T.Matrix4,cut:number,stepFaces?:boolean){
 const input=source.geometry,position=input.getAttribute('position'),index=input.index;
 if(!index)return;
 const near=new Uint8Array(position.count),v=new T.Vector3();
 const steps=stepFaces===undefined?null:new Uint8Array(position.count);
 for(let i=0;i<position.count;i++){
  v.fromBufferAttribute(position,i).applyMatrix4(toSite);
  near[i]=Number(v.z>=cut);
  // Four authored 0.15 m treads in the same footprint as the terrain stairs.
  // Separate them from the limestone facade so ground fit reads the drawn treads.
  if(steps)steps[i]=Number(v.z>=39.5999&&v.z<=41.0401&&Math.abs(v.x)<=2.1001&&v.y>=-.0001&&v.y<=.6001);
 }
 // Keep whole original facade triangles and their winding; the neighboring
 // walls and detached interior ornaments share the same material batches.
 const selected:number[]=[],vertices:number[]=[],remap=new Map<number,number>();
 for(let i=0;i<index.count;i+=3){
  const a=index.getX(i),b=index.getX(i+1),c=index.getX(i+2);
  if(!near[a]||!near[b]||!near[c])continue;
  if(steps&&Boolean(steps[a]&&steps[b]&&steps[c])!==stepFaces)continue;
  for(const old of [a,b,c]){
   let next=remap.get(old);
   if(next===undefined){next=vertices.length;vertices.push(old);remap.set(old,next);}
   selected.push(next);
  }
 }
 if(!selected.length)return;
 const geometry=new T.BufferGeometry();
 for(const [name,attribute] of Object.entries(input.attributes) as [string,T.BufferAttribute][]){
  const size=attribute.itemSize,values=new Float32Array(vertices.length*size);
  for(let i=0;i<vertices.length;i++)for(let c=0;c<size;c++)values[i*size+c]=attribute.getComponent(vertices[i],c);
  geometry.setAttribute(name,new T.BufferAttribute(values,size));
 }
 geometry.setIndex(selected);
 geometry.applyMatrix4(toSite);
 return geometry;
}

function fitNorthEntrance(root:T.Object3D,spec:StudyDefinition,originals:readonly T.Object3D[]){
 let entrance=entrances.get(originals);
 if(!entrance){
  const frame=new T.Object3D();
  frame.position.set(spec.center[0],2,spec.center[1]);frame.rotation.y=spec.yaw;
  frame.updateMatrixWorld();
  const toSite=frame.matrixWorld.clone().invert();
  entrance=new T.Group();
  for(const source of originals){
   if(!(source instanceof T.Mesh)||!(source.material instanceof T.MeshStandardMaterial))continue;
   const finish=source.material.name,cut=northFinishes.get(finish);
   if(cut===undefined)continue;
   source.updateMatrix();
   const transform=toSite.clone().multiply(source.matrix),limestone=finish==='Aquarium aged limestone';
   const geometry=copyNorthFaces(source,transform,cut,limestone?false:undefined);
   if(!geometry)continue;
   const part=new T.Mesh(geometry,source.material);
   part.name='North entrance · '+finish;
   part.userData.aquariumFinish=true;
   entrance.add(part);
   if(limestone){
    const treads=copyNorthFaces(source,transform,cut,true);
    if(treads){
     const stair=new T.Mesh(treads,source.material);
     stair.name='EntranceOutsideSteps__live_limestone';
     stair.userData.aquariumFinish=true;
     entrance.add(stair);
    }
   }
  }
  entrances.set(originals,entrance);
 }
 // Minimal test scenes and an unavailable facade keep the complete staged model.
 if(entrance.children.length!==northFinishes.size+1)return;
 const replace:T.Mesh[]=[];
 root.traverse(object=>{
  if(!(object instanceof T.Mesh))return;
  if(/^(Portal|FacadeFront|FacadeArchSpandrels|EntranceOutsideSteps|EntranceRails|EntranceRailPosts)/.test(object.name)){
   replace.push(object);return;
  }
  // The live vestibule has a 4.8 m eave. Taper the staged walls and barrel
  // into the low canopy while retaining the closed roof ends and rear profile.
  if(!/^(Roof|Facade)/.test(object.name))return;
  const p=object.geometry.getAttribute('position');
  for(let i=0;i<p.count;i++){
   const z=p.getZ(i),y=p.getY(i),t=Math.max(0,Math.min(1,(z+38)/76));
   // Keep positive separation between the eave and crown below the hipped
   // canopy, including the triangles that close the north end of the vault.
   const front=object.name.startsWith('Roof')?4.8+(y-7.6)*.045:y*(4.8/7.6);
   p.setY(i,T.MathUtils.lerp(y,front,t));
  }
  p.needsUpdate=true;object.geometry.computeVertexNormals();
  object.geometry.computeBoundingBox();object.geometry.computeBoundingSphere();
 });
 for(const object of replace)object.removeFromParent();
 root.add(entrance.clone());
}

export function dressStudy(root:T.Object3D,spec:StudyDefinition,originals:readonly T.Object3D[]){
 const materials=new Map<string,T.MeshStandardMaterial>();
 for(const object of originals)if(object instanceof T.Mesh&&object.material instanceof T.MeshStandardMaterial){
  materials.set(object.material.name,object.material);
 }
 const redundantPanes:T.Mesh[]=[];
 root.traverse(object=>{
  if(!(object instanceof T.Mesh)||!(object.material instanceof T.MeshStandardMaterial))return;
  const finish=object.material.name;
  if(spec.id==='107227742'){
   if(finish==='copper'){
    const copper=materials.get('Aquarium exterior copper roof');
    if(copper){
     if(!object.geometry.hasAttribute('normal'))object.geometry.computeVertexNormals();
     object.material=copper;
    }
    return;
   }
   if(finish==='greenGlass'){
    const glass=materials.get('Aquarium facade dark glass');
    if(glass){object.material=glass;object.userData.aquariumFinish=true;}
    return;
   }
   const stone=['limestone','marble','marbleEdge'].includes(finish);
   if(finish!=='brick'&&!stone)return;
   const original=materials.get(stone?'Aquarium aged limestone':'Weathered red brick');
   if(!original?.map)return;
   mapMasonry(object,stone ? .25 : .5);
   object.material=original;
   if(stone)object.userData.aquariumFinish=true;
  }else{
   const glazing=materials.get('Conservatory clear panes');
   if(!glazing)return;
   // The study placed small sidelights over continuous, full-height steel
   // boxes. Glaze the full wall envelope and keep one pane at each location.
   if(object.name.startsWith('VestibuleGlassSideLights__'))redundantPanes.push(object);
   else if(['glass','greenGlass'].includes(finish)||/^Vestibule(WestFacadePiers|DoorHeader)__/.test(object.name)){
    if(!object.geometry.hasAttribute('normal')){
     if(object.geometry.index)object.geometry=object.geometry.toNonIndexed();
     object.geometry.computeVertexNormals();
    }
    object.material=glazing;
   }
  }
 });
 for(const pane of redundantPanes)pane.removeFromParent();
 if(spec.id==='107227742')fitNorthEntrance(root,spec,originals);
}

/** Seat the original curved frame and glass in the close LOD's coordinate system. */
export function conservatoryCloseView(study:T.Object3D,originals:readonly T.Object3D[],lod:T.LOD,landmarks:T.Object3D){
 const exterior=new T.Group();
 const threshold=study.getObjectByName('VestibuleFlushThreshold__sidewalk');
 if(threshold)exterior.attach(threshold);
 landmarks.updateWorldMatrix(true,false);
 lod.updateMatrix();
 const toSite=new T.Matrix4().multiplyMatrices(landmarks.matrixWorld,lod.matrix).invert();
 for(const original of originals){
  original.updateWorldMatrix(true,false);
  const part=original.clone(false);
  part.name='Reference_'+original.name;
  part.matrix.multiplyMatrices(toSite,original.matrixWorld);
  part.matrix.decompose(part.position,part.quaternion,part.scale);
  exterior.add(part);
 }
 return exterior;
}
