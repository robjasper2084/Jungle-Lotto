import {test} from 'node:test';
import assert from 'node:assert/strict';
import {surfaceKind} from './realisticMaterialRules.ts';
import {setUltraSurfaceQuality,ultraSurfaceUniform} from './ultraSurfacePolicy.ts';
test('exact marina hull/canvas finishes avoid concrete without changing unrelated architecture',()=>{
 assert.equal(surfaceKind('DYC navy hull','DYC_moored_boats_DYC_navy_hull'),'paint');
 assert.equal(surfaceKind('DYC marine canvas','DYC_moored_boats_DYC_marine_canvas'),'cloth');
 assert.equal(surfaceKind('DYC blue grey window glass','DYC marina'),null);
 assert.equal(surfaceKind('DYC yacht fiberglass','DYC marina'),null);
 assert.equal(surfaceKind('DYC limestone trim','DYC exterior'),'limestone');
 assert.equal(surfaceKind('navy hull mural','Concrete wall'),'concrete');
});
import * as T from 'three';
import {prepareCanopyCoverage} from './canopyCoverage.ts';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {applyRealisticMaterials,loadRealisticMaterials} from './realisticMaterials.ts';
import {WebGLUniforms} from 'three/src/renderers/webgl/WebGLUniforms.js';
import {StaticPaletteBatch} from './staticPaletteBatch.ts';

test('all world skins match their recorded bytes and bounded runtime dimensions',async()=>{
 const base=new URL('../../public/belle/skins/',import.meta.url);
 const provenance=JSON.parse(await readFile(new URL('PROVENANCE.json',base),'utf8')).worldRefresh20261114;
 assert.equal(provenance.sources.length,29);assert.equal(provenance.outputs.length,57);
 assert.equal(new Set(provenance.outputs.map((o:{file:string})=>o.file)).size,57);
 let total=0;
 for(const output of provenance.outputs){
  const data=await readFile(new URL(output.file,base));total+=data.length;
  assert.equal(data.toString('ascii',0,4),'RIFF');assert.equal(data.toString('ascii',8,12),'WEBP');
  assert.equal(createHash('sha256').update(data).digest('hex'),output.sha256,output.file);
  let size:number[]|undefined;
  for(let offset=12;offset+8<data.length;){const type=data.toString('ascii',offset,offset+4),n=data.readUInt32LE(offset+4),p=offset+8;
   if(type==='VP8 '){size=[data.readUInt16LE(p+6)&0x3fff,data.readUInt16LE(p+8)&0x3fff];break;}
   if(type==='VP8L'){const bits=data.readUInt32LE(p+1);size=[(bits&0x3fff)+1,((bits>>>14)&0x3fff)+1];break;}
   if(type==='VP8X'){size=[data.readUIntLE(p+4,3)+1,data.readUIntLE(p+7,3)+1];break;}
   offset=p+n+(n%2);
  }
  const expected=output.file.endsWith('-color.webp')?1024:512;assert.deepEqual(size,[expected,expected],output.file);
 }
 assert.equal(total,provenance.runtimeBytes);assert(total<16*1024*1024,'World surface download budget');
});

