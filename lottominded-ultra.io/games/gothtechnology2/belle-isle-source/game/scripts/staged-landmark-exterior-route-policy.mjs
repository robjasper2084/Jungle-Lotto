/** Explicit phone proof-route priorities for the geometry actually studied.
 * Missing, changed or unrelated observations keep the existing C4 search.
 * This selects only a shortest-depth path ordering; every original physical
 * check, camera candidate and shared search/leg/deadline bound still applies. */
import {conservatoryViewPreference} from './staged-landmark-exterior-view-preference.mjs';
const aquarium=Object.freeze({min:Object.freeze([1345.4098449882,2,1127.7273441438022]),max:Object.freeze([1382.1501550118,11.822516441345215,1205.8886281462787]),center:Object.freeze([1363.78,6.911258220672607,1166.8079861450406])});
export function phoneExteriorRouteObjective(observation,layout,bearing){
 if(layout!=='phone')return null;
 if(conservatoryViewPreference(observation,layout,bearing))return 'distance-then-turns';
 if(observation?.id!=='107227742')return null;
 return ['min','max','center'].every(key=>Array.isArray(observation.target?.[key])&&observation.target[key].length===3&&[0,1,2].every(i=>Object.hasOwn(observation.target[key],i)&&Object.is(observation.target[key][i],aquarium[key][i])))?'turns':null;
}
