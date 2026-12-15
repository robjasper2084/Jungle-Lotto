import {DefaultLoadingManager} from 'three';
import {surfaceImageUrls} from './realisticMaterials.ts';
import {packedStartupUrl} from './startupAssets.ts';
import {SUNSET_REFERENCE} from './sunsetReferencePolicy.ts';

// Match the required, compressed world requests, including their cache keys.
// Keep raw authoring archives and ride-specific models out of the queue.
function worldRequests(){
 const paths=[
  './belle/pavement.json','./belle/pavement.bin','./belle/street-details.bin',
  './belle/landmarks.glb?v=walkthrough-20261103','./belle/waterfront-detail.glb',
  ...SUNSET_REFERENCE?[]:['./belle/nature/seasonal-trees.glb'],
  './belle/nature/cherry.glb?v=blossom-20261110','./belle/nature/meadow.json',
 ];
 return paths.map(packedStartupUrl).filter((url):url is string=>!!url);
}

/** Only borrow spare download time from the film. The browser owns the cache.
 * The normal loaders still own decoding, retries, validation and GPU uploads. */
export function preloadIslandAssets(video:HTMLVideoElement|null){
 if(!video)return ()=>{};
 const images=surfaceImageUrls(),files=worldRequests();
 let imageIndex=0,fileIndex=0,active=0,stopped=false;
 const stop=()=>{
  stopped=true;
  video.removeEventListener('timeupdate',pump);
  video.removeEventListener('playing',pump);
 };
 const pump=()=>{
  if(stopped||video.paused||document.hidden||video.readyState<3)return;
  const ranges=video.buffered,now=video.currentTime;
  let ahead=0;
  for(let i=0;i<ranges.length;i++){
   if(ranges.start(i)<=now&&ranges.end(i)>now){ahead=ranges.end(i)-now;break;}
  }
  if(ahead<4)return;
  while(active<2){
   if(imageIndex<images.length){
    const image=new Image();
    image.crossOrigin='anonymous';image.fetchPriority='low';image.decoding='async';
    active++;
    image.onload=image.onerror=()=>{image.onload=image.onerror=null;active--;pump();};
    image.src=DefaultLoadingManager.resolveURL(images[imageIndex++]);
   }else if(fileIndex<files.length){
    // A larger transfer needs more than a single seven-second scene in reserve.
    if(ahead<8)return;
    const link=document.createElement('link');
    link.rel='preload';link.as='fetch';link.crossOrigin='anonymous';link.fetchPriority='low';
    link.href=files[fileIndex++];active++;
    link.onload=link.onerror=()=>{link.onload=link.onerror=null;active--;pump();};
    document.head.append(link);
   }else{stop();break;}
  }
 };
 video.addEventListener('timeupdate',pump);
 video.addEventListener('playing',pump);
 pump();
 return stop;
}
