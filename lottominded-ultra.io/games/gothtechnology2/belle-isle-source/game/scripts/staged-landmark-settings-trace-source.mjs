import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {settingsSha256,settingsGitBlob} from './staged-landmark-settings-trace-contract.mjs';

export const SETTINGS_SOURCE_PARENT=Object.freeze({head:'fdc8b1056907e74582105095289a19dbf7c3ff3a',tree:'3a4f71ff3f9d442d247b961bf777e625569f7bc8'});
export const SETTINGS_PARENT_DRIVER_SHA256='eeeed4e0dd88d5a999e1606eff3bb43e0ab106e9f3c02e47f0049e349611c845';
const prefix='lottominded-ultra.io/games/gothtechnology2/belle-isle-source/game/scripts/';
export const SETTINGS_REUSED_HELPERS=Object.freeze({
 'identity.mjs':'f784d03d2fb8e0f6992ee7f5cd3ca271e581443ba853ded694905928e4c4532e',
 'supervisor.mjs':'b1114372a8eee42d15da4bcc93c2dec3a538d87d2941156eb4ea0ea21efff23a',
 'sustained-trace-json.mjs':'044966a0de5d039ecc9032021a7ba1cc0ccbc2543b616be7840a1f0805f8534f',
 'identity.test.mjs':'285c1dad416b24a3b107b5d03a7da62568832745b51e91a00d20b0f6a03d941f',
 'supervisor.test.mjs':'062836d3ec9bd85c34ea13564106f6a8d504a35ed0e903a8bebfe3084c741e06',
});
const reviewedLayout=new Map([
 ['staged-landmark-native-comparison.mjs','M'],['staged-landmark-comparison-context-events.test.mjs','M'],
 ...['staged-landmark-settings-trace.mjs','staged-landmark-settings-trace-page.mjs','staged-landmark-settings-trace-contract.mjs',
  'staged-landmark-settings-trace-source.mjs','staged-landmark-settings-trace.test.mjs',...Object.keys(SETTINGS_REUSED_HELPERS).map(x=>'settings-trace-vendor/pr294/'+x)].map(x=>[x,'A']),
].map(([p,status])=>[prefix+p,status]));
export const SETTINGS_DRIVER_ADDITIONS=Object.freeze([
 "import {installSettingsTrace,installSettingsPageEvidence,settingsCausalPassed} from './staged-landmark-settings-trace.mjs';\n",
 "  if(layout==='phone'&&mode==='default')await context.addInitScript(installSettingsPageEvidence,{enabled:true});\n",
 "  if(layout==='phone'&&mode==='default')settingsTrace=installSettingsTrace({browser,context,page,client,game,out,source:{head:sourceSha,tree:sourceTree},build});\n",
 '  if(settingsTrace)await settingsTrace.armBeforeConfigure();\n',
 "  report.settingsCausalDiagnostic=settingsTrace?.snapshotAndStop(report)??{diagnosticOnly:true,affectsOriginalVerdict:false,passed:false,status:layout==='phone'&&mode==='default'?'unavailable':'not-requested-for-this-mode'};\n",
 '  result.settingsCausalCollectionPassed=result.modes.length===2&&result.modes.every(settingsCausalPassed);\n',
]);
export function projectSettingsDriver(source){
 for(const line of SETTINGS_DRIVER_ADDITIONS){assert.equal(source.split(line).length-1,1,'An exact settings-only addition is absent or repeated');source=source.replace(line,'');}
 const replacements=[
  ['let browser,context,page,client,contextEvents,settingsTrace,stopped=false,timer;','let browser,context,page,client,contextEvents,stopped=false,timer;'],
  ['diagnosticCollectionPassed:result.diagnosticCollectionPassed,settingsCausalCollectionPassed:result.settingsCausalCollectionPassed,captures:','diagnosticCollectionPassed:result.diagnosticCollectionPassed,captures:'],
  ['if(!result.automatedEvidencePassed||!result.diagnosticCollectionPassed||!result.settingsCausalCollectionPassed)','if(!result.automatedEvidencePassed||!result.diagnosticCollectionPassed)'],
 ];
 for(const [added,parent]of replacements){assert.equal(source.split(added).length-1,1,'Original driver replacement boundary differs');source=source.replace(added,parent);}
 assert.equal(settingsSha256(source),SETTINGS_PARENT_DRIVER_SHA256,'A parent #295 comparison byte changed');return source;
}

