"""Historical survey game-data review, not a navigation or safety product."""
import argparse
import hashlib
import json
import math
from pathlib import Path

import numpy as np
import rasterio
from pyproj import CRS, Transformer
from rasterio.windows import Window

ORIGIN = (-83.00175, 42.34680)
METRES = 111320
X_METRES = METRES * math.cos(math.radians(ORIGIN[1]))
SOURCES = ('H13618', 'H13619')
BASE = 'https://data.ngdc.noaa.gov/platforms/ocean/nos/coast/H12001-H14000'
PILOT = (400, 400, 120, 100, 5)  # X, Z, cols, rows, metres; Boat Club review rectangle.
PAD = 3.0  # Game review registration reserve, not a survey accuracy certification.


def source_name(s):
    if s not in SOURCES:
        raise ValueError('Unknown survey')
    return f'{s}_MB_50cm_LWD_1of1.bag'


def source_url(s):
    return f'{BASE}/{s}/BAG/{source_name(s)}'


def sha256(path):
    with path.open('rb') as f:
        return hashlib.file_digest(f, 'sha256').hexdigest()


def world_to_lonlat(x, z):
    return ORIGIN[0] + x / X_METRES, ORIGIN[1] - z / METRES


def cell_windows(grid, transform, inv):
    """Project densified cell edges and enclose all source pixels, with reserve."""
    x0, z0, cols, rows, size = grid
    cx, cz = np.meshgrid(x0 + np.arange(cols) * size, z0 + np.arange(rows) * size)
    offsets = [(a, b) for a in np.linspace(0, size, 5) for b in np.linspace(0, size, 5)]
    east, north = [], []
    for dx, dz in offsets:
        lon, lat = world_to_lonlat(cx + dx, cz + dz)
        e, n = transform.transform(lon, lat, errcheck=True)
        east.append(e)
        north.append(n)
    left, right = np.min(east, axis=0) - PAD, np.max(east, axis=0) + PAD
    bottom, top = np.min(north, axis=0) - PAD, np.max(north, axis=0) + PAD
    # Verified north-up, nonrotated BAG affine only.
    return tuple(a.astype(np.int64).ravel() for a in (
        np.floor(inv.a * left + inv.c), np.ceil(inv.a * right + inv.c),
        np.floor(inv.e * top + inv.f), np.ceil(inv.e * bottom + inv.f)))


def reduce_cells(elevation, uncertainty, windows, raster_shape, offset):
    """Never interpolate or fill missing source observations."""
    col0, row0 = offset
    height, width = raster_shape
    result = []
    for l, r, t, b in zip(*windows):
        if l < 0 or t < 0 or r > width or b > height or l >= r or t >= b:
            result.append(None)
            continue
        e = elevation[t-row0:b-row0, l-col0:r-col0]
        u = uncertainty[t-row0:b-row0, l-col0:r-col0]
        if e.shape != (b-t, r-l) or u.shape != e.shape or np.ma.getmaskarray(e).any() or np.ma.getmaskarray(u).any():
            result.append(None)
            continue
        e, u = np.asarray(e), np.asarray(u)
        if not np.isfinite(e).all() or not np.isfinite(u).all() or np.any(e >= 0) or np.any(u < 0):
            result.append(None)
            continue
        depth = math.floor(float(-e.max()) * 1000) / 1000
        error = math.ceil(float(u.max()) * 1000) / 1000
        result.append((depth, error) if depth > error + .001 else None)
    return result


