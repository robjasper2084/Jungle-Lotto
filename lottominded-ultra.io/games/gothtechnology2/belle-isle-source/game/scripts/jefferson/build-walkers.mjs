// From game/ run node scripts/jefferson/build-walkers.mjs PATH.blend [--check]
// Requires Blender 4.3 (or set BLENDER), Node 22.18+ and the game's existing dependencies.
// The source scene is read-only. Temporary JSON is deleted even when conversion fails.
import * as T from 'three';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {ParkTerrain,segment} from '../../src/belle/terrain.ts';
import {districts} from '../../src/belle/detroitGround.ts';
import {streetFurniture} from '../../src/belle/serengetiBlock.ts';
import {SERENGETI_DOOR as door} from '../../src/belle/serengetiExterior.ts';
import {createJeffersonSidewalkSurface} from '../../src/belle/jeffersonSidewalks.ts';
import {planJeffersonBuildings,registerJeffersonBuildingSolids} from '../../src/belle/jeffersonBuildings.ts';
import data from '../../public/belle/map.json' with {type:'json'};
import sd from '../../src/belle/jeffersonSidewalks.json' with {type:'json'};

const [source,mode]=process.argv.slice(2);
if(!source?.toLowerCase().endsWith('.blend')||(mode&&mode!=='--check')){
 throw Error('Usage: node scripts/jefferson/build-walkers.mjs PATH.blend [--check]');
}
const file=path=>fileURLToPath(new URL(path,import.meta.url));
function extract(){
 const directory=mkdtempSync(join(tmpdir(),'jefferson-walk-'));
 try{
  const output=join(directory,'tracks.json');
  execFileSync(process.env.BLENDER||'blender',['--background','--factory-startup','--disable-autoexec',
    resolve(source),'--python-exit-code','1','--python',file('./gait.py'),'--',output],{stdio:'inherit'});
  return JSON.parse(readFileSync(output,'utf8'));
 }finally{rmSync(directory,{recursive:true,force:true});}
}
const {walk,gait}=extract();
if(walk.length!==27)throw Error('Expected 13 sidewalk, 9 Riverwalk and 5 bridge routes in collection 12');
const terrain=new ParkTerrain(data,true);
registerJeffersonBuildingSolids(terrain,planJeffersonBuildings(data,(x,z)=>terrain.height(x,z)));
terrain.boxes.push(...streetFurniture(terrain.height(door.x,door.z)));
terrain.registerPedestrianSupport(createJeffersonSidewalkSurface(sd,(x,z)=>terrain.height(x,z)));
// Map the source bridge axis to MacArthur Bridge in the game.
const S=338.97/data.bridge.length,C=612.26/data.bridge.length;
const game=([x,y])=>[94.62+C*x-S*(y+190),161.41-S*x-C*(y+190)];
function lines(roads){
 return roads.flatMap(r=>r.points.slice(1).map((b,j)=>({a:r.points[j],b,w:r.widthM||r.width})));
}
const road=lines([...data.roads.filter(r=>!r.foot),...districts.roads.filter(r=>r.id.startsWith('city-'))]);
const paths=lines([...sd.walkingCorridors.filter(c=>c.category==='sidewalk'),...data.roads.filter(r=>r.foot)]);
const sample={height:0,normal:{x:0,y:0,z:0}};
const routes=[];
const distance=(x,z,edge)=>segment(x,z,edge.a,edge.b).d;
const onLine=([a,b],t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
const dist=(p,q)=>Math.hypot(p[0]-q[0],p[1]-q[1]);
const fix=v=>Math.round(v*1000)/1000;
// Fit each original path to a free parallel walking strip. Search within 22 m
// either side and keep the heading and path length where the game permits.
function choose(visitor,n){
 const points=visitor.track.map(game);
 const p=points[(points.length-1)/2],a=points[0],b=points.at(-1),len=dist(a,b);
 const dx=(b[0]-a[0])/len,dz=(b[1]-a[1])/len;
 const roads=road.filter(e=>distance(...p,e)<118);
 const walksNear=paths.filter(e=>distance(...p,e)<80&&dist(e.a,e.b)>3);
 const chosen=lines(routes.map(t=>({points:t.ends,width:1}))).filter(e=>distance(...p,e)<70);
 const boxes=terrain.boxes.filter(o=>o.minX<p[0]+80&&o.maxX>p[0]-80&&o.minZ<p[1]+80&&o.maxZ>p[1]-80);
 function clear(x,z){
  return !roads.some(e=>distance(x,z,e)<e.w*.5+.95)&&!chosen.some(e=>distance(x,z,e)<1.18)
   &&!terrain.obstructed(x,z,.72,boxes)&&!(n<13&&Math.hypot(x-door.x,z-door.z)<3.7);
 }
 let best;
 function inspect(u,v,penalty){
  const l=dist(u,v);
  if(l<9)return;
  const center=onLine([u,v],.5);
  const pathPenalty=walksNear.length?Math.min(35,...walksNear.map(e=>distance(...center,e)))*1.4:0;
  const score=l-dist(center,p)*.65-pathPenalty-penalty;
  if(best&&best.score>=score)return;
  if([u,center,v].some(([x,z])=>!terrain.land(x,z)))return;
  best={ends:[u,v],score,length:l};
 }
 if(n>=22)inspect(a,b,0);
 else for(let i=0;i<=88;i++){
  const delta=i%2?(i+1)/4:-i/4;
  const offset=t=>[p[0]+dx*t-dz*delta,p[1]+dz*t+dx*delta];
  let start;
  for(let j=-90;j<=90;j++){
   const h=j*.5;
   if(clear(...offset(h))){
    start??=h;
    if(j===90)inspect(offset(Math.max(start,h-len)),offset(h),Math.abs(delta)*.3);
    else if(h-start>=len-.25)inspect(offset(h-len+.25),offset(h),Math.abs(delta)*.3);
   }else if(start!=null){
    inspect(offset(Math.max(start,h-len)),offset(h-.5),Math.abs(delta)*.3);
    start=undefined;
   }
  }
 }
 if(!best)throw Error('No valid space for route '+n);
 const steps=Math.ceil(best.length*4);
 for(let j=0;j<=steps;j++){
  const [x,z]=onLine(best.ends,j/steps);
  if(!terrain.land(x,z)||terrain.obstructed(x,z,.4)||roads.some(e=>distance(x,z,e)<e.w*.5+.53)){
   throw Error('Route '+n+' fails clearance at '+x+','+z);
  }
 }
 // Sample rendered slab and ramp heights. Add the expansion joint offset on
 // the bridge and use the raised path surface for strips without a slab.
 const heights=[],samples=Math.ceil(best.length);
 for(let j=0;j<=samples;j++){
  const [x,z]=onLine(best.ends,j/samples);
  let y=terrain.sampleGround(x,z,sample).height;
  if(n>=22)y+=.026;
  else if(y===2)y+=n<5?.083:.07;
  heights.push(fix(y));
 }
 routes.push({ends:best.ends,heights,scale:fix(visitor.scale),woman:visitor.instance.includes('Woman')});
}
walk.forEach(choose);

const round=n=>Math.round(n*1e5)/1e5;
const models=[
 file('../../../../swoop-source/public/exports/rigged-heroes/DS_Man_01.glb'),
 file('../../public/exports/glb/DS_Hoodie_Woman_01/DS_Hoodie_Woman_01_LOD1.glb')
];
const walks=[];
const names=Object.keys(Object.values(gait)[0]).sort();
// Compute sole contact for each pose on the actual two game skeletons. Ignore
// embedded texture pixels because only skinned positions are sampled here.
for(const [i,path] of models.entries()){
 const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
 loader.register(()=>({name:'EXT_texture_webp',loadTexture:()=>Promise.resolve(new T.Texture())}));
 const asset=await loader.parseAsync(Uint8Array.from(readFileSync(path)).buffer,'');
 const scene=asset.scene;
 scene.updateMatrixWorld(true);
 const pose=gait[(i?'DS_Hoodie_Woman_01':'DS_Man_01')+' | walking rig'];
 const track=names.map(name=>{
  const bone=scene.getObjectByName(name);
  if(!bone||pose[name]?.length!==13)throw Error('Expected 13 poses on '+name);
  const keys=pose[name].map(m=>new T.Quaternion().setFromRotationMatrix(new T.Matrix4().set(...m.flat())).normalize());
  return {bone,rest:bone.quaternion.clone(),keys};
 });
 const skin=[],vertex=new T.Vector3();
 scene.traverse(mesh=>{
  if(!mesh.isSkinnedMesh)return;
  const foot=[];
  for(let j=0;j<mesh.geometry.attributes.position.count;j++){
   mesh.getVertexPosition(j,vertex);
   if(vertex.applyMatrix4(mesh.matrixWorld).y<.22)foot.push(j);
  }
  if(foot.length)skin.push({mesh,foot});
 });
 function contact(){
  let low=Infinity;
  for(const {mesh,foot} of skin)for(const j of foot){
   mesh.getVertexPosition(j,vertex);
   low=Math.min(low,vertex.applyMatrix4(mesh.matrixWorld).y);
  }
  if(!Number.isFinite(low))throw Error('No skin contact samples');
  return round(-low);
 }
 const restY=contact(),lift=[];
 for(let k=0;k<=24;k++){
  const j=Math.floor(k/2);
  for(const {bone,rest,keys} of track)bone.quaternion.copy(keys[j]).slerp(keys[(j+1)%12],k*.5-j).premultiply(rest);
  scene.updateMatrixWorld(true);
  lift.push(contact());
 }
 walks.push({restY,lift,deltas:track.map(({keys})=>keys.flatMap(q=>q.toArray().map(round)))});
}
function profile(heights){
 const a=heights,b=[];for(let j=0;j<a.length;j++){
 const v=a[j];if(j>0&&j<a.length-1&&v===a[j-1]&&v===a[j+1])continue;
 b.push(Math.round(j*10000/(a.length-1)),Math.round(v*1000));
 }
 return b;
}
const strips=routes.map((x,i)=>{const [a,b]=x.ends;return {a:a.map(round),b:b.map(round),woman:x.woman,scale:x.scale,h:profile(x.heights)}});
const output='// Detroit_Jefferson_Belle_Isle.blend • collection 12 • calibrated in game metres.\n// Source route tangents fitted to unobstructed strips of the same sidewalks, riverbanks and bridge.\n// h pairs are station (0..10000) and walkway top in mm.\nexport const walkerRoutes=[\n'+strips.map(x=>' '+JSON.stringify(x)).join(',\n')+'\n];\n// Pose deltas from each rig at frames 1,3,…,25. Heel contact offsets sampled on the shipped skinned meshes at 24 Hz.\nexport const walkJoints='+JSON.stringify(names)+';\nexport const walkCycles=[\n'+walks.map(x=>' {restY:'+x.restY+',lift:'+JSON.stringify(x.lift)+',deltas:[\n'+x.deltas.map(k=>'  '+JSON.stringify(k)).join(',\n')+'\n ]}').join(',\n')+'\n];\n';
const target=file('../../src/belle/jeffersonWalkData.ts');
if(mode==='--check'){
 if(readFileSync(target,'utf8')!==output)throw Error('Generated walking data differs from committed data');
}else writeFileSync(target,output);
console.log('Jefferson walking data',mode==='--check'?'verified':'generated',routes.length,'routes,',walks.length,'cycles');
