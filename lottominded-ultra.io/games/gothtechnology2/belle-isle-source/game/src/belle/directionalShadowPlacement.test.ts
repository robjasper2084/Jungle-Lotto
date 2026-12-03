import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {DirectionalShadowPlacement} from './directionalShadowPlacement.ts';

test('movement shifts a receiver by whole shadow texels at any configured resolution', () => {
  const sun = new T.DirectionalLight();
  const direction = new T.Vector3(-.35, .52, .72).normalize();
  const receiver = new T.Vector3(3356, 2, 741);
  for (const resolution of [768, 1024, 1536]) {
    const placement = new DirectionalShadowPlacement();
    sun.shadow.mapSize.set(resolution, resolution);
    const sample = (x: number, z: number) => {
      placement.update(sun, direction, x, z, 30);
      sun.updateMatrixWorld();
      sun.target.updateMatrixWorld();
      sun.shadow.updateMatrices(sun);
      const actual = receiver.clone().applyMatrix4(sun.shadow.matrix).multiplyScalar(resolution);
      const lightAxis = sun.position.clone().sub(sun.target.position).normalize();
      assert.ok(lightAxis.distanceTo(direction) < 1e-12);
      return actual;
    };
    const start = sample(3354, 742);
    for (let i = 1; i <= 12; i++) {
      const moved = sample(3354 + i * .21, 742 - i * .13).sub(start);
      assert.ok(Math.abs(moved.x - Math.round(moved.x)) < 1e-8, 'horizontal shadow texel phase');
      assert.ok(Math.abs(moved.y - Math.round(moved.y)) < 1e-8, 'vertical shadow texel phase');
    }
  }
});

test('small oscillations around an altitude boundary do not resize the shadow map', () => {
  const placement = new DirectionalShadowPlacement();
  const sun = new T.DirectionalLight();
  const direction = new T.Vector3(0, 1, 0);
  const extentAt = (height: number) => {
    placement.update(sun, direction, 3354, 742, height);
    return sun.shadow.camera.right;
  };
  assert.equal(extentAt(13), 55);
  for (const height of [13.45, 13.8, 13.2, 14.5]) assert.equal(extentAt(height), 55);
  assert.equal(extentAt(16), 60);
  for (const height of [14, 13.2, 14.1, 12.5]) assert.equal(extentAt(height), 60);
  assert.equal(extentAt(10), 55);
  assert.equal(extentAt(1000), 170);
});
