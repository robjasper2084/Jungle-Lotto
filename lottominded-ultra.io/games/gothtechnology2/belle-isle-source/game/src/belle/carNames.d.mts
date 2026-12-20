export type RoadId='chrysler'|'chrysler-blue'|'chrysler-red'|'chrysler-gold'|'chrysler-black'|'patrol';
export function isPolice(id:unknown):id is 'patrol'|'patrol-hover';
export function isPatrol(id:unknown):id is 'patrol';
export const driverChoices:readonly RoadId[];
export function roadId(k:unknown):k is RoadId;
export const carNames:Record<RoadId,string>;
export const station:{x:number;z:number;heading:number};
export function roadStart(i?:number):{x:number;z:number;heading:number};
