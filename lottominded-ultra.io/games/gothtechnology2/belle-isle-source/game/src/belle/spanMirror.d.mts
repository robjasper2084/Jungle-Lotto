import type * as T from 'three';
export function spanMirror(world:T.Scene,bridge:T.Object3D,r:T.WebGLRenderer):(camera:T.Camera,dir:T.Vector3,q:string,ultra?:boolean)=>void;
export function prelinkSpanMirror(world:T.Scene,renderer:T.WebGLRenderer,camera:T.PerspectiveCamera,ultra:boolean,epoch:AbortSignal,boot:AbortSignal):void;
