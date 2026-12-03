import * as T from 'three';
import {loadHydroAssetBytes,releaseHydroAssetBytes} from './hydrofestAssetBundle.mjs';

// The race still uses its existing flat collision/water datum. These normals
// describe the visible surface only; neither boat contacts nor wake forces read
// this shader. The sky is also used by the river, so its reflection and horizon
// remain consistent without rendering the city a second time every frame.
const SUN = new T.Vector3(-.55, .73, -.40).normalize();
const CLOUD_SIZE = 256;

function cloudPixels(size = CLOUD_SIZE) {
 const data = new Uint8Array(size * size * 4), layers = [];
 let seed = 0x48666473;
 const random = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) / 4294967296; };
 for (const count of [4, 8, 16, 32, 64]) layers.push({ count, values: Float32Array.from({ length: count * count }, random) });
 const smooth = x => x * x * (3 - 2 * x);
 function sample(layer, u, v) {
  const { count: n, values } = layer, x = u * n, y = v * n, ix = Math.floor(x), iy = Math.floor(y), a = smooth(x - ix), b = smooth(y - iy);
  const at = (dx, dy) => values[((iy + dy) % n) * n + (ix + dx) % n];
  return (at(0, 0) * (1 - a) + at(1, 0) * a) * (1 - b) + (at(0, 1) * (1 - a) + at(1, 1) * a) * b;
 }
 for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
  const u = x / size, v = y / size;
  const values = layers.map(layer => sample(layer, u, v));
  const n = values[0] * .40 + values[1] * .27 + values[2] * .18 + values[3] * .10 + values[4] * .05, k = (y * size + x) * 4;
  data[k] = Math.round(n * 255); data[k + 1] = Math.round(values[1] * 255); data[k + 2] = Math.round(values[3] * 255); data[k + 3] = 255;
 }
 return data;
}

const skyFunctions = /* glsl */`
uniform sampler2D cloudMap;
uniform vec3 sunDirection;
vec3 hydroSky(vec3 direction, float solarDisc) {
 vec3 ray = normalize(direction);
 float elevation = max(ray.y, 0.);
 vec3 horizon = vec3(.43, .59, .71);
 vec3 zenith = vec3(.075, .205, .415);
 vec3 sky = mix(horizon, zenith, pow(clamp(elevation, 0., 1.), .46));
 float towardSun = max(dot(ray, sunDirection), 0.);
 sky += vec3(.25, .20, .12) * pow(towardSun, 12.) * .22;
 // A projected cloud layer gives smaller cloud shapes toward the horizon.
 // Mipmapped periodic noise is generated once, not evaluated in a fractal loop
 // at every river pixel. The same texture is used by the environment capture.
 vec2 cloudUv = ray.xz / max(.10, ray.y + .10) * .36 + vec2(.217, .413);
 vec3 clouds = texture2D(cloudMap, cloudUv).rgb;
 float cloud = smoothstep(.48, .65, clouds.r + (clouds.g - .5) * .09);
 float sunward = texture2D(cloudMap, cloudUv + sunDirection.xz * .013).r;
 float edgeLight = clamp(.56 + (clouds.r - sunward) * 7., 0., 1.);
 vec3 cloudColor = mix(vec3(.43, .52, .63), vec3(1.42, 1.46, 1.50), edgeLight);
 cloudColor = mix(cloudColor, vec3(1.10, 1.20, 1.31), (1. - cloud) * .32);
 cloud *= smoothstep(.015, .12, elevation);
 sky = mix(sky, cloudColor, cloud * .94);
 float halo = pow(towardSun, 64.) * .14;
 float disc = smoothstep(.99978, .99992, towardSun) * solarDisc;
 sky += vec3(1., .91, .72) * (halo + disc * 4.);
 // The lower hemisphere is only used for the static material environment.
 return mix(vec3(.055, .075, .072), sky, smoothstep(-.12, .015, ray.y));
}
`;

const skyVertex = /* glsl */`
varying vec3 skyDirection;
void main() {
 skyDirection = position;
 // Rotation-only view keeps the sky at infinity, including aerial cameras.
 vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.);
 gl_Position = clip.xyww;
}
`;

const skyFragment = /* glsl */`
varying vec3 skyDirection;
${skyFunctions}
void main() {
 gl_FragColor = vec4(hydroSky(skyDirection, 1.), 1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}
`;

