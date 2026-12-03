import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {bindHydroSource,isHydroScriptResponse} from './hydrofest-trace-sources.mjs';

const origin='http://127.0.0.1:8309';
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const sourceMap=(source,content)=>({version:3,sources:[source],sourcesContent:[content],names:[],mappings:'AAAA'});
function served(map,code='export const served = 1;'){
 const bytes=Buffer.from(JSON.stringify(map));
 return {bytes,body:Buffer.from(code+'\n//# sourceMappingURL=data:application/json;base64,'+bytes.toString('base64')+'\n')};
}
function reader(files){const calls=[];return {calls,readSource:async file=>{calls.push(file);assert.ok(Object.hasOwn(files,file),'unexpected source read: '+file);return Buffer.from(files[file]);}};}
const env={BASE_URL:'/',DEV:true,MODE:'development',PROD:false,SSR:false,VITE_JEFFERSON_PHOTO_PREVIEW:'ktx2',VITE_HYDROFEST_SOURCE_SHA:'a'.repeat(40)};

test('response selection is restricted to literal local HTTP script responses',()=>{
 for(const [url,mime]of [[origin+'/src/view.mjs?t=1785760000000',''],[origin+'/view.ts','text/plain'],[origin+'/hydrofest-preview.html?html-proxy&index=0.js','text/javascript; charset=utf-8'],[origin+'/@vite/client','application/javascript']])assert.equal(isHydroScriptResponse(url,mime),true,url);
 for(const url of ['https://127.0.0.1:8309/view.js','http://localhost:8309/view.js','http://127.1/view.js','http://2130706433/view.js','http://127.0.0.1.evil/view.js','http://user@127.0.0.1/view.js',origin+'/../secret.js',origin+'/%2e%2e/secret.js',origin+'/src%2fsecret.js',origin+'//view.js',origin+'/view.js#other','http://example.com/view.js'])assert.equal(isHydroScriptResponse(url,'text/javascript'),false,url);
 assert.equal(isHydroScriptResponse(origin+'/scene.json','application/json'),false);
});

test('raw JavaScript binds only when complete response bytes match committed bytes',async()=>{
 const original='// exact raw\nexport const x=1;\n',r=reader({'src/raw.mjs':original});
 const result=await bindHydroSource({url:origin+'/src/raw.mjs?v=1234abcd',body:Buffer.from(original),readSource:r.readSource});
 assert.equal(result.url,origin+'/src/raw.mjs?v=1234abcd');assert.equal(result.bindingStatus,'git-bound');assert.equal(result.sourceMap,null);
 assert.equal(result.sources[0].sha256,hash(Buffer.from(original)));assert.deepEqual(r.calls,['src/raw.mjs']);
 await assert.rejects(bindHydroSource({url:origin+'/src/raw.mjs',body:original+'\n',readSource:r.readSource}),/has no source map/);
 await assert.rejects(bindHydroSource({url:origin+'/src/raw.ts',body:'const n:number=1;',readSource:reader({'src/raw.ts':'const n:number=1;'}).readSource}),/has no source map/);
});

test('TypeScript source map binds exact Git source and retains original map and response hashes separately',async()=>{
 const original='export const n:number=7;\n',capture=served(sourceMap('source.ts',original),'export const n = 7;'),r=reader({'src/source.ts':original});
 const result=await bindHydroSource({url:origin+'/src/source.ts?t=1785760000000',body:capture.body,readSource:r.readSource});
 assert.equal(result.bodySha256,hash(capture.body));assert.notEqual(result.bodySha256,result.sources[0].sha256);
 assert.deepEqual(result.sourceMap.bytes,capture.bytes);assert.equal(result.sourceMap.sha256,hash(capture.bytes));assert.deepEqual(result.sourceMap.sources[0].bytes,Buffer.from(original));
 assert.equal(result.sources[0].binding,'byte-identical-map-source');assert.equal(result.sourceMap.sources[0].gitBound,true);
 const wrong=served(sourceMap('source.ts',original.replace('7','8')));
 await assert.rejects(bindHydroSource({url:origin+'/src/source.ts',body:wrong.body,readSource:r.readSource}),/TypeScript map source differs/);
});

