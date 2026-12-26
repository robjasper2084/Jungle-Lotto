import {Vector3} from 'three';

export type Face=(id:number,a:Vector3,b:Vector3,c:Vector3,d?:Vector3)=>void;

// The skyline is expressed in world metres with +X east and +Z south.
export function localPoint(east:number,south:number,angle:number){
 const c=Math.cos(angle),s=Math.sin(angle);
 return (x:number,y:number,z:number)=>new Vector3(east+x*c+z*s,y,south-x*s+z*c);
}
