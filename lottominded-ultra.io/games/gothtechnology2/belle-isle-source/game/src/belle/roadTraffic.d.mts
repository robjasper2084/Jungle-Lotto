import type {Group,Scene,Vector3} from 'three';
export function streets(...args:unknown[]):(time:number,eye:Vector3,x:number,z:number,night:number,first:boolean)=>void;
export function preloadBridgeCadillac(scene:Scene):Promise<Group|undefined>|undefined;
export function pendingRoadScene(scene:Scene):Promise<void>|undefined;