test('surface treatment preserves optical surfaces, the readable plate and controllable lights',()=>{
 for(const name of ['Running_Light_Blue','Brake_Light_Red','Michigan_Blue','Plate_White','Cinema_Lens_Coating','Cinema_Monitor_Blue','Conservatory clear panes','Aquarium tank glazing','Aquarium mosaic floor','Aquarium illuminated habitat']){
  assert.equal(surfaceKind(name,'',.5),null,name);
 }
});
test('marine surfaces keep live instruments and navigation optics while receiving the correct skin',()=>{
 for(const name of ['Nav_Port','Nav_Starboard','Cockpit_Display','Hydro reactive display','Reactive instrument surface','Hydro canopy glazing','Smoked windscreen'])assert.equal(surfaceKind(name,'boat'),null,name);
 for(const [name,kind] of [['Hydro racing red','paint'],['Hydro graphite composite','graphite'],['Charcoal marine upholstery','leather'],['Hydro cockpit charcoal','rubber'],['Hydro titanium','metal'],['Golf green turf','grass'],['Golf bunker sand','sand'],['Golf flag cloth','cloth'],['Giant slide woven cloth','cloth']])assert.equal(surfaceKind(name,''),kind,name);
});
test('actor details remain distinct from architecture and road finishes',()=>{
 assert.equal(surfaceKind('Material_0','Boerboel'),'fur');
 assert.equal(surfaceKind('Higgsfield_Hero_PBR','Hero_Head'),'skin');
 assert.equal(surfaceKind('Higgsfield_Hero_PBR','Hero_Body'),'cloth');
 assert.equal(surfaceKind('Skin_Grip_Rubber','Camera'),'rubber');
 assert.equal(surfaceKind('Island asphalt','Joined island pavement'),'asphalt');
 assert.equal(surfaceKind('Weathered red brick','Casino'),'brick');
 assert.equal(surfaceKind('PH Bark Brown 02','Nearby maple'),'bark');
});
test('CORLEO keeps authored optics and applies distinct rider and chassis finishes',()=>{
 for(const name of ['CR_DisplayPrintedLabels','CR_DisplayLime','CR_DisplayDigits','CR_InstrumentAmber','CR_InstrumentCyan','CR_Headlamp','CR_RearLamp','Pilot_Visor','Pilot_Accent_Light'])assert.equal(surfaceKind(name,'CORLEO',.7),null,name);
 for(const [name,kind] of [['CR_GraphiteCeramic','graphite'],['CR_OchreSaddle','leather'],['CR_HoofRubber','rubber'],['Pilot_Boot_Sole','rubber'],['Pilot_Fabric','cloth'],['Pilot_FlexPanels','cloth'],['Pilot_Armor','paint'],['Pilot_Helmet','paint'],['Pilot_Accent','paint'],['CR_LimeAccent','paint'],['Pilot_Hardware','metal']])assert.equal(surfaceKind(name,'CORLEO'),kind,name);
});
test('new skins distinguish natural materials and retain optical glazing',()=>{
 for(const [name,kind]of [['Monument white marble','marble'],['Monument aged bronze','bronze'],['Aquarium exterior copper roof','copper'],['Aquarium jade glazed tile','ceramic'],['Station white painted cladding','paint'],['Fishing cork handle','cork'],['Fishing rod graphite','graphite'],['Freshwater fish scales','scales'],['Pigeon ash feathers','feather'],['Climbing rope','rope'],['Black seat leather','leather']])assert.equal(surfaceKind(name,''),kind,name);
 assert.equal(surfaceKind('Station reflective glazing',''),null);
});


test('near river and lagoons cannot receive the fallback concrete finish',()=>{
 for(const object of ['Detroit River rolling waves','Detroit River distant water','Lagoon · Lake Okonoka','Lagoon · Blue Heron','Koi pond · clear surface']){
  // applyRealisticMaterials passes context+' '+object.name, including a leading space.
  for(const label of [object,' '+object,object+' '])for(const metalness of [0,.035,.08,.5])assert.equal(surfaceKind('',label,metalness),null,label);
 }
 // Nearby architecture and the submerged gravel are not optical water.
 assert.equal(surfaceKind('Concrete','Lagoon bridge'), 'concrete');
 assert.equal(surfaceKind('','Koi pond gravel bed'),'gravel');
 assert.equal(surfaceKind('Weathered red brick','Riverfront building'),'brick');
});


