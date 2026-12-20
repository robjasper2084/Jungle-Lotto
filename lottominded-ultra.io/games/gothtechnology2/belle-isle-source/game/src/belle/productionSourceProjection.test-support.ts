import {reviewedUltraWorldSource} from './ultraWorldSourceProjection.test-support.ts';
/** Exact test-only reverse projection of known production additions.
 * No application or native evidence path imports this module. Each input and
 * reconstructed output is pinned; an unreviewed edit is returned unchanged so
 * the original historical or merged-source assertion rejects it. */
import assert from 'node:assert/strict';
import ipadStartup from '../../scripts/ipad-startup-source-projection-20261212.json' with {type:'json'};
import {createHash} from 'node:crypto';
import fixture from '../../scripts/production-source-projection-20261209.json' with {type:'json'};
import landmarkFlight from '../../scripts/landmark-flight-source-projection.json' with {type:'json'};
import gpuCandidate from '../../scripts/gpu-candidate-source-projection-20261210.json' with {type:'json'};
import river from '../../scripts/river-source-projection-20261212.json' with {type:'json'};
import shore from '../../scripts/shore-source-projection-20261212.json' with {type:'json'};
import exploration from '../../scripts/river-exploration-source-projection-20261212.json' with {type:'json'};
import woodland from '../../scripts/woodland-source-projection-20261212.json' with {type:'json'};
import warmupOwner from '../../scripts/warmup-owner-source-projection-20261211.json' with {type:'json'};
type Projection={integratedBlob:string;previousBlob:string;edits:{offset:number;length:number;currentText:string;previousText:string}[]};
const inputs:Readonly<Partial<Record<string,Projection>>>={...fixture.inputs,...landmarkFlight.inputs};
const blob=(bytes:Buffer)=>createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
export const productionProjectionInputs=inputs;
function reverseExact(file:string,bytes:Buffer,projection:Projection|undefined):Buffer{
 if(!projection||blob(bytes)!==projection.integratedBlob)return bytes;
 let cursor=0;const sections:Buffer[]=[];
 for(const edit of projection.edits){
  assert(Number.isSafeInteger(edit.offset)&&Number.isSafeInteger(edit.length)&&edit.length>=0&&edit.offset>=cursor&&edit.offset+edit.length<=bytes.length,'Invalid production projection '+file);
  assert.deepEqual(bytes.subarray(edit.offset,edit.offset+edit.length),Buffer.from(edit.currentText),'Exact production edit preimage '+file);
  sections.push(bytes.subarray(cursor,edit.offset),Buffer.from(edit.previousText));cursor=edit.offset+edit.length;
 }
 sections.push(bytes.subarray(cursor));const restored=Buffer.concat(sections);
 assert.equal(blob(restored),projection.previousBlob,'Exact prior reviewed source '+file);
 return restored;
}

