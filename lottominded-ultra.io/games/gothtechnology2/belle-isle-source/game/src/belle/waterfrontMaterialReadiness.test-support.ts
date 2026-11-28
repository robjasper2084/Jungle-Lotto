/** Test-only source conservation for the explicitly reviewed loader extension.
 * Actual runtime and native evidence always use the unchanged raw source files.
 * This projection proves that no original authority code outside the exact
 * readiness import/registration changed; it does not claim raw byte identity. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';

const blob=(bytes:Buffer)=>createHash('sha1').update(Buffer.from('blob '+bytes.length+'\0')).update(bytes).digest('hex');
const sha=(bytes:Buffer)=>createHash('sha256').update(bytes).digest('hex');

export function originalWorldAuthoritySource(worldBytes:Buffer,readinessBytes:Buffer){
 assert.equal(blob(worldBytes),'e759985c1f193f116e2067dd35f1b3dbd9deccce','Exact reviewed world with readiness registration');
 assert.equal(sha(readinessBytes),'622d2d5ed3529ac5715382a23991f0b5608c1411ebfd8c4e959d123406d3d879','Exact reviewed readiness helper');
 let source=worldBytes.toString('utf8');
 const addition="import {waterfrontMaterialReadiness} from './waterfrontMaterialReadiness.ts';\n";
 const registered='const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).register(waterfrontMaterialReadiness);';
 const original='const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);';
 assert.equal(source.split(addition).length,2,'Exactly one reviewed readiness import');
 assert.equal(source.split(registered).length,2,'Exactly one reviewed loader registration');
 source=source.replace(addition,'').replace(registered,original);
 const restored=Buffer.from(source);
 assert.equal(blob(restored),'5dd2bdc7dc7b8703eb7f5bed184d5e7543f11bc2','All original world authority bytes are preserved outside the two declared additions');
 return restored;
}
