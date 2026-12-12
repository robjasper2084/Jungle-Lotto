// Pass the game's actual doe, joint landmarks and solved poses to Blender.
import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {makeHerd} from '../../src/belle/deerHerd.mjs';
import {legProfile,poseLegs} from '../../src/belle/deerLegs.mjs';
import {deerMotion} from '../../src/belle/deerMotion.mjs';

const scene=new T.Scene();
const herd=makeHerd({scene,T,mergeGeometries,terrain:{height:()=>0}});
const doe=herd.group.children.filter(o=>o.isSkinnedMesh)[1];
const {position,color,skinIndex,skinWeight}=doe.geometry.attributes;
const legs=[];
for(const side of [-1,1])for(const front of [false,true]){
 const profile=legProfile(front,side),hip=new T.Bone(),lower=new T.Bone();
 hip.position.fromArray(profile.hip);
 legs.push({profile,hip,lower});
}
const clips={};
for(const [name,speed] of [['walk',1.1],['bound',5.4]]){
 const animal={s:1,legs,speed,stride:0,lastStride:0,gait:0};
 clips[name]=Array.from({length:121},(_,i)=>{
  animal.gait=i/120;
  const bob=poseLegs(animal);
  return [bob,...legs.map(({profile,hip,lower,roll,dx,dy})=>[
   hip.position.x-profile.hip[0]+dx,hip.position.y-profile.hip[1]+dy,hip.rotation.z,lower.rotation.z,roll
  ])];
 });
}
const names=['Body','Neck','Head'];
for(const {profile:p} of legs){
 const id=(p.front?'Fore':'Hind')+(p.side<0?'.L':'.R');
 names.push('Upper '+id,'Lower '+id);
}
const joints=doe.skeleton.bones.map((b,i)=>[names[i],doe.skeleton.bones.indexOf(b.parent),new T.Vector3().setFromMatrixPosition(doe.skeleton.boneInverses[i].clone().invert()).toArray()]);
for(const [i,{profile}] of legs.entries())joints.push(['Hoof '+names[4+i*2].slice(6),4+2*i,profile.ankle,profile.sole]);
const weights=Array.from({length:position.count},(_,i)=>{
 const id=skinIndex.getX(i);
 if(id>=4&&id%2===0&&position.getY(i)<.18){
  const k=(id-4)/2;
  const w=1-T.MathUtils.smoothstep(position.getY(i),.071,.158);
  return [[id,1-w],[11+k,w]];
 }
 return [0,1,2,3].map(j=>[skinIndex.getComponent(i,j),skinWeight.getComponent(i,j)]).filter(pair=>pair[1]>0);
});
process.stdout.write(JSON.stringify({positions:[...position.array],colors:[...color.array],triangles:[...doe.geometry.index.array],joints,weights,clips,cycles:Object.keys(deerMotion)}));
