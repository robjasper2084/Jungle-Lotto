import {previewMediaPlugin} from './scripts/preview-media-server.mjs';
import {pagesDistrictModels} from './scripts/pages-district-models.mjs';
import {REVIEW_ROCK_FILES} from './src/belle/polyhavenRockReviewFiles.ts';
import {createHash} from 'node:crypto';
import {publishUltraTextures,ultraTextureDevMiddleware} from './scripts/ultra-texture-build.mjs';
// Keep all shipped HUD rules in the entry stylesheet while the game JS loads lazily.
import {defineConfig,searchForWorkspaceRoot} from 'vite';import path from 'node:path';import fs from 'node:fs/promises';
import type {HtmlTagDescriptor,IndexHtmlTransformContext} from 'vite';

// The parser can request the small chooser sheet before executing the entry.
// Read Vite's emitted name so an atlas-free validation build makes no request.
function startupHead(_html:string,context?:IndexHtmlTransformContext){
 const tags:HtmlTagDescriptor[]=[{tag:'link',attrs:{rel:'icon',type:'image/svg+xml',href:'./favicon.svg'},injectTo:'head'}];
 const bundle=context?.bundle;
 if(!bundle||context?.path?.endsWith('blender.html'))return tags;
 const atlas=Object.keys(bundle).find(name=>/^assets\/ride-thumbnails-[\w-]+\.webp$/.test(name));
 if(atlas)tags.push({tag:'link',attrs:{rel:'preload',as:'image',type:'image/webp',fetchpriority:'high',href:'./'+atlas},injectTo:'head-prepend'});
 // Match boot's same-origin fetch exactly. Leave bandwidth for JS and images.
 tags.push({tag:'link',attrs:{rel:'preload',as:'fetch',crossorigin:'anonymous',fetchpriority:'low',href:'./belle/map.json'},injectTo:'head'});
 return tags;
}

// Serve exact release media outside the size-limited Pages artifact.
const release=process.env.BELLE_PAGES_DISTRICT_ASSETS==='1'&&process.env.GITHUB_SHA;
const reelBase=release&&/^[a-f0-9]{40}$/.test(release)
 ? 'https://raw.githubusercontent.com/robjasper2084/Jungle-Lotto/'+release+'/lottominded-ultra.io/games/gothtechnology2/belle-isle-source/game/src/belle/loadingShots/'
 : '';