/** A depth-one checkout still contains its complete current commit object and
 * tree. Reversing only the reviewed paths must reconstruct the exact pinned
 * parent tree; no parent fetch or generic application allowlist is required. */
export function settingsTreeHash(leaves){
 const root=new Map();
 for(const row of leaves){
  assert.match(row.mode,/^(100644|100755|120000|160000)$/);assert.match(row.sha,/^[0-9a-f]{40}$/);
  assert.equal(row.type,row.mode==='160000'?'commit':'blob');const parts=row.path.split('/');assert(parts.every(x=>x&&x!=='.'&&x!=='..'&&!x.includes('\0')));
  let node=root;for(const part of parts.slice(0,-1)){if(!node.has(part))node.set(part,new Map());node=node.get(part);assert(node instanceof Map,'A tree path overlaps a leaf');}
  const name=parts.at(-1);assert(!node.has(name),'Duplicate or overlapping tree leaf');node.set(name,row);
 }
 const hash=node=>{
  const rows=[...node].map(([name,value])=>value instanceof Map?{name,mode:'40000',sha:hash(value),tree:true}:{name,mode:value.mode,sha:value.sha,tree:false});
  rows.sort((a,b)=>Buffer.compare(Buffer.from(a.name+(a.tree?'/':'')),Buffer.from(b.name+(b.tree?'/':''))));
  const body=Buffer.concat(rows.flatMap(row=>[Buffer.from(row.mode+' '+row.name+'\0'),Buffer.from(row.sha,'hex')]));
  return createHash('sha1').update('tree '+body.length+'\0').update(body).digest('hex');
 };
 return hash(root);
}

export function settingsCommitParents(raw,tree){
 const headers=raw.split('\n\n',1)[0].split('\n');assert.deepEqual(headers.filter(x=>x.startsWith('tree ')),['tree '+tree]);
 const parents=headers.filter(x=>x.startsWith('parent ')).map(x=>x.slice(7));assert.deepEqual(parents,[SETTINGS_SOURCE_PARENT.head],'Current commit must have the exact sole #295 parent');return parents;
}

export function reverseSettingsTree(currentLeaves,manifest){
 const parent=new Map(currentLeaves.map(row=>[row.path,{...row}]));assert.equal(parent.size,currentLeaves.length);
 const changes=[];
 for(const pin of [...manifest.files,{path:manifest.selfPath,status:'A'}]){
  const current=parent.get(pin.path);assert(current,'A reviewed source leaf is missing');assert.equal(current.mode,'100644');assert.equal(current.type,'blob');
  changes.push({path:pin.path,status:pin.status,beforeMode:pin.status==='A'?'000000':'100644',afterMode:current.mode,beforeBlob:pin.beforeGitBlob??'0'.repeat(40),afterBlob:current.sha});
  if(pin.status==='A')parent.delete(pin.path);
  else{assert.equal(pin.status,'M');assert.match(pin.beforeGitBlob,/^[0-9a-f]{40}$/);parent.set(pin.path,{...current,sha:pin.beforeGitBlob});}
 }
 return {parentTree:settingsTreeHash([...parent.values()]),changes};
}

/** Manifest self-binding is supplied by independent publication-tree review.
 * This runtime check separately fixes the exact parent, every other changed
 * blob/mode and every unchanged application leaf through the complete Git diff. */
