/** Host-side retention of states already read by the original rock route.
 * This observer issues no browser call and does not decide route acceptance. */
export const ROCK_OBSERVATION_LIMIT=512;
const checkpointNames=new Set(['route','held','farSide','climbing','contact','exited']);
const copy=(value,keys)=>value==null?value:Object.fromEntries(keys.map(key=>[key,value[key]]));

function compactState(state){
 const dog=state?.dog,paw=dog?.pawIK,feet=paw?.feet;
 return structuredClone({
  version:state?.version,reducedMotion:state?.reducedMotion,quality:state?.quality,cap:state?.cap,
  player:copy(state?.player,['x','y','z','heading','speed']),
  dog:{...copy(dog,['enabled','loaded','mode','position','heading','wetness','gait','behavior','locked','lock',
   'blocked','routeState','entryAllowed','chasing','targetId','behaviorTicks','chaseRequests','workerStatus',
   'navigationCells','navigationSamplesLastTick','recallCoordinate','rockSupport','rockNormal','rockTraction','clambering','clamberPhase']),
   worker:copy(dog?.worker,['started','requests','replies','completed','staleRejected','cancellations','status','generation','requestId','navRevision','error']),
   pawIK:{...copy(paw,['enabled','chains','queries','queryLimit','solves']),
    observedFeet:Array.isArray(feet)?feet.length:null,truncatedFeet:Array.isArray(feet)?Math.max(0,feet.length-4):null,
    feet:Array.isArray(feet)?feet.slice(0,4).map(foot=>copy(foot,['name','planted','support','normal','traction','sole','contactY','error','reachError'])):null}},
  deer:copy(state?.deer,['total','insideCount','escapes']),gateClosed:state?.gateClosed,
  render:copy(state?.render,['calls','triangles','width','height']),
 });
}

export function createRockTraversalReceipt(startedAtMs=performance.now()){
 return {schema:1,scope:'Host-side observations of existing rock-route snapshots only; no added polls, reads, commands or route acceptance.',
  status:'pending',startedAtMs,finishedAtMs:null,limit:ROCK_OBSERVATION_LIMIT,observed:0,retained:0,dropped:0,
  samples:[],latest:null,checkpoints:{route:null,held:null,farSide:null,climbing:null,contact:null,exited:null},error:null};
}

export function checkpointRockTraversal(receipt,name,value){
 if(!checkpointNames.has(name))throw Error('Unknown rock-observation checkpoint: '+name);
 receipt.checkpoints[name]=structuredClone(value);return value;
}

export function observeRockTraversal(receipt,phase,state,observedAtMs=performance.now()){
 if(phase!=='climb'&&phase!=='exit')throw Error('Unknown rock-observation phase: '+phase);
 const observation={index:receipt.observed+1,phase,observedAtMs,state:compactState(state)};
 receipt.observed++;receipt.latest=observation;
 if(receipt.samples.length<ROCK_OBSERVATION_LIMIT){receipt.samples.push(observation);receipt.retained++;}
 else receipt.dropped++;
 return state;
}

export function finishRockTraversal(receipt,error=null,finishedAtMs=performance.now()){
 receipt.status=error===null?'passed':'failed';receipt.error=error===null?null:String(error?.stack??error);
 receipt.finishedAtMs=finishedAtMs;return receipt;
}
