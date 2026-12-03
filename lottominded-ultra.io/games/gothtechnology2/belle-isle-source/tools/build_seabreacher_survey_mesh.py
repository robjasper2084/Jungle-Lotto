"""Generate review-only mesh and coverage SVG; never publish or enable diving."""
import argparse
import json
import math
from pathlib import Path


def build_review(pack):
    cols, rows, size = pack['cols'], pack['rows'], pack['cellSize']
    x0, z0 = pack['originX'], pack['originZ']
    cells = pack['cells']
    if pack['schema'] != 1 or pack['coordinateFrame'] != 'belle-map-xz-metres' or pack['verticalFrame'] != 'depth-below-local-game-water':
        raise ValueError('Unsupported survey grid')
    if not isinstance(cols, int) or not isinstance(rows, int) or not 0 < cols*rows <= 1000000 or cols < 1 or rows < 1 or len(cells) != cols*rows or not all(math.isfinite(v) for v in (size,x0,z0)) or not 0 < size <= 5:
        raise ValueError('Invalid grid dimensions')
    obj = ['# Historical local-LWD game review; no collision or navigation approval', 'o Seabreacher_survey_review']
    svg = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{cols*5+32}" height="{rows*5+88}" viewBox="0 0 {cols*5+32} {rows*5+88}">', '<rect width="100%" height="100%" fill="#18262b"/>', '<text x="16" y="21" fill="white" font-family="sans-serif" font-size="14">Surveyed depth review — local LWD</text>', '<text x="16" y="40" fill="#c7d4d8" font-family="sans-serif" font-size="10">Blue/green: covered cells · gray: unknown · not navigable</text>', f'<rect x="16" y="48" width="{cols*5}" height="{rows*5}" fill="#4a4f51"/>']
    count = 0
    for i, c in enumerate(cells):
        if c is None:
            continue
        depth, uncertainty = c['minDepth'], c['uncertainty']
        if not math.isfinite(depth) or not math.isfinite(uncertainty) or uncertainty < 0 or depth <= uncertainty+.001:
            raise ValueError('Invalid reviewed depth cell')
        d = math.floor((depth-uncertainty-.001)*1000)/1000
        row, col = divmod(i, cols)
        x, z = x0+col*size, z0+row*size
        y = -d
        # Four independent vertices; do not span any missing cell or smooth the floor.
        for a,b in [(x,z),(x,z+size),(x+size,z+size),(x+size,z)]:
            obj.append(f'v {a:.3f} {y:.3f} {b:.3f}')
        j = count*4+1
        obj.extend((f'f {j} {j+1} {j+2}', f'f {j} {j+2} {j+3}'))
        count += 1
        hue = 165 + min(1,d/15)*60
        svg.append(f'<rect x="{16+col*5}" y="{48+row*5}" width="5" height="5" fill="hsl({hue:.0f},65%,44%)"/>')
    svg.extend((f'<text x="16" y="{rows*5+66}" fill="#c7d4d8" font-family="sans-serif" font-size="10">{count}/{cols*rows} covered · north up · {size:g} m cells</text>', '</svg>'))
    return '\n'.join(obj)+'\n', '\n'.join(svg)+'\n', {'coveredCells':count,'vertices':4*count,'triangles':2*count,'unknownCells':cols*rows-count,'reviewOnly':True}


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('pack',type=Path)
    p.add_argument('--out',type=Path,required=True)
    a=p.parse_args()
    obj,svg,receipt=build_review(json.loads(a.pack.read_text()))
    a.out.mkdir(parents=True,exist_ok=True)
    (a.out/'riverbed-review.obj').write_text(obj)
    (a.out/'coverage-review.svg').write_text(svg)
    (a.out/'mesh-report.json').write_text(json.dumps(receipt,indent=2)+'\n')
    print(json.dumps(receipt))


if __name__=='__main__':
    main()
