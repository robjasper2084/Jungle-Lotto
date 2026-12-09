import type {WebGLRenderer} from 'three';
export interface SeabreacherReview {
 readonly active:boolean;
 prepare?(renderer:WebGLRenderer,reduced:boolean):Promise<void>;
 frame(renderer:WebGLRenderer,dt:number,reduced:boolean):void;
 dispose():void;
 evidenceSnapshot?():Readonly<Record<string,unknown>>;
}
export function openSeabreacherReview(hooks:{closed:()=>void}):SeabreacherReview;
