// Generate exact r185 expanded shader sources for an independent GLES compiler.
// Source capture is NOT a simulated renderer test or native timing measurement.
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import * as T from 'three';
import {WebGLPrograms} from 'three/src/renderers/webgl/WebGLPrograms.js';
import {WebGLProgram} from 'three/src/renderers/webgl/WebGLProgram.js';
import {createWater} from '../src/belle/water.ts';
import {createWater as createPreviewWater} from '../src/belle/waterPreview.ts';
import {createHeroWaterOptics} from '../src/belle/heroWaterOptics.ts';
import {createRiverTraffic} from '../src/belle/riverTraffic.ts';
import {BoatWake} from '../src/belle/boatWake.ts';
import {BoatSpray} from '../src/belle/boatHullSpray.ts';
import {indexBreakers} from '../src/belle/breakers.ts';
import {installWorldWeather} from '../src/belle/worldWeather.ts';
import {registerDisplayedWater} from '../src/belle/displayedWater.ts';
import {setDetroitRiverLighting,updateDetroitRiverEnvironment} from '../src/belle/detroitRiverEnvironment.ts';

const output=resolve(process.argv[2]??'detroit-river-programs');mkdirSync(output,{recursive:true});
const map=JSON.parse(readFileSync(new URL('../public/belle/map.json',import.meta.url),'utf8'));
const sources=[],seen=new Map();let target=null;
const captureTarget=new T.WebGLRenderTarget(640,360,{type:T.HalfFloatType,depthBuffer:true,stencilBuffer:false,generateMipmaps:false});
const captureGL={VERTEX_SHADER:35633,FRAGMENT_SHADER:35632,createShader:type=>({type}),shaderSource:(shader,source)=>{shader.source=source;},compileShader:()=>{},createProgram:()=>({shaders:[]}),attachShader:(program,shader)=>program.shaders.push(shader),bindAttribLocation:()=>{},linkProgram:()=>{}};
const renderer={getContext:()=>captureGL,getRenderTarget:()=>target,getActiveCubeFace:()=>0,getActiveMipmapLevel:()=>0,setRenderTarget:value=>{target=value;},
 state:{buffers:{depth:{getReversed:()=>false}}},outputColorSpace:T.SRGBColorSpace,toneMapping:T.ACESFilmicToneMapping,
 shadowMap:{enabled:true,type:T.PCFShadowMap,needsUpdate:false},xr:{enabled:false,isPresenting:false},
 capabilities:{getMaxAnisotropy:()=>1,maxSamples:4},extensions:{has:()=>true},debug:{checkShaderErrors:false},
 info:{autoReset:false,render:{calls:0},reset(){}},autoClear:true,
 getDrawingBufferSize:out=>out.set(640,360),getViewport:out=>out.set(0,0,640,360),getScissor:out=>out.set(0,0,640,360),getScissorTest:()=>false,
 setViewport(){},setScissor(){},setScissorTest(){},render:()=>{}
};
const lights=Object.fromEntries(['directional','point','spot','spotLightMap','rectArea','hemi','directionalShadowMap','pointShadowMap','spotShadowMap'].map(name=>[name,[]]));
Object.assign(lights,{directional:[{}],hemi:[{}],spot:[{},{},{},{},{}],numSpotLightShadowsWithMaps:0,numLightProbes:0});
const noLights={...lights,directional:[],hemi:[],spot:[]};
const programs=WebGLPrograms(renderer,{get:()=>null},{has:()=>false},{precision:'highp',logarithmicDepthBuffer:false},null,{numPlanes:0,numIntersection:0});
function capture(scene,object,label,empty=false){
 const material=object.material;if(Array.isArray(material)){material.forEach((m,i)=>capture(scene,{...object,material:m},label+'-'+i,empty));return;}
 const p=programs.getParameters(material,empty?noLights:lights,[],scene,object,[]);
 const shader={vertexShader:p.vertexShader,fragmentShader:p.fragmentShader,uniforms:programs.getUniforms(material)};
 material.onBeforeCompile(shader,renderer);Object.assign(p,shader);
 const result=new WebGLProgram(renderer,programs.getProgramCacheKey(p),p,{releaseStatesOfProgram(){}}).program;
 const vertex=result.shaders.find(s=>s.type===captureGL.VERTEX_SHADER).source,fragment=result.shaders.find(s=>s.type===captureGL.FRAGMENT_SHADER).source;
 const hash=createHash('sha256').update(vertex).update(fragment).digest('hex');
 if(seen.has(hash)){sources[seen.get(hash)].uses.push(label);return;}
 const id=String(sources.length).padStart(2,'0');writeFileSync(resolve(output,id+'.vert'),vertex);writeFileSync(resolve(output,id+'.frag'),fragment);
 seen.set(hash,sources.length);sources.push({id,sha256:hash,uses:[label],vertex:id+'.vert',fragment:id+'.frag'});
}
function captureOutputs(scene,object,label){
 capture(scene,object,label+':display');
 target=captureTarget;
 try{capture(scene,object,label+':linear-scene-capture');}finally{target=null;}
}
for(const preview of [false,true])for(const realism of [false,true]){
 const scene=new T.Scene();scene.fog=new T.FogExp2(0x84959c,.0001);
 const terrain={land:(x)=>x<0,beaches:[{minX:-4,maxX:0,minZ:-20,maxZ:20,waterside:[{a:[0,-20],b:[0,20]}]}]};
 const weather=installWorldWeather(scene,terrain);indexBreakers(scene,[],new T.BoxGeometry());
 const polygon=(_points,y)=>new T.PlaneGeometry(1,1).rotateX(-Math.PI/2).translate(0,y,0);
 const water=preview?createPreviewWater(scene,renderer,map,terrain,polygon,{shoreline:true,riverRealism:realism}):createWater(scene,renderer,map,terrain,polygon,true,realism);
 const camera=new T.PerspectiveCamera(60,16/9,.08,22000);camera.position.set(8,2,0);
 water.setQuality('high');water.update(2,camera);
 const key=(preview?'wildlife':'standard')+'-'+(realism?'realistic':'original');
 scene.traverse(object=>{if(object.isMesh||object.isPoints)captureOutputs(scene,object,key+':'+object.name);});
 // Also compile the offshore regular material after the shelf wrapper retires.
 camera.position.set(1000,2,1000);water.update(2,camera);
 captureOutputs(scene,scene.getObjectByName('Detroit River rolling waves'),key+':offshore');
 createRiverTraffic(scene,map,realism);new BoatWake(scene,realism);new BoatSpray(scene,realism);
 scene.traverse(object=>{if((object.isMesh||object.isPoints)&&/wake|foam|rooster/i.test(object.name))captureOutputs(scene,object,key+':'+object.name);});
 weather.dispose();
}
for(const realism of [false,true]){
 const scene=new T.Scene();registerDisplayedWater(scene,{water:[],island:[],mainland:[],outerIslets:[]});
 setDetroitRiverLighting(scene,1,new T.Vector3(.3,.8,.3),1);updateDetroitRiverEnvironment(scene,{rain:.4});
 const optics=createHeroWaterOptics(scene,{riverRealism:realism}),camera=new T.PerspectiveCamera(60,16/9,.1,1000);camera.position.set(0,-1,0);
 const original=renderer.getContext;renderer.getContext=()=>({getContextAttributes:()=>({antialias:false})});
 let post;renderer.render=rendered=>{post=rendered;};
 optics.render(renderer,camera,()=>{});renderer.getContext=original;renderer.render=()=>{};
 for(const object of post.children)capture(post,object,(realism?'realistic':'original')+':underwater-post',true);
 optics.dispose();
}
writeFileSync(resolve(output,'programs.json'),JSON.stringify({three:T.REVISION,sourceCaptureOnly:true,nativePerformance:false,programs:sources},null,2)+'\n');
console.log(JSON.stringify({three:T.REVISION,uniquePrograms:sources.length,sourceCaptureOnly:true,output}));