test('real ESM literal spans reverse imports, exports and dynamic imports without changing ordinary strings',async()=>{
 const original="import {a} from './a.mjs';\nexport {b} from './b.mjs';\nconst c=await import('fflate');\nconst decoy=\"import('./a.mjs')\";\n";
 const mapped='import {a} from "/src/a.mjs?t=1785760000000";\nexport {b} from "/src/b.mjs";\nconst c=await import("/node_modules/.vite/deps/fflate.js?v=1234abcd");\nconst decoy="import(\'./a.mjs\')";\n';
 const capture=served(sourceMap('entry.mjs',mapped)),r=reader({'src/entry.mjs':original});
 const result=await bindHydroSource({url:origin+'/src/entry.mjs',body:capture.body,readSource:r.readSource});
 assert.equal(result.sources[0].binding,'reversed-vite-transforms');assert.equal(result.transforms.length,3);
 for(const receipt of result.transforms){assert.equal(mapped.slice(receipt.mappedStart,receipt.mappedEnd),receipt.mappedText);assert.equal(original.slice(receipt.originalStart,receipt.originalEnd),receipt.originalText);}
 assert.deepEqual(result.sourceMap.bytes,capture.bytes);assert.deepEqual(result.sources[0].bytes,Buffer.from(original));
 assert.equal(result.sourceMap.sources[0].sha256,hash(Buffer.from(mapped)));assert.notEqual(result.sourceMap.sources[0].sha256,result.sources[0].sha256);
 for(const altered of [mapped.replace('const decoy=','const changed='),mapped.replace("import('./a.mjs')","import('./evil.mjs')"),mapped.replace('/src/a.mjs?','/src/evil.mjs?'),mapped.replace('?v=1234abcd','?evil=1234abcd')])await assert.rejects(bindHydroSource({url:origin+'/src/entry.mjs',body:served(sourceMap('entry.mjs',altered)).body,readSource:r.readSource}));
});

test('bare package flattening is exact and arbitrary import lookalikes cannot authorize edits',async()=>{
 const original="import {Loader} from 'three/addons/loaders/GLTFLoader.js';\nconst example=`import('fflate')`;\n";
 const mapped='import {Loader} from "/node_modules/.vite/deps/three_addons_loaders_GLTFLoader__js.js?v=1234abcd";\nconst example=`import(\'fflate\')`;\n';
 const r=reader({'src/view.mjs':original});
 assert.equal((await bindHydroSource({url:origin+'/src/view.mjs',body:served(sourceMap('view.mjs',mapped)).body,readSource:r.readSource})).transforms.length,1);
 await assert.rejects(bindHydroSource({url:origin+'/src/view.mjs',body:served(sourceMap('view.mjs',mapped.replace("import('fflate')","import('/node_modules/.vite/deps/fflate.js')"))).body,readSource:r.readSource}),/outside known Vite transforms/);
});

test('known data-only Vite env prefix has a reversible receipt, not a rewritten map',async()=>{
 const original="import {a} from './a.mjs';\nexport const enabled=import.meta.env.DEV;\n";
 const rewritten='import {a} from "/src/a.mjs";\nexport const enabled=import.meta.env.DEV;\n',prefix='import.meta.env = '+JSON.stringify(env)+';';
 const capture=served(sourceMap('entry.mjs',prefix+rewritten)),r=reader({'src/entry.mjs':original});
 const result=await bindHydroSource({url:origin+'/src/entry.mjs',body:capture.body,readSource:r.readSource});
 assert.equal(result.transforms[0].kind,'vite-env-prefix');assert.deepEqual(result.transforms[0].values,env);assert.equal(result.transforms[0].sha256,hash(Buffer.from(prefix)));
 assert.equal(result.transforms[1].mappedStart,prefix.length+rewritten.indexOf('"/src/a.mjs"'));assert.deepEqual(result.sourceMap.bytes,capture.bytes);
 for(const values of [{...env,DEV:false},{...env,BASE_URL:'https://evil/'},{...env,VITE_SECRET:'not-allowed'},{...env,VITE_HYDROFEST_SOURCE_SHA:'invalid'},{...env,VITE_JEFFERSON_PHOTO_PREVIEW:'jpeg'}])await assert.rejects(bindHydroSource({url:origin+'/src/entry.mjs',body:served(sourceMap('entry.mjs','import.meta.env = '+JSON.stringify(values)+';'+rewritten)).body,readSource:r.readSource}));
 await assert.rejects(bindHydroSource({url:origin+'/src/entry.mjs',body:served(sourceMap('entry.mjs',prefix+'globalThis.changed=true;'+rewritten)).body,readSource:r.readSource}),/outside known Vite transforms/);
});

