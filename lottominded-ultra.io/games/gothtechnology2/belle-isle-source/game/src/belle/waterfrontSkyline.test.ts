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
