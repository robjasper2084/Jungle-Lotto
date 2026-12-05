import type {Vector3,Object3D,Scene} from 'three';
export function streets(scene:Scene,map:unknown,terrain:unknown,city:unknown,street:unknown,junctions:unknown,prepareObject?:(root:Object3D)=>void):((time:number,eye:Vector3,x:number,z:number,night:number,first:boolean)=>void)&{
 prepareShaderModel(signal?:AbortSignal):Promise<Object3D|undefined>;
};
