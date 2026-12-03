import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {dirname,resolve} from 'node:path';
import {GAME_PATH,stampBelleRelease,verifyBelleRelease} from './belle-release-pages.mjs';
import startupAssets from '../lottominded-ultra.io/games/gothtechnology2/belle-isle-source/game/src/belle/startupAssets.json' with {type:'json'};
import {gzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import rockPins from '../lottominded-ultra.io/games/gothtechnology2/belle-isle-source/game/src/belle/polyhavenRockPins.json' with {type:'json'};
const SHA='a'.repeat(40),BASE='https://example.test/Jungle-Lotto/';
const BASE_FEATURES='console.log("coop-open","coop-overlay","__belleStartupProfile");';
// A small executable module fixture with the actual shipped shader operations;
// plain UI labels and feature-name strings are tested separately below.
const ECOLOGY_IMPLEMENTATION=[
 'export async function addJeffersonEcology(){',
 ' const material={vertexShader:"ecologyPartV=ecologyPart;ecologyWeightV=ecologyWeight;transformed.x+=faunaFlex.z*sin(faunaT*5.2+position.z*12.+faunaP)*.032;canalPartV=ecologyPart;canalWeightV=ecologyWeight;",',
 ' fragmentShader:"if(ecologyPartV>1.5&&ecologyBloom<.5)discard;float canalTransmittance=exp(-1.);uniform vec4 jeffersonShoalDisks[3];uniform int jeffersonShoalCount;"};',
 ' Object.defineProperty(window,"__jeffersonEcology",{value:()=>({enabled:true}),writable:false,configurable:true});return material;',
 '}',
].join('\n');
const ECOLOGY_CALL='const ecology={addJeffersonEcology};ecology.addJeffersonEcology();';
const WEATHER_IMPLEMENTATION=[
 'export function installWorldWeather(){',
 ' const settings={thunder:false};const shader="vec2 weatherWindAtHeight(float height){return vec2(height);}float belleLowMist=0.;wave+=belleRainRipple(riverWorld.xz,length(cameraPosition-riverWorld));weatherWaterOptical=max(fogDensity,belleWeatherFog);combinedRoadWetness=max(clamp(belleArtRoadWetness,0.,1.),0.);";',
 ' return {settings,shader,names:["Localized weather rain","Windborne leaf particles","Distant weather lightning"]};',
 '}',
 'class WeatherAudioFixture{lastEvent=0;observe(frame){if(frame.lightningEventId>this.lastEvent)this.lastEvent=frame.lightningEventId;}}',
].join('\n');
const WEATHER_CALL='const weatherModule={installWorldWeather};const weather=weatherModule.installWorldWeather();const nature={setWeather(value){return value;}};nature.setWeather(weather);Object.defineProperty(window,"__belleWeather",{value:()=>weather,writable:false,configurable:true});';
const MARITIME_IMPLEMENTATION=[
 'export function getMaritimeDiagnostics(){',
 ' const shader="roughnessFactor=clamp(mix(roughnessFactor,marineWetRough,marineWet),0.,1.);transformed.z+=flex;transformed.y+=sin(maritimeTime);float fore=dot(sight,maritimeForward),port=dot(sight,maritimePort);uniform vec4 marinaRotations[32];uniform float marinaHeaves[32];transformed.y+=marinaHeaves[int(marinaOwner+.5)];uniform vec4 maritimeVariants[32];if(marineRole<.5&&maritimeVariant.w>.5){diffuseColor.rgb*=marineTint;}";',
 ' return {shader,keys:["belle-maritime-navigation-v1","belle-maritime-surface-v2"]};',
 '}',
].join('\n');
const MARITIME_CALL='const maritime={getMaritimeDiagnostics};const observeMaritime=maritime.getMaritimeDiagnostics;Object.defineProperty(window,"__belleMaritime",{value:()=>observeMaritime(),writable:false,configurable:true});const water={forView(){return{normalX:0};}};const contact={};contact.normalX=water.forView().normalX;';
const WEATHER=WEATHER_IMPLEMENTATION+WEATHER_CALL,MARITIME=MARITIME_IMPLEMENTATION+MARITIME_CALL,ECOLOGY=ECOLOGY_IMPLEMENTATION+ECOLOGY_CALL;
async function fixture(t){const site=await mkdtemp(resolve(tmpdir(),'belle-release-'));t.after(()=>rm(site,{recursive:true,force:true}));await mkdir(resolve(site,GAME_PATH,'assets'),{recursive:true});await writeFile(resolve(site,'pages-artifact-manifest.json'),JSON.stringify({commit:SHA}));await writeFile(resolve(site,GAME_PATH,'index.html'),'<title>Belle Isle</title><script type="module" src="./assets/main-abc.js"></script>');await writeFile(resolve(site,GAME_PATH,'assets/main-abc.js'),BASE_FEATURES+ECOLOGY+WEATHER+MARITIME);await writeFile(resolve(site,GAME_PATH,'assets/main.css'),'body{margin:0}');return site;}
function network(site,alter=()=>{}){return async(url)=>{const path=decodeURIComponent(new URL(url).pathname.slice('/Jungle-Lotto/'.length));let bytes=await readFile(resolve(site,path));bytes=alter(path,bytes)??bytes;return new Response(bytes,{status:200});};}
test('stamps actual HTML and bundle bytes without changing their contents',async t=>{const site=await fixture(t),before=await readFile(resolve(site,GAME_PATH,'assets/main-abc.js'));const m=await stampBelleRelease(site);assert.equal(m.files.length,3);assert.equal(m.commit,SHA);assert.deepEqual(await readFile(resolve(site,GAME_PATH,'assets/main-abc.js')),before);assert(m.files.every(f=>f.sha256.length===64));});
test('verifies public manifest, HTML and every emitted JS/CSS hash',async t=>{const site=await fixture(t);await stampBelleRelease(site);const r=await verifyBelleRelease(BASE,SHA,{fetcher:network(site)});assert.equal(r.passed,true);assert.equal(r.verifiedFiles.length,3);});
test('green manifest cannot hide an older public JavaScript bundle',async t=>{const site=await fixture(t);await stampBelleRelease(site);await assert.rejects(verifyBelleRelease(BASE,SHA,{fetcher:network(site,(p,b)=>p.endsWith('.js')?Buffer.from('old version'):b)}),/bundle differs/);});
test('old manifest never qualifies as the newly merged release',async t=>{const site=await fixture(t);await stampBelleRelease(site);await assert.rejects(verifyBelleRelease(BASE,'b'.repeat(40),{fetcher:network(site)}),/expected/);});
test('missing emitted co-op implementation blocks stamping',async t=>{const site=await fixture(t);await writeFile(resolve(site,GAME_PATH,'assets/main-abc.js'),'console.log("solo")');await assert.rejects(stampBelleRelease(site),/absent/);});
test('unbound external script cannot become an approved production bundle',async t=>{const site=await fixture(t);await writeFile(resolve(site,GAME_PATH,'index.html'),'<script src="https://other.test/game.js"></script>');await assert.rejects(stampBelleRelease(site),/unbound/);});
test('manifest traversal and duplicate entries are rejected',async t=>{const site=await fixture(t);await stampBelleRelease(site);const file=resolve(site,'pages-artifact-manifest.json'),m=JSON.parse(await readFile(file));m.belleGame.files[0].path=GAME_PATH+'../secrets.js';await writeFile(file,JSON.stringify(m));await assert.rejects(verifyBelleRelease(BASE,SHA,{fetcher:network(site)}),/Invalid bundle/);});
test('HTTP failure is not mistaken for a valid game response',async()=>{await assert.rejects(verifyBelleRelease(BASE,SHA,{fetcher:async()=>new Response('not found',{status:404})}),/HTTP 404/);});
test('verification requires full expected commit and HTTPS',async()=>{await assert.rejects(verifyBelleRelease(BASE,'abc'),/exact production/);await assert.rejects(verifyBelleRelease('http://example.test/',SHA),/HTTPS/);});

test('ecology-off game with intact co-op/startup and ecology labels cannot be stamped',async t=>{
 const site=await fixture(t),file=resolve(site,GAME_PATH,'assets/main-abc.js');
 await writeFile(file,BASE_FEATURES+'console.log("__jeffersonEcology","addJeffersonEcology","Native canal ","fragrant-water-lily","Jefferson underwater pigment");');
 await assert.rejects(stampBelleRelease(site),/native ecology implementation absent/i);
});

test('a complete but unreferenced ecology chunk cannot certify the flag-off entry',async t=>{
 const site=await fixture(t),folder=resolve(site,GAME_PATH,'assets');
 await writeFile(resolve(folder,'main-abc.js'),BASE_FEATURES);
 await writeFile(resolve(folder,'stale-ecology.js'),ECOLOGY_IMPLEMENTATION+ECOLOGY_CALL);
 await assert.rejects(stampBelleRelease(site),/native ecology implementation absent/i);
});

test('reachable static and dynamic ESM imports bind the actual ecology implementation',async t=>{
 const site=await fixture(t),folder=resolve(site,GAME_PATH,'assets');
 await writeFile(resolve(folder,'main-abc.js'),BASE_FEATURES+WEATHER+MARITIME+'import{launch}from"./bridge.mjs";launch();');
 await writeFile(resolve(folder,'bridge.mjs'),'export async function launch(){const ecology=await import("./ecology.js");return ecology.addJeffersonEcology();}');
 await writeFile(resolve(folder,'ecology.js'),ECOLOGY_IMPLEMENTATION);
 const release=await stampBelleRelease(site);assert.equal(release.signatures.nativeEcology,true);
 const publicResult=await verifyBelleRelease(BASE,SHA,{fetcher:network(site)});assert(publicResult.passed);
 assert(publicResult.verifiedFiles.some(f=>f.path.endsWith('/bridge.mjs')));
});

test('an ecology module with its canal rendering operation removed is not a complete release',async t=>{
 const site=await fixture(t);
 await writeFile(resolve(site,GAME_PATH,'assets/main-abc.js'),BASE_FEATURES+ECOLOGY_IMPLEMENTATION.replace('canalTransmittance=exp(','removedCanalOptics(')+ECOLOGY_CALL);
 await assert.rejects(stampBelleRelease(site),/native ecology implementation absent/i);
});

test('public verification requires the ecology signature in the release manifest',async t=>{
 const site=await fixture(t);await stampBelleRelease(site);
 const file=resolve(site,'pages-artifact-manifest.json'),manifest=JSON.parse(await readFile(file,'utf8'));delete manifest.belleGame.signatures.nativeEcology;
 await writeFile(file,JSON.stringify(manifest));
 await assert.rejects(verifyBelleRelease(BASE,SHA,{fetcher:network(site)}),/native ecology signature absent/i);
});

test('a claimed ecology signature cannot hide self-consistent ecology-off public bytes',async t=>{
 const site=await fixture(t);await stampBelleRelease(site);
 const file=resolve(site,'pages-artifact-manifest.json'),manifest=JSON.parse(await readFile(file,'utf8')),path=GAME_PATH+'assets/main-abc.js',bytes=Buffer.from(BASE_FEATURES);
 await writeFile(resolve(site,path),bytes);
 const entry=manifest.belleGame.files.find(f=>f.path===path);entry.bytes=bytes.length;entry.sha256=createHash('sha256').update(bytes).digest('hex');
 assert.equal(manifest.belleGame.signatures.nativeEcology,true);await writeFile(file,JSON.stringify(manifest));
 await assert.rejects(verifyBelleRelease(BASE,SHA,{fetcher:network(site)}),/Native ecology implementation absent from verified public game modules/);
});

test('weather-off game with complete ecology and weather labels cannot be stamped',async t=>{
 const site=await fixture(t);await writeFile(resolve(site,GAME_PATH,'assets/main-abc.js'),BASE_FEATURES+ECOLOGY+MARITIME+'console.log("installWorldWeather","__belleWeather","Localized weather rain");');
 await assert.rejects(stampBelleRelease(site),/weather implementation absent/i);
});

test('maritime labels cannot certify absent vessel rendering and displayed-water contact',async t=>{
 const site=await fixture(t);await writeFile(resolve(site,GAME_PATH,'assets/main-abc.js'),BASE_FEATURES+ECOLOGY+WEATHER+'console.log("getMaritimeDiagnostics","__belleMaritime","belle-maritime-navigation-v1");');
 await assert.rejects(stampBelleRelease(site),/maritime implementation absent/i);
});

for(const [name,reference]of[
 ['unreferenced',''],
 ['commented import','/* import("./stale-weather.js"); */'],
 ['string import','const inactive="import(\\\"./stale-weather.js\\\")";'],
 ['regular-expression import','const inactive=/import(".\\/stale-weather.js")/;'],
])test('a '+name+' weather chunk cannot certify the flag-off entry',async t=>{
 const site=await fixture(t),folder=resolve(site,GAME_PATH,'assets');
 await writeFile(resolve(folder,'main-abc.js'),BASE_FEATURES+ECOLOGY+MARITIME+reference);
 await writeFile(resolve(folder,'stale-weather.js'),WEATHER);
 await assert.rejects(stampBelleRelease(site),/weather implementation absent/i);
});

test('reachable weather and maritime modules require their actual callers and observers',async t=>{
 const site=await fixture(t),folder=resolve(site,GAME_PATH,'assets');
 await writeFile(resolve(folder,'main-abc.js'),BASE_FEATURES+ECOLOGY+'import{getMaritimeDiagnostics}from"./maritime.mjs";const weatherModule=await import("./weather.js");'+WEATHER_CALL.replace('const weatherModule={installWorldWeather};','')+MARITIME_CALL);
 await writeFile(resolve(folder,'weather.js'),WEATHER_IMPLEMENTATION);await writeFile(resolve(folder,'maritime.mjs'),MARITIME_IMPLEMENTATION);
 const release=await stampBelleRelease(site);assert.equal(release.signatures.weather,true);assert.equal(release.signatures.maritime,true);
 assert.equal((await verifyBelleRelease(BASE,SHA,{fetcher:network(site)})).passed,true);
});

test('Rollup folded module namespace binds its real maritime function and caller',async t=>{
 const site=await fixture(t),implementation=MARITIME_IMPLEMENTATION.replace('export function getMaritimeDiagnostics','function internalMaritime');
 const namespace='const maritime=Object.freeze(Object.defineProperty({__proto__:null,getMaritimeDiagnostics:internalMaritime},Symbol.toStringTag,{value:"Module"}));';
 await writeFile(resolve(site,GAME_PATH,'assets/main-abc.js'),BASE_FEATURES+ECOLOGY+WEATHER+implementation+namespace+MARITIME_CALL.replace('const maritime={getMaritimeDiagnostics};',''));
 assert.equal((await stampBelleRelease(site)).signatures.maritime,true);
 assert.equal((await verifyBelleRelease(BASE,SHA,{fetcher:network(site)})).passed,true);
});

for(const [name,tag,binding]of[['unbound function','Module','missingFunction'],['ordinary frozen object','Object','internalMaritime']])test('a folded namespace with '+name+' cannot certify maritime implementation',async t=>{
 const site=await fixture(t),implementation=MARITIME_IMPLEMENTATION.replace('export function getMaritimeDiagnostics','function internalMaritime');
 const namespace='const maritime=Object.freeze(Object.defineProperty({__proto__:null,getMaritimeDiagnostics:'+binding+'},Symbol.toStringTag,{value:'+JSON.stringify(tag)+'}));';
 await writeFile(resolve(site,GAME_PATH,'assets/main-abc.js'),BASE_FEATURES+ECOLOGY+WEATHER+implementation+namespace+MARITIME_CALL.replace('const maritime={getMaritimeDiagnostics};',''));
 await assert.rejects(stampBelleRelease(site),/maritime implementation absent/i);
});

for(const [name,oldText,newText,kind]of[
 ['weather water ripple','wave+=belleRainRipple','wave+=removedRainRipple','weather'],
 ['weather low mist','float belleLowMist=','float removedMist=','weather'],
 ['altitude wind field','vec2 weatherWindAtHeight(float height)','vec2 removedWind(float height)','weather'],
 ['weather owner call','weatherModule.installWorldWeather()','weatherModule.other()','weather'],
 ['weather observer','"__belleWeather"','"__removedWeather"','weather'],
 ['default silent thunder','thunder:false','thunder:true','weather'],
 ['vessel wet material','roughnessFactor=clamp(mix(roughnessFactor,marineWetRough,marineWet)','roughnessFactor=removedWetness(','maritime'],
 ['navigation sector calculation','float fore=dot(sight,maritimeForward),port=dot(sight,maritimePort);','float fore=1.,port=1.;','maritime'],
 ['marina displayed-water pose','transformed.y+=marinaHeaves[int(marinaOwner+.5)];','transformed.y+=0.;','maritime'],
 ['fleet-only hull tint','if(marineRole<.5&&maritimeVariant.w>.5)','if(false)','maritime'],
 ['distinct marina hull variants','uniform vec4 maritimeVariants[32];','uniform vec4 maritimeVariant;','maritime'],
 ['displayed-water sampler call','water.forView()','water.other()','maritime'],
 ['maritime observer','"__belleMaritime"','"__removedMaritime"','maritime'],
])test('missing '+name+' rejects an incomplete release',async t=>{
 const site=await fixture(t),file=resolve(site,GAME_PATH,'assets/main-abc.js'),source=await readFile(file,'utf8');assert(source.includes(oldText));
 await writeFile(file,source.replace(oldText,newText));await assert.rejects(stampBelleRelease(site),new RegExp(kind+' implementation absent','i'));
});

test('weather implementation quoted as inert text cannot satisfy executable export and caller proof',async t=>{
 const site=await fixture(t);await writeFile(resolve(site,GAME_PATH,'assets/main-abc.js'),BASE_FEATURES+ECOLOGY+MARITIME+'const documentation='+JSON.stringify(WEATHER)+';');
 await assert.rejects(stampBelleRelease(site),/weather implementation absent/i);
});

for(const kind of ['weather','maritime'])test('public verification requires the '+kind+' signature in the release manifest',async t=>{
 const site=await fixture(t);await stampBelleRelease(site);const file=resolve(site,'pages-artifact-manifest.json'),manifest=JSON.parse(await readFile(file,'utf8'));delete manifest.belleGame.signatures[kind];await writeFile(file,JSON.stringify(manifest));
 await assert.rejects(verifyBelleRelease(BASE,SHA,{fetcher:network(site)}),/weather\/maritime signatures absent/i);
});

for(const kind of ['weather','maritime'])test('claimed '+kind+' proof cannot hide self-consistent incomplete public bytes',async t=>{
 const site=await fixture(t);await stampBelleRelease(site);
 const file=resolve(site,'pages-artifact-manifest.json'),manifest=JSON.parse(await readFile(file,'utf8')),path=GAME_PATH+'assets/main-abc.js',bytes=Buffer.from(BASE_FEATURES+ECOLOGY+(kind==='weather'?MARITIME:WEATHER));
 await writeFile(resolve(site,path),bytes);const entry=manifest.belleGame.files.find(f=>f.path===path);entry.bytes=bytes.length;entry.sha256=createHash('sha256').update(bytes).digest('hex');
 assert.equal(manifest.belleGame.signatures[kind],true);await writeFile(file,JSON.stringify(manifest));
 await assert.rejects(verifyBelleRelease(BASE,SHA,{fetcher:network(site)}),/Weather\/maritime implementation absent from verified public game modules/);
});

test('CORLEO UI cannot ship without its ten models, whose public bytes are verified',async t=>{
 const site=await fixture(t),js=resolve(site,GAME_PATH,'assets/main-abc.js');
 await writeFile(js,(await readFile(js,'utf8'))+';console.log("corleo-actions")');
 await assert.rejects(stampBelleRelease(site),/CORLEO runtime asset missing/);
 const folder=resolve(site,GAME_PATH,'belle/vehicles/corleo');await mkdir(folder,{recursive:true});
 for(const style of ['Professional','Maverick'])for(const action of ['MOUNT','RUN','CRAWL','JUMP','DISMOUNT'])await writeFile(resolve(folder,'CORLEO_'+style+'_'+action+'.glb.gz'),'model bytes');
 await writeFile(resolve(folder,'manifest.json'),'{}');
 const stamped=await stampBelleRelease(site);assert.equal(stamped.files.filter(f=>f.path.endsWith('.glb.gz')).length,10);
 const result=await verifyBelleRelease(BASE,SHA,{fetcher:network(site)});assert.equal(result.verifiedFiles.length,14);
 await assert.rejects(verifyBelleRelease(BASE,SHA,{fetcher:network(site,(p,b)=>p.endsWith('.glb.gz')?Buffer.from('old model'):b)}),/bundle differs/);
});
test('release proof binds deployment health HTML and ES modules too',async t=>{const site=await fixture(t);await writeFile(resolve(site,GAME_PATH,'deployment-health.html'),'<script type="module" src="./health.mjs"></script>');await writeFile(resolve(site,GAME_PATH,'health.mjs'),'export const health=1;');const release=await stampBelleRelease(site);assert.equal(release.files.length,5);assert(release.files.some(f=>f.path.endsWith('health.mjs')));assert.equal((await verifyBelleRelease(BASE,SHA,{fetcher:network(site)})).verifiedFiles.length,5);await assert.rejects(verifyBelleRelease(BASE,SHA,{fetcher:network(site,(p,b)=>p.endsWith('health.mjs')?Buffer.from('old'):b)}),/bundle differs/);});

test('published Poly Haven meshes must match their admitted derivative hashes',async t=>{
 const site=await fixture(t),js=resolve(site,GAME_PATH,'assets/main-abc.js');
 await writeFile(js,(await readFile(js,'utf8'))+';console.log("belle/polyhaven-review/")');
 await assert.rejects(stampBelleRelease(site),/Poly Haven runtime asset missing/);
 const folder=resolve(site,GAME_PATH,'belle/polyhaven-review');
 await mkdir(folder,{recursive:true});
 const assets=[];
 for(const file of ['boulder-automatic.glb','moss-1-automatic.glb','moss-2-automatic.glb']){
  await writeFile(resolve(folder,file),file);
  assets.push({file,sha256:createHash('sha256').update(file).digest('hex')});
 }
 await writeFile(resolve(folder,'PROVENANCE.json'),JSON.stringify({license:'CC0-1.0',assets}));
 const release=await stampBelleRelease(site);
 assert.equal(release.files.filter(item=>item.path.includes('/polyhaven-review/')).length,4);
 await assert.rejects(verifyBelleRelease(BASE,SHA,{fetcher:network(site,(p,b)=>p.endsWith('.glb')?Buffer.from('old'):b)}),/bundle differs/);
 await writeFile(resolve(folder,assets[0].file),'changed');
 await assert.rejects(stampBelleRelease(site),/Poly Haven runtime asset hash mismatch/);
});

test('Pages can omit shared Poly Haven binaries only with matching provenance and the immutable resolver',async t=>{
 const site=await fixture(t),js=resolve(site,GAME_PATH,'assets/main-abc.js');
 const original=await readFile(js,'utf8');
 const folder=resolve(site,GAME_PATH,'belle/polyhaven-review');
 await mkdir(folder,{recursive:true});
 const assets=rockPins.files.map(file=>({file:file.path.split('/').at(-1),sha256:file.sha256}));
 await writeFile(resolve(folder,'PROVENANCE.json'),JSON.stringify({license:'CC0-1.0',assets}));
 await writeFile(js,original+';console.log("belle/polyhaven-review/")');
 await assert.rejects(stampBelleRelease(site),/Poly Haven runtime asset missing/);
 await writeFile(js,original+';console.log("belle/polyhaven-review/",'+JSON.stringify(rockPins.base)+')');
 assert.equal((await stampBelleRelease(site)).files.filter(item=>item.path.includes('/polyhaven-review/')).length,1);
 assets[0].sha256='a'.repeat(64);
 await writeFile(resolve(folder,'PROVENANCE.json'),JSON.stringify({license:'CC0-1.0',assets}));
 await assert.rejects(stampBelleRelease(site),/Poly Haven runtime asset hash mismatch/);
});

test('release verifies the compressed startup assets required by the built game',async t=>{
 const site=await fixture(t),js=resolve(site,GAME_PATH,'assets/main-abc.js');
 await writeFile(js,(await readFile(js,'utf8'))+';console.log("Startup asset unavailable: ");');
 await assert.rejects(stampBelleRelease(site),/Packed startup asset missing/);
 for(const path of startupAssets){
  const file=resolve(site,GAME_PATH,path+'.gz');
  await mkdir(dirname(file),{recursive:true});
  await writeFile(file,gzipSync(Buffer.from(path)));
 }
 const release=await stampBelleRelease(site);
 assert.equal(release.files.length,3+startupAssets.length);
 assert.equal((await verifyBelleRelease(BASE,SHA,{fetcher:network(site)})).verifiedFiles.length,release.files.length);
 await assert.rejects(verifyBelleRelease(BASE,SHA,{fetcher:network(site,(p,b)=>p.endsWith('landmarks.glb.gz')?Buffer.from('old'):b)}),/bundle differs/);
});
