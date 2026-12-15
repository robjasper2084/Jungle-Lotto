import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,dirname,basename} from 'node:path';
import {replaceBelleBuild,belleProduct,belleRoute} from './belle-pages.mjs';
import {isServerOnlySource,serverOnlySourceRoot,isDevelopmentOnlySource,developmentOnlySourceRoots} from './pages-public-scope.mjs';
async function fixture(t){const root=await mkdtemp(join(tmpdir(),'belle-pages-'));t.after(async()=>{assert.equal(dirname(resolve(root)),resolve(tmpdir()));assert.ok(basename(root).startsWith('belle-pages-'));await rm(root,{recursive:true,force:true});});const dist=join(root,belleProduct,'belle-isle-source/game/dist');await mkdir(join(dist,'assets'),{recursive:true});await mkdir(join(dist,'belle'),{recursive:true});await writeFile(join(dist,'index.html'),'<script type="module" src="./assets/new.js"></script><link href="./assets/new.css" rel="stylesheet">');await writeFile(join(dist,'assets/new.js'),'new game');await writeFile(join(dist,'assets/new.css'),'body{}');await writeFile(join(dist,'belle/map.json'),'{}');await writeFile(join(dist,'asset-manifest.json'),JSON.stringify(['belle/map.json']));return{root,dist};}
test('release replaces stale storefront game with this runs complete build',async t=>{const {root}=await fixture(t);const other={path:belleProduct+'/index.html',source:'unchanged',bytes:20};const result=await replaceBelleBuild(root,[other,{path:belleRoute+'assets/old.js',source:'old',bytes:3},{path:belleRoute+'index.html',source:'old',bytes:3}]);assert.ok(result.includes(other));assert.ok(result.some(f=>f.path===belleRoute+'assets/new.js'));assert.ok(!result.some(f=>f.path.endsWith('/old.js')));assert.equal(result.filter(f=>f.path===belleRoute+'index.html').length,1);});
test('release fails closed on missing runtime assets and scripts',async t=>{const {root,dist}=await fixture(t);await rm(join(dist,'assets/new.js'));await assert.rejects(replaceBelleBuild(root,[]),/missing compiled/);await writeFile(join(dist,'assets/new.js'),'new');await rm(join(dist,'belle/map.json'));await assert.rejects(replaceBelleBuild(root,[]),/runtime asset missing/);});
test('release refuses source maps and private files',async t=>{const {root,dist}=await fixture(t);await writeFile(join(dist,'assets/new.js.map'),'private');await assert.rejects(replaceBelleBuild(root,[]),/Refusing private/);});


test('never bundles LOVE TAG backend fixtures or service code into the static Pages site',()=>{
 for(const suffix of ['fixtures/swoop-detroit.json.gz','fixtures/elmwood-explorer.json','fixtures/elmwood-explorer.json.gz','src/server.ts','src/supabase-test-worker.ts','tests/host-fixture.mjs','Dockerfile','package.json','.env.example'])assert.equal(isServerOnlySource(serverOnlySourceRoot+suffix),true,suffix);
});
test('preserves the frontend LOVE TAG maps, arcade build, Belle Isle and other public sites',()=>{
 for(const file of [
  'lottominded-ultra.io/games/gothtechnology2/swoop-source/public/love-tag/swoop-detroit.json.gz',
  'lottominded-ultra.io/games/gothtechnology2/store/public/arcade/swoop-detroit/love-tag/swoop-detroit.json.gz',
  'lottominded-ultra.io/games/gothtechnology2/store/public/arcade/elmwood-explorer/love-tag/elmwood-explorer.json.gz',
  'lottominded-ultra.io/games/gothtechnology2/arcade/belle-isle-explorer/index.html',
  'lottominded-ultra.io/index.html','lotto mind refined/index.html','lottomind-stem-studio/index.html'
 ])assert.equal(isServerOnlySource(file),false,file);
});
test('the backend exclusion matches only its exact anchored directory',()=>{
 for(const file of ['love-tag-server/fixtures/swoop-detroit.json.gz','lottominded-ultra.io/games/gothtechnology2/love-tag-server-assets/index.html','lottominded-ultra.io/games/gothtechnology2/another-love-tag-server/index.html',null,undefined,{}])assert.equal(isServerOnlySource(file),false,String(file));
});