test('HTML proxy maps bind either the exact full HTML or the selected inline module with original offsets',async()=>{
 const script="\nimport './entry.mjs';\n",html='<!doctype html><!-- <script type="module">bad</script> --><script src="/external.js" type="module"></script><script type="module">export const first=1;</script><script type="module">'+script+'</script>';
 const r=reader({'preview.html':html}),url=origin+'/preview.html?html-proxy&index=1.js';
 const full=await bindHydroSource({url,body:served(sourceMap('preview.html',html)).body,readSource:r.readSource});assert.equal(full.sources[0].binding,'byte-identical-map-source');
 const mapped='\nimport "/entry.mjs";\n',fragment=await bindHydroSource({url,body:served(sourceMap('preview.html',mapped)).body,readSource:r.readSource});
 assert.equal(fragment.sources[0].binding,'html-inline-script');assert.equal(html.slice(fragment.sources[0].range.start,fragment.sources[0].range.end),script);
 assert.equal(html.slice(fragment.transforms[0].originalStart,fragment.transforms[0].originalEnd),"'./entry.mjs'");assert.deepEqual(fragment.sources[0].bytes,Buffer.from(html));
 await assert.rejects(bindHydroSource({url:origin+'/preview.html?html-proxy&index=9.js',body:served(sourceMap('preview.html',html)).body,readSource:r.readSource}),/index does not identify/);
 await assert.rejects(bindHydroSource({url:origin+'/preview.html?html-proxy&index=0.js&index=1.js',body:served(sourceMap('preview.html',html)).body,readSource:r.readSource}),/ambiguous HTML proxy index/);
});

test('foreign, escaping, duplicated or missing application map sources fail without reading their paths',async()=>{
 const original='export const x=1;',r=reader({'src/x.mjs':original});
 for(const source of ['../x.mjs','http://evil/x.mjs','file:///etc/passwd','/etc/passwd','x.mjs?other','x%2fmjs'])await assert.rejects(bindHydroSource({url:origin+'/src/x.mjs',body:served(sourceMap(source,original)).body,readSource:r.readSource}));
 for(const map of [{...sourceMap('x.mjs',original),sources:['x.mjs','x.mjs'],sourcesContent:[original,original]},{...sourceMap('x.mjs',original),sourcesContent:[null]},{...sourceMap('x.mjs',original),sourceRoot:'../'}])await assert.rejects(bindHydroSource({url:origin+'/src/x.mjs',body:served(map).body,readSource:r.readSource}));
 assert.ok(r.calls.every(file=>file==='src/x.mjs'));
 await assert.rejects(bindHydroSource({url:origin+'/src/x.mjs',body:Buffer.from([0xff]),readSource:r.readSource}),/not UTF-8/);
});

test('external maps preserve same-origin pointers and need an exact response URL for later binding',async()=>{
 const url=origin+'/src/x.ts?v=1234abcd',original='export const x:number=1;',body='export const x=1;\n//# sourceMappingURL=x.ts.map?v=1234abcd\n',r=reader({'src/x.ts':original});
 const pending=await bindHydroSource({url,body,readSource:r.readSource});
 assert.equal(pending.bindingStatus,'external-map-required');assert.equal(pending.externalSourceMapUrl,origin+'/src/x.ts.map?v=1234abcd');assert.deepEqual(pending.sources,[]);assert.deepEqual(r.calls,[]);
 const mapBytes=Buffer.from(JSON.stringify(sourceMap('x.ts',original)));
 const bound=await bindHydroSource({url,body,readSource:r.readSource,sourceMapResponse:{url:pending.externalSourceMapUrl,body:mapBytes}});assert.equal(bound.bindingStatus,'git-bound');assert.deepEqual(bound.sourceMap.bytes,mapBytes);
 await assert.rejects(bindHydroSource({url,body,readSource:r.readSource,sourceMapResponse:{url:origin+'/wrong.map',body:mapBytes}}),/URL mismatch/);
 for(const pointer of ['http://evil/x.map','//evil/x.map','../x.map','%2e%2e/x.map','x.txt'])await assert.rejects(bindHydroSource({url,body:'const x=1;\n//# sourceMappingURL='+pointer,readSource:r.readSource}));
});

