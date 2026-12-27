import * as T from 'three';
import type {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {createTunnelContact} from './tunnelVehicle.ts';
import {gunzipSync} from 'fflate';
import {TUNNEL_HEADING,tunnelWorld} from './jeffersonTunnel.ts';
import type {ParkTerrain} from './terrain.ts';

export async function loadUnderpass(loader:GLTFLoader){
 // Fetch compressed bytes through the same immutable Pages resolver as GLTFLoader.
 const local=new URL('./assets/jefferson-underpass.glb.gz',import.meta.url);
 const response=await fetch(loader.manager.resolveURL(local.href));
 if(!response.ok)throw Error('Grand Boulevard underpass '+response.status);
 let bytes=await response.arrayBuffer();
 // Some static hosts already expand .gz files in transit.
 if(new Uint8Array(bytes)[0]===31){
  bytes=typeof DecompressionStream==='function'
   ?await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
   :Uint8Array.from(gunzipSync(new Uint8Array(bytes))).buffer;
 }
 return (await loader.parseAsync(bytes,'')).scene;
}

export function installUnderpass(root:T.Group,scene:T.Scene,renderer:T.WebGLRenderer,terrain:ParkTerrain){
 const [x,z]=tunnelWorld(0,0);
 root.name='East Grand Boulevard / Belle Isle Park underpass';
 root.position.set(x,2.075,z);
 root.rotation.y=TUNNEL_HEADING-Math.PI;
 root.updateMatrixWorld(true);
 let road=false;
 root.traverse(obj=>{
  if(obj instanceof T.Mesh && /damp asphalt/i.test(obj.material.name)){
   terrain.roadContact.add(obj.geometry.clone().applyMatrix4(obj.matrixWorld));
   road=true;
  }
 });
 if(!road)throw Error('Missing Grand Boulevard road surface');
 illuminateModel(root,renderer,createTunnelContact(terrain));
 terrain.enableJeffersonTunnel();
 scene.add(root);
}

/** Bake the stationary rows of gallery lamps into material illumination.
 * No per-lamp shadow maps or extra mesh draws. Keep emissive fixtures bright. */
export function illuminateModel(root:T.Object3D,renderer:T.WebGLRenderer,contact:T.Vector4){
  const seen=new Set<T.Material>();
  const aniso=Math.min(8,renderer.capabilities.getMaxAnisotropy());
  root.traverse(o=>{
    if(!(o instanceof T.Mesh))return;
    o.castShadow=true;
    o.receiveShadow=true;
    for(const mat of Array.isArray(o.material)?o.material:[o.material]){
      if(seen.has(mat))continue;
      seen.add(mat);
      if(!(mat instanceof T.MeshStandardMaterial))continue;
      if(mat.map)mat.map.anisotropy=aniso;
      if(mat.normalMap)mat.normalMap.anisotropy=aniso;
      if(mat.roughnessMap)mat.roughnessMap.anisotropy=aniso;
      const isRoad=/asphalt/i.test(mat.name);
      const isPaint=/stripe|lane paint/i.test(mat.name);
      mat.onBeforeCompile=shader=>{
        shader.vertexShader='varying vec3 vStreet;\n'+shader.vertexShader.replace(
          '#include <project_vertex>',
          `#include <project_vertex>
          vStreet=transformed;`);
        if(isRoad)shader.uniforms.carContact={value:contact};
        shader.fragmentShader=(isRoad?'uniform vec4 carContact;\n':'')+'varying vec3 vStreet;\n'+shader.fragmentShader.replace(
          '#include <aomap_fragment>',
          `#include <aomap_fragment>
          float side = abs(vStreet.x);
          float dist = abs(vStreet.z)*18./23.5;
          float well = (1.-smoothstep(-1.2,.0,vStreet.y))*(1.-smoothstep(8.,9.,side));
          float roof = 1.-smoothstep(11.,20.,dist);
          float occ = well*(.28+.64*roof);
          reflectedLight.indirectDiffuse*=1.-occ;
          reflectedLight.indirectSpecular*=1.-occ;
          float offset = vStreet.z-clamp(floor(vStreet.z*17./90.+.5)*90./17.,-360./17.,360./17.);
          vec3 delta=vec3(side-5.70,vStreet.y+2.32,offset);
          float pool = 1./(1.1+dot(delta,delta));
          float halo = exp(-dot(delta,delta)*1.5);
          vec3 warm=vec3(1.,.53,.21)*(pool*1.48+halo*.24);
          reflectedLight.indirectDiffuse+=diffuseColor.rgb*warm*well*(1.-smoothstep(16.,21.,dist))*(1.-smoothstep(6.1,7.9,side));
          float recess=well*roof*smoothstep(6.1,8.7,side);
          reflectedLight.directDiffuse*=1.-recess*.98;
          reflectedLight.indirectDiffuse*=1.-recess*.91;
          reflectedLight.indirectSpecular*=1.-recess*.95;
          ${isRoad?wetAsphalt:isPaint?'reflectedLight.indirectDiffuse+=diffuseColor.rgb*well*roof*vec3(.27,.20,.13);':''}`);
      };
      mat.customProgramCacheKey=()=> isRoad?'jefferson-street-3':isPaint?'jefferson-markings-3':'jefferson-gallery-3';
    }
  });
}

const wetAsphalt=`
  // The exported roughness map records each shallow puddle. At low viewing
  // angles show cool daylight down the centre and warm lamps near the sides.
  // View direction and the normal start in view space. Rotate into the
  // fixed local frame of Grand Boulevard before tracing each reflection.
  vec3 eye=inverseTransformDirection(-vViewPosition,viewMatrix);
  float sn=${Math.sin(TUNNEL_HEADING)}, cs=${Math.cos(TUNNEL_HEADING)};
  mat3 intoStreet=mat3(-cs,0.,-sn,0.,1.,0.,sn,0.,-cs);
  vec3 across=intoStreet*eye;
  float grazing=pow(1.-min(1.,abs(across.y)),4.);
  float puddle=1.-smoothstep(.14,.37,roughnessFactor);
  float damp=1.-smoothstep(.25,.76,roughnessFactor);
  float cut=1.-smoothstep(5.1,5.7,side);
  float portal=1.-smoothstep(7.,26.,dist);
  vec3 n=intoStreet*inverseTransformDirection(normal,viewMatrix);
  vec3 ray=reflect(across,normalize(mix(vec3(0.,1.,0.),n,.51)));
  float reach=clamp((23.5-sign(ray.z)*vStreet.z)/max(.001,abs(ray.z)),0.,60.);
  vec3 opening=vStreet+reach*ray;
  float through=(1.-smoothstep(2.9,5.7,abs(opening.x)))*(1.-smoothstep(-2.8,-.3,opening.y));
  float aperture=mix(1.,.015+through*.82,portal);
  float curb=smoothstep(4.75,5.65,side)*(1.-smoothstep(5.65,6.8,side))*well;
  vec3 tint=mix(vec3(.77,.91,1.12),vec3(.57,.82,1.12),well);
  float gloss=(.002+damp*.008)*(.48+.52*grazing)+puddle*.39*(.035+.965*grazing);
  reflectedLight.directDiffuse*=.59*(1.-portal*.90);
  reflectedLight.directSpecular*=.55*(1.-portal*.94);
  reflectedLight.indirectDiffuse*=.72;
  reflectedLight.indirectSpecular*=.19;
  reflectedLight.indirectSpecular+=aperture*tint*gloss*(1.-smoothstep(92.,128.,abs(vStreet.z)));
  // A reflected ray meeting a row of light sources produces broken amber
  // glints in the wet patches. Use a broad lobe on the aggregate itself.
  float plane=(5.74-sign(ray.x)*vStreet.x)/max(abs(ray.x),.009);
  vec3 hit=vStreet+min(plane,70.)*ray;
  float nearLamp=hit.z-clamp(floor(hit.z*17./90.+.5)*90./17.,-360./17.,360./17.);
  vec2 lampDist=vec2(hit.y+2.32,nearLamp);
  float glint=exp(-dot(lampDist,lampDist)*.53);
  float spread=abs(side-3.7)*1.53;
  float band=(.21+exp(-spread*spread))*(.23+.77*pool*14.);
  vec3 amber=vec3(1.,.5,.19);
  reflectedLight.indirectSpecular+=amber*cut*(band*portal*(.018+damp*.023)+glint*(.052+puddle*1.45));
  reflectedLight.indirectDiffuse+=diffuseColor.rgb*amber*cut*portal*.29;
  vec2 d=vStreet.xz-carContact.xy;
  vec2 car=abs(vec2(dot(d,carContact.zw),dot(d,vec2(-carContact.w,carContact.z))));
  float edge=length(max(car-vec2(.93,2.58),0.));
  float ground=(1.-.48*curb)*(1.-.79*(1.-smoothstep(.0,.54,edge)));
  reflectedLight.directDiffuse*=ground;
  reflectedLight.directSpecular*=ground;
  reflectedLight.indirectSpecular*=ground;
  reflectedLight.indirectDiffuse*=ground;
`;