// This is a delivery filter, not a source-tree deletion: published arcade
// routes and assets still come from their existing compiled client paths.
test('exclude non-deployable game authoring files, duplicate media and QA captures',()=>{
 assert.equal(developmentOnlySourceRoots.length,5);
 for(const file of [
  'lottominded-ultra.io/games/lottomind-jackpot-maze/source/package.json',
  'lottominded-ultra.io/games/lottomind-jackpot-maze/source/src/game/GameRuntime.ts',
  'lottominded-ultra.io/games/lottomind-jackpot-maze/source/public/assets/video/detroit-commercial-02.mp4',
  'lottominded-ultra.io/games/shadow-ops-canvas/docs/lottomind-vault-run-concept.png',
  'lottominded-ultra.io/games/lottomind-313-fortune-grid/docs/screenshots/desktop-1440-first-turn.png',
 ])assert.equal(isDevelopmentOnlySource(file),true,file);
});
test('retain real Jackpot Maze, Shadow Ops and Fortune Grid playing routes and media',()=>{
 for(const file of [
  'lottominded-ultra.io/games/lottomind-jackpot-maze/index.html',
  'lottominded-ultra.io/games/lottomind-jackpot-maze/assets/video/detroit-commercial-02.mp4',
  'lottominded-ultra.io/games/shadow-ops-canvas/index.html',
  'lottominded-ultra.io/games/shadow-ops-canvas/assets/bosses/canopy_drone_queen_cutout.png',
  'lottominded-ultra.io/games/lottomind-313-fortune-grid/index.html',
  'lottominded-ultra.io/games/lottomind-313-fortune-grid/assets/art/dream-oracle-card-atlas.png',
  'lottominded-ultra.io/games/lottomind-jackpot-maze/source-map-not-dev/index.html',
  'lottominded-ultra.io/games/shadow-ops-canvas/docs-assets/runtime.png',
  'lottominded-ultra.io/games/lottomind-313-fortune-grid/docs-image.png',
  null, undefined, {}
 ])assert.equal(isDevelopmentOnlySource(file),false,String(file));
});

test('omit reviewed authoring captures and the unused backup while retaining runtime assets and reference galleries',()=>{
 for(const file of [
  'lottominded-ultra.io/docs/staging-reviews/requested-corrections/screenshots/static-wav-1440x900.png',
  'lottominded-ultra.io/docs/staging-reviews/support-utilities-assets/capture-report.json',
  'lotto mind refined/docs/design/lottomind-studio-v9-branded-ui-reference.png',
  'lottominded-ultra.io/features-app.backup.html',
 ])assert.equal(isDevelopmentOnlySource(file),true,file);
 for(const file of [
  'lottominded-ultra.io/features-app.html',
  'lottominded-ultra.io/features-app.backup.html-assets/runtime.png',
  'lottominded-ultra.io/docs/staging-reviews-assets/runtime.png',
  'lottominded-ultra.io/docs/secure-production-architecture.md',
  'lotto mind refined/docs/design-assets/runtime.png',
  'lottominded-ultra.io/assets/features-app/references/chatgpt-image2-cyberpunk-dashboard.png',
  'lottominded-ultra.io/assets/live-events/references/neon-cyberpunk-streaming-platform-mockup.png',
  'lottominded-ultra.io/games/gothtechnology2/store/public/arcade/elmwood-explorer/elmwood/references/gatehouse-reference.jpg',
  'lottominded-ultra.io/games/gothtechnology2/store/public/arcade/swoop-detroit/exports/rigged-heroes/DS_Man_01.glb',
  'lottominded-ultra.io/games/gothtechnology2/store/public/arcade/swoop-detroit/texture-variants/512/shared-textures/hero.webp',
  'lottominded-ultra.io/games/gothtechnology2/belle-isle-source/game/public/belle/jefferson/models/Jefferson_Assigned_Buildings.glb',
  'lotto mind refined/audio/digital-static.mp3',
  'lotto mind refined/audio/detroit-rain-432.mp3',
  // These copies are omitted only when the existing media scan finds no reference.
  'lottominded-ultra.io/assets/audio/digital-static-live-mix.mp3',
  'lottominded-ultra.io/assets/video/lm-feature-portal-loop.mp4',
 ])assert.equal(isDevelopmentOnlySource(file),false,file);
});


