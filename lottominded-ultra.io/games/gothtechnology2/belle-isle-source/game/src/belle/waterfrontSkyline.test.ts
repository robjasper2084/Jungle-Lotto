import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from 'three';
import type {ParkMap} from './terrain.ts';
import {addWaterfrontSkyline,excludeWaterfrontSkylineSites,waterfrontSkylineSiteReceipts} from './waterfrontSkyline.ts';
import coastGuard from './coastGuardLayout.json' with {type:'json'};
import {dressDetroitSkyline} from './skylineMaterials.ts';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {addReferenceSkyline} from './referenceSkyline.ts';
import {addDetroitCenterCrown} from './detroitCenter.ts';
import {addDowntownLandmarks} from './downtownLandmarks.ts';
import {addRiverfront} from './riverfront.ts';
import reference from './referenceRoofs.json' with {type:'json'};

test('one reusable cylinder reproduces the complete mapped crown trim byte for byte',t=>{
 // Reference path builds a separate cylinder for every mapped roof edge.
 const parts:T.BufferGeometry[]=[],up=new T.Vector3(0,1,0);
 for(const roof of reference.roofs)for(let i=1;i<roof.points.length;i++){
  const point=(index:number)=>new T.Vector3(roof.points[index][0],roof.height+.3,roof.points[index][1]);
  const a=point(i-1),b=point(i),length=a.distanceTo(b);
  if(length<.01)continue;
  const q=new T.Quaternion().setFromUnitVectors(up,b.clone().sub(a).normalize());
  const matrix=new T.Matrix4().compose(a.add(b).multiplyScalar(.5),q,new T.Vector3(1,1,1));
  parts.push(new T.CylinderGeometry(.42,.42,length,4).applyMatrix4(matrix));
 }
 const expected=mergeGeometries(parts)!;
 parts.forEach(g=>g.dispose());
 const disposed=t.mock.method(T.CylinderGeometry.prototype,'dispose');
 const scene=new T.Scene();
 addReferenceSkyline(scene);
 assert.equal(scene.children.length,1);
 const mesh=scene.children[0] as T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>;
 t.after(()=>{expected.dispose();mesh.geometry.dispose();mesh.material.dispose();});
 assert.equal(mesh.name,'Mapped Renaissance Center crown trim');
 mesh.updateMatrixWorld();
 assert.ok(mesh.matrixWorld.equals(new T.Matrix4()));
 assert.deepEqual(mesh.geometry.groups,expected.groups);
 const compare=(a:T.BufferAttribute|T.InterleavedBufferAttribute,b:T.BufferAttribute|T.InterleavedBufferAttribute)=>{
  assert.equal(a.array.constructor,b.array.constructor);
  assert.equal(a.itemSize,b.itemSize);
  assert.deepEqual(new Uint8Array(a.array.buffer,a.array.byteOffset,a.array.byteLength),
                   new Uint8Array(b.array.buffer,b.array.byteOffset,b.array.byteLength));
 };
 for(const name of ['position','normal','uv'])compare(mesh.geometry.getAttribute(name),expected.getAttribute(name));
 compare(mesh.geometry.index!,expected.index!);
 assert.equal(disposed.mock.callCount(),1);
});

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

