import type {Vector3,Object3D} from 'three';
export function streets(...args:unknown[]):((time:number,eye:Vector3,x:number,z:number,night:number,first:boolean)=>void)&{
 prepareShaderModel(signal?:AbortSignal):Promise<Object3D|undefined>;
};
