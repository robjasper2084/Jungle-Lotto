"""Verify exported terrain matches authoritative samples, and swim closes cleanly.

Usage: python verify_river_assets.py --assets-dir /path/to/exports
       [--report /path/to/asset-geometry-verification.json]
"""
import argparse
import hashlib
import json
import math
import struct
from pathlib import Path

parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('--assets-dir', required=True, type=Path,
                    help='Directory containing the canonical JSON, both GLBs and limestone runtime texture.')
parser.add_argument('--report', type=Path,
                    help='JSON report output; defaults to asset-geometry-verification.json in --assets-dir.')
args=parser.parse_args()
ROOT=args.assets_dir.expanduser().resolve()
if not ROOT.is_dir():
    parser.error('--assets-dir must be an existing export directory')
REPORT=(args.report.expanduser().resolve() if args.report else ROOT/'asset-geometry-verification.json')
for name in ['detroit-river-canyons.json','detroit-river-canyons-authoring.glb',
             'detroit-river-monster.glb','river-canyon-limestone-basecolor.jpg']:
    if not (ROOT/name).is_file():
        parser.error('Missing input: '+str(ROOT/name))
if REPORT in {ROOT/name for name in ['detroit-river-canyons.json',
              'detroit-river-canyons-authoring.glb','detroit-river-monster.glb',
              'river-canyon-limestone-basecolor.jpg']}:
    parser.error('--report must not overwrite an input asset')

def glb(path):
    raw=path.read_bytes()
    assert raw[:4]==b'glTF'
    n=struct.unpack_from('<I',raw,12)[0]
    doc=json.loads(raw[20:20+n])
    off=20+n
    length=struct.unpack_from('<I',raw,off)[0]
    return doc,raw[off+8:off+8+length]

def values(doc,raw,index):
    a=doc['accessors'][index]
    view=doc['bufferViews'][a['bufferView']]
    size={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}[a['type']]
    fmt={5126:'f',5123:'H',5125:'I',5121:'B'}[a['componentType']]
    stride=view.get('byteStride',struct.calcsize('<'+fmt*size))
    offset=view.get('byteOffset',0)+a.get('byteOffset',0)
    return [struct.unpack_from('<'+fmt*size,raw,offset+i*stride) for i in range(a['count'])]

data=json.loads((ROOT/'detroit-river-canyons.json').read_text())
doc,raw=glb(ROOT/'detroit-river-canyons-authoring.glb')
tiles=[]
for mesh in doc['meshes']:
    tile=next(t for t in data['tiles'] if mesh['name']==t['id']+'_Mesh')
    prim=mesh['primitives'][0]
    positions=values(doc,raw,prim['attributes']['POSITION'])
    max_error=0.
    matched=0
    for x,y,z in positions:
        i=round((x-tile['originX'])/data['step'])
        j=round((z-tile['originZ'])/data['step'])
        if 0<=i<tile['cols'] and 0<=j<tile['rows']:
            max_error=max(max_error,abs(y-tile['heights'][j*tile['cols']+i]))
            matched+=1
    indices=[i[0] for i in values(doc,raw,prim['indices'])]
    upward=True
    for k in range(0,len(indices),3):
        a,b,c=(positions[indices[k+i]] for i in range(3))
        nx=(b[2]-a[2])*(c[0]-a[0])-(b[0]-a[0])*(c[2]-a[2])
        upward=upward and nx>0
    flat=all(tile['heights'][z*tile['cols']+x]==data['baseHeight']
             for z in range(tile['rows']) for x in range(tile['cols'])
             if min(x,tile['cols']-1-x,z,tile['rows']-1-z)*data['step']<=8)
    tiles.append({'id':tile['id'],'exported_vertices':len(positions),
      'matched_to_grid':matched,'max_height_difference_metres':max_error,
      'triangles_face_up':upward,'flat_outer_8m':flat})

doc,raw=glb(ROOT/'detroit-river-monster.glb')
loops=[]
for animation in doc['animations']:
    errors=[];first=math.inf;last=-math.inf
    for channel in animation['channels']:
        sample=animation['samplers'][channel['sampler']]
        times=values(doc,raw,sample['input'])
        output=values(doc,raw,sample['output'])
        first=min(first,times[0][0]);last=max(last,times[-1][0])
        errors.append(max(abs(a-b) for a,b in zip(output[0],output[-1])))
    loops.append({'name':animation['name'],'first_time':first,'last_time':last,
      'duration_seconds':last-first,'channels':len(animation['channels']),
      'maximum_endpoint_component_difference':max(errors)})

report={'terrain_glb_vs_authoritative_grid':tiles,
 'terrain_exact_height_match':all(t['matched_to_grid']==t['exported_vertices'] and t['max_height_difference_metres']==0 for t in tiles),
 'animations':loops,'sha256':{name:hashlib.sha256((ROOT/name).read_bytes()).hexdigest() for name in [
  'detroit-river-monster.glb','detroit-river-canyons.json','river-canyon-limestone-basecolor.jpg']}}
REPORT.parent.mkdir(parents=True,exist_ok=True)
REPORT.write_text(json.dumps(report,indent=2)+'\n')
print(json.dumps(report,indent=2))
assert report['terrain_exact_height_match']
assert all(t['triangles_face_up'] and t['flat_outer_8m'] for t in tiles)
assert len(loops)==1 and abs(loops[0]['duration_seconds']-4)<1e-5
assert loops[0]['first_time']==0 and loops[0]['maximum_endpoint_component_difference']<1e-6
