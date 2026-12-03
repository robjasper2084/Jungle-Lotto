import * as T from 'three';
import {photoShadowExtent} from './photoReferenceGrade.ts';

const altitudeHysteresis = 2;

/** Keep the directional shadow texels aligned to the world during a ride. */
export class DirectionalShadowPlacement {
  private extent: number | undefined;
  private readonly origin = new T.Vector3();
  private readonly lightBasis = new T.Matrix4();
  private readonly right = new T.Vector3();
  private readonly up = new T.Vector3();

  update(light: T.DirectionalLight, direction: T.Vector3, x: number, z: number, cameraHeight: number, extentLimit=Infinity) {
    const minimum = Math.min(extentLimit,photoShadowExtent(cameraHeight - altitudeHysteresis));
    const maximum = Math.min(extentLimit,photoShadowExtent(cameraHeight + altitudeHysteresis));
    const extent = this.extent = T.MathUtils.clamp(this.extent ?? photoShadowExtent(cameraHeight), minimum, maximum);
    const {camera, mapSize} = light.shadow;
    if (camera.right !== extent) {
      Object.assign(camera, {left: -extent, right: extent, top: extent, bottom: -extent, far: 450 + (extent - 55) * 3});
      camera.updateProjectionMatrix();
    }

    // Match the orientation Three uses for the directional light camera.
    this.lightBasis.lookAt(direction, this.origin, camera.up);
    this.right.setFromMatrixColumn(this.lightBasis, 0);
    this.up.setFromMatrixColumn(this.lightBasis, 1);
    const target = light.target.position.set(x, 0, z);
    const lightX = target.dot(this.right);
    const lightY = target.dot(this.up);
    const texelWidth = 2 * extent / mapSize.x;
    const texelHeight = 2 * extent / mapSize.y;
    target.addScaledVector(this.right, Math.round(lightX / texelWidth) * texelWidth - lightX);
    target.addScaledVector(this.up, Math.round(lightY / texelHeight) * texelHeight - lightY);
    // Move the light and target together so the sun direction stays the same.
    light.position.copy(target).addScaledVector(direction, 180 + (extent - 55) * 1.5);
  }
}
