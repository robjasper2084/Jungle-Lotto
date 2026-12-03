// Verify a Blender staging export against its manifest before any runtime import.
import {readFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';
import {inspectHydroGlb,validateHydroAsset} from '../game/src/belle/hydrofestAssetPolicy.mjs';
const fail=(ok,msg)=>{if(!ok)throw Error(msg);};
const tiers={LOD0:'hydroplane-lod0.glb',LOD1:'hydroplane-lod1.glb',LOD2:'hydroplane-lod2.glb',collision:'hydroplane-collision.glb'};
const directory=process.argv[2];
fail(typeof directory==='string'&&directory.length>0,'Usage: node tools/verify-hydrofest-lods.mjs STAGING_DIRECTORY [--require-textures]');
const dir=resolve(directory),manifest=JSON.parse(readFileSync(join(dir,'manifest.json'),'utf8'));
fail(manifest.productionReady===false,'Only an explicitly staged, unapproved export is accepted');
fail(typeof manifest.sourceSha256==='string'&&/^[a-f0-9]{64}$/.test(manifest.sourceSha256),'Missing source digest');
const reports={};
for(const [tier,expected] of Object.entries(tiers)){
 const entry=manifest.assets?.[tier];fail(entry?.file===expected,'Invalid or missing manifest asset '+tier);
 const data=readFileSync(join(dir,expected)),hash=createHash('sha256').update(data).digest('hex');
 fail(hash===entry.sha256,'Asset SHA256 mismatch: '+tier);
 const report=inspectHydroGlb(data);
 fail(report.triangles===entry.triangles,'Exporter triangle count mismatch: '+tier);
 validateHydroAsset(report,tier,{requireTextures:manifest.requireTextures===true||process.argv.includes('--require-textures')});
 reports[tier]={...report,sha256:hash};
}
fail(reports.LOD1.triangles<=reports.LOD0.triangles&&reports.LOD2.triangles<=reports.LOD1.triangles,'LOD detail is not monotonic');
console.log(JSON.stringify({productionReady:false,source:manifest.source,geometryBudgetPassed:true,visualReviewRequired:true,assets:reports},null,2));
