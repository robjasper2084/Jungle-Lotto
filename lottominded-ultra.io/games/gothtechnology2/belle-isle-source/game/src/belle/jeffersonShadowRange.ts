import * as T from 'three';
import {localViewFrustum} from './localViewFrustum.ts';

// Contiguous triples from the exported index, in the original order. The
// shadow camera sees only a fraction of some long blocks near the street.
const step=3*128;
const registered=new WeakMap<T.Object3D,ReturnType<typeof makeRanges>>();
function makeRanges(tile:T.Mesh,position:T.BufferAttribute,index:T.BufferAttribute){
 const geometry=tile.geometry,material=tile.material;
 const xyz=position.array,order=index.array;
 const boxes:T.Box3[]=[];
 // Tiles use either 1/256 or 1/4096 m units. Maximum pennant excursion is
 // 0.39 m horizontally and 0.144 m vertically. Keep 0.70 m on each side.
 const margin=.7/tile.scale.x;
 for(let i=0;i<index.count;i+=step){
  const end=Math.min(i+step,index.count);
  let lx=32767,ly=32767,lz=32767,hx=-32768,hy=-32768,hz=-32768;
  for(let j=i;j<end;j++){
   const a=3*order[j],x=xyz[a],y=xyz[a+1],z=xyz[a+2];
   if(x<lx)lx=x;if(y<ly)ly=y;if(z<lz)lz=z;
   if(x>hx)hx=x;if(y>hy)hy=y;if(z>hz)hz=z;
  }
  boxes.push(new T.Box3(new T.Vector3(lx,ly,lz),new T.Vector3(hx,hy,hz)).expandByScalar(margin));
 }
 return {geometry,material,position,index,xyz,order,pv:position.version,iv:index.version,
         boxes,range:{start:0,count:index.count}};
}

export function prepareJeffersonShadow(tile:T.Mesh){
 const g=tile.geometry,p=g.getAttribute('position'),idx=g.index;
 if((tile.scale.x!==1/256&&tile.scale.x!==1/4096)||tile.scale.y!==tile.scale.x||tile.scale.z!==tile.scale.x)return;
 if(!(p instanceof T.BufferAttribute)||p.itemSize!==3||p.normalized||!(p.array instanceof Int16Array)||
    !idx||(!(idx.array instanceof Uint16Array)&&!(idx.array instanceof Uint32Array))||idx.itemSize!==1||idx.normalized||idx.count%3||idx.count<step*2||g.groups.length||
    !g.hasAttribute('districtFinish')||!g.hasAttribute('districtVisibility'))return;
 registered.set(tile,makeRanges(tile,p,idx));
}

// The caller uses the returned scratch range for one synchronous depth draw.
// Undefined means to take Three's unchanged path. A zero count is proven empty.
export function jeffersonShadowRange(mesh:T.Mesh,geometry:T.BufferGeometry,camera:T.Camera){
 const r=registered.get(mesh);
 if(!r||geometry!==r.geometry||mesh.geometry!==geometry||r.material!==mesh.material||
    mesh.customDepthMaterial||mesh.morphTargetInfluences||!(camera instanceof T.OrthographicCamera)||
    geometry.drawRange.start!==0||geometry.drawRange.count!==Infinity||geometry.groups.length||
    geometry.attributes.position!==r.position||r.position.version!==r.pv||r.position.array!==r.xyz||
    geometry.index!==r.index||r.index.version!==r.iv||r.index.array!==r.order)return;
 const view=localViewFrustum(camera,mesh.matrixWorld);
 if(!view.planes.every(plane=>Number.isFinite(plane.constant+plane.normal.x+plane.normal.y+plane.normal.z)))return;
 const boxes=r.boxes;
 let first=0,last=boxes.length-1;
 while(first<=last&&!view.intersectsBox(boxes[first]))first++;
 if(first>last){r.range.start=0;r.range.count=0;return r.range;}
 while(last>first&&!view.intersectsBox(boxes[last]))last--;
 if(first===0&&last===boxes.length-1)return;
 r.range.start=first*step;
 r.range.count=Math.min((last+1)*step,r.index.count)-r.range.start;
 return r.range;
}