test('canopy coverage preserves atlases and composes the original material hook once',()=>{
 for(const far of [false,true]){
  const map=new T.Texture(),material=far?new T.MeshBasicMaterial({map,alphaTest:.35}):new T.MeshStandardMaterial({map,alphaTest:.45});
  let calls=0;material.onBeforeCompile=s=>{calls++;s.fragmentShader='// original leaf shader\n'+s.fragmentShader;};material.customProgramCacheKey=()=> 'original-atlas';
  prepareCanopyCoverage(material,far);
  // A second source instance may normalize the shared atlas cutoff again.
  material.alphaTest=.45;prepareCanopyCoverage(material,far);
  assert.equal(material.map,map);assert.equal(material.transparent,false);assert.equal(material.depthWrite,true);assert.equal(material.alphaToCoverage,true);assert.equal(material.alphaTest,far?.25:.12);
  const lib=far?T.ShaderLib.basic:T.ShaderLib.standard;const shader={vertexShader:lib.vertexShader,fragmentShader:lib.fragmentShader,uniforms:{}} as Parameters<T.Material['onBeforeCompile']>[0];
  material.onBeforeCompile(shader,{} as T.WebGLRenderer);
  assert.equal(calls,1);assert(shader.fragmentShader.includes('// original leaf shader'));
  assert.equal((shader.fragmentShader.match(/float belleAutumn=/g)||[]).length,1);
  assert(shader.fragmentShader.includes('#include <alphatest_fragment>'));
  assert.equal((shader.fragmentShader.match(/texture2D/g)||[]).length,(lib.fragmentShader.match(/texture2D/g)||[]).length);
  assert.equal(material.customProgramCacheKey(),'original-atlas|belle-canopy-coverage-v3');
  material.dispose();map.dispose();
 }
});
test('canopy color fails closed on an incompatible shader instead of silently dropping texture work',()=>{
 const material=new T.MeshStandardMaterial();prepareCanopyCoverage(material);
 assert.throws(()=>material.onBeforeCompile({vertexShader:'',fragmentShader:'void main(){}',uniforms:{}} as Parameters<T.Material['onBeforeCompile']>[0],{} as T.WebGLRenderer),/original map shader missing/);
 material.dispose();
});

