import * as T from 'three';
import {atmosphereShader,windVertex,weatherAtmosphereShader} from './atmosphereShaders.ts';
import {getWorldWeather} from './weatherRegistry.ts';
import {supportsRoofSnow,roofSnowProgramKey,roofSnowShader} from './roofSnow.ts';
import {snowSurfaceName,snowSurfaceShader} from './detroitObservedWeather.ts';
import {mapleColorWindVertex,mapleShadowWindVertex,prepareMapleShadowWind,updateMapleShadowWind} from './mapleShadowWind.ts';
import {physicalLighting} from './physicalLighting.ts';
import {presentationBudget} from './presentationPolicy.ts';
import {applyLeafOutline,referenceLeafDisplay,type ReferenceLeafDisplay} from './referenceLeafDisplay.ts';
import {registerSharedGeometryShader} from './sharedGeometryBuffers.ts';
import {hasAtmosphereProgram,registerAtmosphereProgram} from './atmosphereProgramIdentity.ts';
type Shader=Parameters<T.Material['onBeforeCompile']>[0];
// On the ordinary near/far river meshes, the dry mask, bridge reflection,
// swell and atmosphere each interpolate the same displaced world position.
// Only fold the known r185 sequence. A custom transform between projection
// and world position, an instance or a batch needs its original coordinates.
const project='#include <project_vertex>',world='#include <worldpos_vertex>';
const physicalVertex=T.ShaderLib.physical.vertexShader;
const projection=physicalVertex.slice(physicalVertex.indexOf(project),physicalVertex.indexOf(world)+world.length);
const riverProjection=projection.replace(project,project+`
 detroitXZ=(modelMatrix*vec4(transformed,1.)).xz;
 vec4 biLocal=vec4(transformed,1.);
 #ifdef USE_INSTANCING
  biLocal=instanceMatrix*biLocal;
 #endif
 biP=(modelMatrix*biLocal).xyz;`)+
 '\nriverWorld=(modelMatrix*vec4(transformed,1.)).xyz;';
const riverDeclarations=['varying vec2 detroitXZ;','varying vec3 biP;','varying vec3 riverWorld;'];
const riverAliases='#define detroitXZ belleAtmosphereWorld.xz\n#define biP belleAtmosphereWorld\n#define riverWorld belleAtmosphereWorld\n';
function shareRiverPosition(shader:Shader){
 if(T.REVISION!=='185'||shader.instancing!==false||shader.batching!==false||
    !shader.vertexShader.includes('varying vec3 riverWorld;'))return;
 let v=shader.vertexShader,f=shader.fragmentShader;
 const start=v.indexOf(project),last=v.indexOf('riverWorld='),end=v.indexOf(';',last)+1;
 if(start<0||last<start||end<=last||v.slice(start,end).replace(/\s+/g,'')!==riverProjection.replace(/\s+/g,''))return;
 v=v.slice(0,start)+projection+v.slice(end);
 for(const token of riverDeclarations){
  if(v.split(token).length!==2||f.split(token).length!==2)return;
  v=v.replace(token,'');f=f.replace(token,'');
 }
 if(/\b(?:detroitXZ|biP|biLocal|riverWorld)\b/.test(v))return;
 shader.vertexShader=v;shader.fragmentShader=riverAliases+f;
}

