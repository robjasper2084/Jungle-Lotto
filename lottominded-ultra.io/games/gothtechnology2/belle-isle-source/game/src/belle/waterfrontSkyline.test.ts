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
 return {scene,stone,walls};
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

test('the three mapped sites keep all source faces and neighbors and add only bounded roof details',async()=>{
 const {scene,walls,stone}=await landmarkScene();
 const original=stone.geometry,source=original.clone(),count=scene.children.length;
 const other=walls.filter(m=>m!==stone).map(m=>[m,m.geometry] as const);
 const flags=walls.map(m=>[m.material.uuid,m.castShadow,m.receiveShadow]);
 assert.equal(addDowntownLandmarks(scene),true);
 assert.equal(scene.children.length,count);
 assert.deepEqual(walls.map(m=>[m.material.uuid,m.castShadow,m.receiveShadow]),flags);
 for(const [mesh,prior] of other){
  assert.equal(mesh.geometry.attributes.position,prior.attributes.position);
  assert.equal(mesh.geometry.attributes.normal,prior.attributes.normal);
  assert.equal(mesh.geometry.index,prior.index);
  assert.ok(!prior.hasAttribute('citySite')&&mesh.geometry.attributes.citySite.array.every(t=>!t));
 }
 const detailed=stone.geometry,{position,normal,citySite}=detailed.attributes;
 const start=source.attributes.position.count;
 for(const key of ['position','normal']){
  const a=source.attributes[key].array;
  assert.deepEqual(original.attributes[key].array,a);
  assert.deepEqual(detailed.attributes[key].array.slice(0,a.length),a);
 }
 assert.deepEqual(detailed.index!.array.slice(0,source.index!.count),source.index!.array);
 assert.equal((detailed.index!.count-source.index!.count)/3,996);
 assert.equal(original.hasAttribute('citySite'),false);
 assert.ok(citySite.array instanceof Uint8Array&&!citySite.normalized);
 for(let i=0;i<start;i++){
  const expected=i>=2202&&i<2282?1:i>=13701&&i<13771?2:i>=14964&&i<15064?3:0;
  assert.equal(citySite.getX(i),expected);
 }
 let lens=0,north=0,south=0,pole=0;
 for(let i=start;i<position.count;i++){
  const p=new T.Vector3().fromBufferAttribute(position,i),tag=citySite.getX(i);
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
 for(let i=0;i<detailed.index!.count;i+=3){
  const ids=[0,1,2].map(k=>detailed.index!.getX(i+k));
  assert.ok(ids.every(j=>citySite.getX(j)===citySite.getX(ids[0])),'mixed landmark triangle');
  if(i<source.index!.count)continue;
  const [a,b,c]=ids.map(j=>new T.Vector3().fromBufferAttribute(position,j));
  const n=b.sub(a).cross(c.sub(a)).normalize();
  for(const j of ids)assert.ok(n.dot(new T.Vector3().fromBufferAttribute(normal,j))>.9999,'invalid face normal');
 }
});

test('both skyline detail levels retain the same landmark IDs, shader and night control',async()=>{
 const {scene,walls}=await landmarkScene();
 const night={value:.6},sites=addDowntownLandmarks(scene);
 assert.ok(sites);
 dressDetroitSkyline(scene,night,undefined,true,sites);
 const lod=scene.children.find((child):child is T.LOD=>child instanceof T.LOD)!;
 const distant=lod.levels[1].object as T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>;
 assert.equal(distant.name,'Detroit atmospheric skyline');
 assert.equal(distant.geometry.groups.length,0);
 assert.equal(distant.geometry.index!.count/3,12693);
 const far=distant.geometry.attributes.citySite;
 let offset=0;
 for(const mesh of walls){
  const a=mesh.geometry.attributes.citySite;
  assert.deepEqual(far.array.slice(offset,offset+a.count),a.array);
  offset+=a.count;
 }
 assert.equal(offset,far.count);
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
