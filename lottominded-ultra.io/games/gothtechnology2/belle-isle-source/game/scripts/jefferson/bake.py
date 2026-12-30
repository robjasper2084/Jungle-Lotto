"""Recover the original Principled BSDF controls and bake local indirect visibility.
Run after export.py against the same .blend, with -- <work>/result.
"""
import bpy, gzip, json, math, sys
import numpy as np
from pathlib import Path
from mathutils import Vector
from mathutils.bvhtree import BVHTree

dest = Path(sys.argv[sys.argv.index('--')+1])
meta = json.loads((dest/'index.json').read_text())
def material(name):
    # The transfer wraps the authored mural and animated pennants in new IDs.
    if name == 'Painted mural':
        name = 'River flight | Higgsfield'
    if name == 'Flag cloth':
        return [.88, 0, 1, 0]
    nodes = bpy.data.materials[name].node_tree.nodes
    def node(kind):
        return next((n for n in nodes if n.type == kind), None)
    bsdf = node('BSDF_PRINCIPLED').inputs
    bump = node('BUMP')
    repeat, depth = 1, 0
    if bump:
        repeat = 1 / node('VECT_MATH').inputs['Scale'].default_value
        depth = bump.inputs['Distance'].default_value * bump.inputs['Strength'].default_value
    return [round(v, 6) for v in (bsdf['Roughness'].default_value,
            bsdf['Metallic'].default_value, repeat, depth)]

finishes = [material(name) for name, *_ in meta['materials']]
(dest/'finishes.json').write_text(json.dumps(finishes))
data = gzip.decompress((dest/'blocks.bin').read_bytes())
# Cosine-weighted golden-angle hemisphere. Each ray fades to zero influence
# at 1.6 m. Only indirect light is attenuated, so daylight remains dynamic.
samples = []
for i in range(16):
    r = math.sqrt((i+.5)/16)
    a = math.pi * (3 - math.sqrt(5)) * i
    samples.append((r*math.cos(a), r*math.sin(a), math.sqrt(1-r*r)))

def local_visibility(points, normals, faces, codes):
    # A short inset into the owning face avoids self hits at coplanar corners.
    # Normals are per face and vertices are split at those boundaries.
    a,b,c = faces.T
    middles = (points[a] + points[b] + points[c]) / 3
    target = np.empty_like(points)
    target[a] = target[b] = target[c] = middles
    inset = target - points
    origins = points + inset * np.minimum(.13, .028 / np.maximum(1e-6,
              np.linalg.norm(inset, axis=1, keepdims=True))) + .009 * normals
    tree = BVHTree.FromPolygons(points.tolist(), faces.tolist(), all_triangles=True)
    cast = tree.ray_cast
    directions = {}
    radiance = bytearray([255])*len(points)
    for i,(origin,normal,code) in enumerate(zip(origins.tolist(), normals.tolist(), codes.tolist())):
        if code == 32:
            continue
        key = tuple(normal)
        rays = directions.get(key)
        if rays is None:
            z = Vector(normal).normalized()
            x = z.orthogonal().normalized()
            y = z.cross(x)
            rays = directions[key] = [x*u+y*v+z*w for u,v,w in samples]
        start = Vector(origin)
        loss = 0.
        for ray in rays:
            distance = cast(start, ray, 1.6)[3]
            if distance is not None:
                loss += (1 - distance/1.6)**2
        radiance[i] = round(255 * (1 - .86*loss/len(rays)))
    return radiance

offset = 0
ao = bytearray()
for tile, (_,_,_,scale,n,ni) in enumerate(meta['tiles']):
    padded = (n+3)&~3
    xyz = np.frombuffer(data,'<i2',n*3,offset).reshape(-1,3).astype('f') * scale
    normals = np.frombuffer(data,'i1',n*3,offset+6*padded).reshape(-1,3).astype('f')/127
    codes = np.frombuffer(data,'u1',n,offset+9*padded)
    offset += padded*10
    faces = np.frombuffer(data,'<u4' if n>65535 else '<u2',ni,offset).reshape(-1,3)
    offset += (faces.nbytes+3)&~3
    if scale < 1/256: # The small emissive sign bevels do not occlude the street.
        ao.extend(bytes([255])*n)
    else:
        ao.extend(local_visibility(xyz,normals,faces,codes))
    if tile%10 == 0:
        print('Baked',tile+1,len(ao),flush=True)
assert len(ao) == meta['vertices'] and offset == len(data)
(dest/'visibility.bin').write_bytes(ao)
