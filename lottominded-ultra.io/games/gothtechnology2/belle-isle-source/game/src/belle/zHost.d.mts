import type {Camera,Group,Scene} from 'three';
import type {SeabreacherReview} from './seabreacherZReview.mjs';
export function boardExplorerSub(map:unknown,host:unknown,kind:string,exit:()=>void):SeabreacherReview;
export function ready():Promise<void>;
export function review(map:unknown,host?:unknown):Promise<(boat:boolean,closed:()=>void)=>SeabreacherReview>;
export function dockWorld(scene:Scene,map:unknown,prepare?:(root:Group,view?:Camera)=>Promise<void>):((x:number,z:number,time?:number,view?:Camera)=>void)&{prepareNear:(x:number,z:number,view:Camera)=>Promise<void>};
export function prepareBridgeDocks(scene:Scene,x:number,z:number,view:Camera):Promise<void>;
export function prepareRiverLaunch(scene:Scene,kind:'red'|'silver'|'club',view:Camera,compile:()=>Promise<void>):Promise<void>;
