import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from 'three';
import type {ParkMap} from './terrain.ts';
import {addWaterfrontSkyline,excludeWaterfrontSkylineSites,waterfrontSkylineSiteReceipts} from './waterfrontSkyline.ts';
import coastGuard from './coastGuardLayout.json' with {type:'json'};
import {dressDetroitSkyline} from './skylineMaterials.ts';

test('the Windsor backdrop leaves the conservatory and aquarium footprints open',()=>{
 const map:ParkMap=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8'));
 const root=addWaterfrontSkyline(new T.Scene(),map.landmarks);
 root.updateMatrixWorld(true);
 assert.equal(root.children.length,2);
 const ray=new T.Raycaster(),down=new T.Vector3(0,-1,0);
 for(const id of ['107310050','107227742']){
  const landmark=map.landmarks.find(l=>l.id===id)!;
  ray.set(new T.Vector3(landmark.x,100,landmark.z),down);
  assert.deepEqual(ray.intersectObject(root),[],landmark.name);
 }
 // Sample the interior of a retained mainland building as a positive control.
 const mesh=root.children[0] as T.Mesh,geo=mesh.geometry;
 const pts=geo.attributes.position;
 let hit=false;
 for(let i=0;i<pts.count;i+=3){
  const a=new T.Vector3().fromBufferAttribute(pts,i),b=new T.Vector3().fromBufferAttribute(pts,i+1),c=new T.Vector3().fromBufferAttribute(pts,i+2);
  if(a.y<=2||Math.max(Math.abs(a.y-b.y),Math.abs(a.y-c.y))>.01)continue;
  const center=a.add(b).add(c).multiplyScalar(1/3);center.y+=4;
  ray.set(center,down);hit=ray.intersectObject(root).length>0;if(hit)break;
 }
 assert(hit,'the south bank still has visible roofs');
});

test('the waterfront backdrop leaves the detailed Coast Guard station clear',()=>{
 const map:ParkMap=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8'));
 const root=addWaterfrontSkyline(new T.Scene(),map.landmarks);
 root.updateMatrixWorld(true);
 const [station]=waterfrontSkylineSiteReceipts(root,[coastGuard.buildingId])!;
 assert(station.known&&station.attached&&station.vertices===0);
 const ray=new T.Raycaster();
 const down=new T.Vector3(0,-1,0);
 for(const [x,z] of [[3386,731],[3426,736]]){
  ray.set(new T.Vector3(x,100,z),down);
  assert.equal(ray.intersectObject(root).length,0,'the skyline must leave the station facade and roof to the authored model');
 }
});

test('staging and rollback keep the two production footprints clear',()=>{
 const map:ParkMap=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8'));
 const ids=['107310050','107227742'];
 const root=addWaterfrontSkyline(new T.Scene(),map.landmarks);
 const read=()=>waterfrontSkylineSiteReceipts(root,ids)!;
 const before=read();
 assert(before.every(site=>site.known&&site.attached&&site.vertices===0&&site.exclusionOwned===false));
 assert.equal(waterfrontSkylineSiteReceipts(root,['unknown'])![0].known,false);
 const handle=excludeWaterfrontSkylineSites(root,ids);
 assert(handle.intact());
 assert(read().every(site=>site.known&&site.attached&&site.vertices===0&&site.exclusionOwned===true));
 handle.rollback();
 assert.deepEqual(read(),before);
});

