import type {Group, Mesh, Vector4} from 'three';
export function loadCar(id:string,player?:boolean):Promise<unknown>;
export function trafficHeadlights():Mesh;
export function car(id:string,driver?:boolean):{root:Group;door:Group;exterior:Mesh;motion:Vector4;lamps:Vector4;readonly siren:number;contacts?:{x:number;z:number;dy:number;phase:number}[];quiet():void;audio(on:boolean,remoteMode?:number,distance?:number):void;action(key:string):void;interior(flag:boolean,driverView?:boolean):void;update(p:object,dt:number,night?:number,brake?:boolean,gear?:string,angle?:number,reduced?:boolean,lod?:number):void;dispose():void};