test('One Detroit Center keeps its mapped outline, neighbors and peak across the near and distant batches',async()=>{
 const {GLTFLoader}=await import('three/addons/loaders/GLTFLoader.js');
 const glb=readFileSync(new URL('../../public/belle/detroit-skyline.glb',import.meta.url));
 const {scene}=await new GLTFLoader().parseAsync(Uint8Array.from(glb).buffer,'');
 const walls=scene.children as T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>[];
 const stone=walls.find(mesh=>mesh.material.name==='Detroit limestone')!;
 const source=stone.geometry,material=stone.material,positions=source.attributes.position.array.slice();
 const others=walls.filter(m=>m!==stone).map(m=>[m,m.geometry] as const);
 const count=walls.length;
 const coords=(g:T.BufferGeometry,i:number)=>new T.Vector3().fromBufferAttribute(g.attributes.position,i);
 const rim:T.Vector2[]=[];
 for(let i=0;i<source.attributes.position.count;i++){
  const v=coords(source,i);
  if(Math.abs(v.y-186.9)<.01&&source.attributes.normal.getY(i)>.99)rim.push(new T.Vector2(v.x,v.z));
 }
 assert.equal(rim.length,18);
 const inside=(p:T.Vector3)=>{
  let inRing=false;
  for(let i=0,j=rim.length-1;i<rim.length;j=i++){
   const a=rim[i],b=rim[j];
   if((a.y>p.z)!==(b.y>p.z)&&p.x<(b.x-a.x)*(p.z-a.y)/(b.y-a.y)+a.x)inRing=!inRing;
  }
  return inRing;
 };
 scene.name='Windsor';
 assert.equal(addDetroitCenterCrown(scene),false);
 scene.name='Detroit skyline · Renaissance Center';
 stone.position.x=20;
 assert.equal(addDetroitCenterCrown(scene),false);
 stone.position.x=0;
 assert.equal(stone.geometry,source);
 assert.equal(addDetroitCenterCrown(scene),true);
 const refined=stone.geometry;
 assert.equal(addDetroitCenterCrown(scene),false);
 assert.equal(stone.geometry,refined);assert.equal(stone.material,material);
 assert.equal(walls.length,count);
 for(const [mesh,geometry] of others)assert.equal(mesh.geometry,geometry);
 assert.deepEqual(source.attributes.position.array,positions);
 assert.deepEqual(refined.index!.array.slice(0,source.index!.count),source.index!.array);
 assert.deepEqual(refined.attributes.normal.array.slice(0,positions.length),source.attributes.normal.array);
 let lowered=0;
 for(let i=0;i<source.attributes.position.count;i++){
  const old=coords(source,i),next=coords(refined,i);
  if(old.equals(next))continue;
  assert.equal(old.x,next.x);assert.equal(old.z,next.z);
  assert.ok(Math.abs(old.y-186.9)<.01&&rim.some(p=>p.x===old.x&&p.y===old.z));
  assert.equal(next.y,148.5);lowered++;
 }
 assert.equal(lowered,54);
 const peaks=new Set<string>();
 for(let i=source.attributes.position.count;i<refined.attributes.position.count;i++){
  const p=coords(refined,i);
  assert.ok(inside(p)&&p.y>=148.5&&p.y<=186.901,'outside the original envelope at '+p.toArray());
  if(p.y>186.89)peaks.add(p.x+','+p.z);
 }
 assert.equal(peaks.size,4);
 for(let i=source.index!.count;i<refined.index!.count;i+=3){
  const [a,b,c]=[0,1,2].map(k=>coords(refined,refined.index!.getX(i+k)));
  const geometric=b.sub(a).cross(c.sub(a)).normalize();
  for(let k=0;k<3;k++){
   const normal=new T.Vector3().fromBufferAttribute(refined.attributes.normal,refined.index!.getX(i+k));
   assert.ok(geometric.dot(normal)>.9999,'degenerate face or reversed winding');
  }
 }
 assert.equal((refined.index!.count-source.index!.count)/3,452);
 const batch=walls.filter(m=>/^Detroit (reflective blue glass|limestone|brick)$/.test(m.material.name));
 const offset=batch.slice(0,batch.indexOf(stone)).reduce((sum,m)=>sum+m.geometry.attributes.position.count,0);
 dressDetroitSkyline(scene,{value:1},undefined,true);
 const distant=scene.getObjectByName('Detroit atmospheric skyline') as T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>;
 assert.deepEqual(distant.geometry.attributes.position.array.slice(offset*3,(offset+refined.attributes.position.count)*3),refined.attributes.position.array);
 for(const surface of [stone.material,distant.material]){
  const shader={...T.ShaderLib.standard,uniforms:{}} as Parameters<T.Material['onBeforeCompile']>[0];
  surface.onBeforeCompile(shader,{} as T.WebGLRenderer);
  assert.equal(shader.uniforms.cityCenter.value,1);
 }
});

