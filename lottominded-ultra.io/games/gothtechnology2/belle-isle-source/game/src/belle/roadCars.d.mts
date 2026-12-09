import type {Group, Vector4} from 'three';
export function loadCar(id:string):Promise<unknown>;
export function car(id:string,driver?:boolean):{root:Group;door:Group;motion:Vector4;lamps:Vector4;readonly siren:number;quiet():void;audio(on:boolean,remoteMode?:number,distance?:number):void;action(key:string):void;interior(flag:boolean):void;update(p:object,dt:number,night?:number,brake?:boolean,gear?:string,angle?:number,reduced?:boolean,lod?:number):void;dispose():void};
