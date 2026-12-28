import {surfaceAnisotropy} from './displayClarity.ts';
import * as T from 'three';
import {ultraSurfaceUniform} from './ultraSurfacePolicy.ts';
import {mergeVertices} from 'three/addons/utils/BufferGeometryUtils.js';
import {startupResource,warmTextureList} from './startupWork.ts';
import {INLAND_WATER_DATUM,type WaterSample} from './displayedWater.ts';

export type ShoreRockSkins={dry:T.Texture;wet:T.Texture;scree:T.Texture};
export type ShoreSurfaces={soil:T.Texture;sediment:T.Texture;limestone:T.Texture;beach:T.Texture};
const surfaces=new WeakMap<T.Scene,ShoreSurfaces>();
export const getShoreSurfaces=(scene:T.Scene)=>surfaces.get(scene);

export async function loadShoreRockSkins(renderer:T.WebGLRenderer,scene?:T.Scene):Promise<ShoreRockSkins>{
 const loader=new T.TextureLoader();
 const urls=[new URL('./shoreTextures/limestone.webp',import.meta.url),new URL('./shoreTextures/waterline.webp',import.meta.url),new URL('./shoreTextures/scree.webp',import.meta.url)];
 const detailed=scene&&import.meta.env?.VITE_BELLE_CANAL_REALISM==='1';
 if(detailed)urls.push(
  new URL('./shoreTextures/hf-bank-soil.webp',import.meta.url),
  new URL('./shoreTextures/hf-canal-sand.webp',import.meta.url),
  new URL('./shoreTextures/hf-limestone.webp',import.meta.url),
  new URL('./shoreTextures/hf-beach-sand.webp',import.meta.url),
 );
 const loaded=await Promise.allSettled(urls.map(url=>startupResource(loader.loadAsync(url.href),30000,'Shoreline rock texture',t=>t.dispose())));
 const textures=loaded.flatMap(r=>r.status==='fulfilled'?[r.value]:[]);
 try{
  const error=loaded.find(r=>r.status==='rejected');
  if(error)throw error.reason;
  for(const texture of textures){
   texture.colorSpace=T.SRGBColorSpace;
   texture.wrapS=texture.wrapT=T.MirroredRepeatWrapping;
   texture.anisotropy=surfaceAnisotropy(renderer);
  }
  await warmTextureList(renderer,textures);
  if(detailed){
   textures[6].repeat.setScalar(.375);
   surfaces.set(scene,{soil:textures[3],sediment:textures[4],limestone:textures[5],beach:textures[6]});
  }
  return {dry:textures[0],wet:textures[1],scree:textures[2]};
 }catch(error){textures.forEach(t=>t.dispose());throw error;}
}

/** Broad fractured faces and weighted normals keep the larger breaks legible. */
export function shoreStoneGeometry(detail:'near'|'standard'|'distant'='standard'){
 const close=detail==='near';
 const source=new T.IcosahedronGeometry(1,close?3:detail==='distant'?0:1);
 source.deleteAttribute('normal');source.deleteAttribute('uv');
 const joined=mergeVertices(source);source.dispose();
 const position=joined.getAttribute('position');
 for(let i=0;i<position.count;i++){
  const x=position.getX(i),y=position.getY(i),z=position.getZ(i);
  const fracture=1+.12*Math.sin(x*8.1+y*4.7+z*6.3)+.08*Math.cos(z*6.5-x*3.3);
  const bed=T.MathUtils.clamp(y*.91,-.72,.66)+x*.14+z*.08;
  if(close){
   // Rounded fracture corners around a blockier limestone core. Intersect
   // broad oblique planes with the core to expose weathered bedding faces.
   const block=.92/(x**4+y**4+z**4)**.25;
   const chip=1+.055*Math.sin(x*5+y*2.1-z*3.4)+.037*Math.cos(z*6.5+x*2.6);
   const width=T.MathUtils.clamp((x+.12*y)*block*chip,-.89-.12*z,.90-.10*y+.09*z);
   const depth=T.MathUtils.clamp(z*block*chip,-.87+.12*x,.91-.11*x);
   const height=T.MathUtils.clamp(y*block*chip,-.69+.10*x,.69-.14*x+.06*z);
   position.setXYZ(i,width,height,depth);
  }else position.setXYZ(i,(x+.17*y)*fracture,bed*fracture,z*(fracture+.06*y));
 }
 joined.computeVertexNormals();
 const geometry=joined.toNonIndexed();joined.dispose();
 const vertices=geometry.getAttribute('position'),normals=geometry.getAttribute('normal');
 const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3(),n=new T.Vector3();
 for(let i=0;i<vertices.count;i+=3){
  a.fromBufferAttribute(vertices,i);b.fromBufferAttribute(vertices,i+1).sub(a);c.fromBufferAttribute(vertices,i+2).sub(a);
  b.cross(c).normalize();
  for(let j=i;j<i+3;j++){
   n.fromBufferAttribute(normals,j).lerp(b,close?.17:.43).normalize();normals.setXYZ(j,n.x,n.y,n.z);
  }
 }
 return geometry;
}

/** Includes the stone shader's lateral lean, vertical rise and distance fade. */
export function shoreStoneBound(geometry:T.BufferGeometry){
 const vertices=geometry.getAttribute('position');
 let radiusSquared=0;
 for(let i=0;i<vertices.count;i++){
  const y=Math.abs(vertices.getY(i)),x=Math.abs(vertices.getX(i))+.24*y,z=vertices.getZ(i);
  radiusSquared=Math.max(radiusSquared,x*x+(1.2*y)**2+z*z);
 }
 return new T.Sphere(new T.Vector3(),Math.sqrt(radiusSquared));
}