async function landmarkScene(){
 const {GLTFLoader}=await import('three/addons/loaders/GLTFLoader.js');
 const file=readFileSync(new URL('../../public/belle/detroit-skyline.glb',import.meta.url));
 const {scene}=await new GLTFLoader().parseAsync(Uint8Array.from(file).buffer,'');
 scene.name='Detroit skyline · Renaissance Center';
 const walls=scene.children.filter((o):o is T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>=>
  o instanceof T.Mesh&&/^Detroit (reflective blue glass|limestone|brick)$/.test(o.material.name));
 const stone=walls.find(m=>m.material.name==='Detroit limestone')!;
 assert.equal(addDetroitCenterCrown(scene),true);
 const brick=walls.find(m=>m.material.name==='Detroit brick')!;
 const glass=walls.find(m=>m.material.name==='Detroit reflective blue glass')!;
 return {scene,stone,brick,glass,walls};
}

test('downtown details reject transformed or unrecognized geometry without partial changes',async()=>{
 const {scene,walls,stone}=await landmarkScene();
 const before=walls.map(m=>m.geometry);
 const untouched=()=>{
  assert.equal(addDowntownLandmarks(scene),false);
  for(const [i,m] of walls.entries())assert.equal(m.geometry,before[i]);
 };
 scene.name='Windsor';untouched();scene.name='Detroit skyline';
 scene.position.z=1;untouched();scene.position.z=0;
 stone.rotation.y=.01;untouched();stone.rotation.y=0;
 const attr=stone.geometry.attributes.position;
 for(const vertex of [2270,13729,15012]){
  const y=attr.getY(vertex);
  attr.setY(vertex,y+1);untouched();attr.setY(vertex,y);
 }
 assert.equal(addDowntownLandmarks(scene),true);
 const refined=stone.geometry;
 assert.equal(addDowntownLandmarks(scene),false);
 assert.equal(stone.geometry,refined);
});

test('unknown tower or convention center shapes leave the affected block completely untouched',async()=>{
 for(const [name,index] of [['brick',31],['stone',4844],['stone',433],['glass',2625]] as const){
  const mapped=await landmarkScene();
  const {scene,walls,brick,stone,glass}=mapped;
  const attr=mapped[name].geometry.attributes.position;
  attr.setY(index,attr.getY(index)+1);
  const brickPosition=brick.geometry.attributes.position,stonePosition=stone.geometry.attributes.position;
  assert.equal(addDowntownLandmarks(scene),true);
  const historic=name==='brick'||index===4844;
  const codes=walls.flatMap(m=>Array.from(m.geometry.attributes.citySite.array));
  assert.ok(codes.includes(1)&&codes.includes(2)&&codes.includes(3));
  if(historic){
   assert.ok(!codes.some(t=>t>=8&&t<=14)&&codes.includes(17)&&codes.includes(30));
   assert.equal(brick.geometry.attributes.position,brickPosition);
   assert.deepEqual(stone.geometry.attributes.position.array.slice(0,stonePosition.array.length),stonePosition.array);
  }else{
   assert.ok(!codes.some(t=>t>=16)&&codes.includes(8)&&codes.includes(9));
   assert.ok(glass.geometry.attributes.citySite.array.every(t=>!t));
  }
 }
});

