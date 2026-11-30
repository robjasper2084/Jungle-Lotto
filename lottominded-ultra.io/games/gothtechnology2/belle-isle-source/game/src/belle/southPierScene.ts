import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {southPier,southDeck,pierEdge,joinedPierVertex} from './southPier.ts';
import {siteSkin} from './siteSkin.ts';

export function connectSouthPier(root:T.Object3D){
  root.updateMatrixWorld(true);
  root.traverse(mesh=>{
    if(!(mesh instanceof T.Mesh))return;
    const match=/^Waterfront_1127402263_([01])/.exec(mesh.name);
    if(!match)return;
    const geo=mesh.geometry.clone(),pos=geo.getAttribute('position');
    const xyz=new Float32Array(pos.count*3),p=new T.Vector3(),inv=mesh.matrixWorld.clone().invert();
    for(let i=0;i<pos.count;i++){
      p.fromBufferAttribute(pos,i).applyMatrix4(mesh.matrixWorld);
      [p.x,p.z]=joinedPierVertex(Number(match[1])+1,p.x,p.z);
      p.applyMatrix4(inv).toArray(xyz,i*3);
    }
    geo.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
    geo.computeBoundingSphere();geo.computeBoundingBox();mesh.geometry=geo;
  });
  const positions:number[]=[],uv:number[]=[],indices:number[]=[];
  const width=southPier.width;
  let station=0;
  for(let i=0;i<southDeck.length;i++){
    if(i)station+=Math.hypot(southDeck[i][0]-southDeck[i-1][0],southDeck[i][1]-southDeck[i-1][1]);
    for(const sign of [-1,1]){
      const [x,z]=pierEdge(southDeck,i,sign*width/2);
      positions.push(x,i===0?2.035:2.055,z);uv.push(station/1.8,sign*width/3.6);
    }
    if(i){const a=i*2-2;indices.push(a,a+2,a+1,a+1,a+2,a+3);}
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geo.setIndex(indices);geo.computeVertexNormals();
  const timber=new T.MeshStandardMaterial({name:'South pier weathered boardwalk',map:siteSkin('pier'),roughness:.89});
  const surface=new T.Mesh(geo,timber);surface.name='South Pier continuous path and mitered deck';root.add(surface);

  const beams:T.BufferGeometry[]=[];
  for(const sign of [-1,1]){
    const a=pierEdge(southDeck,0,sign*width/2),b=pierEdge(southDeck,1,sign*width/2);
    const length=Math.hypot(b[0]-a[0],b[1]-a[1]),yaw=Math.atan2(b[0]-a[0],b[1]-a[1]);
    for(const y of [2.45,3.14])beams.push(new T.BoxGeometry(.095,.09,length).rotateY(yaw).translate((a[0]+b[0])/2,y,(a[1]+b[1])/2));
    for(const t of [0,.5])beams.push(new T.BoxGeometry(.13,1.14,.13).rotateY(yaw).translate(a[0]+(b[0]-a[0])*t,2.59,a[1]+(b[1]-a[1])*t));
  }
  const rails=new T.Mesh(mergeGeometries(beams)!,timber);
  rails.name='South Pier landward approach railings';root.add(rails);beams.forEach(b=>b.dispose());
}
