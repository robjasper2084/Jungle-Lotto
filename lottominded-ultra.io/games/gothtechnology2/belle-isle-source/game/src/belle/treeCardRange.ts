import type {InstancedBufferAttribute} from 'three';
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

/** The cards keep fixed positions in source order. Compare the exact
 * GPU weights at each six-metre refresh and request a single contiguous
 * update only when there are changes. Keep pending edits even when Three
 * culled the cards before the previous upload. */
export function refreshCardWeights(weights:InstancedBufferAttribute,plants:readonly {x:number;z:number}[],
 x:number,z:number,range:{start:number;end:number},horizon:number){
 const lo=range.start**2-1,hi=range.end**2+1,edge=horizon**2;
 const values=weights.array;
 let first=values.length,end=0;
 for(let i=0;i<plants.length;i++){
  const p=plants[i],distance2=(p.x-x)**2+(p.z-z)**2;
  // These game radii are 80..2100 metres or Infinity. Leave a 1 m^2 band
  // at the limits to preserve even the original sqrt boundary rounding.
  const value=distance2<lo||distance2>edge+1?0:distance2>hi&&distance2<edge-1?1:
   Math.fround(treeCardWeight(Math.sqrt(distance2),range,horizon));
  if(values[i]!==value){values[i]=value;first=Math.min(i,first);end=i+1;}
 }
 if(end===0)return false;
 for(const pending of weights.updateRanges){
  first=Math.min(first,pending.start);
  end=Math.max(end,pending.start+pending.count);
 }
 weights.clearUpdateRanges();
 weights.addUpdateRange(first,end-first);
 weights.needsUpdate=true;
 return true;
}
