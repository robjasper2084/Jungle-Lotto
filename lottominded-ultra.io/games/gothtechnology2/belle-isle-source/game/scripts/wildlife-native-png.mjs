/** Lossless viewport capture only. This does not change game rendering or advance/freeze its state. */
import {createHash} from 'node:crypto';
import {writeFile} from 'node:fs/promises';
import {crc32,inflateSync} from 'node:zlib';

export const NATIVE_PNG_TIMEOUT_MS=180000;
export const NATIVE_PNG_FAST_PARAMETERS=Object.freeze({format:'png',fromSurface:true,captureBeyondViewport:false,optimizeForSpeed:true});
const signature=Buffer.from('89504e470d0a1a0a','hex');
const MAX_PNG_BYTES=128*1024*1024,MAX_RGBA_BYTES=128*1024*1024;
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const requireValue=(condition,message)=>{if(!condition)throw Error(message);};

/** Cheap live-capture validation. Full chunk/CRC/inflate validation belongs to the static proof. */
export function nativePngHeader(buffer,expected={}){
 requireValue(Buffer.isBuffer(buffer),'PNG capture did not return a Buffer');
 requireValue(buffer.length>=33&&buffer.length<=MAX_PNG_BYTES,'PNG byte length is invalid or exceeds the bound');
 requireValue(buffer.subarray(0,8).equals(signature),'Invalid PNG signature');
 requireValue(buffer.readUInt32BE(8)===13&&buffer.toString('ascii',12,16)==='IHDR','PNG must start with a 13-byte IHDR');
 requireValue(crc32(buffer.subarray(12,29))===buffer.readUInt32BE(29),'Invalid PNG IHDR CRC');
 const width=buffer.readUInt32BE(16),height=buffer.readUInt32BE(20),bitDepth=buffer[24],colorType=buffer[25];
 requireValue(width>0&&height>0&&width*height*4<=MAX_RGBA_BYTES,'PNG dimensions are invalid or exceed the decoded bound');
 requireValue(bitDepth===8&&(colorType===2||colorType===6),'Only native 8-bit RGB/RGBA PNGs are supported');
 requireValue(buffer[26]===0&&buffer[27]===0&&buffer[28]===0,'Unsupported PNG compression, filtering, or interlace');
 if(expected.width!==undefined)requireValue(width===expected.width,'PNG width differs from the required native viewport');
 if(expected.height!==undefined)requireValue(height===expected.height,'PNG height differs from the required native viewport');
 return {width,height,bitDepth,colorType,bytes:buffer.length};
}

