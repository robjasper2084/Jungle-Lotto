"""Deterministically sculpt editable river canyon height samples.

The exported float32 sample grid is the runtime render AND collision authority.
Artistic terrain, not NOAA/surveyed bathymetry. Metres, world X/Z and height Y.
No overhangs. Edges retain the existing riverbed height for a continuous seam.

Usage: python sculpt_river_canyons.py --out /path/to/output-directory
"""
import argparse
import json
import math
import struct
from pathlib import Path

BASE = -5.52
STEP = 2
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--out', required=True, type=Path,
                    help='Directory for detroit-river-canyons.json.')
args = parser.parse_args()
OUT = args.out.expanduser().resolve()
OUT.mkdir(parents=True, exist_ok=True)

def f32(x): return struct.unpack('f',struct.pack('f',x))[0]
def clamp(x,a=0.,b=1.): return min(b,max(a,x))
def smooth(a,b,x):
    t=clamp((x-a)/(b-a))
    return t*t*(3-2*t)

def channel_depth(distance, maximum):
    # Broad silt floor plus gently rounded limestone shelves.
    # At least 18 m of usable floor, then sloped shoulders rather than sheer walls.
    d=abs(distance)
    shelves=[(0,maximum),(9,maximum-.12),(18,maximum-1.55),
             (29,maximum-3.3),(39,maximum-4.8),(55,.32),(70,0)]
    for (a,da),(b,db) in zip(shelves,shelves[1:]):
        if a<=d<=b:
            return da+(db-da)*smooth(a,b,d)
    return 0.

tiles=[]
for k,(id,name,cx,cz,width,depth,total_depth,phase) in enumerate([
    ('macarthur-channel','MacArthur channel',80,590,220,160,13.35,.4),
    ('south-channel-canyon','South channel canyon',1200,1670,320,200,14.0,1.1),
    ('east-channel-valleys','East channel valleys',3500,1130,300,180,13.7,2.0),
]):
    ox,oz=cx-width/2,cz-depth/2
    cols,rows=int(width/STEP)+1,int(depth/STEP)+1
    samples=[]
    for j in range(rows):
        z=oz+j*STEP
        for i in range(cols):
            x=ox+i*STEP
            u=(x-ox)/width
            edge=min(x-ox,ox+width-x,z-oz,oz+depth-z)
            if edge<=8:
                height=BASE
            else:
                center=cz+12*math.sin(u*math.tau*.95+phase)+5*math.sin(u*math.tau*1.9-phase)
                center+=3*math.sin(x*.027+phase)
                floor_depth=(total_depth+BASE)-.35*(.5+.5*math.sin(u*math.tau*1.4+phase))
                dist=z-center
                carve=channel_depth(dist,floor_depth)
                if k==2:
                    # A gently merging second valley makes an explorable fork.
                    branch_center=center+32*math.sin(math.pi*clamp((u-.15)/.8))
                    branch=channel_depth(z-branch_center,floor_depth-1.1)*smooth(.16,.32,u)*(1-smooth(.76,.94,u))
                    carve=max(carve,branch)
                shoulder=smooth(8,20,abs(dist))*(1-smooth(48,68,abs(dist)))
                # Limestone bedding produces low-relief, walkable strata.
                strata=(.14*math.sin(x*.22+z*.035)+.08*math.sin(x*.47-z*.13))*shoulder
                silt_ripple=.045*math.sin(x*.52+z*.18)*(1-smooth(9,18,abs(dist)))
                height=BASE-smooth(8,32,edge)*(carve+strata+silt_ripple)
            samples.append(f32(min(BASE,height)))
    tiles.append({'id':id,'name':name,'originX':ox,'originZ':oz,'cols':cols,'rows':rows,
      'heights':samples,'authoredCenter':{'x':cx,'z':cz},
      'minimumHeight':min(samples),'maximumHeight':max(samples),
      'outerFlatBandMetres':8,'minimumMainValleyFloorWidthMetres':18,
      'terrainSource':'Blender editable sculpted heightfield, artistic bathymetry',
      'material':'Higgsfield limestone/dolomite/silt base color adb323ae-c20d-4ef8-a73d-662302361077'})

data={'version':1,'baseHeight':f32(BASE),'step':STEP,'tiles':tiles,
 'coordinateSystem':{'up':'+Y','horizontal':['X','Z'],'units':'metres'},
 'topology':{'vertices':'row major: x increases by column; z increases by row',
  'quadCorners':{'a':'row,col','b':'row,col+1','c':'row+1,col+1','d':'row+1,col'},
  'triangles':[['a','d','b'],['b','d','c']],'diagonal':['b','d'],'frontFace':'+Y'},
 'collision':'Use exact mesh triangle interpolation, not bilinear heights.',
 'notSurveyedBathymetry':True,'seed':34319}
path=OUT/'detroit-river-canyons.json'
path.write_text(json.dumps(data,separators=(',',':'))+'\n')
print(json.dumps({'path':str(path),'bytes':path.stat().st_size,'tiles':[{
 'id':t['id'],'cols':t['cols'],'rows':t['rows'],'minimumHeight':t['minimumHeight'],
 'vertices':t['cols']*t['rows'],'triangles':(t['cols']-1)*(t['rows']-1)*2} for t in tiles]},indent=2))