/** Tiles swap shared LOD geometry and compact only their matrices and RGB.
 * Store the inland bit in the sign of linear red. Zero uses -2 because a
 * comparison cannot distinguish -0 from 0. Hex tints always lie in [0,1]. */
export function shoreStoneTint(target:T.Color,color:number,waterDatum:WaterSample['datum']=0){
 target.setHex(color);
 if(waterDatum===INLAND_WATER_DATUM)target.r=target.r===0?-2:-target.r;
 return target;
}

export function shoreStoneMaterial(skins:ShoreRockSkins){
 const material=new T.MeshStandardMaterial({name:'Weathered shoreline limestone',roughness:.89});
 material.userData.shoreRockSkins=true;
 material.onBeforeCompile=(shader,renderer)=>{
  shader.uniforms.belleUltraShore=ultraSurfaceUniform(renderer);
  shader.uniforms.dryShoreSkin={value:skins.dry};shader.uniforms.wetShoreSkin={value:skins.wet};
  const varyings='varying vec3 rockWorld; varying float rockFaceHeight; varying float rockHeightAboveWater;\n';
  shader.vertexShader=varyings+shader.vertexShader
   .replace('#include <beginnormal_vertex>',`#include <beginnormal_vertex>
    float rockRise=1., rockLean=0.;
    #ifdef USE_INSTANCING
     float rockShape=fract(dot(instanceMatrix[3].xz,vec2(.2137,.3613)));
     rockRise=mix(.80,1.20,rockShape);rockLean=(rockShape-.5)*.48;
     objectNormal.y=(objectNormal.y-objectNormal.x*rockLean)/rockRise;
    #endif
   `).replace('#include <begin_vertex>',`#include <begin_vertex>
    transformed.x+=rockLean*position.y;transformed.y*=rockRise;rockFaceHeight=position.y;
   `).replace('#include <worldpos_vertex>',`#include <worldpos_vertex>
    vec4 rockPosition=vec4(transformed,1.);
    #ifdef USE_INSTANCING
     rockPosition=instanceMatrix*rockPosition;
    #endif
    rockWorld=(modelMatrix*rockPosition).xyz;
    rockHeightAboveWater=rockWorld.y;
    #ifdef USE_INSTANCING_COLOR
     if(instanceColor.r<0.){
      vColor.r=instanceColor.r < -1. ? 0. : -vColor.r;
      rockHeightAboveWater-=${INLAND_WATER_DATUM};
     }
    #endif
   `);
  shader.fragmentShader=varyings+'uniform sampler2D dryShoreSkin; uniform sampler2D wetShoreSkin; uniform float belleUltraShore;\n'+`
   vec3 shoreSkin(sampler2D skin,vec3 point,vec3 weights,vec3 dx,vec3 dy){
    return textureGrad(skin,point.zy,dx.zy,dy.zy).rgb*weights.x+
           textureGrad(skin,point.xz,dx.xz,dy.xz).rgb*weights.y+
           textureGrad(skin,point.xy,dx.xy,dy.xy).rgb*weights.z;
   }
  `+shader.fragmentShader.replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
    vec3 face=cross(dFdx(rockWorld),dFdy(rockWorld));
    #ifndef FLAT_SHADED
     vec3 skinNormal=inverseTransformDirection(normalize(vNormal),viewMatrix);
    #else
     vec3 skinNormal=face/max(length(face),1.e-9);
    #endif
    vec3 weights=pow(abs(skinNormal),vec3(4.));
    weights/=max(dot(weights,vec3(1.)),1.e-6);
    vec3 point=rockWorld*.85;
    // Capture gradients before the waterline branch so both skins retain
    // their normal mip and anisotropic filtering where neighbouring pixels differ.
    vec3 dx=dFdx(point),dy=dFdy(point);
    vec3 skin=vec3(0.);
    float wet=1.;
    // Even the brightest limestone grain is fully wet below this height.
    if(rockHeightAboveWater>.11-(1.-.35)*.24){
     skin=shoreSkin(dryShoreSkin,point,weights,dx,dy);
     float grain=dot(skin,vec3(.2126,.7152,.0722));
     wet=1.-smoothstep(.11,.84,rockHeightAboveWater+(grain-.35)*.24);
    }
    if(wet>0.){
     vec3 damp=shoreSkin(wetShoreSkin,point*1.14+vec3(.37,.19,.63),weights,dx*1.14,dy*1.14);
     skin=mix(skin,damp,wet);
    }
    float contact=mix(.81,1.,smoothstep(-.66,.20,rockFaceHeight));
    diffuseColor.rgb=skin*(.64+.84*diffuseColor.rgb)*contact;
    roughnessFactor=mix(.86,.49,wet);
    float mineralHeight=dot(skin,vec3(.2126,.7152,.0722))*.012;
    if(belleUltraShore>.5){
     // Only the mapped wet band gains a tighter specular lobe.
     roughnessFactor=mix(roughnessFactor,.28,wet*wet*.75);
     mineralHeight*=1.18;
    }
   `).replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
    vec3 sx=dFdx(-vViewPosition),sy=dFdy(-vViewPosition);
    vec3 tx=cross(sy,normal),ty=cross(normal,sx);
    float det=dot(sx,tx);
    if(abs(det)>1.e-9)normal=normalize(abs(det)*normal-sign(det)*(dFdx(mineralHeight)*tx+dFdy(mineralHeight)*ty));
   `);
 };material.customProgramCacheKey=()=> 'higgsfield-shore-limestone-v4';
 return material;
}