test('all four surface combinations share shader source while retaining their own material inputs and authored hook',async t=>{
 const loaded=new Map<string,T.Texture>(),uploaded:T.Texture[]=[];
 const renderer={capabilities:{getMaxAnisotropy:()=>8},initTexture:(texture:T.Texture)=>uploaded.push(texture)} as unknown as T.WebGLRenderer;
 const loader=t.mock.method(T.TextureLoader.prototype,'loadAsync',async(url:string)=>{
  const texture=new T.Texture({width:1,height:1});texture.name=url;loaded.set(url,texture);return texture;
 });
 await loadRealisticMaterials(renderer);loader.mock.restore();
 assert.equal(loaded.size,57);assert.equal(new Set(uploaded).size,57);

 const source=new T.MeshStandardMaterial({color:0x427856,metalness:.12,side:T.DoubleSide});
 const atlas=new T.Texture(),normalMap=new T.Texture();source.map=atlas;source.normalMap=normalMap;
 source.defines={AUTHORED_SURFACE:1};source.customProgramCacheKey=()=>'authored-surface-v7';
 // Keep the existing r185 clone contract. Its define reset is a separate,
 // pre-existing edge; this shader-variant change does not repair that behavior.
 const baselineClone=source.clone(),expectedDefines={...baselineClone.defines};baselineClone.dispose();
 const authoredUniform={value:17};let authoredCalls=0;
 source.onBeforeCompile=shader=>{authoredCalls++;shader.uniforms.authored=authoredUniform;shader.fragmentShader='// retained authored finish\n'+shader.fragmentShader;};
 const root=new T.Group(),planes=new T.PlaneGeometry(1,1).rotateX(-Math.PI/2),solid=new T.BoxGeometry(1,1,1);
 const cases=[
  {kind:'wood',planar:true,profile:[1,.50,.01]},
  {kind:'wood',planar:false,profile:[1,.50,.01]},
  {kind:'rubber',planar:true,profile:[9,0,.002]},
  {kind:'rubber',planar:false,profile:[9,0,.002]},
 ];
 const meshes=cases.map(row=>{const mesh=new T.Mesh(row.planar?planes:solid,source);mesh.name=row.kind+' surface';root.add(mesh);return mesh;});
 const duplicate=new T.Mesh(planes,source);duplicate.name='wood surface';root.add(duplicate);
 const created=applyRealisticMaterials(root);
 assert.equal(created.length,4);assert.equal(new Set(meshes.map(mesh=>mesh.material)).size,4);
 assert.equal(duplicate.material,meshes[0].material,'identical kind and projection can retain their material clone');
 assert.deepEqual(applyRealisticMaterials(root),[],'dressing remains idempotent');
 const compile=(material:T.MeshStandardMaterial)=>{
  const shader={vertexShader:T.ShaderLib.standard.vertexShader,fragmentShader:T.ShaderLib.standard.fragmentShader,uniforms:{}} as Parameters<T.Material['onBeforeCompile']>[0];
  material.onBeforeCompile(shader,renderer);return shader;
 };
 const shaders=meshes.map(mesh=>compile(mesh.material));
 const ultra=ultraSurfaceUniform(renderer);
 assert.equal(ultra.value,0);
 for(const shader of shaders){assert.equal(shader.uniforms.belleUltraSurface,ultra);assert.equal(shader.uniforms.skinPolish.value,0);}
 const versions=meshes.map(mesh=>mesh.material.version);
 setUltraSurfaceQuality(renderer,true);
 assert.equal(ultra.value,1);assert.equal(ultraSurfaceUniform({}).value,0);
 setUltraSurfaceQuality(renderer,false);assert.equal(ultra.value,0);
 assert.deepEqual(meshes.map(mesh=>mesh.material.version),versions,'mode changes do not invalidate shader programs');
 assert.equal(authoredCalls,4,'each material prepares its own uniform bindings even with a common program');
 assert.equal(new Set(shaders.map(shader=>shader.vertexShader)).size,1);
 assert.equal(new Set(shaders.map(shader=>shader.fragmentShader)).size,1);
 assert.equal(new Set(meshes.map(mesh=>mesh.material.customProgramCacheKey())).size,1);
 assert.equal(meshes[0].material.customProgramCacheKey(),'authored-surface-v7-higgsfield-surface-v5');
 for(let i=0;i<cases.length;i++){
  const row=cases[i],material=meshes[i].material,shader=shaders[i];
  assert.deepEqual(shader.uniforms.skinProfile.value.toArray(),row.profile);
  assert.equal(shader.uniforms.skinPlanar.value,row.planar);
  assert.equal(shader.uniforms.skinColor.value,loaded.get('./belle/skins/'+row.kind+'-color.webp'));
  assert.equal(shader.uniforms.skinDetail.value,loaded.get('./belle/skins/'+row.kind+'-detail.webp'));
  assert.equal(shader.uniforms.authored,authoredUniform);
  assert.equal(material.userData.realisticSurface,row.kind);
  assert.equal(material.userData.realisticProfile,row.kind+(row.planar?'|planar':'|triplanar'));
  assert.equal(material.map,atlas);assert.equal(material.normalMap,normalMap);assert.equal(material.side,source.side);
  assert.deepEqual(material.defines,expectedDefines);assert(material.color.equals(source.color));assert.equal(material.metalness,source.metalness);
 }
 assert.equal(source.customProgramCacheKey(),'authored-surface-v7');assert.equal(source.version,0);
 assert.deepEqual(source.defines,{AUTHORED_SURFACE:1});
 assert.equal(source.map,atlas);assert.equal(source.normalMap,normalMap);

 await t.test('the pinned Three uniform uploader switches every material through one cached program without stale projection, pigment or textures',()=>{
  const active=[{name:'skinColor',size:1,type:0x8b5e},{name:'skinDetail',size:1,type:0x8b5e},
   {name:'skinProfile',size:1,type:0x8b51},{name:'skinPlanar',size:1,type:0x8b56}];
  const state=new Map<string,number|number[]>(),bound=new Map<number,T.Texture>();let nextUnit=0;
  const gl={ACTIVE_UNIFORMS:0x8b86,getProgramParameter:()=>active.length,getActiveUniform:(_:unknown,i:number)=>active[i],getUniformLocation:(_:unknown,name:string)=>name,
   uniform1i:(name:string,value:number)=>state.set(name,Number(value)),uniform3f:(name:string,x:number,y:number,z:number)=>state.set(name,[x,y,z])};
  const textures={allocateTextureUnit:()=>nextUnit++,setTexture2D:(texture:T.Texture,unit:number)=>bound.set(unit,texture)};
  // The public type declarations omit seq/upload. Exercise the installed r185
  // implementation and its per-program value cache, not a mock uploader.
  const Uniforms=WebGLUniforms as unknown as {new(gl:unknown,program:unknown):{seq:unknown[]};upload:(gl:unknown,seq:unknown[],values:Record<string,T.IUniform>,textures:unknown)=>void};
  const programUniforms=new Uniforms(gl,{});
  for(const i of [0,1,2,3,0,3,2,1,0]){
   nextUnit=0;bound.clear();Uniforms.upload(gl,programUniforms.seq,shaders[i].uniforms,textures);
   assert.deepEqual(state.get('skinProfile'),cases[i].profile,'material '+i+' profile');
   assert.equal(state.get('skinPlanar'),Number(cases[i].planar),'material '+i+' projection');
   assert.equal(bound.get(Number(state.get('skinColor'))),loaded.get('./belle/skins/'+cases[i].kind+'-color.webp'));
   assert.equal(bound.get(Number(state.get('skinDetail'))),loaded.get('./belle/skins/'+cases[i].kind+'-detail.webp'));
  }
 });

 await t.test('uniform objects are per compilation and changing one cannot contaminate a sibling or recompiled material',()=>{
  shaders[0].uniforms.skinPlanar.value=false;shaders[0].uniforms.skinProfile.value.set(77,88,99);
  assert.equal(shaders[2].uniforms.skinPlanar.value,true);assert.deepEqual(shaders[1].uniforms.skinProfile.value.toArray(),cases[1].profile);
  const again=compile(meshes[0].material);
  assert.equal(again.uniforms.skinPlanar.value,true);assert.deepEqual(again.uniforms.skinProfile.value.toArray(),cases[0].profile);
  assert.notEqual(again.uniforms.skinProfile,shaders[0].uniforms.skinProfile);assert.notEqual(again.uniforms.skinPlanar,shaders[0].uniforms.skinPlanar);
  assert.equal(again.uniforms.skinColor.value,shaders[0].uniforms.skinColor.value,'only immutable texture inputs are shared');
 });
 await t.test('palette batching separates same-kind projection uniforms while keeping one shader and the original geometry, transforms and visibility',()=>{
  const scene=new T.Scene(),base=new T.MeshStandardMaterial({color:0x74543d});
  const sources=[true,false,true,false].map((planar,i)=>{
   const mesh=new T.Mesh(planar?planes:solid,base);mesh.name='wood palette '+i;
   mesh.position.set(i*3,2,i);mesh.castShadow=mesh.receiveShadow=true;scene.add(mesh);return mesh;
  });
  const decorated=applyRealisticMaterials(scene);assert.equal(decorated.length,2);
  const sourceGeometry=sources.map(mesh=>mesh.geometry),sourceMaterial=sources.map(mesh=>mesh.material);
  const geometryBefore=[planes,solid].map(geometry=>({position:Array.from(geometry.attributes.position.array),normal:Array.from(geometry.attributes.normal.array),uv:Array.from(geometry.attributes.uv.array),index:Array.from(geometry.index!.array)}));
  scene.updateMatrixWorld(true);const transforms=sources.map(mesh=>mesh.matrixWorld.clone());
  const batch=new StaticPaletteBatch(sources);scene.add(batch.root);
  assert.deepEqual(batch.stats,{sourceDraws:4,batches:2});
  const batches=batch.root.children as T.BatchedMesh[];
  const batchShaders=batches.map(mesh=>compile(mesh.material as T.MeshStandardMaterial));
  assert.deepEqual(batchShaders.map(shader=>shader.uniforms.skinPlanar.value),[true,false]);
  assert.equal(batchShaders[0].vertexShader,batchShaders[1].vertexShader);
  assert.equal(batchShaders[0].fragmentShader,batchShaders[1].fragmentShader);
  assert.equal((batches[0].material as T.Material).customProgramCacheKey(),(batches[1].material as T.Material).customProgramCacheKey());
  assert.deepEqual(batchShaders[0].uniforms.skinProfile.value.toArray(),[1,.5,.01]);
  assert.deepEqual(batchShaders[1].uniforms.skinProfile.value.toArray(),[1,.5,.01]);
  for(let group=0;group<2;group++){
   assert.equal(batches[group].perObjectFrustumCulled,true);assert.equal(batches[group].castShadow,true);assert.equal(batches[group].receiveShadow,true);
   for(let instance=0;instance<2;instance++)assert.deepEqual(batches[group].getMatrixAt(instance,new T.Matrix4()),transforms[group+instance*2]);
  }
  sources[2].visible=false;batch.beginView();
  assert.deepEqual(batches.map(mesh=>[mesh.getVisibleAt(0),mesh.getVisibleAt(1)]),[[true,false],[true,true]]);
  assert(sources.every(mesh=>!mesh.visible));batch.endView();
  assert.deepEqual(sources.map(mesh=>mesh.visible),[true,true,false,true]);
  batch.dispose();
  for(let i=0;i<sources.length;i++){
   assert.equal(sources[i].geometry,sourceGeometry[i]);assert.equal(sources[i].material,sourceMaterial[i]);
   assert.equal(sources[i].parent,scene);assert.deepEqual(sources[i].matrixWorld,transforms[i]);
  }
  assert.deepEqual([planes,solid].map(geometry=>({position:Array.from(geometry.attributes.position.array),normal:Array.from(geometry.attributes.normal.array),uv:Array.from(geometry.attributes.uv.array),index:Array.from(geometry.index!.array)})),geometryBefore);
  for(const material of decorated)material.dispose();base.dispose();
 });
 for(const material of created)material.dispose();source.dispose();atlas.dispose();normalMap.dispose();planes.dispose();solid.dispose();
 for(const texture of loaded.values())texture.dispose();
});

