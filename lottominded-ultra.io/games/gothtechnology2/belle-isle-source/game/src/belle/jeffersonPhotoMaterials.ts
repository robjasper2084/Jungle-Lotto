import * as T from 'three';
import {startupPool} from './startupWork.ts';
import {KTX2Loader} from 'three/addons/loaders/KTX2Loader.js';

export type PhotoMode='ktx2'|'png';
export const PHOTO_WALLS=[
 ['detroit-89989','stearns-red-brick',2.32,2.28],
 ['868842406','garden-court-dark-brick',2.32,2.28],
 ['114282642','bagley-red-masonry',2.32,2.28],
 ['955779335','wells-brown-ashlar',2.48,2.04],
 ['957898908','pasadena-buff-brick',2.32,2.28],
 ['jefferson-city-8423552-0','palms-limestone',2.48,2.04],
] as const;

/** The KTX encoder inputs are vertically flipped copies of the PNG masters.
 * KTX2Loader does not flip uploads; PNG TextureLoader does. Both routes thus
 * have the same +V-up sampling of the original +Y tangent-space normal maps.
 * Only metre-UV wall planes receive these materials; trim, glass, roofs,
 * courtyard brick, far silhouettes and collision remain on the original path. */
export function photoWallMaterial(id:string,base:T.Texture,normal:T.Texture,orm:T.Texture,width:number,height:number,mode:PhotoMode){
 for(const t of [base,normal,orm]){
  t.wrapS=t.wrapT=T.RepeatWrapping;
  t.repeat.set(1/width,1/height);
  t.magFilter=T.LinearFilter;t.minFilter=T.LinearMipmapLinearFilter;
  t.generateMipmaps=mode==='png';t.anisotropy=1;
  t.colorSpace=t===base?T.SRGBColorSpace:T.NoColorSpace;
  t.flipY=mode==='png';t.needsUpdate=true;
 }
 // ORM uses the same texture in all three slots and avoids extra samplers for separate images.
 const m=new T.MeshStandardMaterial({name:'Jefferson photo wall '+id,color:0xffffff,vertexColors:true,map:base,normalMap:normal,roughnessMap:orm,aoMap:orm,metalnessMap:orm,roughness:1,metalness:1});
 m.userData.jeffersonPhotoWall=true;m.userData.photoMaterialId=id;
 return m;
}

export async function loadJeffersonPhotoMaterials(renderer:T.WebGLRenderer,mode:PhotoMode){
 const root='./belle/jefferson-photo-review/';
 const loader=mode==='ktx2'?new KTX2Loader().setTranscoderPath(root+'basis/').setWorkerLimit(1).detectSupport(renderer):new T.TextureLoader();
 const owned:T.Texture[]=[],walls=new Map<string,T.MeshStandardMaterial>();
 try{
  for(const [building,id,w,h] of PHOTO_WALLS){
   // Overlap network waits for one facade only. The decoder still runs one
   // job at a time. Wait for siblings on failure before disposing their maps.
   const maps=await startupPool(['baseColor','normal','orm'],mode==='ktx2'?3:1,async role=>{
    const t=await loader.loadAsync(root+id+'/'+role+'.'+mode);owned.push(t);
    if(t.image.width!==512||t.image.height!==512)throw Error('Unexpected Jefferson photo map dimensions: '+id+'/'+role);
    if(mode==='ktx2'&&(!(t instanceof T.CompressedTexture)||Number(t.format)===Number(T.RGBAFormat)||t.mipmaps.length!==10))
     throw Error('Jefferson preview requires GPU-transcoded KTX2 and complete mip chain: '+id+'/'+role);
    return t;
   });
   walls.set(building,photoWallMaterial(id,maps[0],maps[1],maps[2],w,h,mode));
  }
  return walls;
 }catch(e){for(const m of walls.values())m.dispose();for(const t of owned)t.dispose();throw e;}
 finally{if(loader instanceof KTX2Loader)loader.dispose();}
}
