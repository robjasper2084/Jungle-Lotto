import type {Group,Scene} from 'three';
import type {SeabreacherReview} from './seabreacherZReview.mjs';
export function boardExplorerSub(map:unknown,host:unknown,kind:string,exit:()=>void):SeabreacherReview;
export function ready():Promise<void>;
export function review(map:unknown,host?:unknown):Promise<(boat:boolean,closed:()=>void)=>SeabreacherReview>;
export function dockWorld(scene:Scene,map:unknown):(x:number,z:number,time?:number)=>void;
export function prepareBridgeDocks(scene:Scene,x:number,z:number,prepareTextureRoot?:(root:Group)=>Promise<unknown>):Promise<void>;