test('live skyline veil shares a mutable horizon uniform without material rebuilds',()=>{
 const night={value:.2},horizon={enabled:{value:0},color:{value:new T.Color('#ffba77')}};
 const root=new T.Group(),legacyRoot=new T.Group();
 const make=(group:T.Group,name:string)=>{
  const mat=new T.MeshStandardMaterial();mat.name=name;
  group.add(new T.Mesh(new T.BoxGeometry(2,4,2),mat));return mat;
 };
 const glass=make(root,'Detroit reflective blue glass'),stone=make(root,'Detroit limestone');
 const legacy=make(legacyRoot,'Detroit reflective blue glass');
 dressDetroitSkyline(root,night,horizon);dressDetroitSkyline(legacyRoot,night);
 const compile=(m:T.MeshStandardMaterial)=>{
  const shader={vertexShader:T.ShaderLib.standard.vertexShader,fragmentShader:T.ShaderLib.standard.fragmentShader,uniforms:{}} as Parameters<T.Material['onBeforeCompile']>[0];
  m.onBeforeCompile(shader,{} as T.WebGLRenderer);return shader;
 };
 const a=compile(glass),b=compile(stone),c=compile(legacy);
 for(const shader of [a,b]){
  assert.equal(shader.uniforms.cityLiveHorizon,horizon.enabled);
  assert.equal(shader.uniforms.cityHorizonColor,horizon.color);
  assert.equal(shader.uniforms.cityNight,night);
  assert.match(shader.fragmentShader,/if\(cityLiveHorizon>\.5\)veilTint=cityHorizonColor/);
 }
 assert.equal(c.uniforms.cityLiveHorizon,undefined);
 assert.doesNotMatch(c.fragmentShader,/cityHorizonColor/);
 assert.notEqual(glass.customProgramCacheKey(),legacy.customProgramCacheKey());
 const version=glass.version;
 horizon.enabled.value=1;horizon.color.value.set('#182f52');
 assert.equal(a.uniforms.cityLiveHorizon.value,1);
 assert.equal(b.uniforms.cityHorizonColor.value.getHexString(),'182f52');
 assert.equal(glass.version,version);
 for(const group of [root,legacyRoot])group.traverse(o=>{if(o instanceof T.Mesh){o.geometry.dispose();(o.material as T.Material).dispose();}});
});

test('both banks share one facade atlas per sky, including loading and disposal',async t=>{
 const original=Object.getOwnPropertyDescriptor(globalThis,'document');
 Object.defineProperty(globalThis,'document',{configurable:true,value:{createElementNS(){}}});
 t.after(()=>{if(original)Object.defineProperty(globalThis,'document',original);else Reflect.deleteProperty(globalThis,'document');});
 const requests:{texture:T.Texture;ready:()=>void}[]=[];
 t.mock.method(T.TextureLoader.prototype,'load',(_url:string,loaded:()=>void)=>{
  const texture=new T.Texture();requests.push({texture,ready:loaded});return texture;
 });
 const dress=(night:{value:number})=>{
  const material=new T.MeshStandardMaterial({name:'Detroit limestone'});
  dressDetroitSkyline(new T.Mesh(new T.BoxGeometry(),material),night);
  const shader={...T.ShaderLib.standard,uniforms:{}} as Parameters<T.Material['onBeforeCompile']>[0];
  material.onBeforeCompile(shader,{} as T.WebGLRenderer);
  return shader.uniforms;
 };
 const night={value:0},detroit=dress(night),windsor=dress(night);
 assert.equal(requests.length,1);
 assert.equal(detroit.citySkin.value,windsor.citySkin.value);
 assert.equal(detroit.citySkinReady.value,0);
 assert.equal(requests[0].texture.colorSpace,T.SRGBColorSpace);
 assert.equal(requests[0].texture.anisotropy,4);
 requests[0].ready();
 assert.equal(windsor.citySkinReady.value,1);
 assert.equal(dress(night).citySkinReady.value,1);
 const other=dress({value:0});
 assert.notEqual(other.citySkin.value,detroit.citySkin.value);
 requests[0].texture.dispose();
 assert.equal(windsor.citySkinReady.value,0);
 const replacement=dress(night).citySkin.value;
 assert.notEqual(replacement,requests[0].texture);
 requests[0].texture.dispose();
 requests[0].ready();
 assert.equal(detroit.citySkinReady.value,0);
 assert.equal(dress(night).citySkin.value,replacement);
 assert.equal(requests.length,3);
});