const waterVertex = /* glsl */`
varying vec3 waterPosition;
#include <fog_pars_vertex>
void main() {
 waterPosition = (modelMatrix * vec4(position, 1.)).xyz;
 vec4 mvPosition = modelViewMatrix * vec4(position, 1.);
 gl_Position = projectionMatrix * mvPosition;
 #include <fog_vertex>
}
`;

const waterFragment = /* glsl */`
uniform sampler2D riverNormal;
uniform float clock;
varying vec3 waterPosition;
#include <fog_pars_fragment>
${skyFunctions}
float band(float phase) {
 float footprint = fwidth(phase);
 return cos(phase) * exp(-.28 * footprint * footprint);
}
void main() {
 vec2 p = waterPosition.xz;
 // Two advected normal samples break up the regular broad crests. Texture
 // mipmaps and analytic footprint filtering suppress distant crawling lines.
 vec2 uvA = p * .061 + vec2(clock * .006, -clock * .004);
 vec2 uvB = mat2(.80, -.60, .60, .80) * p * .117 + vec2(-clock * .004, clock * .006);
 vec2 nA = texture2D(riverNormal, uvA).rg * 2. - 1.;
 vec2 nB = texture2D(riverNormal, uvB).rg * 2. - 1.;
 float a = dot(p, vec2(.54, .31)) - clock * 1.18 + 4.6 * sin(dot(p, vec2(.018, -.027)));
 float b = dot(p, vec2(-.28, .83)) - clock * 1.51 + 3.7 * sin(dot(p, vec2(.032, .019)));
 float c = dot(p, vec2(.15, -.13)) - clock * .64;
 vec2 slopes = nA * .32 + nB * .19;
 float wavePatch = .62 + .38 * sin(dot(p, vec2(.024, .037)) + sin(dot(p, vec2(.043, -.011))));
 slopes += (vec2(.032, .019) * band(a) + vec2(-.015, .038) * band(b)) * wavePatch + vec2(.010, -.009) * band(c);
 vec3 normal = normalize(vec3(-slopes.x, 1., -slopes.y));
 vec3 view = normalize(cameraPosition - waterPosition);
 float nv = max(dot(normal, view), .001);
 vec3 reflected = reflect(-view, normal);
 reflected.y = abs(reflected.y);
 vec3 reflection = hydroSky(reflected, 0.);
 float fresnel = .0204 + .9796 * pow(1. - nv, 5.);
 // A restrained green-blue body colour keeps the river from reading as a
 // tropical sea. The surface varies through normals and lighting, not stripes.
 vec3 body = vec3(.018, .061, .071);
 body *= .78 + .22 * max(dot(normal, sunDirection), 0.);
 vec3 color = mix(body, reflection, fresnel);
 vec3 halfway = normalize(view + sunDirection);
 float nh = max(dot(normal, halfway), 0.);
 float nl = max(dot(normal, sunDirection), 0.);
 float broadGlint = pow(nh, 85.) * .18;
 float sharpGlint = pow(nh, 410.) * 1.55;
 float glintFilter = exp(-2. * length(fwidth(normal)));
 color += vec3(1., .91, .73) * (broadGlint + sharpGlint) * nl * glintFilter;
 gl_FragColor = vec4(color, 1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 #include <fog_fragment>
}
`;

/** A bounded two-draw environment, with one static 128px radiance capture.
 * It reflects the sky only; city/boat reflections are not claimed or simulated
 * by an extra hidden render. The existing physical wake mesh remains in use.
 */