def import_bag(path, grid):
    with rasterio.open(path) as ds:
        t = ds.transform
        crs = CRS.from_user_input(ds.crs) if ds.crs is not None else None
        horizontal = next((c for c in crs.sub_crs_list if c.is_projected), None) if crs is not None and crs.is_compound else crs
        if ds.driver != 'BAG' or ds.count < 2 or horizontal is None or not horizontal.equals(CRS.from_epsg(26917), ignore_axis_order=True):
            raise ValueError('Expected NAD83 / UTM zone 17N BAG with two bands')
        if abs(t.a - .5) > 1e-6 or abs(t.e + .5) > 1e-6 or t.b != 0 or t.d != 0:
            raise ValueError('Unexpected BAG resolution or orientation')
        if (ds.descriptions[0] or '').lower() != 'elevation' or (ds.descriptions[1] or '').lower() != 'uncertainty':
            raise ValueError('Unexpected BAG band labels')
        if any(v is None or not np.isfinite(v) for v in ds.nodatavals[:2]):
            raise ValueError('Missing explicit no-data markers')
        tf = Transformer.from_crs(4326, 26917, always_xy=True, allow_ballpark=False)
        win = cell_windows(grid, tf, ~t)
        l, r = max(0, int(win[0].min())), min(ds.width, int(win[1].max()))
        top, bottom = max(0, int(win[2].min())), min(ds.height, int(win[3].max()))
        if l >= r or top >= bottom:
            return [None] * (grid[2] * grid[3])
        if (r-l)*(bottom-top) > 20_000_000:
            raise ValueError('Review raster window budget exceeded')
        data = ds.read([1, 2], window=Window(l, top, r-l, bottom-top), masked=True)
        return reduce_cells(data[0], data[1], win, (ds.height, ds.width), (l, top))


def merge_surveys(results):
    """Every accepted cell is complete in at least one survey; never stitch holes."""
    merged = []
    for candidates in zip(*results):
        available = [(v[0]-v[1], i, v) for i, v in enumerate(candidates) if v is not None]
        if not available:
            merged.append(None)
            continue
        _, i, (depth, error) = min(available)
        merged.append({'minDepth': depth, 'uncertainty': error, 'source': i})
    return merged


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source-dir', type=Path, required=True)
    parser.add_argument('--map', type=Path, required=True)
    parser.add_argument('--out', type=Path, required=True)
    args = parser.parse_args()
    if tuple(json.loads(args.map.read_text())['origin']) != ORIGIN:
        raise ValueError('Map origin changed; re-register survey first')
    sources, results = [], []
    for s in SOURCES:
        path = args.source_dir / source_name(s)
        digest = sha256(path)
        sources.append({'id': s, 'url': source_url(s), 'sha256': digest,
                        'horizontalDatum': 'NAD83 / UTM zone 17N (EPSG:26917)',
                        'verticalDatum': 'IGLD-1985 local LWD, NOAA LWD product',
                        'transform': 'Inverse Belle map projection; EPSG:4326 to 26917; 3m envelope pad; depth=-LWD elevation; fictional game surface=local chart datum'})
        results.append(import_bag(path, PILOT))
    x, z, cols, rows, size = PILOT
    cells = merge_surveys(results)
    pack = {'schema': 1, 'coordinateFrame': 'belle-map-xz-metres', 'verticalFrame': 'depth-below-local-game-water',
            'mapOrigin': list(ORIGIN), 'originX': x, 'originZ': z, 'cols': cols, 'rows': rows,
            'cellSize': size, 'sources': sources, 'cells': cells}
    valid = [v for v in cells if v is not None]
    report = {'status': 'review-only', 'sourceCoverage': [sum(v is not None for v in a) for a in results],
              'coveredCells': len(valid), 'totalCells': len(cells), 'gameMapSha256': sha256(args.map),
              'registrationPadM': PAD, 'sourceBytes': [ (args.source_dir/source_name(s)).stat().st_size for s in SOURCES ],
              'minimumConservativeDepth': min((v['minDepth']-v['uncertainty'] for v in valid), default=None),
              'maximumConservativeDepth': max((v['minDepth']-v['uncertainty'] for v in valid), default=None),
              'limitations': 'Historical local LWD reference; no real-time water level, verified collision/shoreline/reef exclusion, or geographic dive authorization.'}
    args.out.mkdir(parents=True, exist_ok=True)
    (args.out/'depth-pack.json').write_text(json.dumps(pack, separators=(',', ':'), allow_nan=False)+'\n')
    report['packSha256'] = sha256(args.out/'depth-pack.json')
    (args.out/'report.json').write_text(json.dumps(report, indent=2, allow_nan=False)+'\n')
    print(json.dumps(report, indent=2))
    if not valid:
        raise SystemExit('No complete surveyed cells in pilot rectangle; geographic dive remains disabled')


if __name__ == '__main__':
    main()
