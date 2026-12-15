import test from 'node:test';
import assert from 'node:assert/strict';
import {createLegacyOracle,legacyTokens,legacyPlan,measurePackagedFiles} from './pages-reference-audit.mjs';
import {scanReferenceTokens} from './pages-reference-scan.mjs';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

test('independent bounded oracle matches exact joined legacy corpus and scanner across small block seams',async()=>{
 let seed=987;const rand=n=>(seed=(Math.imul(seed,1664525)+1013904223)>>>0)%n;
 const letters=['a','B','Σ','Ο','İ','\n','😀',' ','é','%','\u0307','\ud83d','\ude00'];
 const gen=n=>Array.from({length:n},()=>letters[rand(letters.length)]).join('');
 for(let i=0;i<1000;i++){
  const texts=Array.from({length:rand(8)},()=>gen(rand(45))),corpus=texts.join('\n').toLowerCase();
  const tokens=['','\n','ς','σ','😀',...Array.from({length:20},()=>gen(rand(9)).toLowerCase())];
  for(let j=0;j<10;j++){const start=rand(corpus.length+1);tokens.push(corpus.slice(start,start+rand(20)));}
  const expected=[...new Set(tokens.filter(t=>corpus.includes(t)))].sort();
  const oracle=createLegacyOracle(tokens,1+rand(20));for(const text of texts)oracle.push(text);
  assert.deepEqual([...oracle.finish()].sort(),expected);
  assert.deepEqual([...await scanReferenceTokens(tokens,texts)].sort(),expected);
 }
});
test('legacy media decisions preserve threshold, path order, duplicates and URI basename',()=>{
 const files=['index.html','one/Red & Blue.MP4','two/Red & Blue.MP4','small.gif','large.gif','large.gif'];
 const sizes=new Map(files.slice(1).map(f=>[f,f==='small.gif'?262144:262145]));
 const oracle=createLegacyOracle(files.slice(1).flatMap(legacyTokens),3);oracle.push('xRED%20%26%20BLUE.MP4x');
 assert.deepEqual(legacyPlan(files,sizes,oracle.finish()),{includedFiles:files.slice(0,4),omittedFiles:['large.gif','large.gif'],omittedBytes:524290});
});
test('actual byte measurement includes every nested regular file',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'pages-bytes-'));
 try{await mkdir(join(dir,'nested'));await writeFile(join(dir,'manifest.json'),'abc');await writeFile(join(dir,'nested','file'),Buffer.alloc(9));assert.deepEqual(await measurePackagedFiles(dir),{bytes:12,files:2});}
 finally{await rm(dir,{recursive:true,force:true});}
});
