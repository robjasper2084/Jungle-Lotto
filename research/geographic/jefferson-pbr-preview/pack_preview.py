"""Pack exact v0.3 PNGs or a separately validated KTX2/UASTC preview.
Only writes a new output folder. Existing masters and repository files are untouched."""
import argparse, json, math, struct, subprocess, shutil, tempfile
from pathlib import Path
import numpy as np
from PIL import Image
from reconstruct import RECEIPT, validate_masters, digest, write_json, quant, srgb2lin, lin2srgb
def levels(a,role):
 original=np.asarray(a,dtype=np.uint8);v=original.astype(np.float64)/255.;first=True
 if role=='baseColor':v=srgb2lin(v)
 elif role=='normal':v=v*2-1
 while True:
  if role=='baseColor':q=quant(lin2srgb(v))
  elif role=='normal':q=quant(v/np.maximum(np.linalg.norm(v,axis=-1,keepdims=True),1e-8)*.5+.5)
  else:q=quant(v)
  yield original.copy() if first else q
  first=False
  if v.shape[0]==1:break
  k=v.shape[0]//2;v=v.reshape(k,2,k,2,3).mean(axis=(1,3))
def command(argv):
 result=subprocess.run(argv,check=False,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True)
 print('KTX command:',argv,flush=True)
 if result.stdout:print(result.stdout,flush=True)
 if result.returncode:raise subprocess.CalledProcessError(result.returncode,argv,output=result.stdout)
 return result.stdout
def quality(original,decoded,role):
 a=original.astype(float);b=decoded.astype(float)
 if a.shape!=b.shape:raise ValueError('Decoded image dimensions differ')
 delta=np.abs(a-b)
 r={'mae':float(delta.mean()),'p95':float(np.percentile(delta,95)),'max':float(delta.max())}
 if role=='normal':
  n=a/127.5-1;m=b/127.5-1
  n/=np.maximum(np.linalg.norm(n,axis=-1,keepdims=True),1e-8);m/=np.maximum(np.linalg.norm(m,axis=-1,keepdims=True),1e-8)
  angle=np.degrees(np.arccos(np.clip((n*m).sum(axis=-1),-1,1)));r['normalP95Degrees']=float(np.percentile(angle,95))
  if r['normalP95Degrees']>8:raise ValueError('Normal transcode angular quality failed '+str(r))
 elif role=='orm':
  r['metallicMax']=int(b[:,:,2].max())
  if r['metallicMax']>8:raise ValueError('Metallic channel leakage '+str(r))
 if r['mae']>6 or r['p95']>20:raise ValueError('Transcode error exceeds review budget '+str(r))
 return r
def encode_map(exe,p,role,d,log_dir):
 a=np.asarray(Image.open(p));target=d/(role+'.ktx2');n=512
 with tempfile.TemporaryDirectory() as tmp:
  tmp=Path(tmp);pngs=[];originals=[]
  for i,q in enumerate(levels(a,role)):
   # Preserve the PNG masters. Direct KTX2 texture sampling is +V-up in
   # this Three wall preview, so vertically reverse the input rows only.
   q=np.ascontiguousarray(q[::-1]);originals.append(q);f=tmp/f'{i:02d}.png';Image.fromarray(q,'RGB').save(f);pngs.append(str(f))
  assert len(pngs)==10 and np.array_equal(originals[0][::-1],a)
  tf='srgb' if role=='baseColor' else 'linear';fmt='R8G8B8_SRGB' if role=='baseColor' else 'R8G8B8_UNORM'
  args=[exe,'create','--format',fmt,'--assign-tf',tf,'--assign-primaries','bt709' if role=='baseColor' else 'none','--levels','10','--encode','uastc','--uastc-quality','3','--zstd','18',*pngs,str(target)]
  log=command(args);log+=command([exe,'validate','--gltf-basisu',str(target)])
  head=target.read_bytes()[:80];assert head[:12]==b'\xabKTX 20\xbb\r\n\x1a\n'
  fields=struct.unpack_from('<13I2Q',head,12);assert fields[2:4]==(512,512) and fields[7]==10
  dfd=target.read_bytes()[fields[9]:fields[9]+fields[10]]
  assert len(dfd)>=16 and dfd[12]==166 and dfd[13]==(1 if role=='baseColor' else 0) and dfd[14]==(2 if role=='baseColor' else 1), 'Incorrect UASTC color model, primaries or transfer function'
  reports=[]
  for i,q in enumerate(originals):
   f=tmp/f'decoded{i}.png';log+=command([exe,'extract','--transcode','rgba8','--level',str(i),str(target),str(f)])
   with Image.open(f) as im:decoded=np.asarray(im.convert('RGB'))
   reports.append({'level':i,'size':512>>i,**quality(q,decoded,role)})
  (log_dir/(d.name+'-'+role+'.log')).write_text(log,encoding='utf8')
 return {'file':target.relative_to(d.parent).as_posix(),'sha256':digest(target),'bytes':target.stat().st_size,'levels':reports,'verticalRowsReversed':True}
