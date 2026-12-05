import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {shareRefinedAudioPages,refinedAudioAliases,refinedAudioLiteral} from './share-refined-audio-pages.mjs';
async function fixture(){
 const root=await mkdtemp(join(tmpdir(),'refined-audio-pages-'));
 const dir=join(root,'lotto mind refined'),audio=join(dir,'audio'),app=join(dir,'app.js');
 await mkdir(audio,{recursive:true});
 let text='';
 for(const [name,canonical,,count] of refinedAudioAliases){
  const bytes=Buffer.from('exact bytes for '+canonical+' '.repeat(512));
  await writeFile(join(audio,name),bytes);
  await writeFile(join(audio,canonical),bytes);
  for(let i=0;i<count;i++)text+=refinedAudioLiteral(name)+';\n';
 }
 await writeFile(app,text);await writeFile(join(root,'unrelated.js'),'unchanged');
 return{root,audio,app,text};
}
const hash=b=>createHash('sha256').update(b).digest('hex');
test('byte-identical aliases share canonical media; every logical URL remains distinct and savings include script growth',async()=>{
 const f=await fixture();
 try{
  const result=await shareRefinedAudioPages(f.root),output=await readFile(f.app,'utf8');
  assert.equal(result.files,8);assert.deepEqual(result.skipped,[]);
  assert.equal(new Set(result.shared.map(p=>p.id)).size,8);
  let removed=0;
  for(const [name,canonical,id,count] of refinedAudioAliases){
   const bytes=await readFile(join(f.audio,canonical)),receipt=result.shared.find(p=>p.name===name);
   assert.equal(receipt.sha256,hash(bytes));assert.equal(receipt.bytes,bytes.length);removed+=bytes.length;
   assert.equal(output.split(refinedAudioLiteral(canonical,'?lm-track='+id)).length-1,count);
   await assert.rejects(readFile(join(f.audio,name)),{code:'ENOENT'});
  }
  assert.equal(result.saved,removed+Buffer.byteLength(f.text)-Buffer.byteLength(output));
  assert.equal(await readFile(join(f.root,'unrelated.js'),'utf8'),'unchanged');
 }finally{await rm(f.root,{recursive:true,force:true});}
});
test('changed bytes and missing canonical keep original alias and references',async()=>{
 const f=await fixture();try{
  await writeFile(join(f.audio,'miracle-gold-reset.mp3'),'different bytes');
  await rm(join(f.audio,'detroit-rain-432.mp3'));
  const result=await shareRefinedAudioPages(f.root),output=await readFile(f.app,'utf8');
  assert.equal(result.files,6);
  for(const name of ['miracle-gold-reset.mp3','digital-static.mp3']){
   assert.ok(output.includes(refinedAudioLiteral(name)));assert.ok(await readFile(join(f.audio,name)));
   assert.equal(result.skipped.find(x=>x.name===name).reason,'missing-or-different-bytes');
  }
  assert.equal(await readFile(join(f.audio,'miracle-gold-reset.mp3'),'utf8'),'different bytes');
 }finally{await rm(f.root,{recursive:true,force:true});}
});
test('an additional app literal or external encoded reference prevents retirement',async()=>{
 const f=await fixture();try{
  await writeFile(f.app,f.text+'const extra='+refinedAudioLiteral('miracle-gold-reset.mp3')+';\n');
  await writeFile(join(f.root,'extra.html'),'<audio src="LottoMind%20Vault%20174.mp3"></audio>');
  const result=await shareRefinedAudioPages(f.root),output=await readFile(f.app,'utf8');
  assert.equal(result.files,6);
  for(const name of ['miracle-gold-reset.mp3','LottoMind Vault 174.mp3']){
   assert.ok(output.includes(refinedAudioLiteral(name)));assert.ok(await readFile(join(f.audio,name)));
   assert.equal(result.skipped.find(x=>x.name===name).reason,'unqualified-reference');
  }
 }finally{await rm(f.root,{recursive:true,force:true});}
});
test('new spelling outside the reviewed template literal is not silently rewritten',async()=>{
 const f=await fixture();try{
  await writeFile(f.app,f.text+'const extra="/audio/lottomind-frequency-user.mp3";\n');
  const result=await shareRefinedAudioPages(f.root);
  assert.equal(result.files,7);assert.ok(await readFile(join(f.audio,'lottomind-frequency-user.mp3')));
  assert.ok((await readFile(f.app,'utf8')).includes('const extra="/audio/lottomind-frequency-user.mp3";'));
 }finally{await rm(f.root,{recursive:true,force:true});}
});
