import {readFile,readdir,lstat,unlink} from 'node:fs/promises';
import {resolve,join,extname} from 'node:path';
import {createHash} from 'node:crypto';
import {atomicGameAsset} from './atomic-game-asset.mjs';

// Exact, reviewed runtime literals in the refined app only. Do not generalize
// to arbitrary filenames or rewrite logical track IDs/labels. Distinct query
// suffixes retain distinct URL identities (routeAudioSrc compares them).
export const refinedAudioAliases=Object.freeze([
 ['LottoMind Vault 174.mp3','lottomind-startup.mp3','vault174',2],
 ['miracle-gold-reset.mp3','lottomind-startup.mp3','goldReset',2],
 ['lottomind-vault-174-user.mp3','lottomind-startup.mp3','userVault174',1],
 ['LottoMind Rainfield.mp3','lottomind-frequency.mp3','rain',2],
 ['lucky-frequency-sessions.mp3','lottomind-frequency.mp3','lucky',2],
 ['lottomind-frequency-user.mp3','lottomind-frequency.mp3','userFrequency',1],
 ['lottomind-rainfield-user.mp3','lottomind-frequency.mp3','userRainfield',1],
 ['digital-static.mp3','detroit-rain-432.mp3','digitalStatic',2],
].map(Object.freeze));
const tick=String.fromCharCode(96),baseToken='$'+'{BASE}/audio/';
export const refinedAudioLiteral=(name,query='')=>tick+baseToken+encodeURIComponent(name)+query+tick;
const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');
const textExt=new Set(['.js','.mjs','.cjs','.html','.css','.json','.svg','.xml','.txt','.md','.webmanifest','.ts','.tsx','.jsx','.map','.htm']);
const hasName=(text,name)=>{
 const lower=text.toLowerCase();
 return lower.includes(name.toLowerCase())||lower.includes(encodeURIComponent(name).toLowerCase());
};
async function* files(dir){
 for(const entry of await readdir(dir,{withFileTypes:true})){
  const path=join(dir,entry.name);
  if(entry.isDirectory())yield* files(path);
  else if(entry.isFile())yield path;
  else throw Error('Unexpected non-file in Pages artifact: '+path);
 }
}
async function ordinaryBytes(path){
 const info=await lstat(path).catch(error=>{if(error.code==='ENOENT')return null;throw error;});
 return info?.isFile()?readFile(path):null;
}

// Operates only on the disposable assembly output, not source or standalone
// builds. All candidate bytes and reference coverage are checked before edits.
// A changed asset, unexpected reference or missing file retains that alias.
export async function shareRefinedAudioPages(root){
 const site=resolve(root),app=resolve(site,'lotto mind refined','app.js');
 const audio=resolve(site,'lotto mind refined','audio');
 const original=await readFile(app);
 const input=original.toString('utf8');
 if(!Buffer.from(input).equals(original))throw Error('Refined app is not exact UTF-8');
 const external=new Set();
 for await(const path of files(site)){
  if(path===app||!textExt.has(extname(path).toLowerCase()))continue;
  const text=await readFile(path,'utf8');
  for(const [name] of refinedAudioAliases)if(hasName(text,name))external.add(name);
 }
 const plan=[],skipped=[];
 let output=input;
 for(const [name,canonical,id,expected] of refinedAudioAliases){
  const before=refinedAudioLiteral(name),after=refinedAudioLiteral(canonical,'?lm-track='+id);
  const remainder=input.split(before);
  const count=remainder.length-1;
  if(count!==expected||hasName(remainder.join(''),name)||external.has(name)){
   skipped.push({name,reason:'unqualified-reference',count,expected});continue;
  }
  if(input.includes(after)) {skipped.push({name,reason:'alias-identity-already-used'});continue;}
  const path=resolve(audio,name),target=resolve(audio,canonical);
  const [bytes,canonicalBytes]=await Promise.all([ordinaryBytes(path),ordinaryBytes(target)]);
  if(!bytes||!canonicalBytes||!bytes.equals(canonicalBytes)){
   skipped.push({name,reason:'missing-or-different-bytes'});continue;
  }
  output=output.replaceAll(before,after);
  plan.push({path,name,canonical,id,bytes:bytes.length,sha256:sha256(bytes),references:count});
 }
 if(plan.length){
  const encoded=Buffer.from(output);
  // Recheck all planned pairs before removing any artifact media.
  for(const p of plan){
   const [a,b]=await Promise.all([ordinaryBytes(p.path),ordinaryBytes(resolve(audio,p.canonical))]);
   if(!a||!b||!a.equals(b)||a.length!==p.bytes||sha256(a)!==p.sha256)throw Error('Refined audio changed during assembly: '+p.name);
   if(hasName(output,p.name))throw Error('Refined alias still referenced: '+p.name);
  }
  await atomicGameAsset(app,encoded);
  for(const p of plan)await unlink(p.path);
 }
 const saved=plan.reduce((sum,p)=>sum+p.bytes,0)+original.length-Buffer.byteLength(output);
 const shared=plan.map(({path,...receipt})=>receipt);
 console.log('Shared '+shared.length+' exact refined audio aliases: '+(saved/1048576).toFixed(2)+' MiB; '+skipped.length+' retained.');
 return {saved,files:shared.length,shared,skipped};
}
