import type * as T from 'three';
/** Shared wing pose for songbirds and the separate instanced shore flocks. */
export function featherMotion(material:T.MeshLambertMaterial,beat:{value:number},shore=false){
 material.onBeforeCompile=shader=>{
  shader.uniforms.beatTime=beat;
  // Rotate the folded wing outward about the shoulder, then bank it.
  // The tip lags the wrist slightly near each reversal of the stroke.
  const pivot=shore?'attribute vec3 lifePivot;':'';
  shader.vertexShader=`${pivot}attribute float lifeWing;attribute vec2 lifeFlap;uniform float beatTime;
   vec3 wingPose(vec3 v){
    float open=-lifeWing*lifeFlap.x*1.41;
    float lag=clamp((.03-position.z)*4.,0.,.54);
    float flap=lifeWing*lifeFlap.x*(.14+.86*sin(beatTime+lifeFlap.y-lag));
    v.xz=mat2(cos(open),-sin(open),sin(open),cos(open))*v.xz;
    v.xy=mat2(cos(flap),sin(flap),-sin(flap),cos(flap))*v.xy;
    return v;
   }
  `+shader.vertexShader.replace('#include <begin_vertex>',
   `#include <begin_vertex>
    if(lifeWing!=0.){
     vec3 pin=${shore?'lifePivot':'vec3(.048*lifeWing,.124,.044)'};
     transformed=pin+wingPose(position-pin);
    }`).replace('#include <beginnormal_vertex>',`#include <beginnormal_vertex>
    if(lifeWing!=0.) objectNormal=wingPose(objectNormal);`);
 };
 material.customProgramCacheKey=()=>shore?'coastal-flock-v1':'living-island-fauna-v2';
}
