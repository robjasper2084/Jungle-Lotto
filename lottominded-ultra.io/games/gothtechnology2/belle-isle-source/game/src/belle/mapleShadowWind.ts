import {BufferAttribute, type BufferGeometry, type Vector2, Vector4} from 'three';

// All instances of the crown share these local coordinates. Split the two
// oscillations with the angle addition formulas, once per authored vertex.
export function prepareMapleShadowWind(geometry:BufferGeometry, range:Vector2) {
  const position = geometry.getAttribute('position');
  const span = Math.max(.0001, range.y - range.x);
  const values = new Float32Array(position.count * 4);
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i);
    const phase = y / span * 5 + position.getZ(i) / span * 3;
    const pin = Math.max(0, Math.min(1, (y - range.x) / span));
    const weight = pin * pin;
    values[4*i] = Math.sin(phase) * weight;
    values[4*i+1] = Math.cos(phase) * weight;
    values[4*i+2] = Math.cos(phase * .79) * weight * .55;
    values[4*i+3] = -Math.sin(phase * .79) * weight * .55;
  }
  geometry.setAttribute('belleMapleWindBasis', new BufferAttribute(values, 4));
  return {value:new Vector4(1, 0, 1, 0)};
}

export function updateMapleShadowWind(phase:Vector4, time:number) {
  const angle = Math.fround(Math.fround(time) * Math.fround(2.1));
  phase.set(Math.cos(angle), Math.sin(angle), Math.cos(angle*.79), Math.sin(angle*.79));
}

export function mapleShadowWindVertex(vertex:string) {
  return 'attribute vec4 belleMapleWindBasis;\nuniform vec4 belleMapleWindPhase;\nuniform float belleWindAmount;\n' +
    vertex.replace('#include <begin_vertex>', `#include <begin_vertex>
      if (belleWindAmount != 0.0) {
        transformed.xz += belleWindAmount * vec2(dot(belleMapleWindBasis.xy, belleMapleWindPhase.xy),
                                                  dot(belleMapleWindBasis.zw, belleMapleWindPhase.zw));
      }`);
}