// r185 recalculates positions in camera space even for the four unlit road
// slots. The pooled fragment loop checks zero RGB before reading position.
// Give Three's own uniform cache stable positions only in that case. Never
// modify the render state's lights, which can also feed other materials.
function cacheDarkRoadPositions(shader:Shader){
 const slot=shader.uniforms.pointLights;
 if(T.REVISION!=='185'||!slot||!Array.isArray(slot.value)||shader.numPointLights!==4||
    shader.numPointLightShadows!==0||shader.vertexShader.includes('pointLights')||
    !shader.fragmentShader.includes('if (pointLights[i].color == vec3(0.0)) continue;')||
    shader.fragmentShader.split('pointLights').length!==3)return;
 let live=slot.value;
 const black={position:new T.Vector3(),color:new T.Color(0),distance:42,decay:2};
 const dark=[black,black,black,black];
 shader.uniforms.pointLights={...slot,
  set value(lights){live=lights;},
  get value(){
   if(!Array.isArray(live)||live.length!==4)return live;
   for(let i=0;i<4;i++){
    const light=live[i];
    if(light?.distance!==42||light.decay!==2||light.color?.r!==0||light.color.g!==0||light.color.b!==0)return live;
   }
   return dark;
  }
 };
 // When all four lights are black, every iteration takes the first
 // continue. Use the very same predicate for the loop bound. A live
 // light keeps all four slots, including their original order and tests.
 const loop='for (int i = 0; i < NUM_POINT_LIGHTS; ++i) {';
 if(shader.fragmentShader.split(loop).length!==2||shader.fragmentShader.includes('belleRoadLightCount')||
    'belleRoadLightCount' in shader.uniforms)return;
 const lights=shader.uniforms.pointLights as T.IUniform&{needsUpdate?:boolean};
 // Three marks lights dirty on program or camera changes. Keep the two
 // uploads together, regardless of the linker's uniform reflection order.
 const count={
  get needsUpdate(){return lights.needsUpdate;},
  get value(){return lights.value===dark?0:4;}
 };
 shader.uniforms.belleRoadLightCount=count;
 shader.fragmentShader='uniform int belleRoadLightCount;\n'+shader.fragmentShader.replace(
  loop,'for (int i = 0; i < belleRoadLightCount; ++i) {');
}
// r185's unshadowed vehicle headlamp remains in the program when switched
// off. Only its position is parked, and only inside the existing RGB guard.
// Keep the camera-space light and every other material's uniforms untouched.
function cacheDarkHeadlampPosition(shader:Shader){
 const slot=shader.uniforms.spotLights;
 if(T.REVISION!=='185'||shader.numSpotLights!==1||shader.numSpotLightShadows!==0||shader.numSpotLightMaps!==0||
    !slot||!('properties' in slot)||slot.properties!==T.UniformsLib.lights.spotLights.properties||
    !Array.isArray(Object.getOwnPropertyDescriptor(slot,'value')?.value)||slot.value.length!==0||
    /\bspotLights?\b/.test(shader.vertexShader)||
    !shader.fragmentShader.includes('spotLight = spotLights[ i ];\n if (spotLight.color != vec3(0.0)) {')||
    shader.fragmentShader.match(/\bspotLights?\b/g)?.length!==5)return;
 let live=slot.value;
 const parked={position:new T.Vector3(),direction:new T.Vector3(),color:new T.Color(0),
  distance:24,decay:1,coneCos:Math.cos(.45),penumbraCos:Math.cos(.45*(1-.65))};
 const dark=[parked];
 shader.uniforms.spotLights={...slot,
  set value(lights){live=lights;},
  get value(){
   if(!Array.isArray(live)||live.length!==1)return live;
   const light=live[0];
   if(light?.distance!==parked.distance||light.decay!==parked.decay||
      light.coneCos!==parked.coneCos||light.penumbraCos!==parked.penumbraCos||
      light.color?.r!==0||light.color.g!==0||light.color.b!==0||
      !light.position?.isVector3||!light.direction?.isVector3)return live;
   parked.direction=light.direction;parked.color=light.color;
   return dark;
  }
 };
}
type Wind={time:T.IUniform<number>;amount:T.IUniform<number>;range:T.IUniform<T.Vector2>;amplitude:number;crown:boolean;leaves?:ReferenceLeafDisplay;crownPhase?:T.IUniform<T.Vector4>};
/** Scene-local shader composition; never mutates Three's shared ShaderChunk table. */
export class WorldAtmosphere {
 private scene:T.Scene;private pending=new Set<T.Object3D>();private queued=false;private disposed=false;
 private originals=new Map<T.Material,{compile:T.Material['onBeforeCompile'];key:T.Material['customProgramCacheKey']}>();
 private windMeshes=new WeakSet<T.Object3D>();private winds:Wind[]=[];
 private owned:{mesh:T.Mesh;original:T.Material|T.Material[];materials:T.Material[];depth:T.Material|undefined;distance:T.Material|undefined;depthOwned:T.Material;distanceOwned:T.Material}[]=[];
 readonly uniforms:{belleCloudNoise:T.IUniform<T.Texture>;belleSunDirection:T.IUniform<T.Vector3>;belleCloudTime:T.IUniform<number>;belleCloudCoverage:T.IUniform<number>;belleCloudStrength:T.IUniform<number>;belleAirStrength:T.IUniform<number>};
 constructor(scene:T.Scene,noise:T.Texture){
  this.scene=scene;
  this.uniforms={belleCloudNoise:{value:noise},belleSunDirection:{value:new T.Vector3(0,1,0)},belleCloudTime:{value:0},belleCloudCoverage:{value:0},belleCloudStrength:{value:0},belleAirStrength:{value:0}};
  scene.addEventListener('childadded',this.added);this.enqueue(scene);
 }
 private added=(event:{child:T.Object3D})=>this.enqueue(event.child);
 private enqueue(root:T.Object3D){
  this.pending.add(root);if(this.queued)return;this.queued=true;
  // Material dressing is synchronous after scene.add(); compose after it, before
  // the next awaited preparation/render. No new animation loop or polling timer.
  queueMicrotask(()=>{this.queued=false;this.flush();});
 }
 // Used only for a fresh realistic-surface clone at an explicit constructor.
 // The surface installer supplies its completed original hook for disposal.
 prepareMaterial(material:T.MeshStandardMaterial,restore:{compile:T.Material['onBeforeCompile'];key:T.Material['customProgramCacheKey']}){
  if(this.disposed||this.originals.has(material))return;
  this.patch(material);this.originals.set(material,restore);
 }
 flush(){if(this.disposed)return;for(const root of this.pending)root.traverse(object=>this.patchObject(object));this.pending.clear();}
 private patchObject(object:T.Object3D){
  const mesh=object as T.Mesh;if(!mesh.isMesh)return;
  const original=Array.isArray(mesh.material)?mesh.material:[mesh.material];
  const hair=/^Hero_Dreadlocks(?:_\d+)?$/.test(mesh.name);
  const coat=/^Hero_Body(?:_\d+)?$/.test(mesh.name)&&original.some(m=>m.userData.realisticSurface==='cloth'||/cloth|suit|coat/i.test(m.name));
  const crown=!!(mesh as T.InstancedMesh).isInstancedMesh&&/^Nearby .+ leaves$/.test(mesh.name);
  if((hair||coat||crown)&&!this.windMeshes.has(mesh)&&!mesh.customDepthMaterial&&!mesh.customDistanceMaterial){
   mesh.geometry.computeBoundingBox();const box=mesh.geometry.boundingBox;
   if(box&&!box.isEmpty()){
    this.windMeshes.add(mesh);const scale=mesh.getWorldScale(new T.Vector3());
    const amplitude=crown?.12:(hair?.010:.007)/Math.max(.001,Math.abs(scale.x),Math.abs(scale.z));
    const range=new T.Vector2(box.min.y,box.min.y+(box.max.y-box.min.y)*(crown?1:hair?.84:.28));
    const leaves=referenceLeafDisplay(mesh);
    const wind:Wind={time:{value:0},amount:{value:0},range:{value:range},amplitude,crown,leaves};this.winds.push(wind);
    if(crown)wind.crownPhase=prepareMapleShadowWind(mesh.geometry,range);
    const materials=original.map(m=>{const c=m.clone();c.onBeforeCompile=m.onBeforeCompile;c.customProgramCacheKey=m.customProgramCacheKey.bind(m);this.patch(c,wind);return c;});
    const first=original[0] as T.MeshStandardMaterial;
    const depth=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking,map:first.map,alphaMap:first.alphaMap,alphaTest:first.alphaTest,side:first.side});
    const distance=new T.MeshDistanceMaterial({map:first.map,alphaMap:first.alphaMap,alphaTest:first.alphaTest,side:first.side});
    this.patchWind(depth,wind,wind.crownPhase);this.patchWind(distance,wind);
    if(leaves){applyLeafOutline(depth);applyLeafOutline(distance);}
    this.owned.push({mesh,original:mesh.material,materials,depth:mesh.customDepthMaterial,distance:mesh.customDistanceMaterial,depthOwned:depth,distanceOwned:distance});
    mesh.material=Array.isArray(mesh.material)?materials:materials[0];mesh.customDepthMaterial=depth;mesh.customDistanceMaterial=distance;
   }
  }
  for(const m of Array.isArray(mesh.material)?mesh.material:[mesh.material])this.patch(m);
 }
 private bindWind(shader:Shader,wind:Wind){
  Object.assign(shader.uniforms,{belleWindTime:wind.time,belleWindAmount:wind.amount,belleWindRange:wind.range});
  if(!shader.vertexShader.includes('belleWindRange'))shader.vertexShader=windVertex(shader.vertexShader,wind.crown);
 }
 private patchWind(material:T.Material,wind:Wind,crownPhase?:T.IUniform<T.Vector4>){
  const old=material.onBeforeCompile,key=material.customProgramCacheKey();
  material.onBeforeCompile=(shader,renderer)=>{
   old.call(material,shader,renderer);
   if(crownPhase){
    shader.uniforms.belleMapleWindPhase=crownPhase;
    shader.uniforms.belleWindAmount=wind.amount;
    shader.vertexShader=mapleShadowWindVertex(shader.vertexShader);
   }else this.bindWind(shader,wind);
  };
  registerSharedGeometryShader(material,old);
  material.customProgramCacheKey=()=>key+(crownPhase?'|belle-maple-depth-wind-v1':'|belle-wind-v1');material.needsUpdate=true;
 }
 private patch(material:T.Material,wind?:Wind){
  if(this.originals.has(material)||!(material as T.MeshStandardMaterial).isMeshStandardMaterial)return;
  const compile=material.onBeforeCompile,key=material.customProgramCacheKey,identity=key.call(material),inherited=!wind&&hasAtmosphereProgram(compile,this);this.originals.set(material,{compile,key});
  material.onBeforeCompile=(shader,renderer)=>{
   compile.call(material,shader,renderer);
   if(wind?.crownPhase){
    shader.uniforms.belleMapleWindPhase=wind.crownPhase;
    shader.uniforms.belleWindAmount=wind.amount;
    shader.vertexShader=mapleColorWindVertex(shader.vertexShader);
   }else if(wind)this.bindWind(shader,wind);
   Object.assign(shader.uniforms,this.uniforms);
   shader.fragmentShader=physicalLighting(shader.fragmentShader);
   if(!shader.vertexShader.includes('varying vec3 belleAtmosphereWorld;')){
    shareRiverPosition(shader);
    const pointPool=shader.numPointLightShadows===0&&shader.numPointLights>1;
    const guardSpotLighting=shader.numSpotLightShadows===0&&shader.numSpotLightMaps===0&&shader.numSpotLights>1;
    const result=atmosphereShader(shader.vertexShader,shader.fragmentShader,T.ShaderChunk.lights_fragment_begin,pointPool,guardSpotLighting,this.scene.userData.tabletBerths===true);
    shader.vertexShader=result.vertex;shader.fragmentShader=result.fragment;
    if(pointPool&&result.applied)cacheDarkRoadPositions(shader);
    if(result.applied)cacheDarkHeadlampPosition(shader);
   }
   const weather=getWorldWeather(this.scene);if(weather){Object.assign(shader.uniforms,weather.uniforms);shader.fragmentShader=weatherAtmosphereShader(shader.fragmentShader);if(weather.liveEarthSurface){
    if(snowSurfaceName(material.name))shader.fragmentShader=snowSurfaceShader(shader.fragmentShader);
    if(supportsRoofSnow(material.name)){
     shader.fragmentShader=roofSnowShader(shader.fragmentShader);
     shader.uniforms.belleRoofSnowCoverage=weather.uniforms.belleLiveSnowCover;
    }
   }}
  };
  registerSharedGeometryShader(material,compile);
  registerAtmosphereProgram(material,this,!!wind,compile);
  material.customProgramCacheKey=()=>{const base=inherited?identity:identity+'|belle-pbr-v1|belle-height-fog-clouds-v2'+(wind?.crownPhase?'|maple-color-wind-v1':wind?'|wind':'');const weather=getWorldWeather(this.scene);const local=weather&&!base.includes('|belle-local-weather-v1')?base+'|belle-local-weather-v1':base;if(weather?.liveEarthSurface&&supportsRoofSnow(material.name))return roofSnowProgramKey(local,true);
   return weather?.liveEarthSurface&&snowSurfaceName(material.name)&&!local.includes('|live-snow-v1')?local+'|live-snow-v1':local;};material.needsUpdate=true;
 }
 update(time:number,direction:T.Vector3,coverage:number,day:number,overcast:number,quality:string,reduced:boolean,xr:boolean){
  this.flush();const budget=presentationBudget(quality,xr);
  this.uniforms.belleSunDirection.value.copy(direction);this.uniforms.belleCloudTime.value=time;
  this.uniforms.belleCloudCoverage.value=coverage;this.uniforms.belleCloudStrength.value=budget.cloudStrength*day*(1-overcast*.8);
  this.uniforms.belleAirStrength.value=reduced||xr||quality==='smooth'?0:Math.min(.22,Math.max(0,day))*(1-overcast*.7);
  const weather=getWorldWeather(this.scene)?.getSnapshot(),windScale=weather?Math.min(1,Math.hypot(weather.windX,weather.windZ)/3):1;
  for(const w of this.winds){
   w.time.value=weather?.visualTime??time;
   w.amount.value=reduced||(w.crown&&(xr||quality==='smooth'))?0:w.amplitude*budget.wind*windScale;
   if(w.crownPhase&&w.amount.value!==0)updateMapleShadowWind(w.crownPhase.value,w.time.value);
   w.leaves?.setWind(w.amount.value!==0);
  }
 }
 get stats(){return{materials:this.originals.size,windMeshes:this.winds.length};}
 dispose(){
  if(this.disposed)return;this.disposed=true;this.scene.removeEventListener('childadded',this.added);this.pending.clear();
  for(const [material,old]of this.originals){material.onBeforeCompile=old.compile;material.customProgramCacheKey=old.key;material.needsUpdate=true;}this.originals.clear();
  for(const item of this.owned){referenceLeafDisplay(item.mesh)?.setWind(true);item.mesh.material=item.original;item.mesh.customDepthMaterial=item.depth;item.mesh.customDistanceMaterial=item.distance;for(const m of item.materials)m.dispose();item.depthOwned.dispose();item.distanceOwned.dispose();}
  this.owned.length=0;this.winds.length=0;
 }
}