const gpuInputs:Readonly<Partial<Record<string,Projection>>>=gpuCandidate.inputs;
const ownerInputs:Readonly<Partial<Record<string,Projection>>>=warmupOwner.inputs;
const riverInputs:Readonly<Partial<Record<string,Projection>>>=river.inputs;
const shoreInputs:Readonly<Partial<Record<string,Projection>>>=shore.inputs;
const explorationInputs:Readonly<Partial<Record<string,Projection>>>=exploration.inputs;
const ipadStartupInputs:Readonly<Partial<Record<string,Projection>>>=ipadStartup.inputs;
// Test-only projection of the reviewed exception-cleanup move in sceneWarmup.
// Exact current and previous Git blob identities; no unknown candidate qualifies.
const warmupCleanupProjection:Projection={
 "integratedBlob": "a1c7e594f77f0ece399e76d53906048e31b79149",
 "previousBlob": "9e21de15712ed280b67aa436900509fbd46fec22",
 "edits": [
  {
   "offset": 12946,
   "length": 461,
   "currentText": "    const shadows:{light:DirectionalLight;enabled:boolean}[]=[];\n    try{\n     let addsLights=false;model?.traverse?.(object=>{if((object as Object3D&{isLight?:boolean}).isLight)addsLights=true;});\n     const compileRoots=!model?IslandWarmupRoot.batches(this.scene,this.camera):[!addsLights?model:this.scene];\n     this.scene.traverse(object=>{const light=object as DirectionalLight;if(light.isDirectionalLight)shadows.push({light,enabled:light.castShadow});});",
   "previousText": "   let addsLights=false;model?.traverse?.(object=>{if((object as Object3D&{isLight?:boolean}).isLight)addsLights=true;});\n   const compileRoots=!model?IslandWarmupRoot.batches(this.scene,this.camera):[!addsLights?model:this.scene];\n   const shadows:{light:DirectionalLight;enabled:boolean}[]=[];\n   this.scene.traverse(object=>{const light=object as DirectionalLight;if(light.isDirectionalLight)shadows.push({light,enabled:light.castShadow});});\n   try{"
  }
 ]
};
// Keep the island context checks separate from the earlier cleanup edit.
// Only this reviewed version can reconstruct the exact input to that test.
const islandChecksProjection:Projection={
 "integratedBlob": "aa19ee6c217383cd600b1a31f420bd47de24e88b",
 "previousBlob": "a1c7e594f77f0ece399e76d53906048e31b79149",
 "edits": [
  {
   "offset": 150,
   "length": 82,
   "currentText": "import {startupPool,warmObjectTextures,yieldStartupTask} from './startupWork.ts';\n",
   "previousText": "import {checkStartupAbort,startupPool,warmObjectTextures,yieldStartupTask} from './startupWork.ts';\n"
  },
  {
   "offset": 3719,
   "length": 155,
   "currentText": " setShadows:(enabled:boolean)=>void,epoch:AbortSignal,onStage:(stage:string)=>void,onNewLink:()=>void,checkCurrent:()=>void,model?:Object3D,tablet=false){\n",
   "previousText": " setShadows:(enabled:boolean)=>void,signal:AbortSignal,epoch:AbortSignal,onStage:(stage:string)=>void,onNewLink:()=>void,checkDeadline:()=>void,model?:Object3D,tablet=false){\n"
  },
  {
   "offset": 4344,
   "length": 146,
   "currentText": " // The owner's deadline check also checks cancellation and the live GPU\n // epoch. Keep one context query at each boundary between driver calls.\n",
   "previousText": " const checkCurrent=()=>{checkDeadline();checkStartupAbort(signal);assertPreparationEpoch(renderer,epoch);if(gl.isContextLost())throw Error('WebGL context lost during island preparation');};\n"
  },
  {
   "offset": 14463,
   "length": 116,
   "currentText": "     policies,setShadows,epoch,message=>{stage=message;},onNewLink,checkDeadline,model,this.tablet),cancel.signal);\n",
   "previousText": "     policies,setShadows,cancel.signal,epoch,message=>{checkDeadline();stage=message;},onNewLink,checkDeadline,model,this.tablet),cancel.signal);\n"
  },
  {
   "offset": 16316,
   "length": 318,
   "currentText": "   }catch(error){\n    // Preserve the shared epoch error for other owners. Include the last\n    // operation here so a failed welcome can be distinguished from a mount.\n    if(epoch.aborted&&error===epoch.reason)throw new Error('WebGL context lost during GPU preparation while '+stage,{cause:error});\n    throw error;\n",
   "previousText": ""
  }
 ]
};
export function reviewedIslandChecksSource(file:string,bytes:Buffer):Buffer{
 return reverseExact(file,bytes,file==='src/belle/sceneWarmup.ts'?islandChecksProjection:undefined);
}
export function reviewedWarmupCleanupSource(file:string,bytes:Buffer):Buffer{
 return reverseExact(file,reviewedIslandChecksSource(file,bytes),file==='src/belle/sceneWarmup.ts'?warmupCleanupProjection:undefined);
}
export function reviewedIpadStartupSource(file:string,bytes:Buffer):Buffer{
 return reverseExact(file,reviewedWarmupCleanupSource(file,reviewedUltraWorldSource(file,bytes)),ipadStartupInputs[file]);
}
export function reviewedExplorationSource(file:string,bytes:Buffer):Buffer{
 return reverseExact(file,reviewedIpadStartupSource(file,bytes),explorationInputs[file]);
}
export function reviewedShoreSource(file:string,bytes:Buffer):Buffer{
 return reverseExact(file,reviewedExplorationSource(file,bytes),shoreInputs[file]);
}
export function reviewedRiverSource(file:string,bytes:Buffer):Buffer{
 return reverseExact(file,reviewedShoreSource(file,bytes),riverInputs[file]);
}
const woodlandInputs:Readonly<Partial<Record<string,Projection>>>=woodland.inputs;
export function reviewedWoodlandSource(file:string,bytes:Buffer):Buffer{
 return reverseExact(file,reviewedRiverSource(file,bytes),woodlandInputs[file]);
}
export function reviewedWarmupOwnerSource(file:string,bytes:Buffer):Buffer{
 return reverseExact(file,reviewedWoodlandSource(file,bytes),ownerInputs[file]);
}
export function reviewedProductionSource(file:string,bytes:Buffer):Buffer{
 return reverseExact(file,reverseExact(file,reviewedWarmupOwnerSource(file,bytes),gpuInputs[file]),inputs[file]);
}
