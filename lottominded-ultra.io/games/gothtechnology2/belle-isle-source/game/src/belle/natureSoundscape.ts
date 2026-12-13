import {inside,segment,type Point} from './terrain.ts';
/** Dawn chorus, daytime calls and quiet birds at night. */
export function birdActivity(hour:number){
 const h=((Number.isFinite(hour)?hour:12)%24+24)%24;
 if(h<5||h>21)return .04;
 if(h<7)return .04+(h-5)/2*.96;
 if(h<10)return 1;
 if(h<17)return .76;
 if(h<19)return .9;
 return .9-(h-19)/2*.86;
}
/** Queried at low frequency, never per frame. */
export function shoreSoundLevel(edges:Point[][],x:number,z:number){
 let nearest=60;for(const line of edges)for(let i=1;i<line.length;i++)nearest=Math.min(nearest,segment(x,z,line[i-1],line[i]).d);
 const t=Math.max(0,1-nearest/45);return t*t*(3-2*t);
}
/** The first boundary is the island perimeter. The remaining rings are inland water. */
export function localWaterLevels(shores:Point[][],x:number,z:number){
 const island=shores[0],inland=shores.slice(1);
 if(!island?.length)return {river:0,canal:0};
 const edge=shoreSoundLevel([island],x,z);
 // Continue hearing water from a boat away from the immediate shoreline.
 const river=inside(x,z,island)?edge:Math.max(edge,.52*shoreRange(island,x,z));
 const canal=inland.some(ring=>inside(x,z,ring))?1:shoreSoundLevel(inland,x,z);
 return {river:river*(1-.8*canal),canal};
}
function shoreRange(line:Point[],x:number,z:number){
 let nearest=600;
 for(let i=1;i<line.length;i++)nearest=Math.min(nearest,segment(x,z,line[i-1],line[i]).d);
 return Math.min(1,(600-nearest)/200);
}
export function natureShouldPlay(enabled:boolean,volume:number,playing:boolean,visible:boolean,focused:boolean,preview:boolean){
 return enabled&&Number.isFinite(volume)&&volume>0&&visible&&focused&&(playing||preview);
}
