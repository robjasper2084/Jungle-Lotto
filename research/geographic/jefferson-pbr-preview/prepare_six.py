"""Assemble six preview materials; retain the exact five previously accepted KTX2 streams."""
import argparse, hashlib, json, shutil, struct, zipfile, zlib
from pathlib import Path
from PIL import Image
from reconstruct import RECEIPT, validate_masters, digest, write_json
from pack_preview import command, encode_map
from wells_material import build as build_wells
HERE=Path(__file__).resolve().parent
WELLS=json.loads((HERE/'wells-material-receipt.json').read_text())
PRIOR_SHA='c82e916def38ff9e275cbf91e0743fd6928344dbdee5a85e305554a1936e923a'
PRIOR_ARTIFACT=15336584515
ROLES=('baseColor','normal','orm')

def verified_png_bytes(path, expected, level):
 """Match the approved PNG even when Pillow uses a different SIMD deflater."""
 data=path.read_bytes()
 if hashlib.sha256(data).hexdigest()==expected:return data
 # Keep PNG filters and pixel bytes exactly as generated. Only the lossless
 # IDAT serialization may vary between the Linux and Windows Pillow wheels.
 def chunk(kind,body):
  return struct.pack('>I',len(body))+kind+body+struct.pack('>I',zlib.crc32(kind+body))
 chunks=[];offset=8
 while offset<len(data):
  size,kind=struct.unpack_from('>I4s',data,offset)
  chunks.append((kind,data[offset+8:offset+8+size]))
  offset+=size+12
 filtered=zlib.decompress(b''.join(body for kind,body in chunks if kind==b'IDAT'))
 encoder=zlib.compressobj(level,zlib.DEFLATED,15,9,zlib.Z_FILTERED)
 payload=encoder.compress(filtered)+encoder.flush()
 result=bytearray(data[:8]);wrote_data=False
 for kind,body in chunks:
  if kind!=b'IDAT':result.extend(chunk(kind,body))
  elif not wrote_data:
   for start in range(0,len(payload),65536):result.extend(chunk(kind,payload[start:start+65536]))
   wrote_data=True
 if hashlib.sha256(result).hexdigest()!=expected:raise ValueError('Exact approved PNG differs: '+str(path))
 return bytes(result)

def copy_member(z,name,dest,sha=None):
 data=z.read(name)
 if sha is not None and hashlib.sha256(data).hexdigest()!=sha:raise ValueError('Artifact member digest differs: '+name)
 dest.parent.mkdir(parents=True,exist_ok=True)
 if dest.exists():raise ValueError('Refusing to overwrite '+str(dest))
 dest.write_bytes(data)

def check_ktx(p,role,report):
 if digest(p)!=report['sha256'] or p.stat().st_size!=report['bytes']:raise ValueError('KTX2 identity mismatch '+str(p))
 b=p.read_bytes()
 assert b[:12]==b'\xabKTX 20\xbb\r\n\x1a\n'
 fields=struct.unpack_from('<13I2Q',b,12)
 dfd=b[fields[9]:fields[9]+fields[10]]
 assert fields[2:4]==(512,512) and fields[7]==10
 assert len(dfd)>=16 and dfd[12]==166 and dfd[13]==(1 if role=='baseColor' else 0) and dfd[14]==(2 if role=='baseColor' else 1)
 assert len(report['levels'])==10
 for i,row in enumerate(report['levels']):
  assert row['level']==i and row['size']==512>>i and 0<=row['mae']<=6 and 0<=row['p95']<=20
  if role=='normal':assert 0<=row['normalP95Degrees']<=8
  if role=='orm':assert 0<=row['metallicMax']<=8

