import * as T from 'three';
import {skinStatus} from '../../src/belle/zSkins.mjs';
import {createRiverExploration} from '../../src/belle/riverExploration.ts';
import {ParkTerrain,type ParkMap} from '../../src/belle/terrain.ts';
import {LocalLightPool} from '../../src/belle/localLighting.ts';
import {createWater} from '../../src/belle/water.ts';
import {createHeroWaterOptics} from '../../src/belle/heroWaterOptics.ts';
import {createAuthoredRiverBed} from '../../src/belle/authoredRiverBed.ts';
import {sampleRiverBedHeight} from '../../src/belle/riverExplorationPlan.ts';
import {setDetroitRiverLighting,updateDetroitRiverEnvironment,updateDetroitRiverPresentation} from '../../src/belle/detroitRiverEnvironment.ts';

const canvas=document.querySelector<HTMLCanvasElement>('#river')!;
const renderer=new T.WebGLRenderer({canvas,antialias:true,preserveDrawingBuffer:true});renderer.setPixelRatio(1);renderer.setSize(innerWidth,innerHeight);
renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.15;
const scene=new T.Scene();scene.background=new T.Color(0x456b72);scene.fog=new T.FogExp2(0x5f837b,.0002);
const hemi=new T.HemisphereLight(0xb5c9c1,0x504f38,2.1),sun=new T.DirectionalLight(0xf1ecd1,3.1);sun.position.set(30,80,-20);scene.add(hemi,sun);
const camera=new T.PerspectiveCamera(62,innerWidth/innerHeight,.08,1500),lights=new LocalLightPool(scene);
const data=await fetch('/belle/map.json').then(r=>r.json()) as ParkMap,terrain=new ParkTerrain(data,true);
const exploration=await createRiverExploration(scene,renderer,terrain,lights,{random:()=>0});
const polygon=(points:[number,number][],y:number,holes:[number,number][][]=[])=>{const shape=new T.Shape(points.map(p=>new T.Vector2(p[0],-p[1])));for(const h of holes)shape.holes.push(new T.Path(h.map(p=>new T.Vector2(p[0],-p[1]))));return new T.ShapeGeometry(shape).rotateX(-Math.PI/2).translate(0,y,0);};
const water=createWater(scene,renderer,data,terrain,polygon,true,true);water.setQuality('high');
const optics=createHeroWaterOptics(scene,{riverRealism:true}),floor=createAuthoredRiverBed(terrain,exploration.bed);
setDetroitRiverLighting(scene,1,new T.Vector3(.3,.8,-.2).normalize(),.75);updateDetroitRiverEnvironment(scene,{rain:.2});
const queries=new URLSearchParams(location.search);let site=1,time=0,running=true,reduced=matchMedia('(prefers-reduced-motion: reduce)').matches,surface=false;
const cameras=[[64,-4,556],[1182,-5,1628],[3480,-5,1086]];
function aim(){const [x,y,z]=cameras[site];camera.position.set(x,surface?1.7:y,z);camera.lookAt(x+24,surface?-1.4:y-2,z+10);camera.updateMatrixWorld();}
function draw(){lights.beginFrame(camera.position.x,camera.position.z);updateDetroitRiverPresentation(scene,time,reduced,running);water.update(time,camera);exploration.update(time,camera,running,reduced);lights.update();optics.render(renderer,camera,()=>renderer.render(scene,camera));}
function read(){const gl=renderer.getContext(),debug=gl.getExtension('WEBGL_debug_renderer_info');return{site,time,running,reduced,surface,camera:camera.position.toArray(),state:exploration.snapshot(),floor:floor({minX:camera.position.x-3,maxX:camera.position.x+3,minZ:camera.position.z-3,maxZ:camera.position.z+3}),height:sampleRiverBedHeight(exploration.field,camera.position.x,camera.position.z),glError:gl.getError(),contextLost:gl.isContextLost(),pointLights:scene.children.filter(o=>o instanceof T.PointLight).length,localLights:lights.lights.map(light=>({position:light.position.toArray(),intensity:light.intensity,color:light.color.getHex(),distance:light.distance})),render:{...renderer.info.render},gpu:debug?gl.getParameter(debug.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER),oldBedVisible:scene.getObjectByName('Swimming riverbed')?.visible,canyonBedVisible:scene.getObjectByName('Detroit River canyon and valley bed')?.visible};}
function advance(seconds:number){const end=time+seconds;while(time<end-1e-7){time=Math.min(end,time+.05);exploration.update(time,camera,running,reduced);}draw();return read();}
async function encounter(){running=true;reduced=false;draw();let frames=0;while(exploration.controller.pose.state!=='sighting'&&frames++<5000){time+=.05;exploration.update(time,camera,true,false);if(frames%400===0)await new Promise(resolve=>setTimeout(resolve,0));}draw();return read();}
function setState(value:{site?:number;running?:boolean;reduced?:boolean;surface?:boolean}){if(value.site!==undefined)site=value.site;running=value.running??running;reduced=value.reduced??reduced;surface=value.surface??surface;aim();draw();return read();}
// Hold camera, lights and simulation fixed. A visible scene node can still be
// off screen, occluded by the bed or completely hidden by underwater fog.
function sightingPixels(){
 const gl=renderer.getContext(),root=exploration.root,visible=root.visible;
 const renderPixels=()=>{
  optics.render(renderer,camera,()=>renderer.render(scene,camera));
  const pixels=new Uint8Array(canvas.width*canvas.height*4);
  gl.readPixels(0,0,canvas.width,canvas.height,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
  return pixels;
 };
 try{
  root.visible=false;
  const background=renderPixels();
  root.visible=visible;
  const sighting=renderPixels();
  let changed=0;
  for(let i=0;i<background.length;i+=4){
   if(Math.abs(background[i]-sighting[i])+Math.abs(background[i+1]-sighting[i+1])+Math.abs(background[i+2]-sighting[i+2])>12)changed++;
  }
  return changed;
 }finally{root.visible=visible;}
}
Object.assign(window,{riverExplorationFixture:{read,draw,advance,encounter,setState,skinStatus,sightingPixels}});
document.querySelector<HTMLSelectElement>('#site')!.onchange=e=>setState({site:Number((e.target as HTMLSelectElement).value)});
document.querySelector<HTMLButtonElement>('#surface')!.onclick=()=>setState({surface:!surface});
document.querySelector<HTMLButtonElement>('#pause')!.onclick=e=>{setState({running:!running});(e.target as HTMLButtonElement).textContent=running?'Pause':'Resume';};
document.querySelector<HTMLButtonElement>('#encounter')!.onclick=()=>void encounter();
aim();draw();await renderer.compileAsync(scene,camera);draw();document.body.dataset.ready='true';
let before=performance.now();function frame(now:number){const dt=Math.min(.05,(now-before)/1000);before=now;if(running&&!reduced&&!queries.has('manual')){time+=dt;draw();}requestAnimationFrame(frame);}requestAnimationFrame(frame);
addEventListener('resize',()=>{renderer.setSize(innerWidth,innerHeight);camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();draw();});
