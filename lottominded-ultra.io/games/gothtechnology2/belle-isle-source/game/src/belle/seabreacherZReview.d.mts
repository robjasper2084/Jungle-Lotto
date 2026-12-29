import type {WebGLRenderer} from 'three';
export interface SeabreacherReview {
 readonly active:boolean;
 frame(renderer:WebGLRenderer,dt:number,reduced:boolean):void;
 dispose():void;
 suspendInput?():void;
 evidenceSnapshot?():Readonly<Record<string,unknown>>;
}
export function openSeabreacherReview(hooks:{closed:()=>void}):SeabreacherReview;
