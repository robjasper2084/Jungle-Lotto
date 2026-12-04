export type Impact={depth:number,v:number,load:number,patch:number,cool:number,impulse:number,forward:number,side:number};
export function impact(depth:number,closing:number,along:number,across:number,stiffness:number,damping:number,mass:number,dt:number,prev?:Impact):Impact;
export function friction(depth:number,wet:number):number;
