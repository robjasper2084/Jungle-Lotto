// Accept only exact NOAA review artifacts from an identified import run.
// These checks bind bytes and receipts, not independent certification or dive approval.
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {createShorelineMask,buildSurveyRiverbed} from '../src/belle/seabreacherZGeography.mjs';
const ORIGINALS={
 H13618:'a071c27659463a9a38aa9fe0e6d9516b55b8a7868ba500a6d73bea600af5fa20',
 H13619:'26200ce6a2527895978e990abb9d7e8e5f2c8adef718a8be9b1892d236866769'
};
const digest=s=>typeof s==='string'&&/^[0-9a-f]{64}$/.test(s);
const sha=b=>createHash('sha256').update(b).digest('hex');
function requireThat(ok,message){if(!ok)throw Error(message);}
export function validateSurveyReceipts({pack,report,metadata,coverage,commit,expectedCommit,packHash,mapHash,map}){
 requireThat(/^[0-9a-f]{40}$/.test(expectedCommit??'')&&commit.trim()===expectedCommit,'Missing or mismatched survey commit receipt');
 requireThat(digest(packHash)&&digest(mapHash)&&report.status==='review-only'&&report.packSha256===packHash&&report.gameMapSha256===mapHash&&coverage.packSha256===packHash&&coverage.gameMapSha256===mapHash,'Pack/map hash mismatch');
 requireThat(Array.isArray(pack.sources)&&pack.sources.length===2&&pack.sources.every((s,i)=>s.id===Object.keys(ORIGINALS)[i]&&s.sha256===ORIGINALS[s.id]),'Original NOAA source identities changed');
 for(const s of pack.sources){
  const m=metadata[s.id];
  requireThat(m&&m.sha256===s.sha256&&m.driver==='BAG'&&m.count>=2&&typeof m.crsWkt==='string'&&m.crsWkt.length>0&&Array.isArray(m.bands)&&m.bands[0]?.toLowerCase()==='elevation'&&m.bands[1]?.toLowerCase()==='uncertainty','Incomplete real BAG metadata: '+s.id);
  requireThat([26917,6346].includes(s.horizontalEpsg)&&Number.isFinite(s.horizontalTransformAccuracyM)&&s.horizontalTransformAccuracyM>=0&&Number.isFinite(s.registrationPadM)&&s.registrationPadM>=3+s.horizontalTransformAccuracyM&&typeof s.horizontalOperation==='string'&&s.horizontalOperation.length>0,'Missing verified transform receipt: '+s.id);
 }
 const mask=createShorelineMask(pack,map),q=mask.receipt,triangles=buildSurveyRiverbed(pack,mask).reduce((n,c)=>n+c.indices.length/3,0);
 requireThat(q.total===12000&&q.surveyed>0&&q.wetCandidates>0&&report.totalCells===q.total&&report.coveredCells===q.surveyed,'Empty or inconsistent geographic pilot coverage');
 requireThat(coverage.reviewOnly===true&&coverage.approvedDiveCells===0&&coverage.total===q.total&&coverage.surveyed===q.surveyed&&coverage.excluded===q.excluded&&coverage.wetCandidates===q.wetCandidates&&coverage.triangles===triangles,'Geographic audit does not match exact source-aligned mesh');
 return {...q,triangles,packSha256:packHash,mapSha256:mapHash,surveyCommit:expectedCommit,sourceHashes:pack.sources.map(s=>({id:s.id,sha256:s.sha256,horizontalEpsg:s.horizontalEpsg})),approvedDiveCells:0};
}
export async function readSurveyArtifact(folder,mapPath,expectedCommit){
 const names=['depth-pack.json','report.json','source-metadata.json','geographic-coverage.json','commit.txt'];
 const files=await Promise.all(names.map(n=>readFile(resolve(folder,n))));
 const mapBytes=await readFile(mapPath);
 const [pack,report,metadata,coverage]=files.slice(0,4).map(b=>JSON.parse(b.toString('utf8')));
 const map=JSON.parse(mapBytes.toString('utf8'));
 return validateSurveyReceipts({pack,report,metadata,coverage,commit:files[4].toString('utf8'),expectedCommit,packHash:sha(files[0]),mapHash:sha(mapBytes),map});
}
