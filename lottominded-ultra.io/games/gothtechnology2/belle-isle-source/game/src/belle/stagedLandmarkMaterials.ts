import * as T from 'three';
import type {SiteId} from './stagedLandmarkStudies.ts';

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

export function dressStudy(root:T.Object3D,id:SiteId,originals:readonly T.Object3D[]){
 const materials=new Map<string,T.MeshStandardMaterial>();
 for(const object of originals)if(object instanceof T.Mesh&&object.material instanceof T.MeshStandardMaterial){
  materials.set(object.material.name,object.material);
 }
 const redundantPanes:T.Mesh[]=[];
 root.traverse(object=>{
  if(!(object instanceof T.Mesh)||!(object.material instanceof T.MeshStandardMaterial))return;
  const finish=object.material.name;
  if(id==='107227742'){
   const stone=['limestone','marble','marbleEdge'].includes(finish);
   if(finish!=='brick'&&!stone)return;
   const original=materials.get(stone?'Aquarium aged limestone':'Weathered red brick');
   if(!original?.map)return;
   mapMasonry(object,stone ? .25 : .5);
   object.material=original;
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
}

/** The playable close view uses the authored exterior with its original UVs,
 * carved inscription, roof silhouette, glass and greenhouse frame spacing. */
export function referenceExterior(study:T.Object3D,originals:readonly T.Object3D[],site:T.LOD,landmarks:T.Object3D){
 const exterior=new T.Group();
 // Keep the measured threshold on the west approach. The Aquarium stairs
 // use the original limestone outside and the retained mosaic floor inside.
 const threshold=study.getObjectByName('VestibuleFlushThreshold__sidewalk');
 if(threshold)exterior.attach(threshold);
 landmarks.updateWorldMatrix(true,false);
 site.updateMatrix();
 const toSite=new T.Matrix4().multiplyMatrices(landmarks.matrixWorld,site.matrix).invert();
 for(const source of originals){
  source.updateWorldMatrix(true,false);
  const copy=source.clone(false);
  copy.name='Reference_'+source.name;
  copy.matrix.multiplyMatrices(toSite,source.matrixWorld);
  copy.matrix.decompose(copy.position,copy.quaternion,copy.scale);
  exterior.add(copy);
 }
 return exterior;
}
