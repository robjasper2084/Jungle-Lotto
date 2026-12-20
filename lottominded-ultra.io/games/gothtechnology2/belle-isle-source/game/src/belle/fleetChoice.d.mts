import type {Scene,Group,Object3D} from 'three';
export function preview(kind:string,team?:string):Promise<Object3D>;
export type Racer={root:Group;readonly name:string;readonly eye:Object3D;setTeam(team:string):void;show(sim:unknown,first:boolean,dt:number):void};
export function prepareRacer(scene:Scene,team?:string):Promise<Racer>;
export function loadJetSki():Promise<Group>;
