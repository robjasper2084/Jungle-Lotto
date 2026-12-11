/** Test-only exact autonomous-world receipt.
 * The four approved additive insertions are removed only when the complete
 * integrated source matches its pinned Git blob SHA. The restored source must
 * match the previously reviewed merged world byte-for-byte. Later aquatic and
 * production edits first pass their own whole-file-pinned inverse receipts.
 * No runtime code
 * imports this helper; game graphics, collisions and wildlife remain raw.
 */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {reviewedAquaticWorldSource} from './aquaticWorldSourceProjection.test-support.ts';
import {reviewedProductionSource} from './productionSourceProjection.test-support.ts';
const blob=(bytes:Buffer)=>createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
export const AUTONOMOUS_WORLD_INTEGRATED_BLOB='a8c6b8b3d7f7527ac30e01cb98847b61b388ae98';
export const AUTONOMOUS_WORLD_PREVIOUS_BLOB='17a528e1bafc7180e0bd7d14f1b4548e2a41b9f4';
const additions=[
 "import {AutonomousJetsonPatrol} from './autonomousJetsonPatrol.ts';\nimport {AutonomousUnicyclist} from './autonomousUnicyclist.ts';\n",
 " const jetsonPatrol=new AutonomousJetsonPatrol(scene,terrain,data);\n const unicyclist=new AutonomousUnicyclist(scene,terrain,data);\n // Read-only inspection of the production patrol used by isolated native\n // desktop validation; no debug controls are installed in ordinary gameplay.\n if(new URLSearchParams(location.search).has('check'))\n  (window as Window&{autonomousJetsonStatus?:()=>unknown}).autonomousJetsonStatus=()=>jetsonPatrol.diagnostics;\n",
 'autonomousUnicyclistDiagnostics:()=>unicyclist.diagnostics,autonomousJetsonDiagnostics:()=>jetsonPatrol.diagnostics,',
 '\n unicyclist.update(time,x,z,running&&allowDeferred,scene.userData.roadFleetEnabled===false?[]:scene.userData.roadFleetVehicles??[]);\n jetsonPatrol.update(time,x,z,running&&allowDeferred);',
] as const;
/** A different source hash is deliberately NOT projected. Existing immutable
 * wildlife and merged-source checks reject that raw candidate as before. */
export function reviewedAutonomousWorldSource(file:string,bytes:Buffer):Buffer{
 bytes=reviewedAquaticWorldSource(file,bytes);
 if(file!=='src/belle/world.ts')return bytes;
 bytes=reviewedProductionSource(file,bytes);
 if(blob(bytes)!==AUTONOMOUS_WORLD_INTEGRATED_BLOB)return bytes;
 let text=bytes.toString('utf8');
 for(const addition of additions){
  assert.equal(text.split(addition).length,2,'Exact reviewed autonomous world insertion');
  text=text.replace(addition,'');
 }
 const restored=Buffer.from(text);
 assert.equal(blob(restored),AUTONOMOUS_WORLD_PREVIOUS_BLOB,
  'Exact original merged world bytes after reversing only four insertions');
 return restored;
}
