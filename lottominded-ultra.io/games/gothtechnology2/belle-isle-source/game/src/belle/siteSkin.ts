import * as T from 'three';
import pier from './siteTextures/pier-deck.webp';
import marble from './siteTextures/georgia-marble.webp';
import siding from './siteTextures/nature-cladding.webp';
import rubber from './siteTextures/play-surface.webp';
import molded from './siteTextures/molded.webp';
const urls={pier,marble,siding,rubber,molded};
const textures=new Map<keyof typeof urls,T.Texture>();

/** A single mipmapped color texture per surface, shared by the four site models. */
export function siteSkin(kind:keyof typeof urls){
  let map=textures.get(kind);
  if(!map){
    map=new T.TextureLoader().load(urls[kind]);
    map.name='Higgsfield '+kind;
    map.wrapS=map.wrapT=T.RepeatWrapping;
    map.colorSpace=T.SRGBColorSpace;
    map.anisotropy=4;
    textures.set(kind,map);
  }
  return map;
}
