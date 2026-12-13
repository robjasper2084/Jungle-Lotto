/** Actual mapped component evidence; no native/gameplay qualification. */
import * as T from 'three';
import {RGBELoader} from 'three/addons/loaders/RGBELoader.js';
import {createWater} from '../../src/belle/water.ts';
import {createWater as createWildlifeWater} from '../../src/belle/waterPreview.ts';
import {addShoreStrata} from '../../src/belle/shoreStrata.ts';
import {addWoodsideBank} from '../../src/belle/woodsideBank.ts';
import {addCanalEcology} from '../../src/belle/canalEcology.ts';
import {getDisplayedWater} from '../../src/belle/displayedWater.ts';
import {skyRadiance} from '../../src/belle/volumetricSky.ts';
import {WorldAtmosphere} from '../../src/belle/worldAtmosphere.ts';
import {loadShoreRockSkins} from '../../src/belle/shoreStone.ts';
import {ParkTerrain,type ParkMap,type Point} from '../../src/belle/terrain.ts';
import type {CanalEcologyPlan} from '../../src/belle/canalEcologyPlan.ts';
import placements from '../../src/belle/canalEcologyPlacements.json' with {type:'json'};

const canvas=document.querySelector<HTMLCanvasElement>('#canal')!,status=document.querySelector<HTMLElement>('#status')!;
const renderer=new T.WebGLRenderer({canvas,antialias:false,preserveDrawingBuffer:true});
renderer.setPixelRatio(devicePixelRatio);renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.ACESFilmicToneMapping;
const gl=renderer.getContext(),debug=gl.getExtension('WEBGL_debug_renderer_info');
const gpu=String(gl.getParameter(debug?debug.UNMASKED_RENDERER_WEBGL:gl.RENDERER));
const map:ParkMap=await fetch('./belle/map.json').then(r=>r.json());
const dryLand:Point[][][]=await fetch('./belle/beach-land.json').then(r=>r.json());
const plan=placements as unknown as CanalEcologyPlan,terrain=new ParkTerrain(map,true);
const colliderCount=terrain.boxes.length;
const sky=await new RGBELoader().loadAsync('./belle/environment/kloppenheim-06-2k.hdr');
sky.mapping=T.EquirectangularReflectionMapping;
// The full world updates this sampler with its live sky. Hold the same HDR
// sky and lighting for both sides of the component comparison.
skyRadiance.texture.value=sky;skyRadiance.ready.value=1;
const pmrem=new T.PMREMGenerator(renderer),environment=pmrem.fromEquirectangular(sky);pmrem.dispose();
const noise=new T.DataTexture(new Uint8Array([128,128,128,255]),1,1);noise.needsUpdate=true;
const camera=new T.PerspectiveCamera(60,1,.1,12000);
type State={realism:boolean;view:number;quality:string;seconds:number;reduced:boolean;running:boolean};
const state:State={realism:false,view:0,quality:'high',seconds:4,reduced:matchMedia('(prefers-reduced-motion:reduce)').matches,running:true};
const wildlife=new URLSearchParams(location.search).get('water')==='wildlife';
const scene=new T.Scene();
const skins=await loadShoreRockSkins(renderer,scene);
scene.background=sky;scene.environment=environment.texture;
scene.userData.dayProbe={islandDayHDR:{value:sky},islandPhoto:{value:0}};
scene.userData.bridgeReflection={biMirror:{value:noise},biUV:{value:new T.Matrix4()},biReflect:{value:0}};
scene.add(new T.HemisphereLight(0xc1d9ee,0x52533b,1.1));
const sun=new T.DirectionalLight(0xffefda,2.4);sun.position.set(-70,110,20);scene.add(sun);
const atmosphere=new WorldAtmosphere(scene,noise);
// Same polygon construction and UV convention used by world.ts.
function polygon(points:Point[],y:number,holes:Point[][]=[]){
 const shape=new T.Shape(points.map(p=>new T.Vector2(p[0],-p[1])));
 for(const hole of holes)shape.holes.push(new T.Path(hole.map(p=>new T.Vector2(p[0],-p[1]))));
 const geometry=new T.ShapeGeometry(shape);geometry.rotateX(-Math.PI/2);geometry.translate(0,y,0);
 const position=geometry.getAttribute('position'),uv=geometry.getAttribute('uv');
 for(let i=0;i<position.count;i++)uv.setXY(i,position.getX(i)/8,position.getZ(i)/8);
 return geometry;
}
const lawn=new T.MeshStandardMaterial({color:0x78835b,roughness:1});
for(const p of dryLand){const mesh=new T.Mesh(polygon(p[0],2,p.slice(1)),lawn);mesh.name='Mapped dry ground';scene.add(mesh);}
addShoreStrata(scene,map,skins.scree);addWoodsideBank(scene,map);
const water=wildlife?createWildlifeWater(scene,renderer,map,terrain,polygon,{shoreline:true}):createWater(scene,renderer,map,terrain,polygon,true);
atmosphere.flush();
let ecology=await addCanalEcology(scene,terrain,plan,{yieldStartup:false,listenToSeason:false,realism:state.realism});
ecology.setMonth(7);
let sequence=0,clock=state.seconds;
// A diagnostic read consumes WebGL's error flag. Retain every observed error
// so a caller that ignores a setState() return cannot hide a prior failure.
const glErrors:number[]=[];
function aim(){
 if(state.view===3){camera.position.set(2683,3.1,750);camera.lookAt(2698,1.2,754);}
 else if(state.view===4){camera.position.set(365.3,1.96,957.5);camera.lookAt(363,1.35,954.3);}
 else{const v=plan.views[state.view];camera.position.set(v.x,3.7,v.z);camera.lookAt(v.x+Math.sin(v.heading)*12,3.7-Math.tan(v.pitch)*12,v.z+Math.cos(v.heading)*12);}
 camera.updateMatrixWorld();
}
function resize(){const box=canvas.parentElement!;renderer.setSize(Math.max(1,box.clientWidth),Math.max(1,box.clientHeight),false);camera.aspect=canvas.width/canvas.height;camera.updateProjectionMatrix();}
function draw(){
 aim();water.setQuality(state.quality);ecology.setQuality(state.quality);
 if(state.running&&!state.reduced)clock=state.seconds;
 const key=++sequence;getDisplayedWater(scene)!.prepare(key,camera.position.x,camera.position.z,clock,state.running,state.reduced);
 water.update(key,camera);ecology.update(camera.position.x,camera.position.z);
 atmosphere.update(clock,new T.Vector3(-.5,.8,.2).normalize(),.2,1,0,state.quality,state.reduced,false);
 renderer.render(scene,camera);
 status.textContent=`${state.realism?'Enhanced':'Existing'} · ${state.view===3?'Woodside stone bank':state.view===4?'Loop Canal at water level':plan.zones[state.view].name} · ${state.quality} · ${renderer.info.render.calls} draws`;
}
function pixels(){const bytes=new Uint8Array(canvas.width*canvas.height*4);gl.readPixels(0,0,canvas.width,canvas.height,gl.RGBA,gl.UNSIGNED_BYTE,bytes);return bytes;}
function hash(){let value=2166136261;for(const byte of pixels())value=Math.imul(value^byte,16777619);return(value>>>0).toString(16);}
function read(){
 const frameHash=hash(),error=gl.getError();if(error!==gl.NO_ERROR)glErrors.push(error);
 return {state:{...state},clock,gpu,waterPath:wildlife?'wildlife':'standard',dpr:devicePixelRatio,width:canvas.width,height:canvas.height,hash:frameHash,
  render:{...renderer.info.render},memory:{...renderer.info.memory},programs:renderer.info.programs?.length??0,colliders:terrain.boxes.length,colliderCount,
  ecology:structuredClone(ecology.stats),glError:glErrors[0]??0,glErrors:[...glErrors],contextLost:gl.isContextLost()};
}
async function setState(next:Partial<State>){
 const changed=next.realism!==undefined&&next.realism!==state.realism;
 Object.assign(state,next);
 if(changed){ecology.dispose();ecology=await addCanalEcology(scene,terrain,plan,{yieldStartup:false,listenToSeason:false,realism:state.realism});ecology.setMonth(7);}
 draw();return read();
}
async function compare(){
 const before={...state};await setState({realism:false});const a=pixels(),baseline=read();await setState({realism:true});const b=pixels(),enhanced=read();
 let changedPixels=0,maxDifference=0,sum=0;
 for(let i=0;i<a.length;i+=4){let changed=false;for(let c=0;c<4;c++){const d=Math.abs(a[i+c]-b[i+c]);sum+=d;maxDifference=Math.max(maxDifference,d);changed ||= d>0;}if(changed)changedPixels++;}
 await setState(before);return {baseline,enhanced,changedPixels,maxDifference,meanAbsoluteChannelDifference:sum/a.length};
}
Object.assign(window,{canalRealismFixture:{setState,read,hash,compare,draw}});
document.querySelector<HTMLSelectElement>('#finish')!.addEventListener('change',event=>{void setState({realism:(event.target as HTMLSelectElement).value==='true'});});
document.querySelector<HTMLSelectElement>('#view')!.addEventListener('change',event=>{void setState({view:Number((event.target as HTMLSelectElement).value)});});
document.querySelector<HTMLSelectElement>('#quality')!.addEventListener('change',event=>{void setState({quality:(event.target as HTMLSelectElement).value});});
document.querySelector('#advance')!.addEventListener('click',()=>{void setState({seconds:state.seconds+3});});
window.addEventListener('resize',()=>{resize();draw();});resize();draw();document.body.dataset.componentReady='true';
