import type {Group, Mesh, Vector4} from 'three';
export function loadCar(id:string,player?:boolean):Promise<unknown>;
export function car(id:string,driver?:boolean):{root:Group;door:Group;exterior:Mesh;setBroadcast(value:import('./detroitRadio.ts').Broadcast|null):void;motion:Vector4;lamps:Vector4;readonly siren:number;quiet():void;audio(on:boolean,remoteMode?:number,distance?:number):void;action(key:string):void;interior(flag:boolean):void;update(p:object,dt:number,night?:number,brake?:boolean,gear?:string,angle?:number,reduced?:boolean,lod?:number):void;dispose():void};
