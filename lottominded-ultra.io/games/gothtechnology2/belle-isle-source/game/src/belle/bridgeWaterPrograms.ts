import type {Material,Mesh} from 'three';

// Keep the live adaptive materials out of serializable Object3D.userData.
export const calmSurfaceByRiver=new WeakMap<Mesh,Material>();
export const prepareCalmShoal=new WeakMap<Mesh,()=>Mesh|undefined>();
