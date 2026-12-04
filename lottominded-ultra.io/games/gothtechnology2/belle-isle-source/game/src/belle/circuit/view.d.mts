import type {Scene} from 'three';
export function installLaps(scene:Scene,ride:unknown,pad:unknown):{start():void;reset():void;update(dt:number):string};