/** Strict, bounded proof decoder: RGB/RGBA8, all five PNG row filters, exact RGBA bytes. */
export function decodeNativePng(buffer,expected={}){
 const header=nativePngHeader(buffer,expected),parts=[];
 let offset=8,seenHeader=false,seenData=false,endedData=false,seenEnd=false,seenPalette=false,transparent=null;
 while(offset<buffer.length){
  requireValue(offset+12<=buffer.length,'Truncated PNG chunk header');
  const length=buffer.readUInt32BE(offset),end=offset+12+length;
  requireValue(end<=buffer.length,'Truncated PNG chunk data');
  const type=buffer.toString('ascii',offset+4,offset+8),data=buffer.subarray(offset+8,end-4);
  requireValue(/^[A-Za-z]{4}$/.test(type)&&/[A-Z]/.test(type[2]),'Invalid PNG chunk type');
  requireValue(crc32(buffer.subarray(offset+4,end-4))===buffer.readUInt32BE(end-4),'Invalid PNG '+type+' CRC');
  requireValue(seenHeader||type==='IHDR','PNG IHDR is missing');
  if(type==='IHDR'){requireValue(!seenHeader&&offset===8&&length===13,'Duplicate or misplaced PNG IHDR');seenHeader=true;}
  else if(type==='IDAT'){requireValue(!endedData,'PNG IDAT chunks must be contiguous');seenData=true;parts.push(data);}
  else{
   if(seenData)endedData=true;
   if(type==='IEND'){requireValue(length===0&&seenData&&end===buffer.length,'Invalid PNG IEND or trailing bytes');seenEnd=true;}
   else if(type==='PLTE'){requireValue(!seenPalette&&!seenData&&length>0&&length<=768&&length%3===0,'Invalid PNG palette');seenPalette=true;}
   else if(type==='tRNS'){
    requireValue(header.colorType===2&&!seenData&&!transparent&&length===6,'Unsupported or misplaced PNG transparency');
    transparent=[data.readUInt16BE(0),data.readUInt16BE(2),data.readUInt16BE(4)];
    requireValue(transparent.every(value=>value<=255),'PNG transparency exceeds the 8-bit sample range');
   }else{
    requireValue(!['iCCP','sRGB','gAMA','cHRM','cICP','mDCV','cLLI','eXIf'].includes(type),'Unsupported PNG color interpretation or orientation metadata: '+type);
    requireValue(type[0]===type[0].toLowerCase()&&type!=='acTL'&&type!=='fcTL'&&type!=='fdAT','Unsupported critical or animated PNG chunk: '+type);
   }
  }
  offset=end;
 }
 requireValue(seenEnd&&seenData&&parts.some(part=>part.length>0),'Incomplete PNG image');
 const channels=header.colorType===2?3:4,stride=header.width*channels,expectedBytes=(stride+1)*header.height;
 const compressed=Buffer.concat(parts);
 const inflated=inflateSync(compressed,{maxOutputLength:expectedBytes,info:true});
 requireValue(inflated.buffer.length===expectedBytes,'Inflated PNG row length differs from IHDR');
 requireValue(inflated.engine.bytesWritten===compressed.length,'Trailing bytes after the PNG zlib stream');
 const rows=Buffer.allocUnsafe(stride*header.height),rgba=Buffer.allocUnsafe(header.width*header.height*4);
 const paeth=(a,b,c)=>{const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);return pa<=pb&&pa<=pc?a:pb<=pc?b:c;};
 for(let y=0;y<header.height;y++){
  const source=y*(stride+1),target=y*stride,filter=inflated.buffer[source];
  requireValue(filter<=4,'Unsupported PNG row filter');
  for(let x=0;x<stride;x++){
   const left=x>=channels?rows[target+x-channels]:0,up=y?rows[target+x-stride]:0,upperLeft=y&&x>=channels?rows[target+x-stride-channels]:0;
   const prediction=filter===0?0:filter===1?left:filter===2?up:filter===3?Math.floor((left+up)/2):paeth(left,up,upperLeft);
   rows[target+x]=(inflated.buffer[source+1+x]+prediction)&255;
  }
  for(let x=0;x<header.width;x++){
   const from=target+x*channels,to=(y*header.width+x)*4;
   rgba[to]=rows[from];rgba[to+1]=rows[from+1];rgba[to+2]=rows[from+2];
   rgba[to+3]=channels===4?rows[from+3]:transparent&&transparent[0]===rows[from]&&transparent[1]===rows[from+1]&&transparent[2]===rows[from+2]?0:255;
  }
 }
 return {...header,rgba,rgbaSha256:hash(rgba),pngSha256:hash(buffer)};
}

export class NativePngCaptureError extends Error{
 constructor(cause,buffer,receipt){super(String(cause?.message??cause),{cause});this.name='NativePngCaptureError';this.buffer=buffer;this.receipt=receipt;}
}