// Compare the actual replacement matcher to the original reference semantics.
import {mediaReferenceTokens,scanReferenceTokens} from './pages-reference-scan.mjs';
async function assertReferenceParity(tokens,texts){
 const corpus=texts.join('\n').toLowerCase();
 assert.deepEqual([...await scanReferenceTokens(tokens,texts)].sort(),
  [...new Set(tokens.filter(token=>corpus.includes(token)))].sort());
}
test('reference scan retains exact raw, URI, basename, case and substring matches',async()=>{
 const files=['video/Red & Blue.MP4','images/Café.JPG','other/Café.JPG','media/missing.png','audio/Σ.mp3','a/b\nc.gif'];
 const tokens=files.flatMap(mediaReferenceTokens);
 const texts=['prefix RED%20%26%20BLUE.MP4 suffix','xCAF%C3%89.JPGx','ΟΣ.MP3','a/b','c.gif'];
 await assertReferenceParity(tokens,texts);
 const matches=await scanReferenceTokens(tokens,texts);
 assert.deepEqual(files.map(f=>mediaReferenceTokens(f).some(token=>matches.has(token))),
  files.map(f=>mediaReferenceTokens(f).some(token=>texts.join('\n').toLowerCase().includes(token))));
});
test('reference scan preserves separators, UTF-16, contextual lowercase and overlapping suffixes',async()=>{
 await assertReferenceParity(['a','aa','aaa','ba','aba','\n','a\nb','ab','','missing'],['BAAA','BABA']);
 await assertReferenceParity(['σ','ς','οσ','ος','οσ\nα','ος\nα','i\u0307','😀','\ud83d','\ude00','é'],['ΟΣ','Α İ 😀 É']);
 await assertReferenceParity(['','no'],[]);
 await assertReferenceParity(['\n','a\n\nb','ab'],['a','','b']);
});
test('deterministic varied reference corpora match original substring semantics',async()=>{
 let seed=73;
 const rand=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%n;};
 const letters=['a','b','c','A','Σ','Ο','İ','\n','😀',"'","%"," "];
 const gen=n=>Array.from({length:n},()=>letters[rand(letters.length)]).join('');
 for(let k=0;k<600;k++){
  const texts=Array.from({length:rand(7)},()=>gen(rand(25)));
  const corpus=texts.join('\n').toLowerCase();
  const tokens=Array.from({length:25},()=>gen(rand(8)).toLowerCase());
  for(let i=0;i<12;i++){const j=rand(corpus.length+1);tokens.push(corpus.slice(j,j+rand(12)));}
  await assertReferenceParity(tokens,texts);
 }
});
test('reference scan consumes a corpus exceeding the V8 string limit without joining it',async()=>{
 const block='x'.repeat(1024*1024);
 let read=0;
 async function* texts(){
  yield 'Asset.PNG';
  for(let i=0;i<520;i++){read++;yield block;}
 }
 assert.deepEqual([...await scanReferenceTokens(['asset.png'],texts())],['asset.png']);
 assert.equal(read,520);
});
test('reference scan propagates a later read failure even when every token matched',async()=>{
 async function* texts(){yield 'MATCH';throw Error('unreadable reference');}
 await assert.rejects(scanReferenceTokens(['match'],texts()),/unreadable reference/);
});