test('dependency and tooling receipts never claim Git source binding',async()=>{
 const readSource=()=>{throw Error('must not read repository source for dependencies');};
 const map=sourceMap('../../three/build/three.core.js','export const Revision="185";'),capture=served(map),url=origin+'/node_modules/.vite/deps/chunk-ABC.js?v=1234abcd';
 const result=await bindHydroSource({url,body:capture.body,readSource});
 assert.equal(result.kind,'dependency');assert.equal(result.bindingStatus,'dependency-unbound');assert.deepEqual(result.sources,[]);assert.equal(result.sourceMap.sources[0].file,'../../three/build/three.core.js');assert.equal(result.sourceMap.sources[0].gitBound,false);assert.equal(result.sourceMap.sources[0].resolution,'opaque-dependency-identifier');
 assert.deepEqual(result.sourceMap.bytes,capture.bytes);
 const external=await bindHydroSource({url,body:'export const x=1;\n//# sourceMappingURL=chunk-ABC.js.map',readSource});assert.equal(external.externalSourceMapUrl,origin+'/node_modules/.vite/deps/chunk-ABC.js.map');assert.equal(external.bindingStatus,'dependency-unbound');
 const tooling=await bindHydroSource({url:origin+'/@vite/client',body:'export const client=true;',readSource});assert.equal(tooling.kind,'tooling');assert.equal(tooling.bindingStatus,'tooling-unbound');
 const symlinkSource='../../../../../../../../../../other-checkout/node_modules/three/build/three.core.js',symlinkCapture=served(sourceMap(symlinkSource,'export const Revision="185";'));
 const symlink=await bindHydroSource({url,body:symlinkCapture.body,readSource});assert.deepEqual(symlink.sourceMap.bytes,symlinkCapture.bytes);assert.equal(symlink.sourceMap.sources[0].mapSource,symlinkSource);assert.equal(symlink.sourceMap.sources[0].resolution,'opaque-dependency-identifier');assert.equal(symlink.sourceMap.sources[0].gitBound,false);assert.deepEqual(symlink.sources,[]);
 const foreign=await bindHydroSource({url,body:served(sourceMap('webpack://dependency/src.js','export const x=1;')).body,readSource});assert.equal(foreign.sourceMap.sources[0].resolution,'opaque-dependency-identifier');
 await assert.rejects(bindHydroSource({url,body:served(sourceMap('bad\u0000identifier','x')).body,readSource}),/control character/);
 await assert.rejects(bindHydroSource({url,body:served({...sourceMap('same','x'),sources:['same','same'],sourcesContent:['x','y']}).body,readSource}),/duplicate source map identifier/);
});

test('map bytes and names are bounded and ambiguous directives cannot be silently accepted',async()=>{
 const r=reader({'x.mjs':'export const x=1;'}),capture=served(sourceMap('x.mjs','export const x=1;'));
 await assert.rejects(bindHydroSource({url:origin+'/x.mjs',body:capture.body.toString()+'//# sourceMappingURL=x.map',readSource:r.readSource}),/ambiguous sourceMappingURL/);
 await assert.rejects(bindHydroSource({url:origin+'/x.mjs',body:'x\n//# sourceMappingURL=data:application/json;base64,@@@',readSource:r.readSource}),/inline map/);
 await assert.rejects(bindHydroSource({url:origin+'/x.mjs',body:served({...sourceMap('x.mjs','export const x=1;'),sources:Array(2049).fill('x.mjs'),sourcesContent:Array(2049).fill('')}).body,readSource:r.readSource}),/structure/);
});

test('actual installed Vite .mjs, TypeScript and HTML-proxy responses bind to fixture originals',async()=>{
 const {createServer}=await import('vite'),root=await mkdtemp(join(tmpdir(),'hydrofest-source-map-'));
 const originals={
  'entry.mjs':"import {n} from './dep.mjs';\nexport const x=n;\nexport const dev=import.meta.env.DEV;\n",
  'dep.mjs':'export const n=7;\n',
  'typed.ts':"import {n} from './dep.mjs';\nexport const x:number=n;\n",
  'index.html':'<!doctype html><title>Source fixture</title><script type="module">\nconst mod=await import(\'./entry.mjs\');\nglobalThis.fixture=mod.x;\n</script>'
 };
 let server;
 try{
  await Promise.all(Object.entries(originals).map(([file,body])=>writeFile(join(root,file),body)));
  server=await createServer({configFile:false,root,logLevel:'silent',server:{host:'127.0.0.1',port:0,strictPort:false},optimizeDeps:{noDiscovery:true,include:[]}});await server.listen();
  const base='http://127.0.0.1:'+server.httpServer.address().port;
  const html=await(await fetch(base+'/index.html')).text(),proxy=/src="([^"]+html-proxy[^"]+)"/.exec(html)?.[1];assert.ok(proxy,'Vite must emit an HTML module proxy');
  const r=reader(originals),captures=[];
  for(const relative of ['/entry.mjs','/typed.ts',proxy]){
   const url=new URL(relative,base).href,response=await fetch(url);assert.equal(response.status,200);assert.ok(isHydroScriptResponse(url,response.headers.get('content-type')));
   const body=Buffer.from(await response.arrayBuffer()),result=await bindHydroSource({url,body,readSource:r.readSource});assert.equal(result.bindingStatus,'git-bound');assert.equal(result.bodySha256,hash(body));captures.push(result);
  }
  assert.ok(captures[0].transforms.some(t=>t.kind==='import-specifier'));assert.ok(captures[0].transforms.some(t=>t.kind==='vite-env-prefix'));
  assert.equal(captures[1].sources[0].binding,'byte-identical-map-source');assert.equal(captures[2].sources[0].file,'index.html');
 }finally{if(server)await server.close();await rm(root,{recursive:true,force:true});}
});