test('the final glass link must match before Huntington Place marks or emits any geometry',async()=>{
 const {stone,glass}=await landmarkScene();
 const xyz=new Float32Array(stone.geometry.attributes.position.array);
 const link=new Float32Array(glass.geometry.attributes.position.array);
 const ids=new Uint8Array(xyz.length/3),glassIds=new Uint8Array(link.length/3);
 const refuse=()=>{
  const original=glassIds.slice();
  assert.equal(addRiverfront(xyz,link,ids,glassIds,()=>assert.fail('partially emitted waterfront')),false);
  assert.ok(ids.every(id=>id===0));assert.deepEqual(glassIds,original);
 };
 const last=2709*3;
 for(const invalid of [Number.NaN,0]){
  const old=link[last];link[last]=invalid;refuse();link[last]=old;
 }
 glassIds[2709]=8;refuse();
});

test('mapped skyline preserves source buffers, neighbors and every face outside the two lowered roof decks',async()=>{
 const {scene,walls,stone,brick,glass}=await landmarkScene();
 const before=walls.map(m=>({mesh:m,original:m.geometry,copy:m.geometry.clone()}));
 const count=scene.children.length,flags=walls.map(m=>[m.material.uuid,m.castShadow,m.receiveShadow]);
 assert.equal(addDowntownLandmarks(scene),true);
 assert.equal(scene.children.length,count);
 assert.deepEqual(walls.map(m=>[m.material.uuid,m.castShadow,m.receiveShadow]),flags);
 for(const {mesh,original,copy} of before){
  const g=mesh.geometry,{position,normal,citySite}=g.attributes;
  const n=copy.attributes.position.count;
  assert.ok(!original.hasAttribute('citySite'));
  for(const key of ['position','normal'])assert.deepEqual(original.attributes[key].array,copy.attributes[key].array);
  assert.deepEqual(original.index!.array,copy.index!.array);
  assert.deepEqual(g.index!.array.slice(0,copy.index!.count),copy.index!.array);
  assert.deepEqual(normal.array.slice(0,3*n),copy.attributes.normal.array);
  assert.ok(citySite.array instanceof Uint8Array&&!citySite.normalized);
  assert.equal(position.count,citySite.count);assert.equal(normal.count,position.count);
  const expected=new Uint8Array(n);
  const xyz=copy.attributes.position.array;
  if(mesh===stone){
   expected.fill(1,2202,2282).fill(2,13701,13771).fill(3,14964,15064).fill(9,4818,4853);
   expected.fill(16,0,433).fill(17,433,608).fill(21,10758,10813).fill(21,10873,10918).fill(16,10918,10938);
   for(let i=4832;i<4853;i++)xyz[3*i+1]=111;
  }else{
   assert.equal(g.index,original.index);
   assert.equal(normal,original.attributes.normal);
   assert.equal(position.count,n);
   if(mesh===brick){
    expected.fill(8,20,40);
    for(let i=28;i<40;i++)xyz[3*i+1]=82.5;
   }else{
    assert.equal(mesh,glass);assert.equal(position,original.attributes.position);
    expected.fill(18,2625,2710);
   }
  }
  assert.deepEqual(position.array.slice(0,3*n),xyz);
  assert.deepEqual(citySite.array.slice(0,n),expected);
 }
});

