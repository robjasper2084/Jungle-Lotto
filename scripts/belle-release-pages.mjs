/** Binds the published Belle game bytes to the Pages build commit. Read/hash only;
 * never edits generated game bundles or changes the existing size/test policy. */
import {createHash} from 'node:crypto';
import {readFile,readdir,writeFile,lstat} from 'node:fs/promises';
import {resolve,relative,sep} from 'node:path';
import {pathToFileURL} from 'node:url';
import startupAssets from '../lottominded-ultra.io/games/gothtechnology2/belle-isle-source/game/src/belle/startupAssets.json' with {type:'json'};
import {REVIEW_ROCK_FILES} from '../lottominded-ultra.io/games/gothtechnology2/belle-isle-source/game/src/belle/polyhavenRockReviewFiles.ts';
import rockPins from '../lottominded-ultra.io/games/gothtechnology2/belle-isle-source/game/src/belle/polyhavenRockPins.json' with {type:'json'};
export const GAME_PATH='lottominded-ultra.io/games/gothtechnology2/arcade/belle-isle-explorer/';
const packedStartupPaths=new Set(startupAssets.map(path=>GAME_PATH+path+'.gz'));
const rockRoot=GAME_PATH+'belle/polyhaven-review/';
const rockPaths=new Set([...REVIEW_ROCK_FILES,'PROVENANCE.json'].map(name=>rockRoot+name));
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const shaPattern=/^[0-9a-f]{40}$/;
function safePath(value){return typeof value==='string'&&value.startsWith(GAME_PATH)&&!value.includes('..')&&!value.includes('\\')&&!/[?#%\x00-\x20]/.test(value);}
/** Follow the literal ESM imports emitted by Vite, starting at the actual HTML.
 * A stale, unreferenced ecology chunk cannot certify an ecology-off entry.
 * This is a build-content check, not an assertion that a browser ran the code. */
/** Preserve offsets while hiding strings/comments from executable-code checks.
 * Shader operations are checked separately in their literal source text. */
function executableCode(source){
 const pieces=[];let index=0,last=0,previous='',word='';
 const hide=(start,end)=>{pieces.push(source.slice(last,start),source.slice(start,end).replace(/[^\r\n]/g,' '));last=end;};
 while(index<source.length){
  const c=source[index],next=source[index+1];
  if(c==='"'||c==="'"||c==='`'){const start=index++,quote=c;while(index<source.length){if(source[index]==='\\'){index+=2;continue;}if(source[index++]===quote)break;}hide(start,index);previous='v';word='';continue;}
  if(c==='/'&&next==='/'){const start=index;index=source.indexOf('\n',index+2);if(index<0)index=source.length;hide(start,index);continue;}
  if(c==='/'&&next==='*'){const start=index,end=source.indexOf('*/',index+2);index=end<0?source.length:end+2;hide(start,index);continue;}
  if(c==='/'&&(!previous||/[=(:,;!?&|\[{}+*%~<>-]/.test(previous)||/^(return|throw|case|yield|await)$/.test(word))){
   const start=index++;let bracket=false;while(index<source.length){const ch=source[index++];if(ch==='\\'){index++;continue;}if(ch==='[')bracket=true;else if(ch===']')bracket=false;else if(ch==='/'&&!bracket)break;}while(/[a-z]/i.test(source[index]??'')&&index<source.length)index++;hide(start,index);previous='v';word='';continue;
  }
  if(/[A-Za-z_$]/.test(c)){const start=index++;while(/[\w$]/.test(source[index]??'')&&index<source.length)index++;word=source.slice(start,index);previous='v';continue;}
  if(!/\s/.test(c)){previous=c;word='';}index++;
 }
 pieces.push(source.slice(last));return pieces.join('');
}
function reachableGameModules(html,entry,sources,base='https://build.invalid/'){
 const origin=new URL(base),pending=[...html.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/gi)].map(m=>new URL(m[1],new URL(entry,origin))),visited=new Set(),modules=[];
 while(pending.length){
  const url=pending.pop();
  if(url.origin!==origin.origin||!url.pathname.startsWith(origin.pathname))continue;
  const path=url.pathname.slice(origin.pathname.length);
  if(!safePath(path)||visited.has(path))continue;
  visited.add(path);
  const source=sources.get(path);if(typeof source!=='string')continue;const code=executableCode(source);modules.push({source,code});
  // Vite emits literal dynamic imports and static import/export-from clauses.
  for(const pattern of [/\bimport\s*(?:\(\s*)?(["'])([^"'\r\n]+)\1/g,/\bfrom\s*(["'])([^"'\r\n]+)\1/g]){
   for(const match of source.matchAll(pattern)){
    if(!/^(import|from)\b/.test(code.slice(match.index)))continue;
    const dependency=new URL(match[2],url);
    if(/\.(?:m?js)$/.test(dependency.pathname))pending.push(dependency);
   }
  }
 }
 return modules;
}
function emittedExport(modules,name){
 return modules.some(({source,code})=>{
  if(new RegExp('\\bexport\\s*\\{[^}]*\\bas\\s+'+name+'\\b[^}]*\\}').test(code)||new RegExp('\\bexport\\s+(?:async\\s+)?function\\s+'+name+'\\s*\\(').test(code))return true;
  // Rollup may fold a dynamically imported shared module into a frozen module
  // namespace in the entry. Require that actual namespace form and its bound
  // function declaration, not a label or an arbitrary similarly named object.
  const namespaces=/\bObject\.freeze\s*\(\s*Object\.defineProperty\s*\(\s*\{([^{}]*)\}\s*,\s*Symbol\.toStringTag\s*,\s*\{\s*value\s*:\s*(["'])Module\2\s*\}\s*\)\s*\)/g;
  for(const match of source.matchAll(namespaces)){
   if(code.slice(match.index,match.index+6)!=='Object')continue;
   const start=match.index+match[0].indexOf('{')+1,body=code.slice(start,start+match[1].length);
   if(!/(?:^|,)\s*__proto__\s*:\s*null\s*(?:,|$)/.test(body))continue;
   const binding=body.match(new RegExp('(?:^|,)\\s*'+name+'\\s*:\\s*([\\w$]+)\\s*(?:,|$)'))?.[1];
   if(binding&&new RegExp('\\bfunction\\s+'+binding.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'\\s*\\(').test(code))return true;
  }
  return false;
 });
}
function observerRegistration(modules,name){
 const pattern=new RegExp('Object\\.defineProperty\\s*\\(\\s*window\\s*,\\s*["\']'+name+'["\']\\s*,','g');
 return modules.some(({source,code})=>[...source.matchAll(pattern)].some(match=>code.slice(match.index,match.index+6)==='Object'));
}
export function emittedEcologyPresent(html,entry,sources,base='https://build.invalid/'){
 const modules=reachableGameModules(html,entry,sources,base).map(module=>module.source);
 const js=modules.join('\n');
 // Require the exported implementation, its caller and observer registration,
 // plus actual flora, fauna, canal and shoal shader operations. Guide labels or
 // a stand-alone feature-name string do not meet this signature.
 const exported=modules.some(source=>/\bexport\s*\{[^}]*\bas\s+addJeffersonEcology\b[^}]*\}/.test(source)||/\bexport\s+(?:async\s+)?function\s+addJeffersonEcology\s*\(/.test(source));
 return exported&&/\.\s*addJeffersonEcology\s*\(/.test(js)&&/Object\.defineProperty\s*\(\s*window\s*,\s*["']__jeffersonEcology["']\s*,/.test(js)&&[
  'ecologyPartV=ecologyPart;ecologyWeightV=ecologyWeight;',
  'if(ecologyPartV>1.5&&ecologyBloom<.5)discard;',
  'transformed.x+=faunaFlex.z*sin(faunaT*5.2+position.z*12.+faunaP)*.032;',
  'canalPartV=ecologyPart;canalWeightV=ecologyWeight;',
  'canalTransmittance=exp(',
  'uniform vec4 jeffersonShoalDisks[3];uniform int jeffersonShoalCount;',
 ].every(operation=>js.includes(operation));
}
/** Reachable exported owners, real call sites and rendering operations are all
 * required. A manifest flag, UI label or stale feature chunk is insufficient. */
export function emittedWeatherMaritimePresent(html,entry,sources,base='https://build.invalid/'){
 const modules=reachableGameModules(html,entry,sources,base),js=modules.map(module=>module.source).join('\n'),code=modules.map(module=>module.code).join('\n');
 const weather=emittedExport(modules,'installWorldWeather')&&/\.\s*installWorldWeather\s*\(/.test(code)&&/\.\s*setWeather\s*\(/.test(code)&&observerRegistration(modules,'__belleWeather')&&/\bthunder\s*:\s*(?:false\b|!1\b)/.test(code)&&/\.lightningEventId\s*>\s*this\.lastEvent/.test(code)&&[
  'vec2 weatherWindAtHeight(float height)',
  'float belleLowMist=',
  'wave+=belleRainRipple(riverWorld.xz,length(cameraPosition-riverWorld));',
  'weatherWaterOptical=max(fogDensity,belleWeatherFog)',
  'combinedRoadWetness=max(clamp(belleArtRoadWetness',
  'Localized weather rain','Windborne leaf particles','Distant weather lightning',
 ].every(operation=>js.includes(operation));
 const maritime=emittedExport(modules,'getMaritimeDiagnostics')&&/\.\s*getMaritimeDiagnostics\b/.test(code)&&observerRegistration(modules,'__belleMaritime')&&/\.forView\s*\(/.test(code)&&/\.normalX\s*=/.test(code)&&[
  'roughnessFactor=clamp(mix(roughnessFactor,marineWetRough,marineWet)',
  'transformed.z+=flex;transformed.y+=sin(maritimeTime',
  'float fore=dot(sight,maritimeForward),port=dot(sight,maritimePort);',
  'uniform vec4 marinaRotations[32];uniform float marinaHeaves[32];',
  'transformed.y+=marinaHeaves[int(marinaOwner+.5)];',
  'if(marineRole<.5&&maritimeVariant.w>.5)',
  'diffuseColor.rgb*=marineTint;',
  'uniform vec4 maritimeVariants[32];',
  'belle-maritime-navigation-v1','belle-maritime-surface-v2',
 ].every(operation=>js.includes(operation));
 return {weather,maritime};
}
export async function stampBelleRelease(site){
 const root=resolve(site),manifestPath=resolve(root,'pages-artifact-manifest.json');
 const manifest=JSON.parse(await readFile(manifestPath,'utf8'));if(!shaPattern.test(manifest.commit))throw Error('Pages commit is missing or invalid');
 const gameRoot=resolve(root,GAME_PATH),files=[];
 async function visit(dir){for(const entry of await readdir(dir,{withFileTypes:true})){
  const path=resolve(dir,entry.name),s=await lstat(path);if(s.isSymbolicLink())throw Error('Published game must not contain a symlink');
  if(s.isDirectory()){await visit(path);continue;}
  const name=relative(root,path).split(sep).join('/');
  if(!s.isFile()||!(/\.(m?js|css)$/i.test(name)||name===GAME_PATH+'index.html'||name===GAME_PATH+'deployment-health.html'||packedStartupPaths.has(name)||rockPaths.has(name)||name.startsWith(GAME_PATH+'belle/vehicles/corleo/')&&/\.(glb\.gz|json)$/.test(name)))continue;
  if(!safePath(name)||s.size>32*1024*1024)throw Error('Unsafe/oversized game bundle '+name);
  const bytes=await readFile(path);files.push({path:name,bytes:bytes.length,sha256:hash(bytes)});
 }}
 await visit(gameRoot);files.sort((a,b)=>a.path.localeCompare(b.path));
 const entry=GAME_PATH+'index.html',index=files.find(f=>f.path===entry);
 if(!index||!files.some(f=>f.path.endsWith('.js')))throw Error('Actual game entry and JavaScript bundles are required');
 const html=await readFile(resolve(root,entry),'utf8');
 const moduleURLs=[...html.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/gi)].map(m=>m[1]);
 if(!moduleURLs.length)throw Error('Game HTML has no bundle scripts');
 for(const src of moduleURLs){const url=new URL(src,'https://build.invalid/'+entry);if(url.origin!=='https://build.invalid'||!files.some(f=>'/'+f.path===url.pathname))throw Error('Game entry references an unbound bundle '+src);}
 // The content signatures establish that the source-level features reached the
 // emitted application; they are not a substitute for real browser gameplay.
 const sources=new Map();let js='';for(const f of files.filter(f=>/\.(?:m?js)$/.test(f.path))){const source=await readFile(resolve(root,f.path),'utf8');sources.set(f.path,source);if(f.path.endsWith('.js'))js+=source;}
 const signatures={localCoop:js.includes('coop-open')&&js.includes('coop-overlay'),startupProfile:js.includes('__belleStartupProfile')};
 if(Object.values(signatures).some(v=>!v))throw Error('Required co-op/startup code absent from actual emitted bundles');
 signatures.nativeEcology=emittedEcologyPresent(html,entry,sources);
 if(!signatures.nativeEcology)throw Error('Required native ecology implementation absent from reachable emitted game modules');
 Object.assign(signatures,emittedWeatherMaritimePresent(html,entry,sources));
 if(!signatures.weather)throw Error('Required weather implementation absent from reachable emitted game modules');
 if(!signatures.maritime)throw Error('Required maritime implementation absent from reachable emitted game modules');
 if(js.includes('Startup asset unavailable: ')){
  for(const path of packedStartupPaths)if(!files.some(file=>file.path===path))throw Error('Packed startup asset missing: '+path);
 }
 if(js.includes('belle/polyhaven-review/')){
  const pinned=js.includes(rockPins.base),notice=rockRoot+'PROVENANCE.json';
  if(!files.some(file=>file.path===notice))throw Error('Poly Haven runtime asset missing: '+notice);
  const provenance=JSON.parse(await readFile(resolve(root,notice),'utf8'));
  if(provenance.license!=='CC0-1.0'||provenance.assets?.length!==REVIEW_ROCK_FILES.length)throw Error('Invalid Poly Haven provenance');
  for(const name of REVIEW_ROCK_FILES){
   const path=rockRoot+name,local=files.find(file=>file.path===path);
   const canonical=pinned?rockPins.files.find(file=>GAME_PATH+file.path===path):undefined;
   const expected=provenance.assets.find(asset=>asset.file===name)?.sha256;
   if(!local&&!canonical)throw Error('Poly Haven runtime asset missing: '+path);
   if((local&&local.sha256!==expected)||(canonical&&canonical.sha256!==expected))throw Error('Poly Haven runtime asset hash mismatch: '+name);
  }
 }
 if(js.includes('corleo-enter')||js.includes('corleo-actions')){
  for(const style of ['Professional','Maverick'])for(const action of ['MOUNT','RUN','CRAWL','JUMP','DISMOUNT']){
   const asset=GAME_PATH+'belle/vehicles/corleo/CORLEO_'+style+'_'+action+'.glb.gz';
   if(!files.some(file=>file.path===asset))throw Error('CORLEO runtime asset missing: '+asset);
  }
 }
 manifest.belleGame={version:1,commit:manifest.commit,entry,files,signatures};
 await writeFile(manifestPath,JSON.stringify(manifest,null,2)+'\n');
 return manifest.belleGame;
}
export async function verifyBelleRelease(base,expected,{fetcher=fetch}={}){
 if(!shaPattern.test(expected))throw Error('Expected exact production merge SHA is required');
 const origin=new URL(base);if(origin.protocol!=='https:'||origin.username||origin.password||!origin.pathname.endsWith('/'))throw Error('Use the production HTTPS base URL');
 const get=async(path,max=32*1024*1024)=>{
  const url=new URL(path,origin);if(url.origin!==origin.origin||!url.pathname.startsWith(origin.pathname))throw Error('Verification URL escaped production base');
  url.searchParams.set('verify',expected);
  const response=await fetcher(url,{cache:'no-store',signal:AbortSignal.timeout(45000),redirect:'error'});
  if(!response.ok)throw Error('HTTP '+response.status+' '+path);
  const body=Buffer.from(await response.arrayBuffer());if(body.length>max)throw Error('Oversized public response '+path);
  return {body,url:url.href,status:response.status};
 };
 const manifestResponse=await get('pages-artifact-manifest.json',4*1024*1024),manifest=JSON.parse(manifestResponse.body);
 if(manifest.commit!==expected)throw Error('Public Pages manifest is '+manifest.commit+', expected '+expected);
 const release=manifest.belleGame;
 if(release?.version!==1||release.commit!==expected||release.entry!==GAME_PATH+'index.html'||!Array.isArray(release.files)||release.files.length<2||release.files.length>300)throw Error('Missing or invalid emitted-game provenance');
 if(!release.signatures?.localCoop||!release.signatures?.startupProfile)throw Error('Expected game features absent from build evidence');
 if(release.signatures?.nativeEcology!==true)throw Error('Required native ecology signature absent from build evidence');
 if(release.signatures?.weather!==true||release.signatures?.maritime!==true)throw Error('Required weather/maritime signatures absent from build evidence');
 const seen=new Set(),verified=[],sources=new Map();let indexText='';
 for(const file of release.files){
  if(!safePath(file.path)||seen.has(file.path)||!/^([0-9a-f]{64})$/.test(file.sha256)||!Number.isSafeInteger(file.bytes)||file.bytes<1||file.bytes>32*1024*1024)throw Error('Invalid bundle hash entry');seen.add(file.path);
  const result=await get(file.path);
  if(result.body.length!==file.bytes||hash(result.body)!==file.sha256)throw Error('Public bundle differs from deployed build: '+file.path);
  if(file.path===release.entry)indexText=result.body.toString('utf8');
  if(/\.(?:m?js)$/.test(file.path))sources.set(file.path,result.body.toString('utf8'));
  verified.push({path:file.path,sha256:file.sha256,bytes:result.body.length,status:result.status});
 }
 if(!indexText||!verified.some(f=>f.path.endsWith('.js')))throw Error('Public HTML or game JavaScript was not verified');
 for(const match of indexText.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/gi)){
  const url=new URL(match[1],new URL(release.entry,origin));const prefix=origin.pathname;
  if(url.origin!==origin.origin||!url.pathname.startsWith(prefix)||!seen.has(url.pathname.slice(prefix.length)))throw Error('Public HTML script points outside verified release');
 }
 if(!emittedEcologyPresent(indexText,release.entry,sources,origin))throw Error('Native ecology implementation absent from verified public game modules');
 const present=emittedWeatherMaritimePresent(indexText,release.entry,sources,origin);
 if(!present.weather||!present.maritime)throw Error('Weather/maritime implementation absent from verified public game modules');
 return {passed:true,commit:expected,manifest:manifestResponse.url,game:new URL(release.entry,origin).href,verifiedAt:new Date().toISOString(),verifiedFiles:verified,scope:'Fetched public Pages manifest AND every stamped game HTML/JS/CSS file; SHA-256 and byte lengths match the production build. Not an interactive browser playtest.'};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const [mode,arg,sha]=process.argv.slice(2);
 if(mode==='stamp'){console.log(JSON.stringify(await stampBelleRelease(arg||'_site'),null,2));}
 else if(mode==='verify'){
  let result,last;const attempts=[];
  // CDN propagation retries are bounded and read-only; no failed workflow is restarted.
  for(let attempt=1;attempt<=10;attempt++){
   try{result=await verifyBelleRelease(arg,sha);break;}catch(error){last=error;attempts.push({attempt,at:new Date().toISOString(),error:String(error)});if(attempt<10)await new Promise(r=>setTimeout(r,30000));}
  }
  const report=result?{...result,attempts}:{passed:false,commit:sha,attempts,failure:String(last)};
  await writeFile('belle-public-verification.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report,null,2));if(!result)process.exitCode=1;
 }else throw Error('Usage: node scripts/belle-release-pages.mjs stamp _site | verify https://host/base/ <merge-sha>');
}
