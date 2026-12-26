import * as T from 'three';
import {siteVertex,siteGrid,siteSurface} from './downtownLandmarks.ts';

import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

// IslandSky supplies the same night uniform to both waterfronts. Scope the
// load to that sky so a second world or a restored scene gets its own resource.
type Night={value:number};
const atlases=new WeakMap<Night,{skin:T.Texture;skinReady:{value:number}}>();
function facadeAtlas(night:Night){
 const cached=atlases.get(night);
 if(cached)return cached;
 const skinReady={value:0};
 if(typeof document==='undefined'||!document.createElementNS)return {skin:null,skinReady};
 let disposed=false;
 const skin=new T.TextureLoader().load(new URL('./assets/detroit-facades.webp',import.meta.url).href,
  ()=>{if(!disposed)skinReady.value=1;});
 skin.colorSpace=T.SRGBColorSpace;skin.anisotropy=4;
 skin.addEventListener('dispose',()=>{
  disposed=true;skinReady.value=0;
  if(atlases.get(night)?.skin===skin)atlases.delete(night);
 });
 const atlas={skin,skinReady};
 atlases.set(night,atlas);
 return atlas;
}

type LiveHorizon={enabled:{value:number};color:{value:T.Color}};
// The original five towers and their outside lifts are separate solids in
// detroit-skyline.glb. Classify once per vertex in the same space as
// referenceRoofs.json. The normal test excludes a tower face that touches a
// shaft, and the 100 m limit excludes the shorter pair to the east.
const towerVertex=`
float liftWall(vec2 center,vec2 normalXZ){
 vec2 d=cityWorld.xz-center;
 return (1.-step(36.,dot(d,d)))*step(3.,dot(d,normalXZ));
}
vec3 towerParts(vec2 normalXZ){
 vec2 delta=cityWorld.xz-vec2(-3127.02,1983.54);
 float radius2=dot(delta,delta);
 if(radius2>=10000.)return vec3(0.);
 float hotel=1.-step(900.,radius2);
 float lift=hotel>.5?liftWall(vec2(-3116.04,2004.07),normalXZ):
  liftWall(vec2(-3048.80,2025.20),normalXZ)+liftWall(vec2(-3124.26,1893.92),normalXZ)+
  liftWall(vec2(-3205.30,1938.77),normalXZ)+liftWall(vec2(-3131.60,2071.30),normalXZ);
 return vec3(1.,hotel,lift);
}`;
const cityVaryings='varying vec3 cityWorld;varying vec3 cityNormal;varying vec3 cityTower;\n';

