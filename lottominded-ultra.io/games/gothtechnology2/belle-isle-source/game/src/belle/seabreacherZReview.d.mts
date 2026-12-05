import type {WebGLRenderer} from 'three';
export interface SeabreacherReview {
 readonly active:boolean;
 setInputSuspended?(suspended:boolean):void;
 frame(renderer:WebGLRenderer,dt:number,reduced:boolean):void;
 dispose():void;
}
export function openSeabreacherReview(hooks:{closed:()=>void}):SeabreacherReview;
