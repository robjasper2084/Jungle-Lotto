import type {Scene,Group,Object3D} from 'three';
export function preview(kind:string):Promise<Object3D>;
export type Racer={root:Group;eye:Object3D;show(sim:unknown,first:boolean,dt:number):void};
export function prepareRacer(scene:Scene):Promise<Racer>;
export function loadJetSki():Promise<Group>;