test('Ultra surface uniform is renderer-local and persists through tier transitions',()=>{
 const a={},b={},first=ultraSurfaceUniform(a);
 assert.equal(first.value,0);
 setUltraSurfaceQuality(a,true);setUltraSurfaceQuality(a,true);
 assert.equal(first.value,1);assert.equal(ultraSurfaceUniform(a),first);
 assert.equal(ultraSurfaceUniform(b).value,0);
 setUltraSurfaceQuality(a,false);assert.equal(first.value,0);
 assert.equal(ultraSurfaceUniform(undefined).value,0);
});

import {UltraArchitectureTextures,compressedColorBytes,validateUltraColor,ultraColorBudget,ultraColorSupported,configureUltraCompression} from './ultraArchitectureTextures.ts';
test('touch Ultra avoids oversized BC7 only when a detected sRGB DXT destination is available',()=>{
 for(const coarse of [false,true])for(const dxtSupported of [false,true])for(const srgb of [false,true]){
  const formats={bptcSupported:true,dxtSupported};
  configureUltraCompression(formats,coarse,srgb);
  assert.deepEqual(formats,{bptcSupported:!(coarse&&dxtSupported&&srgb),dxtSupported});
 }
});
test('optional architecture colors reuse the existing uniform and restore the exact High textures',async()=>{
 const originals=[new T.Texture(),new T.Texture(),new T.Texture()];
 const kinds=['concrete','limestone','brick'] as const;
 const loaded:T.Texture[]=[],prepared:T.Texture[]=[],disposed:T.Texture[]=[];
 const tier=new UltraArchitectureTextures(async()=>{const t=new T.Texture();t.addEventListener('dispose',()=>disposed.push(t));loaded.push(t);return t;},async t=>{prepared.push(t);});
 const bindings=kinds.map((k,i)=>tier.bind(k,originals[i]));
 assert.equal(tier.bind('concrete',originals[0]),bindings[0]);
 assert.deepEqual(bindings.map(b=>b.value),originals);assert.equal(loaded.length,0);
 const first=tier.enable();assert.equal(tier.enable(),first);
 await first;assert.deepEqual(loaded,prepared);assert.deepEqual(bindings.map(b=>b.value),loaded);
 assert.equal(tier.bind('brick',originals[2]).value,loaded[2]);
 assert.equal(tier.bind('wood',originals[0]).value,originals[0]);
 await tier.enable();assert.equal(loaded.length,3);
 tier.disable();assert.deepEqual(bindings.map(b=>b.value),originals);assert.deepEqual(disposed,loaded);
 assert.deepEqual(tier.stats,{enabled:false,resident:[],pending:false});
});
test('failed or cancelled Ultra texture preparation cannot publish partial colors',async()=>{
 const base=new T.Texture();let release!: (t:T.Texture)=>void;
 const late=new T.Texture();let disposed=0;late.addEventListener('dispose',()=>disposed++);
 const tier=new UltraArchitectureTextures(()=>new Promise(resolve=>{release=resolve;}),async()=>{});
 const binding=tier.bind('concrete',base);const task=tier.enable();tier.disable();release(late);await task;
 assert.equal(binding.value,base);assert.equal(disposed,1);assert.deepEqual(tier.stats.resident,[]);
 const first=new T.Texture();first.addEventListener('dispose',()=>disposed++);
 const failure=new UltraArchitectureTextures(async kind=>{if(kind==='limestone')throw Error('decode');return first;},async()=>{});
 const fallback=failure.bind('concrete',base);await assert.rejects(failure.enable(),/decode/);
 assert.equal(fallback.value,base);assert.equal(disposed,2);assert.deepEqual(failure.stats.resident,[]);
});

