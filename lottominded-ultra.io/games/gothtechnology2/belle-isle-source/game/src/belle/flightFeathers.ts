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
    // The elbow tucks on recovery. Keep the downstroke broad and let
    // the outer primaries follow the wrist through the turn.
    float cycle=beatTime+lifeFlap.y;
    float recovery=smoothstep(-.12,.84,cos(cycle));
    float open=-lifeWing*lifeFlap.x*(1.44-.21*recovery);
    float lag=clamp((.03-position.z)*4.,0.,.54);
    float outer=clamp(abs(position.x)*1.7+.8*lag,0.,1.);
    float stroke=cycle-lag-.24*outer;
    float flap=lifeWing*lifeFlap.x*(.13+.83*sin(stroke)-.19*recovery*outer+.08*sin(stroke*2.));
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
 material.customProgramCacheKey=()=>shore?'coastal-flock-v2':'living-island-fauna-v3';
}