export function verifySettingsSourceRows({head,tree,parent,parentTree,parents,changes,manifest,files}){
 assert.match(head,/^[0-9a-f]{40}$/);assert.match(tree,/^[0-9a-f]{40}$/);
 assert.equal(parent,SETTINGS_SOURCE_PARENT.head);assert.equal(parentTree,SETTINGS_SOURCE_PARENT.tree);assert.deepEqual(parents,[parent]);
 assert.equal(manifest.parentHead,parent);assert.equal(manifest.parentTree,parentTree);
 assert.equal(manifest.selfPath,'lottominded-ultra.io/games/gothtechnology2/belle-isle-source/game/scripts/staged-landmark-settings-trace-manifest.json');
 const expected=new Map(manifest.files.map(x=>[x.path,x]));assert.equal(expected.size,manifest.files.length);
 assert.deepEqual([...expected.keys()].sort(),[...reviewedLayout.keys()].sort(),'Review manifest path set differs from the precise settings source scope');
 assert.equal(changes.length,expected.size+1,'Unexpected missing or additional source path');
 const seen=new Set();
 for(const change of changes){
  assert(!seen.has(change.path));seen.add(change.path);assert.equal(change.afterMode,'100644');
  if(change.path===manifest.selfPath){assert.equal(change.status,'A');continue;}
  const pin=expected.get(change.path);assert(pin,'Unreviewed changed file');assert.equal(change.status,pin.status);
  assert.equal(change.status,reviewedLayout.get(change.path));assert.equal(change.beforeMode,change.status==='A'?'000000':'100644');
  assert.equal(change.beforeBlob,pin.beforeGitBlob??'0'.repeat(40));assert.equal(change.afterBlob,pin.afterGitBlob);
  const bytes=files.get(change.path);assert(bytes,'Missing current source bytes');assert.equal(settingsSha256(bytes),pin.afterSha256);assert.equal(settingsGitBlob(bytes),pin.afterGitBlob);
  if(change.path.includes('/settings-trace-vendor/pr294/'))assert.equal(settingsSha256(bytes),SETTINGS_REUSED_HELPERS[change.path.split('/').at(-1)],'Reviewed #294 helper bytes changed');
 }
 const driver=manifest.files.find(x=>x.path.endsWith('/staged-landmark-native-comparison.mjs'));assert(driver);projectSettingsDriver(files.get(driver.path).toString());
 return {head,tree,parent,parentTree,changedPaths:changes.length,wholeParentOutsideReviewedPathsPreserved:true,reviewManifestSelfRequiresIndependentTreeBinding:true};
}

export async function verifySettingsSource({game,source,build,signal}){
 const run=promisify(execFile),git=async args=>{signal?.throwIfAborted();return (await run('git',args,{cwd:game,encoding:'utf8',timeout:15000,maxBuffer:8*1024*1024,signal})).stdout.trim();};
 const manifest=JSON.parse(await readFile(new URL('./staged-landmark-settings-trace-manifest.json',import.meta.url),'utf8'));
 const head=await git(['rev-parse','HEAD']),tree=await git(['rev-parse','HEAD^{tree}']);
 assert.equal(source.head,head);assert.equal(source.tree,tree);assert.equal(build.sourceSha,head);assert.equal(build.sourceTree,tree);assert.equal(build.mode,'default');assert.equal(build.flag,'0');
 assert.deepEqual(build.builtStagedAssets,[]);assert.equal(build.stagedManifestPresent,false);
 const parents=settingsCommitParents(await git(['cat-file','-p','HEAD']),tree),parent=parents[0];
 const currentLeaves=(await git(['ls-tree','-r','-z','--full-tree','HEAD'])).split('\0').filter(Boolean).map(line=>{
  const m=line.match(/^(\d+) (blob|commit) ([0-9a-f]{40})\t([\s\S]+)$/);assert(m,'Unsupported current source tree leaf');return {mode:m[1],type:m[2],sha:m[3],path:m[4]};
 });
 assert.equal(settingsTreeHash(currentLeaves),tree,'Complete current-tree reconstruction differs');
 const {parentTree,changes}=reverseSettingsTree(currentLeaves,manifest);assert.equal(parentTree,SETTINGS_SOURCE_PARENT.tree,'An unreviewed source or application leaf differs from the exact parent tree');
 assert.equal(await git(['diff','--name-only','HEAD']),'','Tracked source differs from the original exact checkout');
 const repo=await git(['rev-parse','--show-toplevel']),files=new Map();for(const row of manifest.files){signal?.throwIfAborted();files.set(row.path,await readFile(resolve(repo,row.path),{signal}));}
 const verified=verifySettingsSourceRows({head,tree,parent,parentTree,parents,changes,manifest,files});
 return {...verified,reviewedManifestSha256:settingsSha256(await readFile(new URL('./staged-landmark-settings-trace-manifest.json',import.meta.url)))};
}