test('rapid Ultra off/on serializes the cancelled preparation lane',async()=>{
 const base=new T.Texture();const ready:T.Texture[]=[];let release!:(t:T.Texture)=>void,started=0;
 const tier=new UltraArchitectureTextures(async()=>{started++;if(started===1)return await new Promise<T.Texture>(resolve=>{release=resolve;});const texture=new T.Texture();ready.push(texture);return texture;},async()=>{});
 const binding=tier.bind('concrete',base),old=tier.enable();tier.disable();const next=tier.enable();assert.equal(started,1);assert.equal(binding.value,base);
 release(new T.Texture());await old;await next;assert.equal(started,4);assert.equal(binding.value,ready[0]);tier.disable();assert.equal(binding.value,base);
});

test('Ultra accepts only complete 4K GPU-compressed mip chains and accounts for actual GPU bytes',()=>{
 const mips=Array.from({length:13},(_,i)=>{const size=Math.max(1,4096>>i);return {width:size,height:size,data:new Uint8Array(Math.ceil(size/4)**2*8)};});
 const texture=new T.CompressedTexture(mips,4096,4096,T.RGB_ETC2_Format);
 const bytes=validateUltraColor(texture);
 assert.equal(bytes,11184824);assert.equal(compressedColorBytes(texture),bytes);
 assert(bytes*3<ultraColorBudget(true));assert.equal(ultraColorBudget(true),48*1024*1024);
 assert.throws(()=>validateUltraColor(new T.Texture()),/GPU-compressed/);
 const missing=new T.CompressedTexture(mips.slice(0,12),4096,4096,T.RGB_ETC2_Format);
 assert.throws(()=>validateUltraColor(missing),/complete mips/);
 texture.dispose();missing.dispose();
});
test('4K admission is GPU capability based, not desktop-only, and rejects unsupported destinations',()=>{
 const renderer=(maxTextureSize:number,extension:string)=>({capabilities:{maxTextureSize},extensions:{has:(name:string)=>name===extension}} as unknown as T.WebGLRenderer);
 assert.equal(ultraColorSupported(renderer(4096,'WEBGL_compressed_texture_etc')),true);
 assert.equal(ultraColorSupported(renderer(2048,'WEBGL_compressed_texture_etc')),false);
 assert.equal(ultraColorSupported(renderer(8192,'WEBGL_compressed_texture_astc')),false);
});

