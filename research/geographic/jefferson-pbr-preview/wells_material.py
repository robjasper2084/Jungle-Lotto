"""Offline Wells House photo-informed brown ashlar. Original geometry is not edited."""
import argparse, hashlib, json, math, zipfile
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates
from workshop import rectify

SOURCE_ZIP='26421fa2dd1df19d54fd5408c89e432581d14e58e653c191ba6debc0f5659996'
SOURCE_SHA='88d38568fed2a8828b74094c2a3c07a29ddb652512f326967fb9cbcd94d97ea7'
SOURCE_SHA1='be79be84b2e208c2bca11b03d8188375303210ff'
FILE='Wells_House_Detroit_MI.jpg'
ID='wells-brown-ashlar'; BUILDING='955779335'
QUAD=[625,520,778,530,780,1102,626,1102]; SIZE=[154,580]
CROPS=[[10,20,137,170],[10,270,137,440]]
TILE=[2.48,2.04]; N=512; SEED=8206; EV=.20
MORTAR=[135,118,101]

def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def write(p,x):p.write_text(json.dumps(x,indent=2,sort_keys=True)+'\n',encoding='utf8')
def lin(x):return np.where(x<=.04045,x/12.92,((x+.055)/1.055)**2.4)
def srgb(x):
 x=np.clip(x,0,1);return np.where(x<=.0031308,12.92*x,1.055*x**(1/2.4)-.055)
def q(x):return np.uint8(np.clip(np.rint(x*255),0,255))
def smooth(x):
 x=np.clip(x,0,1);return x*x*(3-2*x)
def noise(rng,n,sigma):
 a=gaussian_filter(rng.standard_normal((n,n)),sigma,mode='wrap');return a/max(a.std(),1e-8)