const jeffersonPhotoMode = process.env.VITE_JEFFERSON_PHOTO_PREVIEW === 'png' ? 'png' : 'ktx2';
const assets=['belle/jefferson/models/Jefferson_Assigned_Buildings.glb','belle/jefferson/models/Jefferson_Assigned_Street.glb','belle/jefferson/manifest.json','belle/vehicles/hydraulics-cadillac.glb','belle/vehicles/hydraulics-cadillac-credits.txt','belle/vehicles/silver-cadillac.glb','belle/vehicles/silver-cadillac-credits.txt','belle/vehicles/speedboat.glb','belle/vehicles/boat-provenance.json',"belle/vehicles/jetson-one.glb","belle/vehicles/pilot-professional.glb","belle/vehicles/pilot-maverick.glb","belle/vehicles/corleo-professional.glb","belle/vehicles/corleo-maverick.glb","belle/vehicles/authored-packages.json","favicon.svg","deployment-health.html","deployment-health.mjs","release-health-model.mjs","belle/vehicles/audio/hazard-warning.wav","belle/vehicles/audio/impact-warning.wav","belle/hoverbike/michigan-2084-bridge.png","belle/nature/cherry.glb","belle/nature/seasonal-trees.glb","belle/waterfront-lamps.json","belle/waterfront-detail.glb","audio/swoop/track-01.mp3","audio/swoop/track-02.mp3","audio/swoop/track-03.mp3","audio/swoop/track-05.mp3","audio/swoop/track-06.mp3","audio/swoop/track-07.mp3","audio/swoop/track-08.mp3","audio/swoop/track-09.mp3","audio/swoop/track-10.mp3","audio/swoop/track-11.mp3","audio/swoop/track-14.mp3","audio/swoop/track-15.mp3","audio/swoop/track-17.mp3","audio/swoop/track-18.mp3","audio/swoop/track-19.mp3","audio/swoop/track-20.mp3","audio/swoop/track-21.mp3","audio/swoop/track-23.mp3","audio/swoop/track-24.mp3","audio/swoop/belle-audio-provenance.json","belle/race-checkpoint-detroit.png","belle/skins/marble-color.webp","belle/skins/marble-detail.webp","belle/skins/bronze-color.webp","belle/skins/bronze-detail.webp","belle/skins/copper-color.webp","belle/skins/copper-detail.webp","belle/skins/ceramic-color.webp","belle/skins/ceramic-detail.webp","belle/skins/paint-color.webp","belle/skins/paint-detail.webp","belle/skins/granite-color.webp","belle/skins/granite-detail.webp","belle/skins/rope-color.webp","belle/skins/rope-detail.webp","belle/skins/feather-color.webp","belle/skins/feather-detail.webp","belle/skins/leather-color.webp","belle/skins/leather-detail.webp","belle/skins/cork-color.webp","belle/skins/cork-detail.webp","belle/skins/graphite-color.webp","belle/skins/graphite-detail.webp","belle/skins/scales-color.webp","belle/skins/scales-detail.webp","belle/nature/meadow.json","belle/skins/PROVENANCE.json","belle/skins/asphalt-color.webp","belle/skins/asphalt-detail.webp","belle/skins/bark-color.webp","belle/skins/bark-detail.webp","belle/skins/brick-color.webp","belle/skins/brick-detail.webp","belle/skins/cloth-color.webp","belle/skins/cloth-detail.webp","belle/skins/concrete-color.webp","belle/skins/concrete-detail.webp","belle/skins/fur-color.webp","belle/skins/fur-detail.webp","belle/skins/grass-color.webp","belle/skins/grass-detail.webp","belle/skins/gravel-color.webp","belle/skins/gravel-detail.webp","belle/skins/leaf-color.webp","belle/skins/leaf-detail.webp","belle/skins/limestone-color.webp","belle/skins/limestone-detail.webp","belle/skins/metal-color.webp","belle/skins/metal-detail.webp","belle/skins/roof-color.webp","belle/skins/roof-detail.webp","belle/skins/rubber-color.webp","belle/skins/rubber-detail.webp","belle/skins/sand-color.webp","belle/skins/sand-detail.webp","belle/skins/skin-color.webp","belle/skins/skin-detail.webp","belle/skins/water-normal.webp","belle/skins/wood-color.webp","belle/skins/wood-detail.webp","belle/audio/park-birdsong.mp3","belle/audio/LICENSE.md","belle/cameras/static.glb","belle/cameras/heart.glb","belle/cameras/bass.glb","exports/glb/DS_Boerboel_01/DS_Boerboel_Elmwood.glb","belle/playgrounds.glb","belle/reference-architecture.glb","belle/golf-center.glb","belle/pavement.bin","belle/pavement.json","belle/yacht-club.glb","belle/vehicles/audio/rotor-loop.wav","belle/vehicles/audio/takeoff.wav","belle/vehicles/audio/landing.wav","belle/vehicles/audio/airbrake.wav","belle/vehicles/hero-hoverbike.glb","belle/historic-houses.glb","belle/birds/pigeon.glb","belle/birds/LICENSE.txt","belle/textures/beach-sand-albedo.jpg","belle/textures/beach-sand-normal.jpg","belle/textures/beach-sand-roughness.jpg","belle/textures/BEACH_LICENSE.md","belle/beach-land.json","belle/beach-surface.json","belle/beach-surface.bin","belle/map.json","belle/street-details.json","belle/street-details.bin","belle/detroit-skyline.glb","belle/landmarks.glb","belle/landmark-detail.json","belle/landmark-detail.bin","belle/environment/kloppenheim-06-2k.hdr","belle/nature/manifest.json","belle/nature/placements.json","belle/nature/gardens.json","belle/nature/okonoka.json","belle/nature/heron.json","belle/nature/trees.glb","belle/nature/groundcover.glb","belle/nature/maple-far.png","belle/nature/willow-far.png","belle/nature/birch-far.png","belle/nature/pine-far.png","belle/nature/LICENSES.md","exports/rigged-heroes/DS_Armored_Rider_01.glb","exports/glb/DS_EUC_01/DS_EUC_01_LOD1.glb","exports/glb/DS_Hoodie_Woman_01/DS_Hoodie_Woman_01_LOD1.glb","belle/vehicles/corleo/CORLEO_Maverick_MOUNT.glb.gz","belle/vehicles/corleo/CORLEO_Maverick_RUN.glb.gz","belle/vehicles/corleo/CORLEO_Maverick_CRAWL.glb.gz","belle/vehicles/corleo/CORLEO_Maverick_JUMP.glb.gz","belle/vehicles/corleo/CORLEO_Maverick_DISMOUNT.glb.gz","belle/vehicles/corleo/CORLEO_Professional_MOUNT.glb.gz","belle/vehicles/corleo/CORLEO_Professional_RUN.glb.gz","belle/vehicles/corleo/CORLEO_Professional_CRAWL.glb.gz","belle/vehicles/corleo/CORLEO_Professional_JUMP.glb.gz","belle/vehicles/corleo/CORLEO_Professional_DISMOUNT.glb.gz","belle/vehicles/corleo/manifest.json"];
assets.push('belle/detroit-stations.json');
for(const asset of ['district.bin','Jefferson_Sky.hdr','rest.bin','textures.bin','brick.webp','ashlar.webp','mural.webp','honey.webp','concrete.webp']){
 assets.push('belle/approach/'+asset);
}
// Serve the Cadillac's shared drivers in development without exposing the sibling project.
export default defineConfig(({command})=>({base:'./',define:{'import.meta.env.VITE_REEL_BASE':JSON.stringify(reelBase||(command==='serve'?'./src/belle/loadingShots/':'./assets/reel/')),'import.meta.env.VITE_JEFFERSON_PHOTO_PREVIEW':JSON.stringify(jeffersonPhotoMode)},publicDir:command==='serve'?'public':false,plugins:[...(process.env.BELLE_PAGES_DISTRICT_ASSETS==='1'?[pagesDistrictModels()]:[]),previewMediaPlugin(),{name:'belle-runtime-assets',configureServer:ultraTextureDevMiddleware,transformIndexHtml:startupHead,async closeBundle(){
 if(command==='build'){
  if(!reelBase)await fs.cp('src/belle/loadingShots','dist/assets/reel',{recursive:true});
  else{
   // Only the two startup clips are needed before remote streaming.
   await fs.mkdir('dist/assets/reel/race-day',{recursive:true});
   for(const file of ['race-day/0.mp4','explorer-chrome.mp4']){
    await fs.copyFile('src/belle/loadingShots/'+file,'dist/assets/reel/'+file);
   }
  }
 }
 const seen=new Set<string>();async function copyAsset(item:string){if(seen.has(item))return;seen.add(item);const dest=path.resolve('dist',item),source=path.resolve('public',item);if(!source.startsWith(path.resolve('public')+path.sep))throw Error('Asset path outside public: '+item);await fs.mkdir(path.dirname(dest),{recursive:true});await fs.copyFile(source,dest);if(item.endsWith('.glb')){const buffer=await fs.readFile(source),json=JSON.parse(buffer.subarray(20,20+buffer.readUInt32LE(12)).toString());for(const ref of [...(json.images||[]),...(json.buffers||[])])if(ref.uri&&!ref.uri.startsWith('data:'))await copyAsset(path.posix.normalize(path.posix.join(path.posix.dirname(item),decodeURI(ref.uri))));}}// Preview-only assets must pass the same explicit copier and manifest as normal assets.
const previewAssets=process.env.VITE_POLYHAVEN_ROCK_PREVIEW==='1'?[...REVIEW_ROCK_FILES,'PROVENANCE.json'].map(file=>'belle/polyhaven-review/'+file):[];for(const item of assets)await copyAsset(item);for(const item of previewAssets)await copyAsset(item);
 {
  const mode=jeffersonPhotoMode;
  const root='belle/jefferson-photo-review/';
  const manifest=JSON.parse(await fs.readFile(path.resolve('public',root,'manifest.json'),'utf8'));
  const expected=['stearns-red-brick','garden-court-dark-brick','bagley-red-masonry','wells-brown-ashlar','pasadena-buff-brick','palms-limestone'];
  if(manifest.mode!==mode||manifest.files!==18||manifest.materials.length!==expected.length)throw Error('Incomplete Jefferson material set');
  for(const id of expected){
   const material=manifest.materials.find((item:{id:string})=>item.id===id);
   for(const role of ['baseColor','normal','orm']){
    const name=id+'/'+role+'.'+mode,record=material?.maps[role];
    const bytes=await fs.readFile(path.resolve('public',root,name));
    if(record?.file!==name||record.sha256!==createHash('sha256').update(bytes).digest('hex'))throw Error('Jefferson material digest mismatch: '+name);
    await copyAsset(root+name);
   }
  }
  for(const file of ['manifest.json','ATTRIBUTION.txt'])await copyAsset(root+file);
  // Ultra uses the existing Basis transcoder even when the Jefferson photo preview uses PNG.
  for(const file of ['basis_transcoder.js','basis_transcoder.wasm','LICENSE.txt'])await copyAsset(root+'basis/'+file);
 }
if(process.env.VITE_STAGED_BELLE_ARCHITECTURE==='1'){
  const manifestPath='belle/staged-architecture/manifest.json';
  const staged=JSON.parse(await fs.readFile(path.resolve('public',manifestPath),'utf8'));
  if(staged.productionReady!==false||!Array.isArray(staged.models)||staged.models.length!==4)throw Error('Staged architecture manifest contract changed');
  const names=[];
  for(const model of staged.models){
    if(!Array.isArray(model.lods)||model.lods.length!==3)throw Error('Expected three staged architecture LODs per model');
    for(const lod of model.lods){
      if(typeof lod.file!=='string'||!/^[a-zA-Z0-9_.-]+\.glb$/.test(lod.file))throw Error('Invalid staged architecture filename');
      names.push(lod.file);
      await copyAsset('belle/staged-architecture/'+lod.file);
    }
  }
  if(names.length!==12||new Set(names).size!==12)throw Error('Expected twelve distinct staged architecture GLBs');
  await copyAsset(manifestPath);
}
await publishUltraTextures(path.resolve('dist'),seen);
await fs.writeFile(path.resolve('dist/asset-manifest.json'),JSON.stringify([...seen].sort(),null,2));}}],resolve:{alias:{'@digital-static/ridecore':path.resolve('runtime/ride-core/src/index.ts')}},build:{rollupOptions:{input:{main:path.resolve('index.html'),blender:path.resolve('blender.html')}},outDir:'dist',target:'es2022',cssCodeSplit:false},server:{host:'127.0.0.1',port:8301,strictPort:true,fs:{strict:true,allow:[searchForWorkspaceRoot(process.cwd()),path.resolve('../../swoop-source/public/exports/rigged-heroes/DS_Man_01.glb'),path.resolve('../../swoop-source/public/exports/rigged-heroes/DS_Hoodie_Woman_01.glb')]}}}));