/** The caller takes its post-state snapshot immediately after this returns, then writes the buffer. */
export async function captureNativePng(page,{width,height,mode='playwright'}={}){
 const receipt={schema:1,mode,method:mode==='cdp-fast'?'Page.captureScreenshot':'page.screenshot',timeoutMs:NATIVE_PNG_TIMEOUT_MS,
  startedAtMs:performance.now(),finishedAtMs:null,acquisitionMs:null,sessionSetupMs:0,commandMs:null,headerMs:null,hashDeferred:true,sessionDetachMs:0,
  baselineOptions:mode==='playwright'?{timeout:NATIVE_PNG_TIMEOUT_MS}:null,cdpParameters:mode==='cdp-fast'?{...NATIVE_PNG_FAST_PARAMETERS}:null,
  sessionDetached:mode==='playwright',passed:false,png:null,error:null};
 let buffer=null,session=null,detachPromise=null,expired=false,finalized=false,timer;
 const update=(key,value)=>{if(!finalized)receipt[key]=value;};
 const detach=()=>{
  if(!session)return Promise.resolve();
  if(!detachPromise){const began=performance.now();detachPromise=Promise.resolve().then(()=>session.detach()).then(()=>{
   update('sessionDetached',true);update('sessionDetachMs',performance.now()-began);
  });}
  return detachPromise;
 };
 const timeoutError=()=>Error('Native PNG acquisition exceeded the unchanged '+NATIVE_PNG_TIMEOUT_MS+' ms deadline');
 const work=(async()=>{
  requireValue(mode==='playwright'||mode==='cdp-fast','Unknown native PNG capture mode');
  requireValue(Number.isSafeInteger(width)&&width>0&&Number.isSafeInteger(height)&&height>0,'Expected native dimensions are required');
  try{
   let acquired;
   if(mode==='playwright'){
    const began=performance.now();acquired=await page.screenshot({timeout:180000});update('commandMs',performance.now()-began);
   }else{
    const setup=performance.now();session=await page.context().newCDPSession(page);update('sessionSetupMs',performance.now()-setup);
    if(expired)throw timeoutError();
    const began=performance.now(),result=await session.send('Page.captureScreenshot',{...NATIVE_PNG_FAST_PARAMETERS});
    update('commandMs',performance.now()-began);
    if(expired)throw timeoutError();
    requireValue(typeof result?.data==='string'&&result.data.length>0&&result.data.length%4===0&&result.data.length<=Math.ceil(MAX_PNG_BYTES/3)*4&&/^[A-Za-z0-9+/]*={0,2}$/.test(result.data),'Invalid CDP PNG base64 payload');
    acquired=Buffer.from(result.data,'base64');
   }
   if(expired)throw timeoutError();
   buffer=acquired;
   const validation=performance.now(),png=nativePngHeader(buffer,{width,height});update('headerMs',performance.now()-validation);update('png',png);
  }finally{await detach();}
 })();
 try{
  await Promise.race([work,new Promise((_,reject)=>{timer=setTimeout(()=>{expired=true;reject(timeoutError());},NATIVE_PNG_TIMEOUT_MS);})]);
  if(performance.now()-receipt.startedAtMs>=NATIVE_PNG_TIMEOUT_MS)throw timeoutError();
  receipt.passed=true;
 }catch(error){
  expired=true;receipt.error=String(error?.stack??error);void detach().catch(()=>{});
  throw new NativePngCaptureError(error,Buffer.isBuffer(buffer)?buffer:null,receipt);
 }finally{
  clearTimeout(timer);receipt.finishedAtMs=performance.now();receipt.acquisitionMs=receipt.finishedAtMs-receipt.startedAtMs;finalized=true;
 }
 return {buffer,receipt};
}

/** Separate artifact I/O: call only after the live post-capture observation, including failed attempts. */
export async function writeNativePng(path,buffer){
 requireValue(Buffer.isBuffer(buffer),'Only acquired PNG bytes can be written');
 const sha256=hash(buffer),startedAtMs=performance.now();
 await writeFile(path,buffer);
 const finishedAtMs=performance.now();
 return {path,bytes:buffer.length,sha256,startedAtMs,finishedAtMs,writeMs:finishedAtMs-startedAtMs};
}
