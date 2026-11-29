import * as T from 'three';
import {mergeVertices} from 'three/addons/utils/BufferGeometryUtils.js';
import {startupResource,warmTextureList} from './startupWork.ts';

export type ShoreRockSkins={dry:T.Texture;wet:T.Texture;scree:T.Texture};
export async function loadShoreRockSkins(renderer:T.WebGLRenderer):Promise<ShoreRockSkins>{
 const loader=new T.TextureLoader();
 const urls=[new URL('./shoreTextures/limestone.webp',import.meta.url),new URL('./shoreTextures/waterline.webp',import.meta.url),new URL('./shoreTextures/scree.webp',import.meta.url)];
 const loaded=await Promise.allSettled(urls.map(url=>startupResource(loader.loadAsync(url.href),30000,'Shoreline rock texture',t=>t.dispose())));
 const textures=loaded.flatMap(r=>r.status==='fulfilled'?[r.value]:[]);
 try{
  const error=loaded.find(r=>r.status==='rejected');
  if(error)throw error.reason;
  for(const texture of textures){
   texture.colorSpace=T.SRGBColorSpace;
   texture.wrapS=texture.wrapT=T.MirroredRepeatWrapping;
   texture.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
  }
  await warmTextureList(renderer,textures);
  return {dry:textures[0],wet:textures[1],scree:textures[2]};
 }catch(error){textures.forEach(t=>t.dispose());throw error;}
}

/** Broad fractured faces and rounded edges at the same triangle count as
 * the original riprap. The weighted normals keep the larger breaks legible. */
export function shoreStoneGeometry(){
 const source=new T.IcosahedronGeometry(1,1);
 source.deleteAttribute('normal');source.deleteAttribute('uv');
 const joined=mergeVertices(source);source.dispose();
 const position=joined.getAttribute('position');
 for(let i=0;i<position.count;i++){
  const x=position.getX(i),y=position.getY(i),z=position.getZ(i);
  const fracture=1+.12*Math.sin(x*8.1+y*4.7+z*6.3)+.08*Math.cos(z*6.5-x*3.3);
  const bed=T.MathUtils.clamp(y*.91,-.72,.66)+x*.14+z*.08;
  position.setXYZ(i,(x+.17*y)*fracture,bed*fracture,z*(fracture+.06*y));
 }
 joined.computeVertexNormals();
 const geometry=joined.toNonIndexed();joined.dispose();
 const vertices=geometry.getAttribute('position'),normals=geometry.getAttribute('normal');
 const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3(),n=new T.Vector3();
 for(let i=0;i<vertices.count;i+=3){
  a.fromBufferAttribute(vertices,i);b.fromBufferAttribute(vertices,i+1).sub(a);c.fromBufferAttribute(vertices,i+2).sub(a);
  b.cross(c).normalize();
  for(let j=i;j<i+3;j++){
   n.fromBufferAttribute(normals,j).lerp(b,.43).normalize();normals.setXYZ(j,n.x,n.y,n.z);
  }
 }
 return geometry;
}

export function shoreStoneMaterial(skins:ShoreRockSkins){
 const material=new T.MeshStandardMaterial({name:'Weathered shoreline limestone',roughness:.89});
 material.userData.shoreRockSkins=true;
 material.onBeforeCompile=shader=>{
  shader.uniforms.dryShoreSkin={value:skins.dry};shader.uniforms.wetShoreSkin={value:skins.wet};
  shader.vertexShader='varying vec3 rockWorld; varying float rockFaceHeight;\n'+shader.vertexShader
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
   `);
  shader.fragmentShader='varying vec3 rockWorld; varying float rockFaceHeight; uniform sampler2D dryShoreSkin; uniform sampler2D wetShoreSkin;\n'+`
   vec3 shoreSkin(sampler2D skin,vec3 point,vec3 weights){
    return texture2D(skin,point.zy).rgb*weights.x+texture2D(skin,point.xz).rgb*weights.y+
           texture2D(skin,point.xy).rgb*weights.z;
   }
  `+shader.fragmentShader.replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
    vec3 face=cross(dFdx(rockWorld),dFdy(rockWorld));
    vec3 weights=pow(abs(face)/max(length(face),1.e-9),vec3(4.));
    weights/=max(dot(weights,vec3(1.)),1.e-6);
    vec3 point=rockWorld*.85;
    vec3 dry=shoreSkin(dryShoreSkin,point,weights);
    vec3 damp=shoreSkin(wetShoreSkin,point*1.14+vec3(.37,.19,.63),weights);
    float grain=dot(dry,vec3(.2126,.7152,.0722));
    float wet=1.-smoothstep(.11,.84,rockWorld.y+(grain-.35)*.24);
    float contact=mix(.81,1.,smoothstep(-.66,.20,rockFaceHeight));
    diffuseColor.rgb=mix(dry,damp,wet)*(.64+.84*diffuseColor.rgb)*contact;
    roughnessFactor=mix(.86,.49,wet);
   `);
 };material.customProgramCacheKey=()=> 'higgsfield-shore-limestone-v1';
 return material;
}
