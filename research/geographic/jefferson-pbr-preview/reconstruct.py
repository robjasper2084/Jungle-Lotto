"""Reconstruct exact v0.3 PNG masters from the sealed five-photo acquisition artifact."""
import argparse, json, hashlib, math, zipfile, shutil
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates
from workshop import rectify

HERE=Path(__file__).resolve().parent
PANEL=json.loads((HERE/'photo-panel-receipt.json').read_text())
RECEIPT=json.loads((HERE/'pbr-material-receipt-v0.3.json').read_text())
SPECS = {
 'stearns-red-brick': dict(key='stearns',gid='detroit-89989',crops=[[52,27,110,90],[51,174,108,248]],ev=-.55,mortar=[166,145,125],grid=[8,24],cell=[.29,.095],relief=.0028,rough=.85,seed=8201),
 'garden-court-dark-brick': dict(key='garden-court',gid='868842406',crops=[[158,36,202,112],[158,188,202,252]],ev=1.85,mortar=[130,117,106],grid=[8,24],cell=[.29,.095],relief=.0028,rough=.87,seed=8202),
 'bagley-red-masonry': dict(key='bagley',gid='114282642',crops=[[85,86,124,147],[214,90,245,146]],ev=.18,mortar=[127,108,94],grid=[8,24],cell=[.29,.095],relief=.0032,rough=.86,seed=8203),
 'pasadena-buff-brick': dict(key='pasadena',gid='957898908',crops=[[145,40,190,120],[12,174,60,234]],ev=.35,mortar=[148,140,126],grid=[8,24],cell=[.29,.095],relief=.0025,rough=.83,seed=8204),
 'palms-limestone': dict(key='palms',gid='jefferson-city-8423552-0',crops=[[150,28,215,125],[150,202,215,300]],ev=.25,mortar=[144,135,122],grid=[4,6],cell=[.62,.34],relief=.0020,rough=.79,seed=8205),
}
ROLES=('baseColor','normal','orm')
def digest(path):return hashlib.sha256(path.read_bytes()).hexdigest()
def write_json(path,obj):path.write_text(json.dumps(obj,indent=2,sort_keys=True)+'\n',encoding='utf8')
def srgb2lin(x):
 x=np.asarray(x,np.float64);return np.where(x<=.04045,x/12.92,((x+.055)/1.055)**2.4)
def lin2srgb(x):
 x=np.clip(x,0,1);return np.where(x<=.0031308,12.92*x,1.055*x**(1/2.4)-.055)
def quant(x):return np.uint8(np.clip(np.rint(x*255),0,255))
def smooth(x):
 x=np.clip(x,0,1);return x*x*(3-2*x)
def noise(rng,n,sigma):
 a=gaussian_filter(rng.standard_normal((n,n)),sigma,mode='wrap');return a/max(a.std(),1e-8)
def load_samples(root,s):
 d=root/'panels'/s['key'];p=d/'rectified-reference.png';rec=json.loads((d/'receipt.json').read_text());source=rec['source']
 if rec['sha256']!=digest(p) or source['license']!='CC-BY-SA-3.0' or source['creator']!='Andrew Jameson' or source['derivativeUseConfirmed'] is not True:raise ValueError('Photo receipt mismatch')
 original=root/'originals'/s['key']/source['originalFileUrl'].split('/')[-1]
 if digest(original)!=source['sourceSha256']:raise ValueError('Original hash mismatch')
 im=Image.open(p).convert('RGB');samples=[];residual=[]
 for rect in s['crops']:
  l,t,r,b=rect
  if not (0<=l<r<=im.width and 0<=t<b<=im.height):raise ValueError('Bad crop')
  a=srgb2lin(np.asarray(im.crop(rect))/255.)
  log=np.log(np.maximum(a,.002));med=np.median(log,axis=(0,1),keepdims=True)
  flat=log-gaussian_filter(log,(max(2,a.shape[0]/9),max(2,a.shape[1]/9),0),mode='reflect')+med
  samples.append(flat.reshape(-1,3));residual.append(np.clip(flat-med,-.4,.4))
 pool=np.concatenate(samples);center=np.median(pool,axis=0);lo,hi=np.percentile(pool,[12,88],axis=0);pool=np.clip(pool,lo,hi)
 return pool,center,residual
