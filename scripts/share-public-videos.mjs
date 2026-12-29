// Lossless Pages-only relocation of two explicitly referenced public videos.
// Editable source bytes are retained; GitHub serves the same immutable Git blobs.
import {createHash,randomUUID} from 'node:crypto';
import {readFile,readdir,rename,unlink,writeFile} from 'node:fs/promises';
import {basename,extname,resolve,sep} from 'node:path';

const product='lottominded-ultra.io';
const pinnedCommit='828a7291d436c5bcc9923eac10212e5f7af8c835';
export const PUBLIC_VIDEO_SOURCE='https://raw.githubusercontent.com/robjasper2084/Jungle-Lotto/'+pinnedCommit+'/'+product+'/';
export const PUBLIC_VIDEO_PINS=Object.freeze([
 Object.freeze({
  path:'assets/merch/lottomind-merch-commercial-20260716.mp4',
  gitBlob:'cad97dbc7f0c1ca1b83667b6c037e5e24f7c565d',
  loaders:['assets/js/lm-commercial-gate.js'],
 }),
 Object.freeze({
  path:'assets/video/lottomind-refined-commercial-20260716.mp4',
  gitBlob:'3ad0da039597bbf889ceede159173095bdc6535e',
  loaders:['index.html','memberships.html'],
 }),
]);
const textExt=new Set(['.html','.js','.mjs','.css','.json','.webmanifest','.svg']);
const blobId=bytes=>createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
async function* publishedText(directory) {
 for(const entry of await readdir(directory,{withFileTypes:true})){
  const path=resolve(directory,entry.name);
  if(entry.isSymbolicLink())throw Error('Symlink in Pages video scan: '+path);
  if(entry.isDirectory())yield* publishedText(path);
  else if(entry.isFile()&&textExt.has(extname(entry.name).toLowerCase()))yield path;
 }
}
function inside(directory,path) {
 const file=resolve(directory,path);
 if(!file.startsWith(resolve(directory)+sep))throw Error('Unsafe Pages public video path: '+path);
 return file;
}

/** Pin original bytes and all runtime references before touching the artifact.
 * This rewrites only Pages copies; original source and standalone builds remain.
 */
export async function sharePublicVideos(outputRoot,pins=PUBLIC_VIDEO_PINS,source=PUBLIC_VIDEO_SOURCE) {
 const productRoot=resolve(outputRoot,product),plans=[];
 if(!source.startsWith('https://raw.githubusercontent.com/robjasper2084/Jungle-Lotto/'))throw Error('Immutable first-party video URL required');
 for(const pin of pins){
  if(!/^assets\/(?:merch|video)\/[a-z0-9-]+\.mp4$/.test(pin.path)||!/^[a-f0-9]{40}$/.test(pin.gitBlob)||!pin.loaders?.length)
   throw Error('Invalid public video pin');
  const file=inside(productRoot,pin.path),bytes=await readFile(file);
  if(blobId(bytes)!==pin.gitBlob)throw Error('Pinned public video bytes changed: '+pin.path);
  const name=basename(pin.path),from='./'+pin.path,to=source+pin.path;
  if(!to.startsWith(source)||!to.endsWith('/'+pin.path))throw Error('Invalid public video destination');
  plans.push({pin,file,name,from,to,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),touched:new Set()});
 }
 const edits=[];
 for await(const path of publishedText(productRoot)){
  const input=await readFile(path,'utf8');let output=input;
  for(const plan of plans){
   // An unrecognized URL form could survive deletion and break a page.
   const unmatched=output.split(plan.from).join('');
   if(unmatched.includes(plan.name))throw Error('Unreviewed public video reference: '+path+' -> '+plan.name);
   if(output.includes(plan.from)){
    plan.touched.add(path);output=output.replaceAll(plan.from,plan.to);
   }
  }
  if(output!==input)edits.push({path,input,output});
 }
 for(const plan of plans)for(const loader of plan.pin.loaders){
  if(!plan.touched.has(inside(productRoot,loader)))
   throw Error('Required public video loader missing: '+loader+' -> '+plan.name);
 }
 const names=new Set();
 for(const plan of plans){
  if(names.has(plan.file))throw Error('Duplicate public video pin: '+plan.name);
  names.add(plan.file);
 }
 // All edits are validated before the first mutation. Failures keep source
 // files and prevent artifact publication; no fallback to changed media bytes.
 for(const edit of edits){
  const temp=edit.path+'.'+randomUUID()+'.tmp';
  await writeFile(temp,edit.output,{flag:'wx'});
  await rename(temp,edit.path);
 }
 for(const plan of plans)await unlink(plan.file);
 const saved=plans.reduce((n,p)=>n+p.bytes,0)-
   edits.reduce((n,e)=>n+Buffer.byteLength(e.output)-Buffer.byteLength(e.input),0);
 console.log('Shared '+plans.length+' exact pinned public videos; saved '+(saved/1048576).toFixed(1)+' MiB.');
 return {saved,files:plans.length,source,assets:plans.map(p=>({path:p.pin.path,gitBlob:p.pin.gitBlob,sha256:p.sha256,bytes:p.bytes}))};
}
