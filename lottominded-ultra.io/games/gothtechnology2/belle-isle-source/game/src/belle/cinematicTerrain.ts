import type * as T from 'three';
import {LAWN_DETAIL} from './cinematicPolicy.ts';
import {inheritAtmosphereProgram} from './atmosphereProgramIdentity.ts';
const LAWN_SNOW=`
 if(belleLiveSnowCoverage>0.){
  float snowMask=smoothstep(0.,.12,belleLiveSnowCoverage-.88*belleLawnPatch);
  vec3 snowTint=mix(vec3(.52,.59,.67),vec3(.84,.90,.96),mix(.5,belleLawnGrain,belleLawnResolved));
  diffuseColor.rgb=mix(diffuseColor.rgb,snowTint,snowMask*.94);
 }
`;
/** Dresses existing lawn materials. No new textures, meshes or frame callbacks. */
export class CinematicTerrain {
  private originals = new Map<T.Material, {compile: T.Material['onBeforeCompile']; key: T.Material['customProgramCacheKey']}>();
  private pending = new Set<T.Object3D>(); private queued = false; private disposed = false;
  private scene: T.Scene;
  private snow: {value:number}|undefined;
  constructor(scene: T.Scene,snow?:{value:number}) { this.scene = scene; this.snow=snow; scene.addEventListener('childadded', this.added); this.enqueue(scene); }
  private added = (event: {child: T.Object3D}) => this.enqueue(event.child);
  private enqueue(root: T.Object3D) {
    this.pending.add(root); if (this.queued) return; this.queued = true;
    queueMicrotask(() => {
      this.queued = false; if (this.disposed) return;
      for (const root of this.pending) root.traverse(object => {
        const mesh = object as T.Mesh; if (!mesh.isMesh) return;
        for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
          if (material.name !== 'Park lawn' || this.originals.has(material)) continue;
          const compile = material.onBeforeCompile, key = material.customProgramCacheKey, identity = key.call(material);
          this.originals.set(material, {compile, key});
          material.onBeforeCompile = (shader, renderer) => {
            compile.call(material, shader, renderer);
            // A realistic-material clone can inherit this hook before being discovered again.
            // Compose the inherited hook first, then inject our exact block only once.
            if (shader.fragmentShader.includes('varying vec2 terrainXZ;') && !shader.fragmentShader.includes(LAWN_DETAIL)) {
              shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n' + LAWN_DETAIL);
            }
            if(this.snow&&shader.fragmentShader.includes(LAWN_DETAIL)&&!shader.fragmentShader.includes('uniform float belleLiveSnowCover;')){
              if(!shader.fragmentShader.includes('uniform float belleLiveSnowCoverage;'))shader.fragmentShader='uniform float belleLiveSnowCoverage;\n'+shader.fragmentShader.replace(LAWN_DETAIL,LAWN_DETAIL+LAWN_SNOW);
              shader.uniforms.belleLiveSnowCoverage=this.snow;
            }
          };
          inheritAtmosphereProgram(material,compile);
          material.customProgramCacheKey = () => {const base=identity.split('|').includes('belle-lawn-detail-v1')?identity:identity+'|belle-lawn-detail-v1';return this.snow&&!base.split('|').includes('belle-live-lawn-snow-v1')?base+'|belle-live-lawn-snow-v1':base;};
          material.needsUpdate = true;
        }
      });
      this.pending.clear();
    });
  }
  dispose() {
    this.disposed = true; this.scene.removeEventListener('childadded', this.added); this.pending.clear();
    for (const [material, original] of this.originals) { material.onBeforeCompile = original.compile; material.customProgramCacheKey = original.key; material.needsUpdate = true; }
    this.originals.clear();
  }
}
