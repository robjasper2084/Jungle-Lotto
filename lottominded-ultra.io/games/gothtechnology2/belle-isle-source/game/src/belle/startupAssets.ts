import { LoaderUtils } from 'three';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { gunzip } from 'fflate';
import paths from './startupAssets.json' with { type: 'json' };

const packedPaths = new Set(paths.map(path => './' + path));

/** The exact packed request shared by startup loaders and their preload hints. */
export function packedStartupUrl(path: string) {
  const suffixAt = path.search(/[?#]/);
  const pathname = suffixAt < 0 ? path : path.slice(0, suffixAt);
  const suffix = suffixAt < 0 ? '' : path.slice(suffixAt);
  if (!import.meta.env?.PROD || !packedPaths.has(pathname)) return undefined;
  return pathname + '.gz' + suffix;
}

async function loadBytes(path: string, packed: boolean) {
  const response = await fetch(path);
  if (!response.ok) throw Error('Startup asset unavailable: ' + path + ' (' + response.status + ')');
  const bytes = await response.arrayBuffer();
  const prefix = new Uint8Array(bytes, 0, Math.min(bytes.byteLength, 2));
  // Some hosts already unpack gzip assets via HTTP Content-Encoding.
  if (!packed || prefix[0] !== 0x1f || prefix[1] !== 0x8b) return bytes;
  if (typeof DecompressionStream !== 'undefined') {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    return new Response(stream).arrayBuffer();
  }
  // Older browsers unpack in a worker so the loading screen remains responsive.
  const unpacked = await new Promise<Uint8Array>((resolve, reject) => {
    gunzip(new Uint8Array(bytes), (error, data) => error ? reject(error) : resolve(data));
  });
  return Uint8Array.from(unpacked).buffer;
}

export function loadStartupBytes(path: string) {
  const packed = packedStartupUrl(path);
  return loadBytes(packed ?? path, !!packed);
}

/** Fetch and inflate the selected file once. Do not keep its bytes alive in a
 * shared cache or change the consuming code's error and validation policy. */
export function stageStartupBytes(path: string, enabled: boolean) {
  const packed = enabled && packedStartupUrl(path);
  let pending = packed ? loadBytes(packed, true).catch(() => undefined) : undefined;
  return async () => {
    const request = pending;
    pending = undefined;
    return (await request) ?? loadStartupBytes(path);
  };
}

/** Transfer a required packed model alongside earlier scene work. Only parse
 * it at the original insertion point, and retry a failed speculative fetch
 * through the normal loader. No asset state survives the consuming call. */
export function stageStartupModel(path: string, enabled: boolean) {
  if (!enabled || !packedStartupUrl(path)) return (loader: GLTFLoader) => loadStartupModel(loader, path);
  const take = stageStartupBytes(path, true);
  return async (loader: GLTFLoader) => loader.parseAsync(await take(), LoaderUtils.extractUrlBase(path));
}

export async function loadStartupModel(loader: GLTFLoader, path: string) {
  const packed = packedStartupUrl(path);
  if (!packed) return loader.loadAsync(path);
  const bytes = await loadBytes(packed, true);
  return loader.parseAsync(bytes, LoaderUtils.extractUrlBase(path));
}