def prepare(prior,wells,masters,out,mode,ktx,basis):
 if digest(prior)!=PRIOR_SHA:raise ValueError('Prior verified KTX2 artifact digest differs')
 if digest(wells)!=WELLS['sourceArchiveSha256']:raise ValueError('Wells original archive digest differs')
 if masters.exists() or out.exists():raise ValueError('Use fresh output folders')
 masters.mkdir(parents=True);out.mkdir(parents=True)
 logs=out/'encoder-logs';logs.mkdir()
 with zipfile.ZipFile(prior) as z:
  previous=json.loads(z.read('jeff-ktx2/manifest.json'))
  assert previous['mode']=='ktx2' and previous['files']==15 and len(previous['materials'])==5
  assert previous['sourceMaterialPackSha256']==RECEIPT['package']['sha256']
  known={m['id']:m for m in RECEIPT['materials']}
  assert {m['id'] for m in previous['materials']}==set(known)
  for row in previous['materials']:
   id=row['id'];old=known[id]
   assert row['buildingId']==old['buildingId'] and row['tileMeters']==old['tileMeters'] and set(row['maps'])==set(ROLES)
   for role in ROLES:copy_member(z,'jeff-masters/'+id+'/'+role+'.png',masters/id/(role+'.png'),old['sha256'][role])
  validate_masters(masters)
  # Rebuild only the sixth set from the original sealed source.
  work=masters.parent/(masters.name+'-wells-source')
  build_wells(wells,work)
  receipt=json.loads((work/'manifest.json').read_text())
  panel=work/'panel'/'rectified-reference.png'
  assert receipt['sourceSha256']==WELLS['sourceSha256'] and receipt['panelSha256']==digest(panel)
  verified_png_bytes(panel,WELLS['panelSha256'],6)
  wid=WELLS['id'];dest=masters/wid;dest.mkdir()
  for role in ROLES:
   p=work/'materials'/wid/(role+'.png')
   assert digest(p)==receipt['maps'][role]
   with Image.open(p) as im:assert im.size==(512,512) and im.mode=='RGB';im.load()
   (dest/p.name).write_bytes(verified_png_bytes(p,WELLS['maps'][role],9))
  rows=[]
  if mode=='ktx2':
   exe=shutil.which(ktx) or str(Path(ktx).resolve())
   if '4.4.2' not in command([exe,'--version']):raise ValueError('KTX 4.4.2 required')
   if basis is None:raise ValueError('Pinned Three basis transcoder directory required')
  for row in previous['materials']:
   id=row['id'];d=out/id;d.mkdir()
   maps={}
   for role in ROLES:
    old=row['maps'][role]
    if mode=='ktx2':
     assert old['file']==id+'/'+role+'.ktx2'
     target=d/(role+'.ktx2');copy_member(z,'jeff-ktx2/'+old['file'],target,old['sha256'])
     check_ktx(target,role,old)
     (logs/(id+'-'+role+'.log')).write_text(command([exe,'validate','--gltf-basisu',str(target)]),encoding='utf8')
     maps[role]=old
    else:
     target=d/(role+'.png');shutil.copyfile(masters/id/target.name,target)
     maps[role]={'file':id+'/'+target.name,'sha256':digest(target),'bytes':target.stat().st_size}
   rows.append({'id':id,'buildingId':row['buildingId'],'tileMeters':row['tileMeters'],'maps':maps})
  d=out/wid;d.mkdir();maps={}
  for role in ROLES:
   p=masters/wid/(role+'.png')
   if mode=='ktx2':
    maps[role]=encode_map(exe,p,role,d,logs);check_ktx(d/(role+'.ktx2'),role,maps[role])
   else:
    target=d/p.name;shutil.copyfile(p,target);maps[role]={'file':wid+'/'+target.name,'sha256':digest(target),'bytes':target.stat().st_size}
  rows.append({'id':wid,'buildingId':WELLS['buildingId'],'tileMeters':WELLS['tileMeters'],'maps':maps})
  if mode=='ktx2':
   for name in ('basis_transcoder.js','basis_transcoder.wasm'):
    data=z.read('jeff-ktx2/basis/'+name)
    if (basis/name).read_bytes()!=data:raise ValueError('Pinned Three basis transcoder differs: '+name)
    copy_member(z,'jeff-ktx2/basis/'+name,out/'basis'/name)
  text=z.read('jeff-ktx2/ATTRIBUTION.txt').decode('utf8')
 (out/'ATTRIBUTION.txt').write_text(text+'\nWells House, Andrew Jameson, 2008-09-27: '+WELLS['source']+'\nCC BY-SA 3.0 '+WELLS['licenseUrl']+'\nWells adaptation: rectification, estimated lighting removal, authored irregular brown ashlar with photo-derived color and microtexture, normal and ORM maps. KTX2 option adds vertical row reversal and lossy UASTC. Not calibrated scans.\n',encoding='utf8')
 write_json(out/'manifest.json',{'status':'isolated six-material preview; not release accepted','mode':mode,'license':'CC-BY-SA-3.0','priorArtifact':PRIOR_ARTIFACT,'priorArtifactSha256':PRIOR_SHA,'sourceMaterialPackSha256':RECEIPT['package']['sha256'],'wellsSourceArchiveSha256':WELLS['sourceArchiveSha256'],'wellsMaterialPackSha256':WELLS['package']['sha256'],'materials':rows,'files':18,'preservedPriorKtx2Maps':15 if mode=='ktx2' else 0,'runtimeApproved':False,'nativePerformanceVerified':False})
 print('PASS six materials, 18 exact PNG masters, prior 15 KTX2 streams preserved; 180 mip receipts in KTX2 mode',flush=True)
 print('Total runtime map bytes:',sum(x['bytes'] for row in rows for x in row['maps'].values()),flush=True)

if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('prior',type=Path);p.add_argument('wells',type=Path);p.add_argument('masters',type=Path);p.add_argument('out',type=Path);p.add_argument('--mode',choices=['png','ktx2'],default='ktx2');p.add_argument('--ktx',default='ktx');p.add_argument('--basis',type=Path);a=p.parse_args();prepare(a.prior,a.wells,a.masters,a.out,a.mode,a.ktx,a.basis)
