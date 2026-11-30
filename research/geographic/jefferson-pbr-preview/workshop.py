"""Offline Jefferson material workshop. No network or game runtime writes."""
import argparse, hashlib, json, math
from pathlib import Path
import numpy as np
from PIL import Image, ImageOps

MATERIALS = {
    'red-brick': ((130,67,47), 0.86, (8,24), 2.0),
    'buff-brick': ((174,151,111), 0.84, (8,24), 2.0),
    'limestone': ((192,183,159), 0.78, (4,8), 2.0),
    'rough-stone': ((125,118,105), 0.92, (5,10), 2.0),
    'terracotta': ((139,60,40), 0.81, (8,8), 2.0),
    'sidewalk-concrete': ((151,148,139), 0.9, (2,2), 3.0),
    'asphalt': ((61,62,61), 0.94, None, 2.0),
    'painted-metal': ((44,52,51), 0.55, None, 1.0),
}
LANDMARKS = [
    ('detroit-89989','Stearns / Lofts at Rivertown','6533 E Jefferson','red-brick,limestone'),
    ('868842406','Garden Court','2900 E Jefferson','red-brick,limestone'),
    ('114282642','Bagley House','2921 E Jefferson','red-brick,terracotta'),
    ('955779335','Wells House','2931 E Jefferson','rough-stone,terracotta'),
    ('957898908','Pasadena Apartments','2170 E Jefferson','buff-brick,limestone'),
    ('jefferson-city-8423552-0','The Palms','1001 E Jefferson','limestone,red-brick'),
]
def sha(p): return hashlib.sha256(p.read_bytes()).hexdigest()
def write_json(p,d): p.write_text(json.dumps(d,indent=2)+'\n',encoding='utf-8')
def png(p,a): Image.fromarray(np.uint8(np.clip(np.rint(a),0,255))).save(p)
def make_tile(name, spec, n, seed):
    rgb, rough, grid, meters = spec
    rng=np.random.default_rng(seed)
    y,x=np.indices((n,n),dtype=np.float32); x/=n; y/=n
    noise=np.zeros((n,n),np.float32)
    for f,amp in [(2,.42),(5,.26),(13,.16),(31,.10),(73,.06)]:
        for _ in range(4):
            k,l=rng.integers(1,f+1,2); noise+=amp/4*np.sin(2*np.pi*(k*x+l*y)+rng.uniform(0,2*np.pi))
    grain=rng.normal(0,1,(n,n)).astype(np.float32)
    surface=noise*0.17+grain*.018
    h=surface.copy(); color=np.array(rgb,dtype=np.float32)[None,None,:]*(1+noise[...,None]*.19+grain[...,None]*.025)
    if grid:
        cols,rows=grid; ry=y*rows; row=np.floor(ry).astype(int); rx=x*cols+0.5*(row%2 if name!='sidewalk-concrete' else 0)
        fx=rx%1; fy=ry%1; dx=np.minimum(fx,1-fx); dy=np.minimum(fy,1-fy)
        joint=np.clip(np.minimum(dx/.038,dy/.075),0,1)
        if name=='rough-stone': joint=np.clip(joint+noise*.27,0,1)
        shades=rng.uniform(.83,1.17,(rows,cols)); tone=shades[row%rows,np.floor(rx).astype(int)%cols]
        color=color*tone[...,None]*joint[...,None]+np.array([118,112,101])[None,None,:]*(1-joint[...,None]); h+=.23*joint
    if name=='asphalt':
        speck=rng.random((n,n))>.91; color+=speck[...,None]*rng.uniform(9,29,(n,n,1)); h+=speck*.04
    # Periodic central differences. Image y grows downward; green is tangent +Y up.
    gx=(np.roll(h,-1,1)-np.roll(h,1,1))*1.8; gy=(np.roll(h,-1,0)-np.roll(h,1,0))*1.8
    normal=np.stack([-gx,gy,np.ones_like(h)],axis=-1); normal/=np.linalg.norm(normal,axis=-1,keepdims=True)
    ao=np.clip(.90+(h-h.mean())*.8,.55,1); rr=np.clip(rough+noise*.08+grain*.015,.05,1)
    # Painted metal is paint (dielectric); no exposed-metal mask is claimed.
    orm=np.stack([ao,rr,np.zeros_like(h)],axis=-1)*255
    return color,(normal*.5+.5)*255,orm,meters

