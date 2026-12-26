import * as T from 'three';

/**
 * Only for the sky/river sampler after the full environment probe is built.
 * lakeSkyUV always returns v > .515, so even the lower linear tap is above
 * the equator. With flipY the sampled half is first in the decoded file.
 * Retain every source texel there, with its original filtering and precision.
 */
export function retainTabletDaylight(hdr:T.DataTexture,tablet:boolean){
 const {data,width,height}=hdr.image;
 if(!tablet||width!==2048||height!==1024||!(data instanceof Uint16Array)||
    data.length!==width*height*4||hdr.type!==T.HalfFloatType||hdr.format!==T.RGBAFormat||
    !hdr.flipY||hdr.generateMipmaps||hdr.mipmaps.length||hdr.anisotropy!==1||
    hdr.minFilter!==T.LinearFilter||hdr.magFilter!==T.LinearFilter)return false;
 hdr.image={width,height:height/2,data:data.slice(0,data.length/2)};
 hdr.needsUpdate=true;
 return true;
}
