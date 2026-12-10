import type {Scene,Object3D} from 'three';
import type {SeabreacherReview} from './seabreacherZReview.mjs';
export function boardExplorerSub(map:unknown,host:unknown,kind:string,exit:()=>void):SeabreacherReview;
export function ready():Promise<void>;
export function prepareBridgeDocks(scene:Scene,x:number,z:number):Promise<readonly Object3D[]>;
export function review(map:unknown,host?:unknown):Promise<(boat:boolean,closed:()=>void)=>SeabreacherReview>;
export function dockWorld(scene:Scene,map:unknown):(x:number,z:number,time?:number)=>void;
