export interface PatrolPoint {x:number;z:number}
export interface PatrolCourse{
 readonly nodes:PatrolPoint[];
 readonly lengths:number[];
 readonly length:number;
 readonly speed:number;
}
export function buildCoastlinePatrol(shoreline:readonly (readonly number[])[]):PatrolCourse|null;
export function patrolPose(course:PatrolCourse,seconds:number,terrain:{height(x:number,z:number):number}):{
 x:number;y:number;z:number;heading:number;speed:number;pitch:number;roll:number;lift:number;rpm:number;
};