export function createHydroEnvironment(scene, renderer, { reduced = false } = {}) {
 const previous = { environment: scene.environment, intensity: scene.environmentIntensity, background: scene.background, exposure: renderer.toneMappingExposure, fog: scene.fog, fogColor: scene.fog?.color.clone() };
 const cloudMap = new T.DataTexture(cloudPixels(), CLOUD_SIZE, CLOUD_SIZE, T.RGBAFormat);
 cloudMap.name = 'Hydrofest deterministic daylight cloud density';
 cloudMap.wrapS = cloudMap.wrapT = T.RepeatWrapping;
 cloudMap.minFilter = T.LinearMipmapLinearFilter; cloudMap.magFilter = T.LinearFilter;
 cloudMap.generateMipmaps = true; cloudMap.needsUpdate = true;
 const shared = { cloudMap: { value: cloudMap }, sunDirection: { value: SUN.clone() } };
 const skyMaterial = new T.ShaderMaterial({ uniforms: shared, vertexShader: skyVertex, fragmentShader: skyFragment, side: T.BackSide, depthWrite: false, depthTest: false });
 const sky = new T.Mesh(new T.SphereGeometry(1, 24, 12), skyMaterial);
 sky.name = 'Hydrofest daylight cloud sky'; sky.frustumCulled = false; sky.renderOrder = -1000;
 scene.background = null; scene.add(sky);
 const hemisphere = new T.HemisphereLight(0xdceaff, 0x53604a, .60);
 hemisphere.name = 'Hydrofest diffuse daylight';
 const sun = new T.DirectionalLight(0xfff4dc, 2.8);
 sun.name = 'Hydrofest afternoon sun'; sun.position.copy(SUN).multiplyScalar(1000);
 scene.add(hemisphere, sun);
 renderer.toneMappingExposure = .95;
 if (scene.fog) scene.fog.color.set(0xb8ccd8);

 const flatNormal = new T.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1, T.RGBAFormat);
 flatNormal.needsUpdate = true;
 const uniforms = { ...T.UniformsUtils.clone(T.UniformsLib.fog), ...shared, riverNormal: { value: flatNormal }, clock: { value: 0 } };
 const waterMaterial = new T.ShaderMaterial({ uniforms, vertexShader: waterVertex, fragmentShader: waterFragment, fog: true });
 const water = new T.Mesh(new T.PlaneGeometry(24000, 24000), waterMaterial);
 water.name = 'Hydrofest reflected daylight river'; water.rotation.x = -Math.PI / 2;
 water.frustumCulled = false; scene.add(water);
 const stats = { skyReflection: true, sceneReflection: false, pmremSize: 128, normalMapLoaded: false, cloudTextureSize: CLOUD_SIZE, environmentDraws: 2, errors: [] };
 let disposed = false, normalMap = null, radiance = null;
 // Keep the capture isolated from course meshes, shadows, and the live camera.
 const capture = new T.Scene(), captureMaterial = new T.ShaderMaterial({ uniforms: shared, vertexShader: skyVertex, fragmentShader: skyFragment, side: T.BackSide, depthWrite: false, depthTest: false, toneMapped: false });
 const captureSky = new T.Mesh(sky.geometry, captureMaterial); captureSky.frustumCulled = false; capture.add(captureSky);
 const generator = new T.PMREMGenerator(renderer);
 try {
  radiance = generator.fromScene(capture, 0, .1, 20, { size: 128 });
  scene.environment = radiance.texture; scene.environmentIntensity = .52;
 } catch (error) { stats.errors.push('Daylight material environment unavailable: ' + String(error)); }
 finally { generator.dispose(); captureMaterial.dispose(); }

 const ready = (async()=>{
  const path='./belle/skins/water-normal.webp',bytes=await loadHydroAssetBytes(path),url=URL.createObjectURL(new Blob([bytes],{type:'image/webp'}));
  try{return await new T.TextureLoader().loadAsync(url);}
  finally{URL.revokeObjectURL(url);releaseHydroAssetBytes(path);}
 })().then(texture => {
  if (disposed) { texture.dispose(); return stats; }
  normalMap = texture; texture.name = 'Existing Belle Isle river normals';
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.colorSpace = T.NoColorSpace; texture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  texture.minFilter = T.LinearMipmapLinearFilter; texture.needsUpdate = true;
  uniforms.riverNormal.value = texture; stats.normalMapLoaded = true;
  flatNormal.dispose(); return stats;
 }, error => { stats.errors.push('River normal map unavailable: ' + String(error)); return stats; });

 return {
  water, sky, lights: [hemisphere, sun], stats, ready,
  update(seconds) { if (!disposed) uniforms.clock.value = reduced ? 0 : Number.isFinite(seconds) ? Math.max(0, seconds) : 0; },
  dispose() {
   if (disposed) return; disposed = true;
   scene.remove(water, sky, hemisphere, sun);
   water.geometry.dispose(); waterMaterial.dispose(); sky.geometry.dispose(); skyMaterial.dispose();
   normalMap?.dispose(); if (!normalMap) flatNormal.dispose(); cloudMap.dispose(); radiance?.dispose();
   if (scene.environment === radiance?.texture) { scene.environment = previous.environment; scene.environmentIntensity = previous.intensity; }
   if (scene.background === null) scene.background = previous.background;
   if (renderer.toneMappingExposure === .95) renderer.toneMappingExposure = previous.exposure;
   if (scene.fog === previous.fog && previous.fogColor && scene.fog.color.equals(new T.Color(0xb8ccd8))) scene.fog.color.copy(previous.fogColor);
  }
 };
}
