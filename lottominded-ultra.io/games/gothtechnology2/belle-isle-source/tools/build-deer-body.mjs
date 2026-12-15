// Offline authoring only. The game decodes the compact finished surface; it
// never evaluates this signed-distance field or runs mesh simplification.
import * as T from '../game/node_modules/three/build/three.module.js';
import {MarchingCubes} from '../game/node_modules/three/examples/jsm/objects/MarchingCubes.js';
import {mergeVertices} from '../game/node_modules/three/examples/jsm/utils/BufferGeometryUtils.js';
import {MeshoptSimplifier} from '../game/node_modules/meshoptimizer/index.js';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {legProfile} from '../game/src/belle/deerLegs.mjs';
import {deerBodyWeights} from '../game/src/belle/deerBodySkinning.mjs';

const smoothMin=(a,b,k)=>{const h=Math.max(k-Math.abs(a-b),0)/k;return Math.min(a,b)-h*h*k*.25;};
const shapes=[];
function ellipsoid(x,y,z,rx,ry,rz,angle=0,blend=.045){
 const c=Math.cos(angle),s=Math.sin(angle);
 shapes.push({blend,distance(px,py,pz){
  const dx=px-x,dy=py-y,dz=pz-z,a=(dx*c+dy*s)/rx,b=(-dx*s+dy*c)/ry,d=dz/rz;
  const k0=Math.sqrt(a*a+b*b+d*d),k1=Math.sqrt((a/rx)**2+(b/ry)**2+(d/rz)**2);
  return k1>1e-10?k0*(k0-1)/k1:-Math.min(rx,ry,rz);
 }});
}
function tendon(a,b,r0,r1,blend=.018){
 const v=b.map((x,i)=>x-a[i]),length=v.reduce((sum,x)=>sum+x*x,0);
 shapes.push({blend,distance(x,y,z){
  const dx=x-a[0],dy=y-a[1],dz=z-a[2],t=Math.max(0,Math.min(1,(dx*v[0]+dy*v[1]+dz*v[2])/length));
  return Math.hypot(dx-v[0]*t,dy-v[1]*t,dz-v[2]*t)-(r0+(r1-r0)*t);
 }});
}
// Ribcage, haunch and withers. A modest tuck behind the ribs avoids a tubular
// body; soft unions form one closed skin at the shoulder and hip attachments.
ellipsoid(-.035,.855,0,.54,.235,.202,0,.065);
ellipsoid(-.443,.87,0,.215,.25,.194,-.12,.07);
ellipsoid(.313,.88,0,.223,.273,.183,.04,.07);
ellipsoid(.34,1.035,0,.163,.223,.132,-.22,.075);
ellipsoid(.447,1.258,0,.094,.236,.081,-.23,.065);
// Continuous poll, cheek, nasal bridge, jaw and chin. The brow is wide
// enough to carry the forward-turned orbits. The bridge falls away to a
// blunt muzzle, with the jaw tucked under it instead of a pointed snout.
ellipsoid(.498,1.431,0,.104,.097,.079,-.18,.035);
ellipsoid(.547,1.389,0,.095,.093,.076,-.46,.027);
ellipsoid(.557,1.449,0,.073,.063,.080,-.49,.024);
ellipsoid(.582,1.463,0,.045,.027,.073,-.29,.014);
ellipsoid(.639,1.380,0,.148,.060,.053,-.608,.035);
ellipsoid(.636,1.320,0,.139,.050,.048,-.267,.025);
ellipsoid(.718,1.308,0,.059,.046,.045,-.42,.021);
ellipsoid(.721,1.273,0,.043,.024,.038,-.22,.012);
for(const side of [-1,1]){
 const z=.13*side;
 // The haunch sweeps forward to the stifle. The calf tapers back to the
 // hock. The shoulder and forearm form the opposite, gentler curve.
 ellipsoid(-.449,.79,z,.147,.231,.095,.39,.056);
 ellipsoid(.363,.768,z,.091,.215,.074,-.14,.046);
 for(const front of [false,true]){
  const {hip,elbow,joint,ankle,heel}=legProfile(front,side);
  tendon(hip,elbow,front?.072:.106,front?.054:.072,.037);
  const calf=elbow.map((n,i)=>n*.56+joint[i]*.44);
  calf[0]-=front?.003:.023;
  tendon(elbow,calf,front?.052:.068,front?.036:.045,.027);
  tendon(calf,joint,front?.035:.044,.023,.019);
  ellipsoid(joint[0]-(front?0:.008),joint[1]+.012,z,front?.029:.034,.046,.026,front?.17:-.28,.012);
  tendon(joint,ankle,.023,.017,.012);
  ellipsoid(...ankle,.023,.026,.021,0,.011);
  tendon(ankle,heel,.017,.021,.009);
 }
}
function distance(x,y,z){let d=Infinity;for(const shape of shapes)d=smoothMin(d,shape.distance(x,y,z),shape.blend);return d;}
const resolution=144,scale=[.9,.9,.34],offset=[.05,.8,0];
const marching=new MarchingCubes(resolution,new T.MeshBasicMaterial(),false,false,150000);marching.isolation=0;
for(let z=0;z<resolution;z++)for(let y=0;y<resolution;y++)for(let x=0;x<resolution;x++){
 marching.field[x+y*resolution+z*resolution*resolution]=-distance((x/(resolution/2)-1)*scale[0]+offset[0],(y/(resolution/2)-1)*scale[1]+offset[1],(z/(resolution/2)-1)*scale[2]+offset[2]);
}
marching.update();
const raw=new T.BufferGeometry();raw.setAttribute('position',new T.BufferAttribute(marching.positionArray.slice(0,marching.count*3),3));
raw.scale(...scale);raw.translate(...offset);
const welded=mergeVertices(raw,1e-5),positions=welded.attributes.position.array;
await MeshoptSimplifier.ready;
const weights=new Float32Array(welded.attributes.position.count*11);
for(let i=0;i<welded.attributes.position.count;i++)weights.set(deerBodyWeights(...positions.subarray(i*3,i*3+3)),i*11);
const [indices,error]=MeshoptSimplifier.simplifyWithAttributes(Uint32Array.from(welded.index.array),positions,3,weights,11,Array(11).fill(.2),null,13740,.006);
const [remap,count]=MeshoptSimplifier.compactMesh(indices),points=new Float32Array(count*3);
for(let i=0;i<remap.length;i++)if(remap[i]!==0xffffffff)points.set(positions.subarray(i*3,i*3+3),remap[i]*3);
if(indices.length>18000||count>65535)throw Error(`Deer surface exceeded its authoring budget: ${indices.length/3} triangles, ${count} vertices`);
const packed=Buffer.alloc(count*12+indices.length*2);
for(let i=0;i<count;i++){
 const x=points[i*3],y=points[i*3+1],z=points[i*3+2],e=.0005;
 const n=new T.Vector3(distance(x+e,y,z)-distance(x-e,y,z),distance(x,y+e,z)-distance(x,y-e,z),distance(x,y,z+e)-distance(x,y,z-e)).normalize();
 for(let k=0;k<3;k++){
  packed.writeInt16LE(Math.round(points[i*3+k]*16000),i*12+k*2);
  packed.writeInt16LE(Math.round(n.getComponent(k)*32767),i*12+6+k*2);
 }
}
for(let i=0;i<indices.length;i++)packed.writeUInt16LE(indices[i],count*12+i*2);
const digest=createHash('sha256').update(packed).digest('hex');
const output=`// Generated by tools/build-deer-body.mjs. Authored white-tailed deer surface.\n// Position quantization: 1/16000 m; normals: signed 16-bit. No runtime meshing.\nexport const deerBodyVertexCount=${count};\nexport const deerBodyIndexCount=${indices.length};\nexport const deerBodySha256='${digest}';\nexport const deerBodyPacked='${packed.toString('base64')}';\n`;
const target=new URL('../game/src/belle/deerBodyData.mjs',import.meta.url);
if(process.argv.includes('--check')){if(await readFile(target,'utf8')!==output)throw Error('Deer body source is stale');}
else await writeFile(target,output);
console.log(JSON.stringify({vertices:count,triangles:indices.length/3,bytes:packed.length,error,sha256:digest,mode:process.argv.includes('--check')?'check':'write'}));
marching.geometry.dispose();marching.material.dispose();raw.dispose();welded.dispose();
