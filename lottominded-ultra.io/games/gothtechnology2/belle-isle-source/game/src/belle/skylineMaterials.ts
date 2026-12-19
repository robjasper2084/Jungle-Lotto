import * as T from 'three';

import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

// Keep mapped silhouettes. Beyond legibility of the silver rings, substitute
// filtered floor bands and batch the three opaque wall meshes by vertex tint.
type LiveHorizon={enabled:{value:number};color:{value:T.Color}};
function cityLod(root:T.Object3D,liveHorizon?:LiveHorizon){
 const walls:T.Mesh[]=[],rings:T.Mesh[]=[];
 root.traverse(o=>{
  if(!(o instanceof T.Mesh))return;
  if(/^Detroit (reflective blue glass|limestone|brick)$/.test(o.material.name))walls.push(o);
  if(/silver/i.test(o.material.name))rings.push(o);
 });
 if(walls.length!==3||!rings.length)return;
 root.updateMatrixWorld(true);
 const parts=walls.map(o=>{
  const g=o.geometry.clone().applyMatrix4(o.matrixWorld);
  const c=new Float32Array(g.getAttribute('position').count*3);
  for(let i=0;i<c.length;i+=3)(o.material as T.MeshStandardMaterial).color.toArray(c,i);
  g.setAttribute('color',new T.BufferAttribute(c,3));return g;
 });
 const combined=mergeGeometries(parts);parts.forEach(g=>g.dispose());
 if(!combined)return;
 const source=walls[0].material as T.MeshStandardMaterial,mat=source.clone();
 mat.color.set(0xffffff);mat.vertexColors=true;mat.onBeforeCompile=source.onBeforeCompile;
 mat.customProgramCacheKey=()=> liveHorizon?'city-batch-v3-live-horizon':'city-batch-v2';
 const far=new T.Mesh(combined,mat),near=new T.Group(),lod=new T.LOD();
 far.name='Detroit atmospheric skyline';lod.position.set(-3087,90,1949);
 root.add(lod);lod.addLevel(near,0);lod.addLevel(far,1250,.09);
 far.position.copy(lod.position).negate();near.position.copy(far.position);
 for(const mesh of [...walls,...rings])near.attach(mesh);
}
/** Continuous facade LOD. Mapped silhouettes never swap or disappear. */
export function dressDetroitSkyline(root:T.Object3D,night:{value:number},liveHorizon?:LiveHorizon){
 // Share one mipmapped atlas across the near materials and the far batch.
 // The procedural windows stay visible during loading or if the image fails.
 const skinReady={value:0};
 const skin=typeof document==='undefined'||!document.createElementNS?null:
  new T.TextureLoader().load(new URL('./assets/detroit-facades.webp',import.meta.url).href,()=>{skinReady.value=1;});
 if(skin){skin.colorSpace=T.SRGBColorSpace;skin.anisotropy=4;}
 const seen=new Set<T.Material>();
 root.traverse(o=>{
  if(!(o instanceof T.Mesh))return;
  for(const material of Array.isArray(o.material)?o.material:[o.material]){
   if(!(material instanceof T.MeshStandardMaterial)||seen.has(material))continue;
   seen.add(material);
    const glass=material.name==='Detroit reflective blue glass',stone=material.name==='Detroit limestone',brick=material.name==='Detroit brick';
   if(!glass&&!stone&&!brick)continue;
   material.color.set(glass?0x416879:stone?0x9b9589:0x926b55);
   material.roughness=glass?.34:.83;material.metalness=glass?.24:.03;material.envMapIntensity=.7;
   material.onBeforeCompile=shader=>{
    shader.uniforms.citySkin={value:skin};shader.uniforms.citySkinReady=skinReady;
    shader.uniforms.cityNight=night;shader.uniforms.cityGlassKind={value:glass?1:0};
    shader.vertexShader='varying vec3 cityWorld;varying vec3 cityNormal;\n'+shader.vertexShader.replace('#include <worldpos_vertex>',`#include <worldpos_vertex>
cityWorld=(modelMatrix*vec4(transformed,1.)).xyz;
cityNormal=normalize(mat3(modelMatrix)*objectNormal);`);
    if(liveHorizon){shader.uniforms.cityLiveHorizon=liveHorizon.enabled;shader.uniforms.cityHorizonColor=liveHorizon.color;}
    shader.fragmentShader='varying vec3 cityWorld;varying vec3 cityNormal;uniform float cityNight;uniform float cityGlassKind;uniform sampler2D citySkin;uniform float citySkinReady;\n'+(liveHorizon?'uniform float cityLiveHorizon;uniform vec3 cityHorizonColor;\n':'')+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
float cityGlass=cityGlassKind;
#ifdef USE_COLOR
cityGlass=step(vColor.r,vColor.b);
#endif
vec3 cn=normalize(cityNormal);float wall=1.-smoothstep(.55,.9,abs(cn.y));
vec2 facade=abs(cn.x)>abs(cn.z)?cityWorld.zy:cityWorld.xy;
vec2 cell=facade/vec2(mix(2.5,2.1,cityGlass),3.6),p=fract(cell);
float footprint=max(fwidth(cell.x),fwidth(cell.y));
float nearDetail=1.-smoothstep(.18,.62,footprint);
float lod=1.-smoothstep(3200.,10000.,length(cameraPosition-cityWorld));
float pane=smoothstep(.12,.20,p.x)*(1.-smoothstep(.73,.81,p.x))*smoothstep(.15,.23,p.y)*(1.-smoothstep(.75,.83,p.y));
float windowMask=mix(.35,pane,nearDetail)*wall;
float floorBand=(1.-smoothstep(.035,.09,min(p.y,1.-p.y)))*nearDetail*wall;
float room=fract(sin(dot(floor(cell),vec2(12.9898,78.233)))*43758.5453);
float floorOccupancy=fract(sin(dot(floor(cell/vec2(4.,3.)),vec2(39.29,17.13)))*13947.31);
float office=step(.55,floorOccupancy)*step(.56,room),variation=1.+.32*(room-.5)*nearDetail;
vec3 windowColor=mix(vec3(.038,.078,.097),vec3(.28,.43,.49),cityGlass)*variation;
diffuseColor.rgb=mix(diffuseColor.rgb,windowColor,windowMask*mix(.78,.32,cityGlass));
diffuseColor.rgb*=1.-floorBand*mix(.18,.40,cityGlass);
float cityRange=length(cameraPosition-cityWorld);
float tower=wall*smoothstep(12.,25.,cityWorld.y);
float block=.5+.5*sin(dot(cityWorld.xz,vec2(.013,.009)));
float bay=facade.x/16.7+block;
float ribs=cos(bay*6.283)*(1.-smoothstep(.26,.70,fwidth(bay)));
float course=facade.y/11.1;
float belts=cos(course*6.283)*(1.-smoothstep(.28,.68,fwidth(course)));
vec3 ray=reflect(normalize(cityWorld-cameraPosition),cn);
float sheen=pow(.5+.5*cos(ray.x*6.+ray.z*3.+block),3.);
vec3 ashlar=mix(vec3(.57,.70,.81),vec3(1.06,.96,.82),block);
diffuseColor.rgb*=mix(vec3(1.),mix(ashlar,vec3(.74,.94,1.09),cityGlass)
 *( .85+(.30-.17*cityGlass)*ribs+.14*belts),tower);
// Use the real facade scale. Gradients come from the continuous coordinates,
// so a tile boundary cannot accidentally sample a different building material.
float cityBrick=0.;
#ifdef USE_COLOR
 cityBrick=step(1.68*vColor.g,vColor.r);
#else
 cityBrick=step(1.68*diffuseColor.g,diffuseColor.r);
#endif
// The four panes are stone, brick, curtain wall and concrete. Keep the
// Renaissance Center's blue reflections distinct from the blocks behind it.
float district=step(1840.,cityWorld.z)*step(cityWorld.z,2085.)*step(-3230.,cityWorld.x)*step(cityWorld.x,-2950.);
float ornate=step(2090.,cityWorld.z);
vec2 section=mix(vec2(1.,1.),vec2(0.,0.),ornate);
section=mix(section,vec2(1.,0.),cityBrick);
section=mix(section,vec2(0.,1.),cityGlass);
vec2 grid=facade/mix(vec2(30.,36.),vec2(34.,40.),cityGlass);
vec2 gradX=dFdx(grid)*.48,gradY=dFdy(grid)*.48;
vec2 inset=clamp(max(abs(gradX),abs(gradY))*.74+.005,vec2(.005),vec2(.16));
vec2 sampleAt=section*.5+clamp(fract(grid)*.5,inset,.5-inset);
vec3 texel=textureGrad(citySkin,sampleAt,gradX,gradY).rgb;
float columnGlow=.5+.5*cos(6.2831853*(facade.x*.016+ray.z*.17));
float lightSide=clamp(dot(cn,normalize(vec3(.33,.12,-.78)))*.39+.83,.46,1.17);
float floorVal=.97+.13*sin(1.72*cityWorld.y)*(1.-smoothstep(1.4,4.,fwidth(cityWorld.y)));
float shadowLine=mix(.52,1.07,smoothstep(4.,101.,cityWorld.y));
vec3 ash=texel*vec3(.85,.8,.79)+vec3(.021,.022,.026);
vec3 paneLight=(texel*vec3(.66,.78,.92)+vec3(.014,.023,.046))*
  (.64+.60*columnGlow+.35*sheen+.12*district);
vec3 surface=mix(ash,paneLight,cityGlass)*lightSide*floorVal*shadowLine;
float skinMask=wall*citySkinReady*(1.-smoothstep(4700.,8200.,cityRange));
diffuseColor.rgb=mix(diffuseColor.rgb,surface,skinMask);
diffuseColor.rgb*=1.-cityNight*.79;
// The mean facade tint remains at subpixel distances, avoiding sparkling windows.
float cityLit=mix(.20,office,nearDetail)*windowMask*lod;
`);
    shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
vec3 interior=mix(vec3(1.,.68,.32),vec3(.73,.85,1.),mix(.14,step(.86,room),nearDetail));
totalEmissiveRadiance+=interior*cityLit*cityNight*.95;
`);
    shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=mix(.83,.34,cityGlass);')
     .replace('#include <metalnessmap_fragment>','#include <metalnessmap_fragment>\nmetalnessFactor=mix(.03,.24,cityGlass);')
     .replace('#include <opaque_fragment>',`
outgoingLight+=vec3(.085,.124,.176)*sheen*tower*mix(.16,1.,cityGlass)*(1.-cityNight)*smoothstep(10.,155.,cityWorld.y);
float veil=.28*(1.-exp(-cityRange*.00025));
vec3 veilTint=mix(vec3(.29,.40,.54),vec3(.013,.023,.047),cityNight);
${liveHorizon?'if(cityLiveHorizon>.5)veilTint=cityHorizonColor;':''}
outgoingLight=mix(outgoingLight,veilTint,veil);
#include <opaque_fragment>`);
    shader.fragmentShader=shader.fragmentShader.replace('#include <lights_fragment_end>','#include <lights_fragment_end>\nreflectedLight.indirectSpecular*=1.-cityNight*.8;');
   };
   material.customProgramCacheKey=()=>'detroit-facades-lod-v3-'+Number(glass)+(liveHorizon?'-live-horizon':'');material.needsUpdate=true;
  }
 });
 if(root.name.startsWith('Detroit skyline'))cityLod(root,liveHorizon);
}