test('the shipped Detroit skyline keeps all three mapped facades in one distant draw',async()=>{
 const {GLTFLoader}=await import('three/addons/loaders/GLTFLoader.js');
 const file=readFileSync(new URL('../../public/belle/detroit-skyline.glb',import.meta.url));
 const {scene}=await new GLTFLoader().parseAsync(Uint8Array.from(file).buffer,'');
 scene.name='Detroit skyline · Renaissance Center';
 const walls=scene.children.filter((o):o is T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>=>
  o instanceof T.Mesh&&/^Detroit (reflective blue glass|limestone|brick)$/.test(o.material.name));
 assert.equal(walls.length,3);
 const expected=walls.map(w=>w.geometry.clone().applyMatrix4(new T.Matrix4()));
 const original=walls.map(w=>w.geometry);
 let disposals=0;
 for(const g of original)g.addEventListener('dispose',()=>disposals++);
 dressDetroitSkyline(scene,{value:1});
 scene.updateMatrixWorld(true);
 const lod=scene.children.find((o):o is T.LOD=>o instanceof T.LOD)!;
 const near=lod.levels[0].object,far=lod.levels[1].object as T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>;
 const camera=new T.PerspectiveCamera();
 camera.position.set(-187,5,1491);camera.updateMatrixWorld();lod.update(camera);
 assert.ok(far.visible&&!near.visible&&far.material.vertexColors);
 assert.ok(far.matrixWorld.equals(new T.Matrix4()));
 const {position,normal,color}=far.geometry.attributes;
 let vertex=0,index=0;
 for(const [i,g] of expected.entries()){
  const count=g.attributes.position.count;
  assert.deepEqual(position.array.slice(vertex*3,(vertex+count)*3),g.attributes.position.array);
  assert.deepEqual(normal.array.slice(vertex*3,(vertex+count)*3),g.attributes.normal.array);
  const tint=Float32Array.from(walls[i].material.color.toArray());
  for(let j=vertex;j<vertex+count;j++)for(let k=0;k<3;k++)assert.equal(color.array[j*3+k],tint[k]);
  for(let j=0;j<g.index!.count;j++)assert.equal(far.geometry.index!.getX(index++),g.index!.getX(j)+vertex);
  vertex+=count;
 }
 assert.equal(vertex,position.count);assert.equal(index,far.geometry.index!.count);
 camera.position.copy(lod.position);camera.updateMatrixWorld();lod.update(camera);
 assert.ok(!far.visible&&near.visible&&walls.every(w=>w.parent===near));
 assert.ok(near.children.some(c=>c instanceof T.Mesh&&/silver/i.test(c.material.name)));
 assert.equal(disposals,0);
 assert.ok(walls.every((w,i)=>w.geometry===original[i]&&!w.geometry.hasAttribute('color')));
});

test('a transformed facade keeps its local positions while the distant batch uses world positions',()=>{
 const root=new T.Group();root.name='Detroit skyline';
 for(const name of ['Detroit brick','Detroit limestone','Detroit reflective blue glass','RenCen silver floor bands']){
  root.add(new T.Mesh(new T.BoxGeometry(2,2,2),new T.MeshStandardMaterial({name})));
 }
 const brick=root.children[0] as T.Mesh;
 brick.position.set(7,13,-5);brick.updateMatrixWorld();
 const expected=brick.geometry.clone().applyMatrix4(brick.matrixWorld).attributes.position;
 const local=brick.geometry.attributes.position.array.slice();
 dressDetroitSkyline(root,{value:0});
 const far=root.getObjectByName('Detroit atmospheric skyline') as T.Mesh;
 assert.deepEqual(far.geometry.attributes.position.array.slice(0,expected.count*3),expected.array);
 assert.deepEqual(brick.geometry.attributes.position.array,local);
});
