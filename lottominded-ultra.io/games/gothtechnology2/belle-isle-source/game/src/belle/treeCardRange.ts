import {seasonLook} from './seasonModel.ts';

const splitRange={start:95,end:145};
const ridingRange={start:165,end:235};
const ultraRange={start:205,end:300};
const tabletFlightRange={start:80,end:130};

/** Keep bare and budding branches in 3D. A full crown can use the species
 * portrait once it is beyond even the High tier's detailed-tree radius. */
export function treeCardRange(month:number,split:boolean,reference:boolean,diagnostic:boolean,tabletFlight=false,ultra=false){
 if(diagnostic)return null;
 if(split)return month>=6&&month<=9?splitRange:null;
 if(reference||month<6||seasonLook(month).density<.85)return null;
 return tabletFlight?tabletFlightRange:ultra?ultraRange:ridingRange;
}

export function treeCardWeight(distance:number,range:{start:number;end:number},horizon:number){
 if(distance>=horizon)return 0;
 return Math.max(0,Math.min(1,(distance-range.start)/(range.end-range.start)));
}
