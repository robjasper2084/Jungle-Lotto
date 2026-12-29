// Capture actual r185 expanded shader sources for an independent GLES compiler.
// The capture adapter does not draw or pretend to validate browser GPU behavior.
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import * as T from 'three';
import {WebGLPrograms} from 'three/src/renderers/webgl/WebGLPrograms.js';
import {WebGLProgram} from 'three/src/renderers/webgl/WebGLProgram.js';
import {createWater} from '../src/belle/water.ts';
import {createWater as createWildlifeWater} from '../src/belle/waterPreview.ts';
import {addCanalEcology} from '../src/belle/canalEcology.ts';
import {addShoreStrata} from '../src/belle/shoreStrata.ts';
import {addWoodsideBank} from '../src/belle/woodsideBank.ts';
import {WorldAtmosphere} from '../src/belle/worldAtmosphere.ts';
import {installWorldWeather} from '../src/belle/worldWeather.ts';
import {ParkTerrain} from '../src/belle/terrain.ts';

const output=resolve(process.argv[2]??'output/canal-realism-programs');mkdirSync(output,{recursive:true});
const map=JSON.parse(readFileSync(new URL('../public/belle/map.json',import.meta.url),'utf8'));
const plan=JSON.parse(readFileSync(new URL('../src/belle/canalEcologyPlacements.json',import.meta.url),'utf8'));
const captureGL={VERTEX_SHADER:35633,FRAGMENT_SHADER:35632,createShader:type=>({type}),shaderSource:(shader,source)=>{shader.source=source;},compileShader:()=>{},createProgram:()=>({shaders:[]}),attachShader:(program,shader)=>program.shaders.push(shader),bindAttribLocation:()=>{},linkProgram:()=>{}};
let target=null;
const linearCapture=new T.WebGLRenderTarget(640,360,{type:T.HalfFloatType,depthBuffer:true,stencilBuffer:false,generateMipmaps:false});
const renderer={getContext:()=>captureGL,getRenderTarget:()=>target,getActiveCubeFace:()=>0,getActiveMipmapLevel:()=>0,
 state:{buffers:{depth:{getReversed:()=>false}}},outputColorSpace:T.SRGBColorSpace,toneMapping:T.ACESFilmicToneMapping,
 shadowMap:{enabled:true,type:T.PCFShadowMap,needsUpdate:false},xr:{enabled:false,isPresenting:false},
 capabilities:{getMaxAnisotropy:()=>1,maxSamples:4},extensions:{has:()=>true},debug:{checkShaderErrors:false}};
const programs=WebGLPrograms(renderer,{get:texture=>texture},{has:()=>false},{precision:'highp',logarithmicDepthBuffer:false},null,{numPlanes:0,numIntersection:0});
const sources=[],seen=new Map();
const lightState=spots=>({directional:[{}],point:[],spot:Array.from({length:spots},()=>({})),spotLightMap:[],rectArea:[],hemi:[{}],directionalShadowMap:[{}],pointShadowMap:[],spotShadowMap:[],numSpotLightShadowsWithMaps:0,numLightProbes:0});
function capture(scene,object,label,lights){
 const material=object.material;
 if(Array.isArray(material)){material.forEach((m,i)=>capture(scene,{...object,material:m},label+'-'+i,lights));return;}
 const p=programs.getParameters(material,lights,[{}],scene,object,[]);
 const shader={vertexShader:p.vertexShader,fragmentShader:p.fragmentShader,uniforms:programs.getUniforms(material)};
 material.onBeforeCompile(shader,renderer);Object.assign(p,shader);
 const result=new WebGLProgram(renderer,programs.getProgramCacheKey(p),p,{releaseStatesOfProgram(){}}).program;
 const vertex=result.shaders.find(s=>s.type===captureGL.VERTEX_SHADER).source,fragment=result.shaders.find(s=>s.type===captureGL.FRAGMENT_SHADER).source;
 const hash=createHash('sha256').update(vertex).update(fragment).digest('hex');
 if(seen.has(hash)){sources[seen.get(hash)].uses.push(label);return;}
 const id=String(sources.length).padStart(3,'0');writeFileSync(resolve(output,id+'.vert'),vertex);writeFileSync(resolve(output,id+'.frag'),fragment);
 seen.set(hash,sources.length);sources.push({id,sha256:hash,uses:[label],vertex:id+'.vert',fragment:id+'.frag'});
}
for(const wildlife of [false,true])for(const riverRealism of [false,true])for(const realism of [false,true]){
 const scene=new T.Scene();scene.fog=new T.FogExp2(0x84959c,.0001);
 const environment=new T.Texture({width:1024,height:1024});environment.mapping=T.CubeUVReflectionMapping;scene.environment=environment;
 const terrain=new ParkTerrain(map,true),weather=installWorldWeather(scene,terrain),noise=new T.Texture(),atmosphere=new WorldAtmosphere(scene,noise);
 addShoreStrata(scene,map,new T.Texture());addWoodsideBank(scene,map);
 const polygon=(_points,y)=>new T.PlaneGeometry(1,1).rotateX(-Math.PI/2).translate(0,y,0);
 const water=wildlife?createWildlifeWater(scene,renderer,map,terrain,polygon,{shoreline:true,riverRealism}):createWater(scene,renderer,map,terrain,polygon,true,riverRealism);
 const ecology=await addCanalEcology(scene,terrain,plan,{yieldStartup:false,listenToSeason:false,realism});
 const camera=new T.PerspectiveCamera(60,16/9,.08,22000);camera.position.set(plan.views[1].x,3.7,plan.views[1].z);camera.updateMatrixWorld();
 water.setQuality('high');water.update(2,camera);ecology.setMonth(7);ecology.setQuality('high');ecology.update(camera.position.x,camera.position.z);atmosphere.flush();
 const key=(wildlife?'wildlife':'standard')+'-'+(riverRealism?'river-realism':'river-original')+'-'+(realism?'enhanced':'existing');
 const selected=[];scene.traverse(object=>{if(object.isMesh&&(/^(Lagoon · |Native canal )/.test(object.name)||['Joined canal and lagoon banks','Nashua Canal · Woodside stone banks','Submerged lagoon sediment bed','Visible submerged lagoon stones'].includes(object.name)))selected.push(object);});
 for(const spots of [0,5])for(const outputMode of ['display','linear-scene-capture']){
  target=outputMode==='display'?null:linearCapture;
  for(const object of selected)capture(scene,object,`${key}:${spots}-spotlights:${outputMode}:${object.name}`,lightState(spots));
 }
 ecology.dispose();weather.dispose();atmosphere.dispose();environment.dispose();noise.dispose();
}
writeFileSync(resolve(output,'programs.json'),JSON.stringify({three:T.REVISION,sourceCaptureOnly:true,nativePerformance:false,renderedPixels:false,programs:sources},null,2)+'\n');
console.log(JSON.stringify({three:T.REVISION,uniquePrograms:sources.length,sourceCaptureOnly:true,output}));