def pack(masters,out,mode,ktx,basis):
 validate_masters(masters)
 if out.exists():raise ValueError('Output folder must not exist')
 if mode=='ktx2':
  exe=shutil.which(ktx) or str(Path(ktx).resolve())
  if '4.4.2' not in command([exe,'--version']):raise ValueError('KTX 4.4.2 required')
  if basis is None:raise ValueError('Three pinned basis transcoder directory required')
 out.mkdir(parents=True);reports=[];log_dir=out/'encoder-logs';log_dir.mkdir()
 for mat in RECEIPT['materials']:
  id=mat['id'];d=out/id;d.mkdir();maps={}
  for role in ('baseColor','normal','orm'):
   p=masters/id/(role+'.png')
   if mode=='ktx2':maps[role]=encode_map(exe,p,role,d,log_dir)
   else:
    f=d/(role+'.png');shutil.copyfile(p,f);maps[role]={'file':id+'/'+f.name,'sha256':digest(f),'bytes':f.stat().st_size}
  reports.append({'id':id,'buildingId':mat['buildingId'],'tileMeters':mat['tileMeters'],'maps':maps})
 if mode=='ktx2':
  target=out/'basis';target.mkdir()
  for n in ('basis_transcoder.js','basis_transcoder.wasm'):shutil.copyfile(basis/n,target/n)
 sourcePages=['https://commons.wikimedia.org/wiki/File:'+x for x in ['Frederick_Stearns_Building_Detroit_MI.jpg','Garden_Court_Apartments_Detroit_MI.jpg','Bagley_House_Detroit_MI.jpg','Pasadena_Apartments_Detroit_MI.jpg','The_Palms_Apartments_Detroit_MI.jpg']]
 (out/'ATTRIBUTION.txt').write_text('Andrew Jameson, 2008 photographs, CC BY-SA 3.0 https://creativecommons.org/licenses/by-sa/3.0/\nAdaptations: perspective correction, wall sampling, estimated light compensation and periodic authored masonry/normal/ORM; KTX2 option adds vertical row reversal and lossy UASTC encoding. Derived textures CC BY-SA 3.0. Not current condition or calibrated material scans.\n'+'\n'.join(sourcePages)+'\n',encoding='utf8')
 write_json(out/'manifest.json',{'status':'isolated preview; not release accepted','mode':mode,'sourceMaterialPackSha256':RECEIPT['package']['sha256'],'license':'CC-BY-SA-3.0','materials':reports,'files':15,'runtimeApproved':False,'nativePerformanceVerified':False})
 print('PASS packed',mode, '15 textures; total map bytes:',sum(x['bytes'] for r in reports for x in r['maps'].values()),flush=True)
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('masters',type=Path);p.add_argument('out',type=Path);p.add_argument('--mode',choices=['png','ktx2'],required=True);p.add_argument('--ktx',default='ktx');p.add_argument('--basis',type=Path);a=p.parse_args();pack(a.masters,a.out,a.mode,a.ktx,a.basis)
