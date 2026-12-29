import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtemp,mkdir,readFile,rm,stat,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve} from 'node:path';
import {sharePublicVideos} from './share-public-videos.mjs';

const url='https://raw.githubusercontent.com/robjasper2084/Jungle-Lotto/'+'a'.repeat(40)+'/lottominded-ultra.io/';
const blob=bytes=>createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
const a='assets/merch/merch.mp4',b='assets/video/home.mp4';
async function fixture(t){
 const root=await mkdtemp(resolve(tmpdir(),'pages-public-videos-'));
 t.after(()=>rm(root,{recursive:true,force:true}));
 const product=resolve(root,'lottominded-ultra.io');
 const files=[a,b,'assets/js/lm-commercial-gate.js','index.html','memberships.html'];
 for(const path of files)await mkdir(resolve(product,path,'..'),{recursive:true});
 const left=Buffer.alloc(9*1024,1),right=Buffer.alloc(8*1024,2);
 await writeFile(resolve(product,a),left);await writeFile(resolve(product,b),right);
 await writeFile(resolve(product,'assets/js/lm-commercial-gate.js'),'let video="./'+a+'";');
 await writeFile(resolve(product,'index.html'),'<source data-src="./'+b+'">');
 await writeFile(resolve(product,'memberships.html'),'<source data-src="./'+b+'">');
 const pins=[
  {path:a,gitBlob:blob(left),loaders:['assets/js/lm-commercial-gate.js']},
  {path:b,gitBlob:blob(right),loaders:['index.html','memberships.html']},
 ];
 return {root,product,pins};
}
test('identical pinned source bytes remain available at immutable URLs',async t=>{
 const f=await fixture(t),result=await sharePublicVideos(f.root,f.pins,url);
 assert.equal(result.files,2);assert(result.saved>16*1024);
 assert.equal(result.assets.length,2);
 for(const pin of f.pins)await assert.rejects(stat(resolve(f.product,pin.path)),{code:'ENOENT'});
 for(const file of ['index.html','memberships.html','assets/js/lm-commercial-gate.js']){
  const text=await readFile(resolve(f.product,file),'utf8');
  assert(text.includes(url));
  assert(!text.includes('./assets/'));
 }
});
test('changed video blobs fail before any copied file or loader is touched',async t=>{
 const f=await fixture(t);
 await writeFile(resolve(f.product,b),'changed video bytes');
 await assert.rejects(sharePublicVideos(f.root,f.pins,url),/Pinned public video bytes changed/);
 assert((await stat(resolve(f.product,a))).isFile());
 assert.equal(await readFile(resolve(f.product,'index.html'),'utf8'),'<source data-src="./'+b+'">');
});
test('missing mandatory loader fails before any artifact mutation',async t=>{
 const f=await fixture(t);
 await writeFile(resolve(f.product,'memberships.html'),'<body>No video</body>');
 await assert.rejects(sharePublicVideos(f.root,f.pins,url),/Required public video loader missing/);
 assert((await stat(resolve(f.product,a))).isFile());
 assert.equal(await readFile(resolve(f.product,'index.html'),'utf8'),'<source data-src="./'+b+'">');
});
test('unreviewed URL form blocks deployment rather than breaking a referenced video',async t=>{
 const f=await fixture(t);
 await writeFile(resolve(f.product,'extra.html'),'<source src="/assets/video/home.mp4">');
 await assert.rejects(sharePublicVideos(f.root,f.pins,url),/Unreviewed public video reference/);
 assert((await stat(resolve(f.product,b))).isFile());
 assert.equal(await readFile(resolve(f.product,'index.html'),'utf8'),'<source data-src="./'+b+'">');
});
