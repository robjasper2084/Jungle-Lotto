import {LEAF_FLUTTER_NORMAL,LEAF_FLUTTER_VERTEX} from './atmosphereShaders.ts';
import {BufferAttribute, type BufferGeometry, type Vector2, Vector4} from 'three';

// All instances of the crown share these local coordinates. Split the two
// oscillations with the angle addition formulas, once per authored vertex.
export function prepareMapleShadowWind(geometry:BufferGeometry, range:Vector2) {
  const position = geometry.getAttribute('position');
  const span = Math.max(.0001, range.y - range.x);
  const values = new Float32Array(position.count * 4);
  const slopes = new Float32Array(position.count * 4);
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i);
    const phase = y / span * 5 + position.getZ(i) / span * 3;
    const pin = Math.max(0, Math.min(1, (y - range.x) / span));
    const weight = pin * pin;
    // The derivative of the pinned bend controls the original lit normal.
    // Both spatial components have the same two temporal factors as position.
    const derivative=y>=range.x&&y<range.y?2*pin:0;
    const sin=Math.sin(phase),cos=Math.cos(phase),sinZ=Math.sin(phase*.79),cosZ=Math.cos(phase*.79);
    slopes[4*i]=(derivative*sin+5*weight*cos)/span;
    slopes[4*i+1]=(derivative*cos-5*weight*sin)/span;
    slopes[4*i+2]=.55*(derivative*cosZ-3.95*weight*sinZ)/span;
    slopes[4*i+3]=.55*(-derivative*sinZ-3.95*weight*cosZ)/span;
    values[4*i] = sin * weight;
    values[4*i+1] = Math.cos(phase) * weight;
    values[4*i+2] = Math.cos(phase * .79) * weight * .55;
    values[4*i+3] = -Math.sin(phase * .79) * weight * .55;
  }
  geometry.setAttribute('belleMapleWindBasis', new BufferAttribute(values, 4));
  geometry.setAttribute('belleMapleWindSlope',new BufferAttribute(slopes,4));
  return {value:new Vector4(1, 0, 1, 0)};
}

export function updateMapleShadowWind(phase:Vector4, time:number) {
  const angle = Math.fround(Math.fround(time) * Math.fround(2.1));
  phase.set(Math.cos(angle), Math.sin(angle), Math.cos(angle*.79), Math.sin(angle*.79));
}

export function mapleColorWindVertex(vertex:string,flutter=false){
  return 'attribute vec4 belleMapleWindSlope;\n'+mapleShadowWindVertex(vertex,flutter).replace('#include <beginnormal_vertex>',`#include <beginnormal_vertex>
    if(belleWindAmount!=0.0){
      vec2 slope=vec2(dot(belleMapleWindSlope.xy,belleMapleWindPhase.xy),dot(belleMapleWindSlope.zw,belleMapleWindPhase.zw));
      objectNormal.y-=belleWindAmount*dot(slope,objectNormal.xz);
      ${flutter?`float belleNS=max(.0001,belleWindRange.y-belleWindRange.x);
      float belleNM=clamp((position.y-belleWindRange.x)/belleNS,0.0,1.0);
      float belleND=step(belleWindRange.x,position.y)*(1.0-step(belleWindRange.y,position.y));
      ${LEAF_FLUTTER_NORMAL}`:''}
    }
    objectNormal=normalize(objectNormal);`);
}

export function mapleShadowWindVertex(vertex:string,flutter=false) {
  return (flutter?'uniform vec2 belleWindRange;\nuniform float belleWindTime;\n':'')+'attribute vec4 belleMapleWindBasis;\nuniform vec4 belleMapleWindPhase;\nuniform float belleWindAmount;\n' +
    vertex.replace('#include <begin_vertex>', `#include <begin_vertex>
      if (belleWindAmount != 0.0) {
        transformed.xz += belleWindAmount * vec2(dot(belleMapleWindBasis.xy, belleMapleWindPhase.xy),
                                                  dot(belleMapleWindBasis.zw, belleMapleWindPhase.zw));
        ${flutter?`float bellePin=clamp((position.y-belleWindRange.x)/max(.0001,belleWindRange.y-belleWindRange.x),0.0,1.0);
        ${LEAF_FLUTTER_VERTEX}`:''}
      }`);
}