test('native desktop Metal skips only the unused colour channels, with no shader or quality changes',async t=>{
 const original=Object.getOwnPropertyDescriptor(globalThis,'matchMedia');
 t.after(()=>{if(original)Object.defineProperty(globalThis,'matchMedia',original);else Reflect.deleteProperty(globalThis,'matchMedia');});
 const metal='ANGLE (Apple, ANGLE Metal Renderer: Apple M3, Unspecified Version)';
 const loaded=new Map<string,T.Texture>();
 t.mock.method(T.TextureLoader.prototype,'loadAsync',async(url:string)=>{
  const texture=new T.Texture({width:1024,height:1024});texture.name=url;loaded.set(url,texture);return texture;
 });
 async function load(label:string,gpu:string|null){
  const api=await import(new URL('./realisticMaterials.ts?'+label,import.meta.url).href) as typeof import('./realisticMaterials.ts');
  const uploads=new Set<T.Texture>();let queries=0;
  const gl={getExtension:()=>({UNMASKED_RENDERER_WEBGL:0x9246}),getParameter:(p:number)=>{
   queries++;assert.equal(p,0x9246);if(gpu===null)throw Error('GPU description blocked');return gpu;
  }};
  const renderer={capabilities:{getMaxAnisotropy:()=>8},getContext:()=>gl,initTexture:(texture:T.Texture)=>uploads.add(texture)} as unknown as T.WebGLRenderer;
  loaded.clear();await api.loadRealisticMaterials(renderer);await api.loadRealisticMaterials(renderer);
  assert.equal(loaded.size,57);assert.equal(queries,1);
  const textures=new Map(loaded);
  t.after(()=>{for(const texture of textures.values())texture.dispose();});
  function compile(name:string){
   const mesh=new T.Mesh(new T.BoxGeometry(),new T.MeshStandardMaterial({name}));
   const source=mesh.material;api.applyRealisticMaterials(mesh);
   const shader={uniforms:{},vertexShader:T.ShaderLib.standard.vertexShader,fragmentShader:T.ShaderLib.standard.fragmentShader} as Parameters<T.Material['onBeforeCompile']>[0];
   mesh.material.onBeforeCompile(shader,renderer);
   const key=mesh.material.customProgramCacheKey();
   source.dispose();mesh.material.dispose();mesh.geometry.dispose();
   return {...shader,key};
  }
  return {renderer,uploads,textures,compile,queries:()=>queries};
 }
 Object.defineProperty(globalThis,'matchMedia',{configurable:true,value:()=>({matches:false})});
 const baseline=await load('software',metal+' SwiftShader');
 assert.equal(baseline.uploads.size,57);
 assert.equal((await load('unknown',null)).uploads.size,57);
 const native=await load('metal',metal);
 assert.equal(native.uploads.size,44);
 for(const [url,texture] of native.textures)if(!url.endsWith('-color.webp'))assert(native.uploads.has(texture),url);
 const families=[...native.textures.keys()].filter(u=>u.endsWith('-detail.webp')).map(u=>u.split('/').at(-1)!.split('-')[0]);
 const aliases:Record<string,string>={skin:'skin hand',fur:'deer fur',scales:'fish scales',roof:'roof tile'};
 const unused=new Set<string>();
 for(const ultra of [false,true,false]){
  setUltraSurfaceQuality(native.renderer,ultra);
  for(const kind of families){
   const name=aliases[kind]??kind;assert.equal(surfaceKind(name,''),kind);
   const source=baseline.compile(name),live=native.compile(name),u=live.uniforms;
   assert.equal(live.key,source.key);assert.equal(live.vertexShader,source.vertexShader);assert.equal(live.fragmentShader,source.fragmentShader);
   assert.deepEqual(u.skinProfile.value,source.uniforms.skinProfile.value);assert.equal(u.belleUltraSurface.value,Number(ultra));
   const detail=native.textures.get('./belle/skins/'+kind+'-detail.webp')!,color=native.textures.get('./belle/skins/'+kind+'-color.webp')!;
   const pigment=u.skinProfile.value.y>0;
   if(!pigment)unused.add(kind);
   assert.equal(native.uploads.has(color),pigment,kind);
   assert.equal(u.skinDetail.value,detail);assert.equal(u.skinColor.value,pigment?color:detail);
  }
 }
 assert.equal(unused.size,13);
 const field=native.compile('Ballfield infield sand').uniforms;
 assert.equal(field.skinProfile.value.y,.25);assert(native.uploads.has(field.skinColor.value));
 assert.equal(native.compile('Ballfield infield rubber tire').uniforms.skinColor.value,native.textures.get('./belle/skins/rubber-color.webp'));
 assert.equal(native.queries(),1);
});
