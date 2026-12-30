import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {prepareArmoredSkin} from './armoredSkinning.ts';
import {ContactVertices} from '../../runtime/ride-core/src/contactVertices.ts';

test('crash probes retain exact native world positions as the posed bones and morph weight change',()=>{
 const geometry=new T.BufferGeometry();
 geometry.setAttribute('position',new T.Float32BufferAttribute([1,0,0,0,1,0,0,0,1],3));
 geometry.setAttribute('skinIndex',new T.Uint16BufferAttribute([0,1,0,0,1,0,0,0,0,1,0,0],4));
 geometry.setAttribute('skinWeight',new T.Float32BufferAttribute([.625,.375,0,0,1,0,0,0,.25,.75,0,0],4));
 geometry.morphTargetsRelative=true;
 geometry.morphAttributes.position=[new T.Float32BufferAttribute([.2,0,0,0,.2,0,0,0,.2],3)];
 const root=new T.Group(),mesh=new T.SkinnedMesh(geometry),hip=new T.Bone(),leg=new T.Bone();
 root.add(mesh);mesh.add(hip);hip.add(leg);leg.position.y=-.6;root.updateMatrixWorld(true);
 mesh.bind(new T.Skeleton([hip,leg]));
 mesh.skeleton.computeBoneTexture();
 const texture=mesh.skeleton.boneTexture!,initialVersion=texture.version;
 const probes=new ContactVertices(),expected=new T.Vector3(),actual=new T.Vector3();
 for(const frame of [0,1,2,3]){
  root.position.set(610+frame,8,1080-frame);
  hip.rotation.y=frame*.21;leg.rotation.x=-frame*.4;mesh.morphTargetInfluences![0]=frame*.18;
  root.updateMatrixWorld(true);probes.setMesh(mesh);
  for(const index of [0,1,2,0]){
   mesh.getVertexPosition(index,expected).applyMatrix4(mesh.matrixWorld);
   assert.deepEqual(probes.point(index,actual).toArray(),expected.toArray());
  }
 }
 assert.equal(texture.version,initialVersion);
 const native=mesh.getVertexPosition;
 mesh.getVertexPosition=function(...args){return native.apply(this,args);};
 probes.setMesh(mesh);
 assert.equal(texture.version,initialVersion+1);
 mesh.skeleton.dispose();
});

test('armored color and directional shadows read the same weighted pose and preserve material ownership',()=>{
 const scene=new T.Group(),armor=new T.Group();armor.name='Armored_Rider_Surface';scene.add(armor);
 const color=new T.MeshStandardMaterial(),mesh=new T.SkinnedMesh(new T.BufferGeometry(),color);
 color.onBeforeCompile=shader=>{shader.vertexShader='// authored finish\n'+shader.vertexShader;};
 armor.add(mesh);
 prepareArmoredSkin(scene);const depth=mesh.customDepthMaterial;assert(depth instanceof T.MeshDepthMaterial);
 assert.equal(mesh.material,color);assert.equal(mesh.customDistanceMaterial,undefined);
 prepareArmoredSkin(scene);assert.equal(mesh.customDepthMaterial,depth);
 for(const [material,lib] of [[color,T.ShaderLib.standard],[depth,T.ShaderLib.depth]] as const){
  const shader={vertexShader:lib.vertexShader,fragmentShader:lib.fragmentShader} as Parameters<T.Material['onBeforeCompile']>[0];
  material.onBeforeCompile(shader,{} as T.WebGLRenderer);
  if(material===color)assert(shader.vertexShader.includes('// authored finish'));
  for(const slot of ['y','z','w'])assert(shader.vertexShader.includes('if (skinWeight.'+slot+' != 0.0)'));
  assert(shader.vertexShader.includes('bindMatrixInverse * (belleSkin * skinVertex)'));
  assert.equal(shader.fragmentShader,lib.fragmentShader);
 }
 let disposed=0;depth.addEventListener('dispose',()=>disposed++);
 color.dispose();assert.equal(disposed,1);assert.equal(mesh.customDepthMaterial,undefined);mesh.removeFromParent();
 const other=new T.SkinnedMesh(new T.BufferGeometry(),new T.MeshStandardMaterial());
 const custom=new T.MeshDepthMaterial();other.customDepthMaterial=custom;armor.add(other);
 prepareArmoredSkin(scene);assert.equal(other.customDepthMaterial,custom);
 mesh.geometry.dispose();other.material.dispose();other.geometry.dispose();custom.dispose();
});

test('packed rider probes retain live weight edits and fall back to custom attribute readers',()=>{
 const geometry=new T.BufferGeometry();
 geometry.setAttribute('position',new T.Float32BufferAttribute([.25,-.4,1],3));
 geometry.setAttribute('skinIndex',new T.Uint8BufferAttribute([0,1,0,0],4));
 const weights=new T.Float32BufferAttribute([.625,.375,0,0],4);
 geometry.setAttribute('skinWeight',weights);
 const mesh=new T.SkinnedMesh(geometry),a=new T.Bone(),b=new T.Bone();
 mesh.add(a);a.add(b);mesh.updateMatrixWorld(true);mesh.bind(new T.Skeleton([a,b]));
 b.position.y=.51;a.rotation.x=.6;mesh.position.set(41,2,613);mesh.updateMatrixWorld(true);
 const probes=new ContactVertices();
 const compare=()=>{
  const expected=mesh.getVertexPosition(0,new T.Vector3()).applyMatrix4(mesh.matrixWorld);
  assert.deepEqual(probes.point(0,new T.Vector3()).toArray(),expected.toArray());
 };
 probes.setMesh(mesh);compare();
 weights.setXYZW(0,.25,.75,0,0);compare();
 const position=geometry.getAttribute('position');
 position.getX=()=>5;
 probes.setMesh(mesh);compare();
 mesh.skeleton.dispose();
});
