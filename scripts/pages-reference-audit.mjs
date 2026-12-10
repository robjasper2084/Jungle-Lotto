import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {readdir,stat,writeFile} from 'node:fs/promises';
import {basename,extname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

// Independent oracle: original String.includes on bounded joined blocks,
// not the production automaton. LF breaks Unicode lowercase context.
export function legacyTokens(file){
 const lower=file.toLowerCase(),name=basename(file).toLowerCase();
 return [lower,encodeURI(lower).toLowerCase(),name,encodeURIComponent(name).toLowerCase()];
}
export function createLegacyOracle(tokens,blockLimit=8*1024*1024){
 assert.ok(Number.isSafeInteger(blockLimit)&&blockLimit>0);
 const unique=[...new Set(tokens)],remaining=new Set(unique),found=new Set();
 if(remaining.delete(''))found.add('');
 const overlap=Math.max(0,unique.reduce((n,t)=>Math.max(n,t.length),0)-1);
 let pending=[],units=0,suffix='',seen=false,done=false;
 function consume(lower){
  for(let i=0;i<lower.length;i+=blockLimit){
   const window=suffix+lower.slice(i,i+blockLimit);
   for(const token of remaining)if(window.includes(token)){remaining.delete(token);found.add(token);}
   suffix=overlap?window.slice(-overlap):'';
  }
 }
 function flush(){
  if(!pending.length)return;
  if(seen)consume('\n');
  // Match the original join/lowercase exactly within each block.
  consume(pending.join('\n').toLowerCase());
  pending=[];units=0;seen=true;
 }
 return {
  push(text){
   assert.ok(!done,'Oracle already finished');
   if(pending.length&&units+1+text.length>blockLimit)flush();
   units+=(pending.length?1:0)+text.length;pending.push(text);
   if(units>=blockLimit)flush();
  },
  finish(){if(!done){flush();done=true;}return new Set(found);}
 };
}
const mediaExt=new Set(['.aac','.avif','.gif','.jpeg','.jpg','.m4a','.m4v','.mov','.mp3','.mp4','.ogg','.png','.wav','.webm','.webp']);
const textExt=new Set(['.cjs','.css','.html','.js','.json','.md','.mjs','.svg','.txt','.webmanifest','.xml']);
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim();
export function legacyPlan(files,sizes,found){
 const includedFiles=[],omittedFiles=[];let omittedBytes=0;
 for(const file of files){
  if(!mediaExt.has(extname(file).toLowerCase())){includedFiles.push(file);continue;}
  const size=sizes.get(file);assert.ok(Number.isSafeInteger(size)&&size>=0,'Missing original size: '+file);
  if(size<=256*1024||legacyTokens(file).some(t=>found.has(t)))includedFiles.push(file);
  else{omittedFiles.push(file);omittedBytes+=size;}
 }
 return {includedFiles,omittedFiles,omittedBytes};
}
export function createReferenceAudit(files,referenceFiles,output){
 const media=files.filter(f=>mediaExt.has(extname(f).toLowerCase()));
 const expectedRefs=referenceFiles.filter(f=>textExt.has(extname(f).toLowerCase()));
 const oracle=createLegacyOracle(media.flatMap(legacyTokens));
 const refs=[],sizes=new Map();
 return {
  push(file,text){
   assert.equal(file,expectedRefs[refs.length],'Reference scope/order changed');
   refs.push({file,codeUnits:text.length,decodedUtf16Sha256:createHash('sha256').update(text,'utf16le').digest('hex')});
   oracle.push(text);
  },
  size(file,bytes){assert.ok(mediaExt.has(extname(file).toLowerCase()));sizes.set(file,bytes);},
  async verify(actual,matched){
   const found=oracle.finish(),expected=legacyPlan(files,sizes,found);
   const actualTokens=[...matched].sort(),expectedTokens=[...found].sort();
   const missing=expectedTokens.filter(t=>!matched.has(t)),extra=actualTokens.filter(t=>!found.has(t));
   const passed=refs.length===expectedRefs.length&&missing.length===0&&extra.length===0&&
    JSON.stringify(expected)===JSON.stringify(actual);
   const receipt={version:1,kind:'actual-pages-media-selection',passed,head:git('rev-parse','HEAD'),tree:git('rev-parse','HEAD^{tree}'),
    sourceFiles:files.length,referenceFiles:refs.length,expectedReferenceFiles:expectedRefs.length,mediaFiles:media.length,
    referenceCodeUnits:refs.reduce((n,r)=>n+r.codeUnits,Math.max(0,refs.length-1)),
    sourceInventorySha256:digest(files),referenceInventorySha256:digest(refs),mediaSizes:[...sizes],references:refs,
    actualTokens,expectedTokens,missing,extra,actual,expected,
    actualPlanSha256:digest(actual),legacyPlanSha256:digest(expected)};
   await writeFile(output,JSON.stringify(receipt,null,2)+'\n');
   assert.ok(passed,'Actual Pages inventory differs from legacy selection');
   console.log(JSON.stringify({kind:receipt.kind,passed,head:receipt.head,referenceFiles:refs.length,referenceCodeUnits:receipt.referenceCodeUnits,
    mediaFiles:media.length,included:actual.includedFiles.length,omitted:actual.omittedFiles.length,omittedBytes:actual.omittedBytes,planSha256:receipt.actualPlanSha256}));
  }
 };
}
export async function measurePackagedFiles(root){
 let bytes=0,files=0;
 async function visit(dir){
  for(const entry of await readdir(dir,{withFileTypes:true})){
   const path=resolve(dir,entry.name);
   if(entry.isDirectory())await visit(path);
   else{assert.ok(entry.isFile(),'Unexpected nonregular packaged path: '+path);bytes+=(await stat(path)).size;files++;}
  }
 }
 await visit(root);return {bytes,files};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const [root,output]=process.argv.slice(2);assert.ok(root&&output,'Expected packaged directory and receipt path');
 const size=await measurePackagedFiles(resolve(root)),limit=1024*1024*1024;
 const receipt={kind:'actual-pages-file-bytes',head:git('rev-parse','HEAD'),...size,limit,passed:size.bytes<=limit};
 await writeFile(output,JSON.stringify(receipt,null,2)+'\n');
 console.log(JSON.stringify(receipt));assert.ok(receipt.passed,'Actual packaged files exceed the original 1024 MiB limit');
}
