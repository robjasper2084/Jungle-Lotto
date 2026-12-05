/** Bounded, lossless native trace transport. Chrome's gzip bytes and the exact
 * decoded JSON are both retained; incomplete streams never become summaries. */
import assert from 'node:assert/strict';
import {createReadStream} from 'node:fs';
import {open,rename} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createGunzip} from 'node:zlib';
import {resolve} from 'node:path';

export async function collectWildlifeTraceStream({read,close,output,limits,now=()=>performance.now()}){
 const partialName='browser-trace.partial.json.gz',rawName='browser-trace.json.gz';
 const decodedPartialName='browser-trace.partial.json',decodedName='browser-trace.json';
 const receipt={compression:'gzip',bytes:0,sha256:null,eof:false,complete:false,file:null,partialFile:partialName,
  decoded:{bytes:0,sha256:null,complete:false,file:null,partialFile:null,limitBytes:limits.maxDecodedBytes}};
 const fail=error=>{error.traceTransfer=receipt;throw error;};
 const hash=createHash('sha256');let file,failure;
 try{
  file=await open(resolve(output,partialName),'w');
  const deadline=now()+limits.readMs;
  while(!receipt.eof){
   const remaining=deadline-now();assert(remaining>0,'Native trace stream exceeded its read deadline');
   const chunk=await read({size:1024*1024,timeoutMs:Math.min(15000,remaining)});
   assert.equal(typeof chunk.data,'string','Native trace stream returned malformed data');
   const data=Buffer.from(chunk.data,chunk.base64Encoded?'base64':'utf8');
   assert(receipt.bytes+data.length<=limits.maxBytes,'Native compressed trace exceeded the bounded artifact size; partial raw bytes retained');
   await file.writeFile(data);hash.update(data);receipt.bytes+=data.length;receipt.eof=chunk.eof===true;
  }
 }catch(error){failure=error;}
 finally{
  try{await file?.close();}catch(error){failure??=error;}
  try{await close();}catch(error){failure??=error;}
  receipt.sha256=hash.digest('hex');
 }
 if(failure)fail(failure);
 try{
  await rename(resolve(output,partialName),resolve(output,rawName));receipt.file=rawName;receipt.partialFile=null;
  receipt.decoded.partialFile=decodedPartialName;
  file=await open(resolve(output,decodedPartialName),'w');
 }catch(error){fail(error);}
 const decodedHash=createHash('sha256'),sourceHash=createHash('sha256');let sourceBytes=0;
 const source=createReadStream(resolve(output,rawName),{highWaterMark:1024*1024});
 const unzip=createGunzip({chunkSize:1024*1024}),deadline=now()+limits.readMs;
 const decodeDeadlineError=()=>Error('Native trace decode exceeded its bounded deadline');
 const timer=setTimeout(()=>{failure??=decodeDeadlineError();source.destroy(failure);unzip.destroy(failure);},limits.readMs);
 source.on('data',chunk=>{sourceHash.update(chunk);sourceBytes+=chunk.length;});
 source.on('error',error=>unzip.destroy(error));
 source.pipe(unzip);
 try{
  for await(const chunk of unzip){
   assert(now()<deadline,'Native trace decode exceeded its bounded deadline');
   assert(receipt.decoded.bytes+chunk.length<=limits.maxDecodedBytes,'Native decoded trace exceeded the bounded artifact size; raw gzip and partial JSON retained');
   await file.writeFile(chunk);decodedHash.update(chunk);receipt.decoded.bytes+=chunk.length;
  }
  assert(now()<deadline,'Native trace decode exceeded its bounded deadline');
  assert.equal(sourceBytes,receipt.bytes,'Raw compressed trace changed before decoding');
  assert.equal(sourceHash.digest('hex'),receipt.sha256,'Raw compressed trace changed before decoding');
 }catch(error){failure??=error;}
 finally{
  clearTimeout(timer);
  source.destroy();unzip.destroy();
  try{await file.close();}catch(error){failure??=error;}
  receipt.decoded.sha256=decodedHash.digest('hex');
 }
 if(now()>=deadline)failure??=decodeDeadlineError();
 if(failure)fail(failure);
 try{
  await rename(resolve(output,decodedPartialName),resolve(output,decodedName));
  receipt.decoded.file=decodedName;receipt.decoded.partialFile=null;receipt.decoded.complete=true;receipt.complete=true;
 }catch(error){fail(error);}
 return receipt;
}