def build(archive,out):
 if sha(archive)!=SOURCE_ZIP:raise ValueError('Wells source ZIP differs')
 out.mkdir(parents=True,exist_ok=False);orig=out/'original';orig.mkdir()
 with zipfile.ZipFile(archive) as z:
  p=orig/FILE;p.write_bytes(z.read('wells/'+FILE));rp=orig/'receipt.json';rp.write_bytes(z.read('wells/receipt.json'))
 r=json.loads(rp.read_text());assert sha(p)==SOURCE_SHA and hashlib.sha1(p.read_bytes()).hexdigest()==SOURCE_SHA1
 assert r['sourceSha256']==SOURCE_SHA and r['publishedSha1']==SOURCE_SHA1 and r['creator']=='Andrew Jameson' and r['license']=='CC-BY-SA-3.0'
 panel=out/'panel';rectify(p,rp,QUAD,*SIZE,panel)
 im=Image.open(panel/'rectified-reference.png').convert('RGB');pool=[];residual=[]
 for crop in CROPS:
  a=lin(np.asarray(im.crop(crop),dtype=float)/255);log=np.log(np.maximum(a,.002));med=np.median(log,axis=(0,1),keepdims=True)
  flat=log-gaussian_filter(log,(a.shape[0]/9,a.shape[1]/9,0),mode='reflect')+med
  pool.append(flat.reshape(-1,3));residual.append(np.clip(flat-med,-.4,.4))
 pool=np.concatenate(pool);center=np.median(pool,axis=0);lo,hi=np.percentile(pool,[12,88],axis=0);pool=np.clip(pool,lo,hi)
 rng=np.random.default_rng(SEED);w,h=TILE;y,x=np.indices((N,N),dtype=float);x=(x+.5)*w/N;y=(y+.5)*h/N
 # Unequal stone widths and course heights; the coordinate warp is periodic.
 # The wall sample supplies pigment and fine relief cues, not physical measurements.
 fine=noise(rng,N,.7);mid=noise(rng,N,3.1);broad=noise(rng,N,15)
 xx=(x+.009*mid+.009*broad)%w;yy=(y+.006*mid+.006*broad+.14)%h
 heights=rng.uniform(.83,1.17,6);heights*=h/heights.sum();edges=np.r_[0,np.cumsum(heights)];edges[-1]=h
 row=np.searchsorted(edges,yy,side='right')-1;v=(yy-edges[row])/heights[row]
 vd=np.minimum(v,1-v)*heights[row];u=np.zeros((N,N));ud=np.zeros_like(u);col=np.zeros((N,N),dtype=int)
 for j in range(6):
  mask=row==j;cw=rng.uniform(.58,1.42,4);cw*=w/cw.sum();bounds=np.r_[0,np.cumsum(cw)];bounds[-1]=w
  shifted=(xx[mask]+rng.uniform(0,w))%w;k=np.searchsorted(bounds,shifted,side='right')-1
  uu=(shifted-bounds[k])/cw[k];u[mask]=uu;ud[mask]=np.minimum(uu,1-uu)*cw[k];col[mask]=k
 pigment=pool[rng.integers(len(pool),size=(6,4))];color=center+.72*(pigment[row,col]-center)+EV*math.log(2)
 detail=np.zeros((N,N,3));choice=rng.integers(len(residual),size=(6,4))[row,col];ox=rng.random((6,4))[row,col];oy=rng.random((6,4))[row,col]
 for k,a in enumerate(residual):
  mask=choice==k;ph,pw=a.shape[:2];coords=np.vstack(((oy[mask]+v[mask]*.4)*(ph-1),(ox[mask]+u[mask]*.4)*(pw-1)))
  for c in range(3):detail[mask,c]=map_coordinates(a[:,:,c],coords,order=1,mode='reflect')
 face=smooth((np.minimum(ud,vd)-.0045)/.006)
 stone=np.exp(color+.65*detail*face[...,None]+(.023*fine+.035*mid+.024*broad)[...,None])
 mortar=lin(np.array(MORTAR)/255)*np.exp((.026*fine+.045*mid)[...,None]);base=srgb(stone*face[...,None]+mortar*(1-face[...,None]))
 elevation=.0045*face+(.00036*mid+.00016*fine+.00025*broad)*(.35+.65*face)
 dx=(np.roll(elevation,-1,1)-np.roll(elevation,1,1))/(2*w/N);dy=(np.roll(elevation,-1,0)-np.roll(elevation,1,0))/(2*h/N)
 normal=np.stack((-dx,dy,np.ones_like(dx)),axis=-1);normal/=np.linalg.norm(normal,axis=-1,keepdims=True)
 ao=np.clip(.86+.14*face+.012*mid,.74,1);rough=np.clip(.88+.05*(1-face)+.018*mid+.007*fine,.65,.98);orm=np.stack((ao,rough,np.zeros_like(ao)),axis=-1)
 d=out/'materials'/ID;d.mkdir(parents=True);maps={};checks={}
 for role,a in zip(('baseColor','normal','orm'),(base,normal*.5+.5,orm)):
  f=d/(role+'.png');Image.fromarray(q(a),'RGB').save(f,optimize=True);maps[role]=sha(f)
  b=np.asarray(Image.open(f),dtype=float);assert b.shape==(N,N,3)
  if role=='normal':assert np.max(abs(np.linalg.norm(b/127.5-1,axis=-1)-1))<.014 and (b[:,:,2]/127.5-1).min()>.65
  if role=='orm':assert np.all(b[:,:,2]==0) and b[:,:,0].min()>=180 and b[:,:,1].min()>=160
  ratios=[float(np.abs(np.take(b,0,axis=k)-np.take(b,-1,axis=k)).mean()/max(np.abs(np.diff(b,axis=k)).mean(),.1)) for k in (0,1)]
  assert max(ratios)<2.5;checks[role]=ratios
 write(out/'manifest.json',{'id':ID,'buildingId':BUILDING,'sourceArchiveSha256':SOURCE_ZIP,'sourceSha256':SOURCE_SHA,'panelSha256':sha(panel/'rectified-reference.png'),'creator':r['creator'],'source':r['source'],'captureDate':r['captureDate'],'license':r['license'],'licenseUrl':r['licenseUrl'],'quad':QUAD,'panelSize':SIZE,'cropPixels':CROPS,'tileMeters':TILE,'estimatedExposureEV':EV,'size':N,'maps':maps,'checks':checks,'changes':'Perspective corrected wall patch, broad illumination suppression, photo-derived pigment and fine texture, authored irregular courses and surface relief. Not measured BRDF, current-condition survey or calibrated geometry.','runtimeApproved':False,'gpuCompressionVerified':False})
 (out/'ATTRIBUTION.txt').write_text('Andrew Jameson, Wells House Detroit MI, 2008-09-27. '+r['source']+'\nCC BY-SA 3.0 https://creativecommons.org/licenses/by-sa/3.0/\nAdaptation: cropped perspective-corrected wall, estimated exposure, reconstructed periodic ashlar; derived material maps CC BY-SA 3.0.\n',encoding='utf8')
 print(json.dumps({'maps':maps,'panel':sha(panel/'rectified-reference.png'),'seams':checks}))

if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('archive',type=Path);p.add_argument('out',type=Path);a=p.parse_args();build(a.archive,a.out)