// Keep mapped silhouettes. Beyond legibility of the silver rings, substitute
// filtered floor bands and batch the three opaque wall meshes by vertex tint.
function cityLod(root:T.Object3D,liveHorizon?:LiveHorizon){
 const walls:T.Mesh[]=[],rings:T.Mesh[]=[];
 root.traverse(o=>{
  if(!(o instanceof T.Mesh))return;
  if(/^Detroit (reflective blue glass|limestone|brick)$/.test(o.material.name))walls.push(o);
  if(/silver/i.test(o.material.name))rings.push(o);
 });
 if(walls.length!==3||!rings.length)return;
 root.updateMatrixWorld(true);
 // The shipped GLB is already in world space. Merge its buffers directly
 // and normalize the new normals once, just as applyMatrix4(identity) did.
 // Keep transformed imports on the general path. Never dispose a near mesh.
 const identity=new T.Matrix4(),mapped=walls.every(o=>o.matrixWorld.equals(identity));
 const parts=walls.map(o=>mapped?o.geometry:o.geometry.clone().applyMatrix4(o.matrixWorld));
 const combined=mergeGeometries(parts);
 if(!mapped)parts.forEach(g=>g.dispose());
 if(!combined)return;
 if(mapped)combined.normalizeNormals();
 const tint=new Float32Array(combined.getAttribute('position').count*3);
 let offset=0;
 for(const wall of walls){
  const end=offset+wall.geometry.getAttribute('position').count*3;
  const color=(wall.material as T.MeshStandardMaterial).color;
  for(;offset<end;offset+=3)color.toArray(tint,offset);
 }
 combined.setAttribute('color',new T.BufferAttribute(tint,3));
 const source=walls[0].material as T.MeshStandardMaterial,mat=source.clone();
 mat.color.set(0xffffff);mat.vertexColors=true;mat.onBeforeCompile=source.onBeforeCompile;
 mat.customProgramCacheKey=()=>'city-batch-v7'+(combined.hasAttribute('citySite')?'-sites':'')+(liveHorizon?'-live-horizon':'');
 const far=new T.Mesh(combined,mat),near=new T.Group(),lod=new T.LOD();
 far.name='Detroit atmospheric skyline';lod.position.set(-3087,90,1949);
 root.add(lod);lod.addLevel(near,0);lod.addLevel(far,1250,.09);
 far.position.copy(lod.position).negate();near.position.copy(far.position);
 for(const mesh of [...walls,...rings])near.attach(mesh);
}
/** Continuous facade LOD. Mapped silhouettes never swap or disappear. */
export function dressDetroitSkyline(root:T.Object3D,night:Night,liveHorizon?:LiveHorizon,center=false,sites=false){
 // The procedural windows stay visible during loading or if the image fails.
 const {skin,skinReady}=facadeAtlas(night);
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
    shader.uniforms.cityCenter={value:center?1:0};shader.uniforms.cityNight=night;shader.uniforms.cityGlassKind={value:glass?1:0};
    shader.vertexShader=cityVaryings+towerVertex+(sites?siteVertex:'')+'\n'+shader.vertexShader.replace('#include <worldpos_vertex>',`#include <worldpos_vertex>
cityWorld=(modelMatrix*vec4(transformed,1.)).xyz;
cityNormal=normalize(mat3(modelMatrix)*objectNormal);
cityTower=towerParts(cityNormal.xz);
${sites?'cityLandmark=projectLandmark();':''}`);
    if(liveHorizon){shader.uniforms.cityLiveHorizon=liveHorizon.enabled;shader.uniforms.cityHorizonColor=liveHorizon.color;}
    shader.fragmentShader=cityVaryings+(sites?'varying vec3 cityLandmark;\n':'')+'uniform float cityCenter;uniform float cityNight;uniform float cityGlassKind;uniform sampler2D citySkin;uniform float citySkinReady;\n'+(liveHorizon?'uniform float cityLiveHorizon;uniform vec3 cityHorizonColor;\n':'')+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
float cityGlass=cityGlassKind;
#ifdef USE_COLOR
cityGlass=step(vColor.r,vColor.b);
#endif
// Read the original material tint before the window and masonry lighting.
// Otherwise a close brick wall can switch to the limestone tile in shadow.
float cityBrick=step(1.68*diffuseColor.g,diffuseColor.r);
vec3 cn=normalize(cityNormal);float wall=1.-smoothstep(.55,.9,abs(cn.y));
vec2 facade=abs(cn.x)>abs(cn.z)?cityWorld.zy:cityWorld.xy;
float renCen=cityGlass*cityTower.x,hotel=cityGlass*cityTower.y;
// Match the GLB's 38 cm silver bands at 26+4n and 20+4n metres.
float storey=mix(3.6,4.,renCen);
${sites?siteGrid:''}
vec2 cell=vec2(facade.x/mix(2.5,2.1,cityGlass),(facade.y-2.*hotel)/storey),p=fract(cell);
vec2 span=fwidth(cell);
float footprint=max(span.x,span.y);
float nearDetail=1.-smoothstep(.18,.62,footprint);
float cityRange=length(cameraPosition-cityWorld);
float lod=1.-smoothstep(3200.,10000.,cityRange);
float pane=smoothstep(.12,.20,p.x)*(1.-smoothstep(.73,.81,p.x))*smoothstep(.15,.23,p.y)*(1.-smoothstep(.75,.83,p.y));
float windowMask=mix(.35,pane,nearDetail)*wall;
float floorBand=(1.-smoothstep(.035,.09,min(p.y,1.-p.y)))*nearDetail*wall;
vec2 centerDelta=cityWorld.xz-vec2(-3553.,1863.);
bool atCenter=cityCenter>.5&&dot(centerDelta,centerDelta)<1100.;
vec2 roomCell=cell,axis=vec2(0.);
${sites?'if(site>0.&&site<4.)roomCell=vec2(cell.x+.5,(cityWorld.y-2.)/storey);':''}
if(atCenter){
 vec2 localAxis=mat2(.865324,.501213,-.501213,.865324)*centerDelta;
 axis=abs(localAxis);
 float across=axis.x>axis.y?localAxis.y:localAxis.x;
 float side=axis.x>axis.y?sign(localAxis.x):2.*sign(localAxis.y);
 roomCell=vec2(across/2.48+side*18.,(cityWorld.y-148.5)/4.07);
}
float room=fract(sin(dot(floor(roomCell),vec2(12.9898,78.233)))*43758.5453);
float floorOccupancy=fract(sin(dot(floor(roomCell/vec2(4.,3.)),vec2(39.29,17.13)))*13947.31);
float office=step(.55,floorOccupancy)*step(.56,room),variation=1.+.32*(room-.5)*nearDetail;
vec3 windowColor=mix(vec3(.038,.078,.097),vec3(.28,.43,.49),cityGlass)*variation;
diffuseColor.rgb=mix(diffuseColor.rgb,windowColor,windowMask*mix(.78,.32,cityGlass));
diffuseColor.rgb*=1.-floorBand*mix(.18,.40,cityGlass);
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
float floorVal=.97+.13*sin(mix(1.72*cityWorld.y,6.2831853*cell.y,renCen))*(1.-smoothstep(1.4,4.,fwidth(cityWorld.y)));
float shadowLine=mix(.52,1.07,smoothstep(4.,101.,cityWorld.y));
vec3 ash=texel*vec3(.85,.8,.79)+vec3(.021,.022,.026);
vec3 paneLight=(texel*vec3(.66,.78,.92)+vec3(.014,.023,.046))*
  (.64+.60*columnGlow+.35*sheen+.12*district);
vec3 surface=mix(ash,paneLight,cityGlass)*lightSide*floorVal*shadowLine;
float skinMask=wall*citySkinReady*(1.-smoothstep(4700.,8200.,cityRange));
diffuseColor.rgb=mix(diffuseColor.rgb,surface,skinMask);
// Integrate the silver spandrels across the pixel footprint. Keep the glass
// tinted even when individual storeys no longer resolve from the island.
float facadeMask=renCen*tower;
float halfPixel=max(.001,.5*span.y);
float bandDistance=abs(fract(cell.y+.4525)-.5);
float silver=clamp((.0475+halfPixel-bandDistance)/(2.*halfPixel),0.,min(1.,.0475/halfPixel));
silver=mix(silver,.095,smoothstep(.20,.85,span.y));
float edge=1.-abs(dot(cn,ray));
vec3 glazing=diffuseColor.rgb*vec3(.27,.39,.50)+vec3(.038,.072,.10)*edge*edge;
diffuseColor.rgb=mix(diffuseColor.rgb,glazing+vec3(.12,.14,.15)*silver,facadeMask);
// One Detroit Center has paired vertical windows and a granite frame.
// Stay in its mapped axes on both batches. Use the continuous derivatives
// above so the windows converge to their area average at island distance.
vec3 centerGlow=vec3(0.);
float centerWindows=0.;
if(atCenter){
 float along=min(axis.x,axis.y),depth=max(axis.x,axis.y);
 float height=cityWorld.y;
 float gable=step(148.51,height);
 float pitch=mix(4.96,4.65,gable);
 float bayEdge=abs(fract(along/pitch)-.5);
 float level=(height-148.5)/4.07;
 float row=abs(fract(level)-.5);
 float fadeX=1.-smoothstep(.25,.78,span.x*2.5/pitch);
 float fadeY=1.-smoothstep(.23,.78,span.y);
 float pair=1.-smoothstep(.271,.333,bayEdge);
 pair*=mix(1.,smoothstep(.009,.036,bayEdge),fadeX*fadeX);
 float stripe=mix(.57,pair,fadeX);
 float opening=mix(.71,1.-smoothstep(.32,.40,row),fadeY);
 float lintel=1.-smoothstep(1.1,1.55,abs(height-148.5));
 // Sloped metal panels face upward by about 30 degrees. They must
 // not inherit the window layout of the vertical gables.
 float roofPitch=gable*(1.-step(.016,abs(cn.y-.498)));
 float pier=gable*step(.035,abs(depth-23.95));
 float glassBay=stripe*mix(opening,.98,gable)*(1.-lintel)*(1.-pier)*wall;
 float beltDistance=abs(fract(level/6.)-.5);
 float lintelBand=(1.-smoothstep(.047,.066,beltDistance))*(1.-gable);
 glassBay*=1.-.60*lintelBand;
 float reveal=1.-smoothstep(.03,.095,row);
 float joints=mix(1.,.89+.11*smoothstep(.015,.060,abs(fract(level*3.)-.5)),fadeY);
 vec3 panel=(vec3(.38,.316,.265)+texel*.19)*joints*(.93+.07*belts)*mix(.68,1.,wall);
 panel*=1.-.27*lintelBand*reveal;
 float courseGlass=(1.-smoothstep(164.,170.,height))*(1.-smoothstep(.16,.27,row));
 vec3 slate=mix(vec3(.153,.169,.177),vec3(.027,.046,.068),courseGlass);
 float seam=1.-smoothstep(.025,.078,abs(fract(depth*.83)-.5));
 slate*=(.7+.18*columnGlow+.19*sheen)*(1.-.25*seam*(1.-smoothstep(.08,.32,span.x)));
 vec3 cutStone=mix(panel,slate,roofPitch);
 vec3 glassPane=(vec3(.016,.032,.05)+texel*.066)*(.56+.57*sheen+.38*variation);
 diffuseColor.rgb=mix(cutStone,glassPane,glassBay)*shadowLine;
 float uplight=smoothstep(142.,154.,height)*(.45+.55*smoothstep(153.,186.,height));
 centerGlow=vec3(.96,.68,.4)*uplight*(1.-glassBay)*mix(.38,.012,roofPitch);
 centerGlow+=vec3(.018,.038,.061)*roofPitch*(1.-courseGlass);
 centerGlow+=vec3(.09,.14,.22)*.12*glassBay;
 centerWindows=glassBay*(1.-smoothstep(143.,149.,height));
}
${sites?siteSurface:''}
diffuseColor.rgb*=1.-cityNight*.79;
// Keep occupied groups visible after individual panes fade, then approach
// their area average. Both patterns stay anchored to the facade as we move.
float suiteDetail=1.-smoothstep(.24,.72,max(span.x*.25,span.y/3.));
float suiteLight=.20+.18*(floorOccupancy-.5)*suiteDetail;
float cityLit=mix(suiteLight,office,nearDetail)*windowMask*lod;
float rowDetail=1.-smoothstep(.20,.70,span.y);
cityLit*=mix(1.,.24+1.12*smoothstep(.08,.32,min(p.y,1.-p.y)),rowDetail*(1.-nearDetail));
// Static approximation of the five LED crowns, with no extra lights or pass.
float belowCrown=mix(158.,220.,hotel)-cityWorld.y;
float blur=max(.15,.5*fwidth(cityWorld.y));
float crown=clamp((belowCrown+blur)/(2.*blur),0.,1.)-clamp((belowCrown-5.+blur)/(2.*blur),0.,1.);
float shaft=cityTower.z*facadeMask;
crown*=facadeMask*(1.-shaft)*lod;
`);
    shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
vec3 interior=mix(vec3(1.,.62,.28),vec3(.61,.79,1.),mix(.32,step(.68,room),nearDetail));
vec3 rooms=interior*cityLit*mix(.95,.45+.64*floorOccupancy,nearDetail);
if(atCenter){
 rooms=(interior*centerWindows*mix(suiteLight,office,nearDetail)*.72+centerGlow)*lod;
}
${sites?'if(site>0.)rooms=(siteGlow+interior*siteWindows*mix(suiteLight,office,nearDetail)*.76)*lod;':''}
vec3 liftGlow=vec3(.013,.11,.34)*lod*(.18+.82*edge*edge);
totalEmissiveRadiance+=mix(mix(rooms,liftGlow,shaft),vec3(.036,.37,1.18),crown)*cityNight;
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
   material.customProgramCacheKey=()=>'detroit-facades-lod-v7-'+Number(glass)+(sites?'-sites':'')+(liveHorizon?'-live-horizon':'');material.needsUpdate=true;
  }
 });
 if(root.name.startsWith('Detroit skyline'))cityLod(root,liveHorizon);
}
