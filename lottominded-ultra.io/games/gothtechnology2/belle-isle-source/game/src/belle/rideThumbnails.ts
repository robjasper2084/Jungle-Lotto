import './rideThumbnails.css';

// The enhancement stays dormant until both verified generation artifacts are
// committed. Exact optional globs let source-validation builds omit them safely.
const images=import.meta.glob<string>('./assets/ride-thumbnails.webp',{eager:true,query:'?url',import:'default'});
const manifests=import.meta.glob<unknown>('./assets/ride-thumbnails.json',{eager:true,import:'default'});
type ThumbnailManifest={width:number;height:number;tileWidth:number;tileHeight:number;columns:number;rows:number;vehicles:readonly string[]};
type ThumbnailConfig={url:string;manifest:ThumbnailManifest};
const svgNamespace='http://www.w3.org/2000/svg';
let decoded:Promise<HTMLImageElement>|undefined;
let nextClip=0;

const positiveInteger=(value:unknown):value is number=>typeof value==='number'&&Number.isSafeInteger(value)&&value>0;
function readConfig():ThumbnailConfig|undefined{
 const url=images['./assets/ride-thumbnails.webp'],value=manifests['./assets/ride-thumbnails.json'];
 if(typeof url!=='string'||!url||!value||typeof value!=='object'||Array.isArray(value))return;
 const {width,height,tileWidth,tileHeight,columns,rows,vehicles}=value as Record<string,unknown>;
 if(!positiveInteger(width)||!positiveInteger(height)||!positiveInteger(tileWidth)||!positiveInteger(tileHeight)||!positiveInteger(columns)||!positiveInteger(rows))return;
 if(width!==tileWidth*columns||height!==tileHeight*rows||!Array.isArray(vehicles)||!vehicles.length||vehicles.length>columns*rows||
  !vehicles.every((id):id is string=>typeof id==='string'&&id.length>0)||new Set(vehicles).size!==vehicles.length)return;
 return {url,manifest:{width,height,tileWidth,tileHeight,columns,rows,vehicles:[...vehicles]}};
}
const configuration=readConfig();

function decodeAtlas({url,manifest}:ThumbnailConfig){
 if(decoded)return decoded;
 const image=new Image();
 image.decoding='async';image.fetchPriority='high';image.src=url;
 const attempt=image.decode().then(()=>{
  if(image.naturalWidth!==manifest.width||image.naturalHeight!==manifest.height)throw Error('Ride thumbnail dimensions do not match the manifest');
  return image;
 });
 decoded=attempt;
 // Retain successful decoding for this document, but let a later interaction
 // retry a failed transfer or decode. Never retain a permanently rejected job.
 void attempt.catch(()=>{if(decoded===attempt)decoded=undefined;});
 return attempt;
}

/** Prime the one image from the lightweight splash entry, before loading the
 * island module. Absent/unverified artifacts perform no request or allocation.
 */
export async function prepareRideThumbnails():Promise<boolean>{
 if(!configuration)return false;
 try{await decodeAtlas(configuration);return true;}catch{return false;}
}

/** One decoded atlas supplies every static card while the island prepares.
 * Decorative snapshots borrow no scene/GPU resources and never change controls.
 * The full live 3D preview replaces each snapshot through preview-ready as before.
 */
export async function installRideThumbnails(host:HTMLElement):Promise<boolean>{
 if(!configuration){host.dataset.rideThumbnails='unavailable';return false;}
 if(host.dataset.rideThumbnails!=='ready')host.dataset.rideThumbnails='loading';
 try{
  if(!await prepareRideThumbnails()){host.dataset.rideThumbnails='unavailable';return false;}
  const {url:atlasUrl,manifest}=configuration;
  let installed=0;
  for(const input of host.querySelectorAll<HTMLInputElement>('input[name="startup-vehicle"]')){
   const index=manifest.vehicles.indexOf(input.value),label=input.closest('label');
   if(index<0||!label||label.dataset.marine)continue;
   const slot=label.querySelector<HTMLElement>('.ride-preview-slot');
   if(!slot)continue;
   if(!slot.querySelector('.ride-thumbnail')){
    const create=(name:string)=>host.ownerDocument.createElementNS(svgNamespace,name);
    const picture=create('svg'),definitions=create('defs'),clip=create('clipPath'),rectangle=create('rect'),image=create('image');
    const id='belle-ride-thumbnail-'+(++nextClip);
    picture.setAttribute('class','ride-thumbnail');picture.setAttribute('data-vehicle',input.value);picture.setAttribute('aria-hidden','true');picture.setAttribute('focusable','false');
    picture.setAttribute('viewBox',`0 0 ${manifest.tileWidth} ${manifest.tileHeight}`);
    picture.setAttribute('preserveAspectRatio','xMidYMid meet');
    // Clip to the cell itself, not just the outer SVG viewport: letterboxing on
    // a differently shaped card must never reveal neighbouring atlas cells.
    clip.setAttribute('id',id);clip.setAttribute('clipPathUnits','userSpaceOnUse');
    rectangle.setAttribute('x','0');rectangle.setAttribute('y','0');
    rectangle.setAttribute('width',String(manifest.tileWidth));rectangle.setAttribute('height',String(manifest.tileHeight));rectangle.setAttribute('fill','#fff');
    clip.append(rectangle);definitions.append(clip);
    image.setAttribute('href',atlasUrl);image.setAttribute('x',String(-(index%manifest.columns)*manifest.tileWidth));
    image.setAttribute('y',String(-Math.floor(index/manifest.columns)*manifest.tileHeight));
    image.setAttribute('width',String(manifest.width));image.setAttribute('height',String(manifest.height));
    image.setAttribute('clip-path',`url(#${id})`);
    picture.append(definitions,image);slot.append(picture);
   }
   slot.dataset.thumbnailReady='true';installed++;
  }
  host.dataset.rideThumbnails=installed?'ready':'unavailable';
  return installed>0;
 }catch{
  host.dataset.rideThumbnails='unavailable';
  // Existing inline SVGs continue to identify the vehicles during an outage.
  return false;
 }
}
