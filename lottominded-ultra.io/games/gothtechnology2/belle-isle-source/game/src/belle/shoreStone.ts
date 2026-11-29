import * as T from 'three';
import {mergeVertices} from 'three/addons/utils/BufferGeometryUtils.js';
import {shoreTextureNoise} from './riverBank.ts';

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
   n.fromBufferAttribute(normals,j).lerp(b,.25).normalize();normals.setXYZ(j,n.x,n.y,n.z);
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

export function shoreStoneMaterial(){
 const material=new T.MeshStandardMaterial({name:'Weathered shoreline limestone',roughness:.89});
 material.onBeforeCompile=shader=>{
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
  shader.fragmentShader='varying vec3 rockWorld; varying float rockFaceHeight;\n'+shoreTextureNoise+shader.fragmentShader
   .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
    float stoneWet=1.-smoothstep(.06,.81,rockWorld.y);
    vec2 stoneXZ=vec2(rockWorld.x+.63*rockWorld.y,rockWorld.z-.74*rockWorld.y);
    float stoneWeather=shoreNoise(stoneXZ*5.25);
    float stoneVein=rockWorld.y*14.+rockWorld.x*.92+rockWorld.z*1.1+stoneWeather*2.8;
    float stoneSharp=1.-smoothstep(.35,1.65,fwidth(stoneVein));
    float stoneSediment=.5+.5*sin(stoneVein);
    float stoneContact=mix(.72,1.,smoothstep(-.59,.29,rockFaceHeight));
    diffuseColor.rgb*=mix(vec3(.53,.57,.54),vec3(1.04,.97,.82),smoothstep(.13,.83,stoneWeather))
     *(1.+(stoneSediment-.5)*.28*stoneSharp)*stoneContact*(1.-stoneWet*.40);
    roughnessFactor=mix(roughnessFactor,.49,stoneWet*.76);
   `);
 };material.customProgramCacheKey=()=> 'weathered-shore-limestone-v2';
 return material;
}
