import type {Group, Mesh, Vector4} from 'three';
export function loadCar(id:string,player?:boolean):Promise<unknown>;
export function trafficHeadlights():Mesh;
export function car(id:string,driver?:boolean):{root:Group;door:Group;panels?:ChryslerPanels;exterior:Mesh;motion:Vector4;readonly rearSpin:number;lamps:Vector4;readonly siren:number;contacts?:{x:number;z:number;dy:number;phase:number}[];quiet():void;audio(on:boolean,remoteMode?:number,distance?:number):void;action(key:string):void;interior(flag:boolean,driverView?:boolean):void;update(p:object,dt:number,night?:number,brake?:boolean,gear?:string,angle?:number,reduced?:boolean,lod?:number):void;dispose():void};

type Part='trunk'|'rearLeft'|'rearRight'|'frontRight'|'roof';
type PanelState={progress:number;angle:number;open:boolean};
export interface ChryslerPanels {
 readonly audioAnchor:import('three').Object3D;
 readonly controls:Record<Part,{progress:number;open:boolean;pivot:Group}>;
 readonly trunkProgress:number;
 readonly held:boolean;
 toggle(part:Part):{accepted:true;opening:boolean};
 setOpen(part:Part,value:boolean):{accepted:true;opening:boolean};
 closeAll(roof?:boolean):void;
 reset():void;
 snapshot():Record<Part,PanelState>&{held:boolean};
 present(values:readonly [number,number,number]):void;
}