test('the original downtown crowns and beacon remain bounded and all added faces have consistent tags and winding',async()=>{
 const {scene,walls,stone}=await landmarkScene();
 const source=stone.geometry,start=source.attributes.position.count;
 assert.equal(addDowntownLandmarks(scene),true);
 const {position,citySite}=stone.geometry.attributes;
 let lens=0,north=0,south=0,pole=0;
 for(let i=start;i<position.count;i++){
  const p=new T.Vector3().fromBufferAttribute(position,i),tag=citySite.getX(i);
  if(tag>7)continue;
  if(p.x< -3720){
   assert.ok(Math.hypot(p.x+3768.64,p.z-1840.12)<12&&p.y>=167.31&&p.y<204.69);
   if(tag===5){
    assert.ok(Math.abs(p.distanceTo(new T.Vector3(-3768.64,202.85,1840.12))-1.83)<.001);
    lens=Math.max(lens,p.y);
   }
  }else{
   const dx=p.x+3648.43,dz=p.z-1919.27,c=Math.cos(.53),s=Math.sin(.53);
   const x=c*dx-s*dz,z=s*dx+c*dz;
   assert.ok(Math.abs(x)<12.45&&Math.abs(z)<41.44&&(z< -20||z>27)&&p.y>122.94);
   if(tag===4)pole=Math.max(pole,p.y);
   else if(z<0)north=Math.max(north,p.y);
   else south=Math.max(south,p.y);
  }
 }
 assert.ok(Math.abs(lens-204.68)<.001&&Math.abs(pole-194.6)<.001);
 assert.deepEqual([north,south],[153,134]);
 const triangles=new Uint32Array(39);
 for(const mesh of walls){
  const {index,attributes:{position,normal,citySite}}=mesh.geometry;
  assert.ok(position.array.every(Number.isFinite)&&normal.array.every(Number.isFinite));
  assert.equal(index!.count%3,0);
  for(let i=0;i<index!.count;i+=3){
   const a=index!.getX(i),b=index!.getX(i+1),c=index!.getX(i+2);
   assert.ok(a<position.count&&b<position.count&&c<position.count,'out-of-bounds element');
   const tag=citySite.getX(a);
   assert.ok(tag===citySite.getX(b)&&tag===citySite.getX(c),'mixed landmark triangle');
   if(mesh!==stone||i<source.index!.count)continue;
   assert.ok(tag>0&&tag!==15&&tag<triangles.length);
   triangles[tag]++;
   const [p,q,r]=[a,b,c].map(j=>new T.Vector3().fromBufferAttribute(position,j));
   const n=q.sub(p).cross(r.sub(p)).normalize();
   for(const j of [a,b,c]){
    const v=new T.Vector3().fromBufferAttribute(normal,j);
    assert.ok(Math.abs(v.length()-1)<.0001&&n.dot(v)>.9999,'invalid face normal at site '+tag+' index '+i);
   }
  }
 }
 assert.equal(triangles.slice(1,8).reduce((a,b)=>a+b),996);
 assert.deepEqual(Array.from(triangles.slice(8,15)),[40,10,240,244,72,12,12]);
 for(let id=18;id<=35;id++)assert.ok(triangles[id]>0,'missing riverfront detail '+id);
 assert.ok(triangles.slice(16).reduce((a,b)=>a+b)<13500);
});

test('David Stott setbacks and Book Tower copper roof stay inside the mapped outlines at the original heights',async()=>{
 const {scene,stone}=await landmarkScene();
 const first=stone.geometry.attributes.position.count;
 assert.ok(addDowntownLandmarks(scene));
 const {position,citySite}=stone.geometry.attributes;
 const steps=new Set<number>(),ridge=new Set<number>();
 let stottPeak=0,bookPeak=0;
 for(let i=first;i<position.count;i++){
  const tag=citySite.getX(i);
  if(tag<8||tag>14)continue;
  const stott=tag===8||tag===10;
  const dx=position.getX(i)+(stott?3849.27:4097.02),dz=position.getZ(i)-(stott?1599.12:1480.64);
  const angle=stott?.5484:.00315,c=Math.cos(angle),s=Math.sin(angle);
  const x=c*dx-s*dz,z=s*dx+c*dz,h=position.getY(i);
  if(stott){
   assert.ok(Math.abs(x)<13.77&&Math.abs(z)<10.66&&h>=82.5);
   if(tag===8)steps.add(h);
   stottPeak=Math.max(stottPeak,h);
  }else{
   assert.ok(Math.abs(x)<17.24&&Math.abs(z)<10.51&&h>=111);
   if(h>146.77){
    assert.equal(tag,12);
    assert.ok(Math.abs(z)<.001&&Math.abs(Math.abs(x)-10.25)<.001);
    ridge.add(Math.sign(x));
   }
   bookPeak=Math.max(bookPeak,h);
  }
 }
 assert.deepEqual([...steps].sort((a,b)=>a-b),[82.5,100,114,123.5,Math.fround(134.22)]);
 assert.equal(ridge.size,2);
 assert.equal(stottPeak,Math.fround(135.1));assert.equal(bookPeak,Math.fround(146.78));
});

