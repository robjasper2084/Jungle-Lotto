import { LoaderUtils } from 'three';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { unpackAsset } from './unpackAsset.ts';
import paths from './startupAssets.json' with { type: 'json' };

const packedPaths = new Set(paths.map(path => './' + path));

function packedUrl(path: string) {
  const [pathname, search] = path.split('?');
  if (!import.meta.env?.PROD || !packedPaths.has(pathname)) return undefined;
  return pathname + '.gz' + (search === undefined ? '' : '?' + search);
}

async function loadBytes(path: string, packed: boolean) {
  const response = await fetch(path);
  if (!response.ok) throw Error('Startup asset unavailable: ' + path + ' (' + response.status + ')');
  return packed ? unpackAsset(response) : response.arrayBuffer();
}

export function loadStartupBytes(path: string) {
  const packed = packedUrl(path);
  return loadBytes(packed ?? path, !!packed);
}

export async function loadStartupModel(loader: GLTFLoader, path: string) {
  const packed = packedUrl(path);
  if (!packed) return loader.loadAsync(path);
  const bytes = await loadBytes(packed, true);
  return loader.parseAsync(bytes, LoaderUtils.extractUrlBase(path));
}
