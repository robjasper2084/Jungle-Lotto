import {createHash} from 'node:crypto'
import {mkdir,readdir,readFile,writeFile,lstat} from 'node:fs/promises'
import {createReadStream} from 'node:fs'
import {createServer} from 'node:http'
import {join,extname,resolve,relative,isAbsolute,sep} from 'node:path'
import {pathToFileURL} from 'node:url'
import {pipeline} from 'node:stream'
import {gzipSync,gunzipSync,createGunzip} from 'node:zlib'

const sha=b=>createHash('sha256').update(b).digest('hex')
async function* walk(root,prefix=''){
 for(const item of (await readdir(join(root,prefix),{withFileTypes:true})).sort((a,b)=>a.name<b.name?-1:1)){
  const path=prefix+item.name
  if(item.isDirectory())yield* walk(root,path+'/')
  else if(item.isFile())yield path
  else throw Error('Unexpected link or special file '+path)
 }
}
export async function pack(root,target){
 const rel=relative(resolve(root),resolve(target))
 if(!isAbsolute(rel)&&!rel.startsWith('..'+sep))throw Error('Choose a new folder outside the input')
 const paths=new Set()
 for await(const path of walk(root))paths.add(path)
 if(!paths.has('index.html'))throw Error('Expected a built public game')
 if(paths.has('asset-manifest.json')){
  for(const path of JSON.parse(await readFile(join(root,'asset-manifest.json'))))
   if(!paths.has(path))throw Error('Missing declared file '+path)
 }
 await mkdir(target)
 const files=[],objects=new Set()
 for(const path of paths){
  const raw=await readFile(join(root,path))
  const twin=paths.has(path+'.gz')
  const gz=twin?await readFile(join(root,path+'.gz')):gzipSync(raw,{level:9})
  if(!gunzipSync(gz).equals(raw))throw Error('Gzip mismatch '+path)
  // Keep gzip resources addressable as-is. Share their bytes with raw twins.
  const compressed=!path.endsWith('.gz') && gz.length+32<raw.length
  const bytes=compressed?gz:raw,id=sha(bytes)
  if(!objects.has(id)){
   await writeFile(join(target,id),bytes,{flag:'wx'})
   objects.add(id)
  }
  files.push({path,size:raw.length,sha256:sha(raw),compressed,id,length:bytes.length})
 }
 await writeFile(join(target,'inventory.json'),JSON.stringify(files,null,2),{flag:'wx'})
 return verify(target)
}
export async function verify(folder){
 const files=JSON.parse(await readFile(join(folder,'inventory.json')))
 const objects=new Map(),names=new Set()
 for(const f of files){
  if(!/^[0-9a-f]{64}$/.test(f.id)||names.has(f.path)||!Number.isSafeInteger(f.size)||f.size<0||typeof f.compressed!=='boolean')throw Error('Invalid inventory')
  const path=join(folder,f.id)
  if(!(await lstat(path)).isFile())throw Error('Invalid object '+f.id)
  const data=await readFile(path)
  const raw=f.compressed?gunzipSync(data,{maxOutputLength:Math.max(1,f.size)}):data
  if(sha(data)!==f.id||data.length!==f.length||raw.length!==f.size||sha(raw)!==f.sha256)throw Error('Integrity mismatch '+f.path)
  names.add(f.path);objects.set(f.id,data.length)
 }
 if(!names.has('index.html'))throw Error('Missing game')
 return {files,stats:{urls:files.length,compressed:files.filter(f=>f.compressed).length,objects:objects.size,
  raw:files.reduce((n,f)=>n+f.size,0),wire:files.reduce((n,f)=>n+f.length,0),
  stored:[...objects.values()].reduce((a,b)=>a+b,0)+(await lstat(join(folder,'inventory.json'))).size}}
}
const mime={html:'text/html',js:'text/javascript',mjs:'text/javascript',wasm:'application/wasm',css:'text/css',json:'application/json',txt:'text/plain',md:'text/plain',svg:'image/svg+xml',png:'image/png',jpg:'image/jpeg',webp:'image/webp',ktx2:'image/ktx2',glb:'model/gltf-binary',mp3:'audio/mpeg',wav:'audio/wav',gz:'application/gzip'}
function coding(header=''){
 const q=new Map(header.toLowerCase().split(',').map(s=>{
  const [key,param]=s.trim().split(/\s*;\s*q\s*=\s*/)
  const weight=Number(param??1)
  return [key,weight>=0&&weight<=1?weight:0]
 }))
 return {gzip:q.get('gzip')??q.get('*')??0,identity:q.get('identity')??(q.get('*')===0?0:1)}
}
export async function serve(folder){
 const {files}=await verify(folder)
 const routes=new Map(files.map(f=>['/'+f.path,f]))
 return createServer((req,res)=>{
  if(!['GET','HEAD'].includes(req.method))return res.writeHead(405,{Allow:'GET, HEAD'}).end()
  let path
  try{path=decodeURIComponent(new URL(req.url,'http://localhost').pathname)}catch{return res.writeHead(400).end()}
  const f=routes.get(path==='/'?'/index.html':path)
  if(!f)return res.writeHead(404).end()
  const {gzip,identity}=coding(req.headers['accept-encoding'])
  const seekable=!f.compressed || /\.(mp3|wav)$/i.test(f.path)
  const seek=seekable&&req.method==='GET'&&req.headers.range&&identity>0
  const encoded=!seek&&f.compressed&&gzip>0&&gzip>=identity
  res.setHeader('Vary','Accept-Encoding')
  if(!encoded&&!identity)return res.writeHead(406).end()
  if(encoded)res.setHeader('Content-Encoding','gzip')
  res.setHeader('Content-Type',mime[extname(f.path).slice(1)]??'application/octet-stream')
  res.setHeader('Cache-Control','no-cache')
  const tag='"'+(encoded?f.id:f.sha256)+'"'
  res.setHeader('ETag',tag)
  if(req.headers['if-none-match']===tag)return res.writeHead(304).end()
  // Full responses are legal for Range requests. Media ranges address the original audio bytes.
  let status=200,range
  let length=encoded?f.length:f.size
  if(seekable&&!encoded){
   res.setHeader('Accept-Ranges','bytes')
   const match=/^bytes=(\d*)-(\d*)$/.exec(req.headers.range??'')
   if(req.method==='GET'&&match&&(match[1]||match[2])&&(!req.headers['if-range']||req.headers['if-range']===tag)){
    const start=match[1]?Number(match[1]):Math.max(0,length-Number(match[2]))
    const end=match[1]&&match[2]?Math.min(length-1,Number(match[2])):length-1
    if(start>end)return res.writeHead(416,{'Content-Range':'bytes */'+length}).end()
    res.setHeader('Content-Range','bytes '+start+'-'+end+'/'+length)
    range={start,end};length=end-start+1;status=206
   }
  }
  res.writeHead(status,{'Content-Length':length})
  if(req.method==='HEAD')return res.end()
  const decode=f.compressed&&!encoded?[createGunzip()]:[]
  if(range&&f.compressed){
   decode.push(async function*(input){
    let offset=0
    for await(const chunk of input){
     const from=Math.max(0,range.start-offset)
     const until=Math.min(chunk.length,range.end+1-offset)
     if(from<until)yield chunk.subarray(from,until)
     offset+=chunk.length
    }
   })
  }
  pipeline(createReadStream(join(folder,f.id),f.compressed?undefined:range),...decode,res,()=>{})
 })
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const [task,source,dest]=process.argv.slice(2)
 if(task==='serve'){
  const server=await serve(source)
  server.listen(Number(dest??8302),'127.0.0.1',()=>console.log('http://127.0.0.1:'+server.address().port))
 }else if(task==='pack'||task==='verify'){
  const {stats}=task==='pack'?await pack(source,dest):await verify(source)
  console.log(JSON.stringify(stats))
 }else throw Error('Use pack <public dist> <new folder>, verify <folder> or serve <folder> [port]')
}
