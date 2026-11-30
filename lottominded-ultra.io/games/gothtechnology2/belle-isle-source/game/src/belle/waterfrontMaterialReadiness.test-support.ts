/** Test-only source conservation for the loader extension and staged foliage option.
 * Actual runtime and native evidence always use the unchanged raw source files.
 * This projection proves that no original authority code outside the exact
 * loader and foliage option changes was edited. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {historicalCollisionSource} from './stagedLandmarkCollisionSource.test-support.ts';

const blob=(bytes:Buffer)=>createHash('sha1').update(Buffer.from('blob '+bytes.length+'\0')).update(bytes).digest('hex');
const sha=(bytes:Buffer)=>createHash('sha256').update(bytes).digest('hex');

export function originalWorldAuthoritySource(integratedWorld:Buffer,readinessBytes:Buffer){
 return historicalWorldAuthoritySource(historicalCollisionSource('src/belle/world.ts',integratedWorld),readinessBytes);
}

export function historicalWorldAuthoritySource(worldBytes:Buffer,readinessBytes:Buffer){
 assert.equal(blob(worldBytes),'d5c61693b4c4cd4be9e7d580f2942b5a958338f1','Exact reviewed world with staged foliage option and readiness registration');
 assert.equal(sha(readinessBytes),'622d2d5ed3529ac5715382a23991f0b5608c1411ebfd8c4e959d123406d3d879','Exact reviewed readiness helper');
 let source=worldBytes.toString('utf8');
 const foliageParameter='renderProbe?:NatureRenderProbe,compactMultisampledLeaves=false){';
 const foliageArgument='renderer.getContextAttributes().antialias===false,compactMultisampledLeaves);';
 assert.equal(source.split(foliageParameter).length,2,'Exactly one staged foliage option');
 assert.equal(source.split(foliageArgument).length,2,'Exactly one staged foliage option forwarded to addNature');
 source=source.replace(foliageParameter,'renderProbe?:NatureRenderProbe){')
  .replace(foliageArgument,'renderer.getContextAttributes().antialias===false);');
 assert.equal(blob(Buffer.from(source)),'e759985c1f193f116e2067dd35f1b3dbd9deccce','Exact reviewed world before staged foliage option');
 const addition="import {waterfrontMaterialReadiness} from './waterfrontMaterialReadiness.ts';\n";
 const registered='const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).register(waterfrontMaterialReadiness);';
 const original='const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);';
 assert.equal(source.split(addition).length,2,'Exactly one reviewed readiness import');
 assert.equal(source.split(registered).length,2,'Exactly one reviewed loader registration');
 source=source.replace(addition,'').replace(registered,original);
 const restored=Buffer.from(source);
 assert.equal(blob(restored),'5dd2bdc7dc7b8703eb7f5bed184d5e7543f11bc2','All original world authority bytes are preserved outside the declared changes');
 return restored;
}