def generate(root,s,n):
 pool,center,residual=load_samples(root,s);rng=np.random.default_rng(s['seed']);nx,ny=s['grid'];cw,ch=s['cell'];w,h=nx*cw,ny*ch
 y,x=np.indices((n,n),dtype=float);u=(x+.5)*nx/n+.25;v=(y+.5)*ny/n+.5
 row=np.floor(v).astype(int);vfrac=v%1;u+=.5*(row%2);col=np.floor(u).astype(int);ufrac=u%1;row%=ny;col%=nx
 palette=pool[rng.integers(len(pool),size=(ny,nx))];brick_log=center+(.48*(palette[row,col]-center))+s['ev']*math.log(2)
 detail=np.zeros((n,n,3));kindex=rng.integers(len(residual),size=(ny,nx))[row,col];ox=rng.random((ny,nx))[row,col];oy=rng.random((ny,nx))[row,col]
 for k,a in enumerate(residual):
  mask=kindex==k;ph,pw=a.shape[:2]
  coords=np.vstack(((oy[mask]+vfrac[mask]*.23)*(ph-1),(ox[mask]+ufrac[mask]*.36)*(pw-1)))
  for c in range(3):detail[mask,c]=map_coordinates(a[:,:,c],coords,order=1,mode='reflect')
 fine=noise(rng,n,.7);mid=noise(rng,n,3.1);broad=noise(rng,n,15.0)
 dist=np.minimum(np.minimum(ufrac,1-ufrac)*cw,np.minimum(vfrac,1-vfrac)*ch)
 joint=.0035 if s['key']!='palms' else .0045
 face=smooth((dist-joint)/.0035)
 brick=np.exp(brick_log+.27*detail*face[...,None]+(.018*fine+.028*mid+.020*broad)[...,None])
 mortar=srgb2lin(np.array(s['mortar'])/255.)*np.exp((.026*fine+.045*mid)[...,None]);base=lin2srgb(brick*face[...,None]+mortar*(1-face[...,None]))
 height=s['relief']*face+(.00018*mid+.00007*fine)*(.35+.65*face)
 dx=(np.roll(height,-1,1)-np.roll(height,1,1))/(2*w/n);dy=(np.roll(height,-1,0)-np.roll(height,1,0))/(2*h/n)
 normal=np.stack((-dx,dy,np.ones_like(dx)),axis=-1);normal/=np.linalg.norm(normal,axis=-1,keepdims=True)
 ao=np.clip(.87+.13*face+.012*mid,.74,1);rough=np.clip(s['rough']+.05*(1-face)+.018*mid+.007*fine,.65,.98)
 orm=np.stack((ao,rough,np.zeros_like(ao)),axis=-1)
 return (base,normal*.5+.5,orm)
def validate_masters(root):
 for mat in RECEIPT['materials']:
  for role,h in mat['sha256'].items():
   p=root/mat['id']/(role+'.png')
   if digest(p)!=h:raise ValueError('Exact approved offline master differs: '+str(p))
   with Image.open(p) as im:assert im.size==(512,512) and im.mode=='RGB';im.load()
 print('PASS all 15 original master PNG hashes and dimensions',flush=True)
def reconstruct(archive,root,out):
 if digest(archive)!=PANEL['sourceArchiveSha256']:raise ValueError('Source artifact ZIP digest differs')
 root.mkdir(parents=True,exist_ok=False);originals=root/'originals';originals.mkdir()
 with zipfile.ZipFile(archive) as z:
  for item in PANEL['panels']:
   key=item['key'];d=originals/key;d.mkdir()
   rec=json.loads(z.read(key+'/receipt.json'));name=rec['originalFileUrl'].split('/')[-1]
   if Path(name).name!=name or rec['sourceSha256']!=item['sourceSha256']:raise ValueError('Source receipt differs')
   p=d/name;p.write_bytes(z.read(key+'/'+name));rp=d/'receipt.json';write_json(rp,rec)
   if digest(p)!=item['sourceSha256']:raise ValueError('Original hash differs')
   panel=root/'panels'/key;rectify(p,rp,[v for pair in item['quad'] for v in pair],*item['outputSize'],panel)
   if digest(panel/'rectified-reference.png')!=item['sha256']:raise ValueError('Panel hash differs '+key)
 out.mkdir(parents=True,exist_ok=False)
 for name,s in SPECS.items():
  d=out/name;d.mkdir()
  for role,a in zip(ROLES,generate(root,s,512)):Image.fromarray(quant(a),'RGB').save(d/(role+'.png'),optimize=True)
 validate_masters(out)
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('archive',type=Path);p.add_argument('references',type=Path);p.add_argument('masters',type=Path);a=p.parse_args();reconstruct(a.archive,a.references,a.masters)
