/** Proof-only policy for the two exact reviewed landmark bounds.
 * Unknown or changed observations retain the original conservative distance.
 * The desktop Aquarium uses the original C3 BFS, not a phone path objective.
 */
import {matchesConservatoryViewBounds} from './staged-landmark-exterior-view-preference.mjs';
const aquarium=Object.freeze({"min":[1345.4098449882,2,1127.7273441438022],"max":[1382.1501550118,11.822516441345215,1205.8886281462787],"center":[1363.78,6.911258220672607,1166.8079861450406]});
export function projectedExteriorSite(bounds){
 if(matchesConservatoryViewBounds(bounds))return '107310050';
 return ['min','max','center'].every(key=>Array.isArray(bounds?.[key])&&bounds[key].length===3&&[0,1,2].every(i=>Object.hasOwn(bounds[key],i)&&Object.is(bounds[key][i],aquarium[key][i])))?'107227742':null;
}
export function useProjectedExteriorFraming(bounds,observation,layout){
 const site=projectedExteriorSite(bounds);
 return Boolean((layout==='phone'||layout==='desktop')&&site&&observation?.id===site&&projectedExteriorSite(observation.target)===site);
}
/** Exact original neighbor order, corner pruning, rejected edges and first-parent BFS. */
export function searchOriginalExteriorGrid({points,width,first,ground,blocked,conservativeCorners}){
 const edgeKey=(a,b)=>a<b?a+':'+b:b+':'+a;
   const parent=new Int32Array(points.length).fill(-1),queue=[first];parent[first]=first;
   for(let j=0;j<queue.length;j++){
    const current=queue[j],x=current%width,z=Math.floor(current/width);
    const neighbours=[];for(const ox of[-1,0,1])for(const oz of[-1,0,1])if((ox||oz)&&x+ox>=0&&x+ox<width&&z+oz>=0&&z+oz<width){
     // A diagonal must not cut a corner already rejected by original terrain.
     // Keep the unchanged edge, body and stopping checks for every offered path.
     if(conservativeCorners&&ox&&oz&&(!ground[current+ox].walkable||!ground[current+oz*width].walkable))continue;
     neighbours.push(current+ox+oz*width);
    }
    for(const next of neighbours){
     if(next<0||parent[next]>=0||!ground[next].walkable||blocked.has(edgeKey(current,next)))continue;
     parent[next]=current;queue.push(next);
    }
   }
 return {parent,queue};
}