test('Huntington Place lantern stays centered over the mapped ballroom and the promenade meets the seawall',async()=>{
 const {scene,stone}=await landmarkScene();
 const first=stone.geometry.attributes.position.count;
 assert.ok(addDowntownLandmarks(scene));
 const {position,citySite,normal}=stone.geometry.attributes;
 const rim=new Set<string>(),quay=new Set<string>(),walk=new Set<string>();
 for(let i=first;i<position.count;i++){
  const tag=citySite.getX(i);
  if(tag<16)continue;
  const x=position.getX(i),y=position.getY(i),z=position.getZ(i);
  assert.ok(x>=-4501&&x<=-2600&&z>=1900&&z<=2701&&y>=-1.26&&y<=43);
  const key=x+','+z;
  if(tag===19&&y>30.34){
   assert.ok(Math.abs(Math.hypot(x+3733.91,z-2288.25)-11.2)<.001);
   assert.equal(y,Math.fround(30.35));rim.add(key);
  }
  if(tag===30&&y>0)quay.add(key);
  if(tag===31){
   assert.equal(y,Math.fround(2.18));assert.ok(normal.getY(i)>.9999);
   walk.add(key);
  }
 }
 assert.equal(rim.size,35);
 assert.ok(quay.size>20);
 for(const key of quay)assert.ok(walk.has(key),'gap at '+key);
});

test('both skyline detail levels retain the same landmark IDs, shader and night control',async()=>{
 const {scene,walls,stone,glass}=await landmarkScene();
 const copy=(mesh:T.Mesh)=>new Float32Array(mesh.geometry.attributes.position.array);
 const xyz=copy(stone),glassXYZ=copy(glass);
 let riverTriangles=0;
 assert.ok(addRiverfront(xyz,glassXYZ,new Uint8Array(xyz.length/3),new Uint8Array(glassXYZ.length/3),
  (_id,_a,_b,_c,d)=>{riverTriangles+=d?2:1;}));
 const night={value:.6},sites=addDowntownLandmarks(scene);
 assert.ok(sites);
 dressDetroitSkyline(scene,night,undefined,true,sites);
 const lod=scene.children.find((child):child is T.LOD=>child instanceof T.LOD)!;
 const distant=lod.levels[1].object as T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>;
 assert.equal(distant.name,'Detroit atmospheric skyline');
 assert.equal(distant.geometry.groups.length,0);
 assert.equal(distant.geometry.index!.count/3,12693+630+riverTriangles);
 const far=distant.geometry.attributes.citySite;
 let offset=0,element=0;
 for(const mesh of walls){
  const a=mesh.geometry.attributes.citySite;
  assert.deepEqual(far.array.slice(offset,offset+a.count),a.array);
  assert.deepEqual(distant.geometry.attributes.position.array.slice(offset*3,(offset+a.count)*3),mesh.geometry.attributes.position.array);
  for(const value of mesh.geometry.index!.array)assert.equal(distant.geometry.index!.getX(element++),value+offset);
  offset+=a.count;
 }
 assert.equal(offset,far.count);assert.equal(element,distant.geometry.index!.count);
 for(const mesh of [...walls,distant]){
  const shader={...T.ShaderLib.standard,uniforms:{}} as Parameters<T.Material['onBeforeCompile']>[0];
  mesh.material.onBeforeCompile(shader,{} as T.WebGLRenderer);
  assert.equal(shader.uniforms.cityNight,night);
  assert.equal(shader.uniforms.cityCenter.value,1);
  assert.match(shader.vertexShader,/cityLandmark=projectLandmark/);
  assert.match(shader.fragmentShader,/siteGlow\+interior\*siteWindows/);
  assert.match(mesh.material.customProgramCacheKey(),/-sites/);
 }
});
