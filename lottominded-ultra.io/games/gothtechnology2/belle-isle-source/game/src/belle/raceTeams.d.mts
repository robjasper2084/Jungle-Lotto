export type RaceTeam={id:string;number:string;name:string;driver:string;sponsor:string;base:string;accent:string;stripe:string;color:number};
export const roster:readonly RaceTeam[];
export function raceTeam(id?:string|null):RaceTeam;