def build(out,n):
    if n not in (256,512,1024,2048): raise ValueError('size must be 256, 512, 1024 or 2048')
    out.mkdir(parents=True,exist_ok=False); assets=[]
    for i,(name,spec) in enumerate(MATERIALS.items()):
        d=out/name; d.mkdir(); color,normal,orm,meters=make_tile(name,spec,n,1420+i)
        maps={}
        for role,a in [('baseColor',color),('normal',normal),('orm',orm)]:
            p=d/(role+'.png'); png(p,a); maps[role]={'path':str(p.relative_to(out)), 'sha256':sha(p)}
        assets.append({'id':name,'tileMeters':meters,'size':n,'origin':'original-procedural','maps':maps,'runtimeApproved':False})
    write_json(out/'manifest.json',{'schema':1,'status':'preview-only','colorSpace':{'baseColor':'sRGB','normal':'linear','orm':'linear'},'ormChannels':{'R':'occlusion','G':'roughness','B':'metallic'},'materials':assets,'candidateAssignments':[{'buildingId':a,'name':b,'address':c,'materials':d.split(','),'approved':False} for a,b,c,d in LANDMARKS], 'referenceRevision':'79a3b0c9023fac24962048e4495fa50a74fbb84e','nativePerformanceVerified':False})
    verify(out)

def verify(out):
    m=json.loads((out/'manifest.json').read_text()); assert m['status']=='preview-only' and not m['nativePerformanceVerified']
    assert {a['id'] for a in m['materials']}==set(MATERIALS)
    count=0
    for a in m['materials']:
        assert not a['runtimeApproved'] and a['origin']=='original-procedural'
        assert set(a['maps'])=={'baseColor','normal','orm'}
        for role,r in a['maps'].items():
            p=(out/r['path']).resolve(); assert p.is_relative_to(out.resolve()) and sha(p)==r['sha256']; im=Image.open(p); im.load(); assert im.size==(a['size'],)*2 and im.mode=='RGB'
            if role=='normal':
                v=np.asarray(im,dtype=np.float32)/127.5-1; assert np.max(abs(np.linalg.norm(v,axis=-1)-1))<.016
            if role=='orm': assert np.max(np.asarray(im)[:,:,2])==0
            count+=1
    assert all(not a['approved'] for a in m['candidateAssignments'])
    print(f'PASS: {count} PNG maps, checksums, dimensions, normal lengths, dielectric ORM; preview only')

def rectify(photo,receipt,quad,width,height,out):
    meta=json.loads(receipt.read_text()); allowed={'original','CC0-1.0','CC-BY-4.0','CC-BY-SA-3.0','CC-BY-SA-4.0','written-permission'}
    if meta.get('license') not in allowed or meta.get('derivativeUseConfirmed') is not True or not all(isinstance(meta.get(k),str) and meta[k].strip() for k in ['creator','source','rightsEvidence','captureDate']): raise ValueError('Complete derivative-use rights receipt required')
    if any(t in meta['source'].lower() for t in ('google','streetview','street-view','street view','gstatic')): raise ValueError('Google/Street View sources are excluded')
    if meta.get('sourceSha256')!=sha(photo): raise ValueError('Source hash mismatch')
    if not (2<=width<=4096 and 2<=height<=4096): raise ValueError('Invalid output dimensions')
    im=ImageOps.exif_transpose(Image.open(photo)).convert('RGB'); q=np.array(quad,dtype=float).reshape(4,2)
    if not np.isfinite(q).all() or np.any(q<0) or np.any(q[:,0]>=im.width) or np.any(q[:,1]>=im.height): raise ValueError('Corners outside image')
    e=np.roll(q,-1,axis=0)-q; cross=e[:,0]*np.roll(e[:,1],-1)-e[:,1]*np.roll(e[:,0],-1)
    if np.any(cross<=1): raise ValueError('Use convex clockwise TL, TR, BR, BL corners')
    A=[]; b=[]
    for (u,v),(x,y) in zip([(0,0),(width-1,0),(width-1,height-1),(0,height-1)],q):
        A.extend([[u,v,1,0,0,0,-x*u,-x*v],[0,0,0,u,v,1,-y*u,-y*v]]); b.extend([x,y])
    coeff=np.linalg.solve(A,b); out.mkdir(parents=True,exist_ok=False)
    p=out/'rectified-reference.png'; im.transform((width,height),Image.Transform.PERSPECTIVE,tuple(coeff),Image.Resampling.BICUBIC).save(p)
    write_json(out/'receipt.json',{'source':meta,'quad':q.tolist(),'outputSize':[width,height],'sha256':sha(p),'changes':'perspective rectification, resampling','outputLicense':meta['license'],'status':'reference-only; shadows, scale and occlusions need human review; not PBR albedo','runtimeApproved':False})

if __name__=='__main__':
    p=argparse.ArgumentParser(); s=p.add_subparsers(dest='cmd',required=True)
    a=s.add_parser('build'); a.add_argument('out',type=Path); a.add_argument('--size',type=int,default=1024)
    a=s.add_parser('verify'); a.add_argument('out',type=Path)
    a=s.add_parser('rectify'); a.add_argument('photo',type=Path); a.add_argument('receipt',type=Path); a.add_argument('out',type=Path); a.add_argument('--quad',type=float,nargs=8,required=True); a.add_argument('--width',type=int,required=True); a.add_argument('--height',type=int,required=True)
    a=p.parse_args()
    if a.cmd=='build': build(a.out,a.size)
    elif a.cmd=='verify': verify(a.out)
    else: rectify(a.photo,a.receipt,a.quad,a.width,a.height,a.out)
