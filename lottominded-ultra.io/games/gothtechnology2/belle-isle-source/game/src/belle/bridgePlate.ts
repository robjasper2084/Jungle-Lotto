import * as T from 'three';

// Shared Pure Michigan bridge artwork. Body coordinates in metres, +Z forward.
const shape=new T.PlaneGeometry(1,1);
let surface:T.MeshStandardMaterial|undefined;
export function bridgePlate(car:'gray'|'red'|'chrysler'){
 if(typeof document==='undefined'||!document.createElementNS)return;
 if(!surface){
  const map=new T.TextureLoader().load(new URL('./michigan-2084.webp',import.meta.url).href);
  map.colorSpace=T.SRGBColorSpace;map.anisotropy=8;
  surface=new T.MeshStandardMaterial({map,roughness:.33,metalness:.12});
 }
 const face=new T.Mesh(shape,surface);
 const [y,z,w,rake]=car==='gray'?[.649,-2.784,.335,.156]:
  car==='red'?[.663,-3.032,.289,.161]:[.71,-2.537,.346,0];
 face.name='Pure Michigan · 2084';
 face.scale.set(w,w*.5,1);face.position.set(0,y,z);
 face.rotation.set(rake,Math.PI,0);
 return face;
}

