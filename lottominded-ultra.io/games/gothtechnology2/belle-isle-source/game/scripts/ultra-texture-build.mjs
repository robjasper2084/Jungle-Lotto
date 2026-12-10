import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {unzipSync} from 'fflate';
const manifest=JSON.parse(await readFile(new URL('./ultra-texture-receipts.json',import.meta.url),'utf8'));
export const ultraTextureFiles=Object.freeze(manifest.files);
const ktx2Signature=Buffer.from('ab4b5458203230bb0d0a1a0a','hex');
function digest(bytes,record){
 if(bytes.length!==record.bytes||createHash('sha256').update(bytes).digest('hex')!==record.sha256)throw Error('Ultra texture digest mismatch: '+(record.path??record.filename));
 return bytes;
}
export function verifyUltraTexture(bytes,record){
 digest(bytes,record);
 if(bytes.length<80||!bytes.subarray(0,12).equals(ktx2Signature))throw Error('Not KTX2: '+record.filename);
 const fields=Array.from({length:9},(_,i)=>bytes.readUInt32LE(12+i*4));
 const [format,typeSize,width,height,depth,layers,faces,levels,supercompression]=fields;
 if(format!==0||typeSize!==1||width!==record.width||height!==record.height||depth!==0||layers!==0||faces!==1||levels!==record.levels||supercompression!==1||levels!==Math.floor(Math.log2(Math.max(width,height)))+1)throw Error('Unexpected ETC1S KTX2 layout: '+record.filename);
 const dfd=bytes.readUInt32LE(48),dfdLength=bytes.readUInt32LE(52);
 if(dfd<80+levels*24||dfdLength<16||dfd+dfdLength>bytes.length||bytes[dfd+14]!==2)throw Error('Expected sRGB KTX2 descriptor: '+record.filename);
 for(let i=0;i<levels;i++){
  const offset=bytes.readBigUInt64LE(80+i*24),length=bytes.readBigUInt64LE(88+i*24);
  if(length===0n||offset+length>BigInt(bytes.length))throw Error('Invalid KTX2 mip range: '+record.filename);
 }
 return bytes;
}
let archiveTask;
function getArchive(){
 if(!archiveTask){
  const task=(async()=>{
   const receipt=manifest.archive,response=await fetch(receipt.url,{redirect:'error',signal:AbortSignal.timeout(30000)});
   if(!response.ok)throw Error('Verified Ultra KTX2 archive unavailable ('+response.status+')');
   const size=Number(response.headers.get('content-length'));
   if(size&&size!==receipt.bytes)throw Error('Ultra archive length mismatch');
   const bytes=digest(Buffer.from(await response.arrayBuffer()),receipt);
   const files=unzipSync(bytes);
   if(Object.keys(files).length!==ultraTextureFiles.length||ultraTextureFiles.some(r=>!Object.hasOwn(files,r.filename)))throw Error('Unexpected Ultra archive inventory');
   return new Map(ultraTextureFiles.map(r=>[r.filename,verifyUltraTexture(Buffer.from(files[r.filename]),r)]));
  })();
  archiveTask=task;void task.catch(()=>{if(archiveTask===task)archiveTask=undefined;});
 }
 return archiveTask;
}
const pending=new Map();
export function getUltraTexture(record){
 if(!pending.has(record.path)){
  const task=(async()=>{
   try{return verifyUltraTexture(await readFile(new URL('../public/'+record.path,import.meta.url)),record);}
   catch(error){if(error?.code!=='ENOENT')throw error;}
   return (await getArchive()).get(record.filename);
  })();
  pending.set(record.path,task);void task.catch(()=>{if(pending.get(record.path)===task)pending.delete(record.path);});
 }
 return pending.get(record.path);
}
export async function publishUltraTextures(dist,seen){
 for(const record of ultraTextureFiles){
  const target=path.resolve(dist,record.path);
  if(!target.startsWith(path.resolve(dist)+path.sep))throw Error('Ultra texture path outside dist');
  const bytes=await getUltraTexture(record);
  await mkdir(path.dirname(target),{recursive:true});await writeFile(target,bytes);seen.add(record.path);
 }
}
export function ultraTextureDevMiddleware(server){
 server.middlewares.use((req,res,next)=>{
  const pathname=new URL(req.url??'/','http://localhost').pathname,record=ultraTextureFiles.find(r=>pathname==='/'+r.path);
  if(!record)return next();
  if(req.method!=='GET'&&req.method!=='HEAD'){res.statusCode=405;res.end();return;}
  void getUltraTexture(record).then(bytes=>{
   res.setHeader('Content-Type','image/ktx2');res.setHeader('Content-Length',bytes.length);
   res.end(req.method==='HEAD'?undefined:bytes);
  },error=>{server.config.logger.error(String(error));res.statusCode=503;res.end('Verified Ultra asset unavailable');});
 });
}
