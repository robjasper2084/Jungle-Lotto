import type * as T from 'three';
export function spanMirror(world:T.Scene,bridge:T.Object3D,r:T.WebGLRenderer,copies?:Map<T.Mesh,T.Mesh>):(camera:T.Camera,dir:T.Vector3,q:string,ultra?:boolean)=>void;
