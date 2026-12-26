import * as T from 'three';
import data from './referenceRoofs.json' with {type:'json'};

function visitEdges(visit:(a:T.Vector3,b:T.Vector3,length:number)=>void){
 const a=new T.Vector3(),b=new T.Vector3();
 for(const roof of data.roofs)for(let i=1;i<roof.points.length;i++){
  a.set(roof.points[i-1][0],roof.height+.3,roof.points[i-1][1]);
  b.set(roof.points[i][0],roof.height+.3,roof.points[i][1]);
  const length=a.distanceTo(b);
  if(length>=.01)visit(a,b,length);
 }
}

/** Thin crown details use the same mapped roof elevations and footprint as the skyline asset. */
export function addReferenceSkyline(scene:T.Scene){
 let edges=0;
 visitEdges(()=>edges++);
 if(!edges)return;
 // Each edge has identical caps, normals and topology. Write straight to
 // the single final mesh instead of building and merging hundreds of parts.
 const template=new T.CylinderGeometry(.42,.42,1,4);
 const {position,normal,uv}=template.attributes,index=template.index!;
 const count=edges*position.count;
 const positions=new Float32Array(count*3),normals=new Float32Array(count*3),uvs=new Float32Array(count*2);
 const indices=count>65535?new Uint32Array(edges*index.count):new Uint16Array(edges*index.count);
 const q=new T.Quaternion(),matrix=new T.Matrix4(),normalMatrix=new T.Matrix3();
 const up=new T.Vector3(0,1,0),unit=new T.Vector3(1,1,1),v=new T.Vector3();
 let vertex=0,offset=0;
 visitEdges((a,b,length)=>{
  q.setFromUnitVectors(up,v.subVectors(b,a).normalize());
  matrix.compose(v.addVectors(a,b).multiplyScalar(.5),q,unit);
  normalMatrix.getNormalMatrix(matrix);
  for(let j=0;j<position.count;j++){
   v.fromBufferAttribute(position,j);
   // CylinderGeometry rounds local coordinates to float32 before rotation.
   v.y=Math.fround(v.y*length);
   v.applyMatrix4(matrix).toArray(positions,(vertex+j)*3);
   v.fromBufferAttribute(normal,j).applyNormalMatrix(normalMatrix).toArray(normals,(vertex+j)*3);
  }
  uvs.set(uv.array,vertex*2);
  for(let j=0;j<index.count;j++)indices[offset++]=vertex+index.getX(j);
  vertex+=position.count;
 });
 template.dispose();
 const geometry=new T.BufferGeometry();
 geometry.setAttribute('position',new T.BufferAttribute(positions,3));
 geometry.setAttribute('normal',new T.BufferAttribute(normals,3));
 geometry.setAttribute('uv',new T.BufferAttribute(uvs,2));
 geometry.setIndex(new T.BufferAttribute(indices,1));
 const mesh=new T.Mesh(geometry,new T.MeshStandardMaterial({color:0x8caeb5,metalness:.5,roughness:.28,emissive:0x5dcfe2,emissiveIntensity:.6}));
 mesh.name='Mapped Renaissance Center crown trim';
 scene.add(mesh);
}
