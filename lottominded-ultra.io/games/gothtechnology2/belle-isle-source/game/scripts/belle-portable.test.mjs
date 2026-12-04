import {serve,pack,verify} from './belle-portable.mjs'
import {mkdtemp,mkdir,readFile,writeFile,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {gzipSync} from 'node:zlib'
import {strict as assert} from 'node:assert'
import test from 'node:test'

test('zip twins, HTTP decoding, media ranges and integrity',async t=>{
 const folder=await mkdtemp(join(tmpdir(),'belle-public-'))
 const src=join(folder,'dist'),out=join(folder,'packed')
 let server
 t.after(async()=>{
  if(server?.listening){server.closeAllConnections();await new Promise(done=>server.close(done))}
  await rm(folder,{recursive:true,force:true})
 })
 await mkdir(src)
 const raw=Buffer.from('1234567890'.repeat(20000)),gz=gzipSync(raw)
 for(const [path,bytes] of [['index.html',raw],['song.mp3',raw],['song.mp3.gz',gz],['tiny.bin','123']])
  await writeFile(join(src,path),bytes)
 await assert.rejects(pack(src,join(src,'nested')))
 const {files}=await pack(src,out)
 assert.equal(files.find(x=>x.path==='song.mp3').id,files.find(x=>x.path==='song.mp3.gz').id)
 await assert.rejects(pack(src,out))
 server=await serve(out)
 await new Promise(done=>server.listen(0,'127.0.0.1',done))
 const get=(path,headers={},method='GET')=>fetch('http://127.0.0.1:'+server.address().port+path,{headers,method})
 const bytes=async r=>Buffer.from(await r.arrayBuffer())
 for(const enc of ['gzip','gzip;q=0','identity']){
  const r=await get('/?v=1',{'accept-encoding':enc})
  assert.equal(r.headers.get('content-encoding'),enc==='gzip'?'gzip':null)
  assert.deepEqual(await bytes(r),raw)
  assert.equal((await get('/',{'accept-encoding':enc,'if-none-match':r.headers.get('etag')})).status,304)
 }
 assert.deepEqual(await bytes(await get('/song.mp3.gz')),gz)
 for(const [range,start,end] of [['bytes=65533-65538',65533,65538],['bytes=-2',199998,199999]]){
  const r=await get('/song.mp3',{range})
  assert.equal(r.status,206)
  assert.deepEqual(await bytes(r),raw.subarray(start,end+1))
 }
 assert.equal((await get('/song.mp3',{range:'bytes=200000-'})).status,416)
 assert.equal((await get('/tiny.bin',{range:'bytes=1-1'})).status,206)
 assert.equal((await get('/missing')).status,404)
 assert.equal((await get('/',{'accept-encoding':'*;q=0'})).status,406)
 assert.equal((await bytes(await get('/',{},'HEAD'))).length,0)
 assert.deepEqual(await readFile(join(src,'index.html')),raw)
 await writeFile(join(out,files[0].id),'broken')
 await assert.rejects(verify(out))
})
