import type {ParkTerrain} from './terrain.ts';
import type {SeabreacherReview} from './seabreacherZReview.mjs';
type Home={x:number;z:number;heading:number;menu?:boolean;swimmer?:boolean};
type Point=Home & {depth:number;kind:string};
export function launchPoint(terrain:ParkTerrain,home:Home,kind:string):Point|undefined;
export function riverPilot(host:unknown,p:Point,home:Home,exit:()=>void):SeabreacherReview;
