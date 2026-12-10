import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
const manifest=JSON.parse(await readFile(new URL('./ultra-texture-receipts.json',import.meta.url),'utf8'));
export const ultraTextureFiles=Object.freeze(manifest.files);
function dimensions(buffer){
 if(buffer.toString('ascii',0,4)!=='RIFF'||buffer.toString('ascii',8,12)!=='WEBP')throw Error('Not WebP');
 for(let offset=12;offset+8<=buffer.length;){
  const tag=buffer.toString('ascii',offset,offset+4),size=buffer.readUInt32LE(offset+4),p=offset+8;
  if(p+size>buffer.length)throw Error('Truncated WebP');
  if(tag==='VP8X'&&size>=10)return [buffer.readUIntLE(p+4,3)+1,buffer.readUIntLE(p+7,3)+1];
  if(tag==='VP8 '&&size>=10)return [buffer.readUInt16LE(p+6)&0x3fff,buffer.readUInt16LE(p+8)&0x3fff];
  if(tag==='VP8L'&&size>=5){const bits=buffer.readUInt32LE(p+1);return [(bits&0x3fff)+1,((bits>>>14)&0x3fff)+1];}
  offset=p+size+(size%2);
 }
 throw Error('Missing WebP dimensions');
}
export function verifyUltraTexture(bytes,record){
 if(bytes.length!==record.bytes||createHash('sha256').update(bytes).digest('hex')!==record.sha256)throw Error('Ultra texture digest mismatch: '+record.path);
 const [w,h]=dimensions(bytes);
 if(w!==record.width||h!==record.height)throw Error('Ultra texture dimensions mismatch: '+record.path);
 return bytes;
}
const pending=new Map();
export function getUltraTexture(record){
 if(!pending.has(record.path)){
  const task=(async()=>{
   // Prefer a checked-in/vendor-supplied copy when available. Otherwise use the
   // immutable confirmed source at BUILD time. Never fall back to arbitrary bytes.
   try{return verifyUltraTexture(await readFile(new URL('../public/'+record.path,import.meta.url)),record);}
   catch(error){if(error?.code!=='ENOENT')throw error;}
   const response=await fetch(record.url,{redirect:'error',signal:AbortSignal.timeout(30000)});
   if(!response.ok)throw Error('Ultra texture source unavailable: '+record.path+' ('+response.status+')');
   const size=Number(response.headers.get('content-length'));
   if(size&&size!==record.bytes)throw Error('Ultra texture source length mismatch');
   return verifyUltraTexture(Buffer.from(await response.arrayBuffer()),record);
  })();
  pending.set(record.path,task);
  void task.catch(()=>{if(pending.get(record.path)===task)pending.delete(record.path);});
 }
 return pending.get(record.path);
}
export async function publishUltraTextures(dist,seen){
 // The explicit runtime asset manifest includes exactly the verified additions.
 for(const record of ultraTextureFiles){
  const target=path.resolve(dist,record.path);
  if(!target.startsWith(path.resolve(dist)+path.sep))throw Error('Ultra texture path outside dist');
  const bytes=await getUltraTexture(record);
  await mkdir(path.dirname(target),{recursive:true});await writeFile(target,bytes);
  seen.add(record.path);
 }
}
export function ultraTextureDevMiddleware(server){
 server.middlewares.use((req,res,next)=>{
  const pathname=new URL(req.url??'/','http://localhost').pathname;
  const record=ultraTextureFiles.find(r=>pathname==='/'+r.path);
  if(!record)return next();
  if(req.method!=='GET'&&req.method!=='HEAD'){res.statusCode=405;res.end();return;}
  void getUltraTexture(record).then(bytes=>{
   res.setHeader('Content-Type','image/webp');res.setHeader('Content-Length',bytes.length);
   res.end(req.method==='HEAD'?undefined:bytes);
  },error=>{server.config.logger.error(String(error));res.statusCode=503;res.end('Verified Ultra asset unavailable');});
 });
}
