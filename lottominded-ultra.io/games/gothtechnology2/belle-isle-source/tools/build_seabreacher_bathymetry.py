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
PAD = 3.0  # Minimum game review registration reserve, not a survey accuracy certification.
# NOAA HSSD 2021 specifies NAD83(2011) for current US surveys. Both known
# NAD83 realizations must be identified from the BAG, never assigned by name.
HORIZONTAL_EPSGS = (26917, 6346)
# Retain source identity from the completed original download in run 47018546709.
EXPECTED_SHA256 = {
    'H13618': 'a071c27659463a9a38aa9fe0e6d9516b55b8a7868ba500a6d73bea600af5fa20',
    'H13619': '26200ce6a2527895978e990abb9d7e8e5f2c8adef718a8be9b1892d236866769',
}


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


def cell_windows(grid, transform, inv, pad=PAD):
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
    left, right = np.min(east, axis=0) - pad, np.max(east, axis=0) + pad
    bottom, top = np.min(north, axis=0) - pad, np.max(north, axis=0) + pad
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


def horizontal_epsg(crs):
    if crs is None:
        raise ValueError('Missing BAG CRS')
    horizontal = next((c for c in crs.sub_crs_list if c.is_projected), None) if crs.is_compound else crs
    if horizontal is None:
        raise ValueError('No projected horizontal CRS in BAG')
    for epsg in HORIZONTAL_EPSGS:
        if horizontal.equals(CRS.from_epsg(epsg), ignore_axis_order=True):
            return epsg
    raise ValueError(f'Unsupported BAG horizontal CRS: {horizontal.name!r}; authority={horizontal.to_authority()}')


def describe_bag(path):
    # Gather before validation, for BOTH input products even if one is rejected.
    with rasterio.open(path) as ds:
        crs = CRS.from_user_input(ds.crs) if ds.crs is not None else None
        return {
            'filename': path.name, 'driver': ds.driver, 'count': ds.count,
            'crsWkt': crs.to_wkt() if crs is not None else None,
            'crsName': crs.name if crs is not None else None,
            'crsAuthority': crs.to_authority() if crs is not None else None,
            'subCrs': [{'name': c.name, 'authority': c.to_authority(), 'wkt': c.to_wkt()} for c in crs.sub_crs_list] if crs is not None else [],
            'transform': list(ds.transform), 'bounds': list(ds.bounds),
            'width': ds.width, 'height': ds.height, 'bands': list(ds.descriptions),
            'nodata': [v if v is None or math.isfinite(v) else str(v) for v in ds.nodatavals],
            'units': list(ds.units), 'tags': ds.tags(), 'bagXml': ds.tags(ns='xml:BAG'),
        }


def import_bag(path, grid, provenance=None):
    with rasterio.open(path) as ds:
        t = ds.transform
        crs = CRS.from_user_input(ds.crs) if ds.crs is not None else None
        if ds.driver != 'BAG':
            raise ValueError(f'Expected BAG driver, got {ds.driver!r}')
        if ds.count < 2:
            raise ValueError(f'Expected at least two BAG bands, got {ds.count}')
        epsg = horizontal_epsg(crs)
        if abs(t.a - .5) > 1e-6 or abs(t.e + .5) > 1e-6 or t.b != 0 or t.d != 0:
            raise ValueError(f'Unexpected BAG resolution or orientation: {t}')
        if (ds.descriptions[0] or '').lower() != 'elevation' or (ds.descriptions[1] or '').lower() != 'uncertainty':
            raise ValueError(f'Unexpected BAG band labels: {ds.descriptions!r}')
        if any(v is None or not np.isfinite(v) for v in ds.nodatavals[:2]):
            raise ValueError(f'Missing explicit no-data markers: {ds.nodatavals!r}')
        tf = Transformer.from_crs(4326, epsg, always_xy=True, allow_ballpark=False)
        tf.transform(*ORIGIN, errcheck=True)
        operation = tf.get_last_used_operation()
        accuracy = operation.accuracy
        if not math.isfinite(accuracy) or accuracy < 0:
            raise ValueError('Unknown horizontal transformation accuracy')
        # Do not shrink the previous 3 m reserve; add the reported operation accuracy.
        pad = PAD + accuracy
        if provenance is not None:
            provenance.update({'horizontalDatum': f'{CRS.from_epsg(epsg).name} (EPSG:{epsg})',
                               'horizontalEpsg': epsg, 'horizontalTransformAccuracyM': accuracy,
                               'registrationPadM': pad,
                               'transform': f'Inverse Belle map projection; EPSG:4326 to {epsg}; {pad:g}m envelope pad; depth=-LWD elevation; fictional game surface=local chart datum',
                               'horizontalOperation': operation.definition})
        win = cell_windows(grid, tf, ~t, pad)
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
    sources, results, metadata, errors = [], [], {}, []
    args.out.mkdir(parents=True, exist_ok=True)
    for s in SOURCES:
        path = args.source_dir / source_name(s)
        try:
            digest = sha256(path)
            metadata[s] = {'sha256': digest, 'bytes': path.stat().st_size}
            metadata[s].update(describe_bag(path))
            if digest != EXPECTED_SHA256[s]:
                raise ValueError(f'Source SHA-256 changed for {s}; review original bytes before import')
        except Exception as exc:
            metadata.setdefault(s, {})['error'] = str(exc)
            errors.append(f'{s}: {exc}')
    (args.out/'source-metadata.json').write_text(json.dumps(metadata, indent=2, allow_nan=False)+'\n')
    if errors:
        raise ValueError('; '.join(errors))
    for s in SOURCES:
        path = args.source_dir / source_name(s)
        source = {'id': s, 'url': source_url(s), 'sha256': metadata[s]['sha256'],
                  'verticalDatum': 'IGLD-1985 local LWD, NOAA LWD product; source XML retained for review'}
        try:
            results.append(import_bag(path, PILOT, source))
            sources.append(source)
        except Exception as exc:
            errors.append(f'{s}: {exc}')
    if errors:
        (args.out/'import-errors.json').write_text(json.dumps(errors, indent=2)+'\n')
        raise ValueError('; '.join(errors))
    x, z, cols, rows, size = PILOT
    cells = merge_surveys(results)
    pack = {'schema': 1, 'coordinateFrame': 'belle-map-xz-metres', 'verticalFrame': 'depth-below-local-game-water',
            'mapOrigin': list(ORIGIN), 'originX': x, 'originZ': z, 'cols': cols, 'rows': rows,
            'cellSize': size, 'sources': sources, 'cells': cells}
    valid = [v for v in cells if v is not None]
    report = {'status': 'review-only', 'sourceCoverage': [sum(v is not None for v in a) for a in results],
              'coveredCells': len(valid), 'totalCells': len(cells), 'gameMapSha256': sha256(args.map),
              'registrationPadM': max(s['registrationPadM'] for s in sources), 'sourceBytes': [ (args.source_dir/source_name(s)).stat().st_size for s in SOURCES ],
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
