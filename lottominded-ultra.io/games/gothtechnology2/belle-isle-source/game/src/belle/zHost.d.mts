import type {Group,Scene} from 'three';
import type {SeabreacherReview} from './seabreacherZReview.mjs';
export function boardExplorerSub(map:unknown,host:unknown,kind:string,exit:()=>void):SeabreacherReview;
export function ready():Promise<void>;
export function review(map:unknown,host?:unknown):Promise<(boat:boolean,closed:()=>void)=>SeabreacherReview>;
export type DockWorld={
 (x:number,z:number,time?:number):void;
 /** Callback receives undefined for no berths, then each real group; it honors
  * cancellation and settles only after restoring its own state.
  * timeoutMs bounds shared asset readiness; each shader callback has a 90 s deadline.
  * False preserves island availability when the optional berth asset is unavailable. */
 prepareLighting(prepare:(group:Group|undefined,signal:AbortSignal)=>Promise<void>,options?:{signal?:AbortSignal;timeoutMs?:number}):Promise<boolean>;
};
export function dockWorld(scene:Scene,map:unknown):DockWorld;
