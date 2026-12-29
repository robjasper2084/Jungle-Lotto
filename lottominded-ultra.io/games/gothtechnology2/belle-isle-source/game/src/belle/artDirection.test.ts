import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import type {SkySettings} from './skyModel.ts';
import * as T from 'three';
import {ART_STYLE_IDS,ART_DIRECTIONS,DEFAULT_ART_STYLE,normalizeArtStyle,artStyleSkyPreset} from './artDirection.ts';
test('four selectable looks and safe default for corrupt local storage',()=>{
 assert.deepEqual(ART_STYLE_IDS,['authentic','golden','noir','detroit2084']);
 for(const id of ART_STYLE_IDS)assert.equal(normalizeArtStyle(id),id);
 for(const x of [null,undefined,'',{},false,'unknown','__proto__'])assert.equal(normalizeArtStyle(x),DEFAULT_ART_STYLE);
});
test('bounded environmental grade and unchanged graphic settings',()=>{
 for(const id of ART_STYLE_IDS){
  const look=ART_DIRECTIONS[id],v=artStyleSkyPreset(id);
  assert(Number.isFinite(v.hour)&&v.hour>=0&&v.hour<24);
  assert.equal(v.cycle,false);
  assert(['changing','clear','wispy','scattered','layered','overcast'].includes(v.clouds));
  assert.deepEqual(Object.keys(v).sort(),['clouds','cycle','hour']);
  for(const key of ['mix','fogMix','reflectionMix'] as const)assert(look[key]>=0&&look[key]<=.6);
  for(const key of ['ambientScale','sunScale','hazeScale','environmentScale'] as const)assert(look[key]>=.85&&look[key]<=1.15);
  assert(look.roadWetness>=0&&look.roadWetness<=.55);
  for(const color of Object.values(look.palette))assert.match(color,/^#[0-9a-f]{6}$/i);
 }
 assert.equal(ART_DIRECTIONS.authentic.mix,0);assert.equal(ART_DIRECTIONS.authentic.hazeScale,1);
});
test('settings HTML includes accessible four-style control',()=>{
 const html=readFileSync(new URL('../../index.html',import.meta.url),'utf8');
 assert.match(html,/<select id="art-style"/);
 for(const id of ART_STYLE_IDS)assert(html.includes('<option value="'+id+'">'));
 assert.match(html,/Visual atmosphere/);
});

test('actual style control selects local palette and preserves host sky when disabled',async()=>{
 const {connectSkySettings}=await import('./skySettings.ts');
 const names=['sky-hour','sky-clock','sky-cycle','sky-speed','sky-clouds','sky-preset','art-style'];
 const controls=Object.fromEntries(names.map(id=>[id,{id,value:'',checked:false,disabled:false,onchange:null as null|(()=>void),oninput:null as null|(()=>void)}])) as Record<string,any>;
 const options:{value:string;textContent:string}[]=[];
 Object.assign(controls['sky-preset'],{querySelector:()=>options.find(x=>x.value==='17.55')??null,append:(x:{value:string;textContent:string})=>options.push(x)});
 const inserted:any[]=[];
 const hourLabel={before:(element:unknown)=>inserted.push(element)};
 Object.assign(controls['sky-hour'],{closest:(selector:string)=>selector==='label'?hourLabel:null});
 const createElement=(tag:string)=>({tagName:tag.toUpperCase(),value:'',textContent:'',attributes:{} as Record<string,string>,children:[] as unknown[],
  setAttribute(name:string,value:string){this.attributes[name]=String(value);},append(child:unknown){this.children.push(child);}});
 let state:SkySettings={hour:12,cycle:true,dayMinutes:60,clouds:'overcast'};
 let style:'authentic'|'golden'|'noir'|'detroit2084'='authentic',changes=0;
 const fake={
  get settings(){return {...state};},get hour(){return state.hour;},
  get artStyle(){return style;},
  configure(next:Partial<typeof state>){state={...state,...next};changes++;},
  setArtStyle(next:typeof style,applyTime=true){style=next;if(applyTime){const preset=artStyleSkyPreset(next);state={...state,...preset};}}
 };
 const prev=Object.getOwnPropertyDescriptor(globalThis,'document');
 const body={dataset:{} as Record<string,string>};
 Object.defineProperty(globalThis,'document',{configurable:true,value:{body,activeElement:null,getElementById:(id:string)=>controls[id]??null,createElement}});
 try{
  connectSkySettings(fake);
  assert.equal(inserted.length,1);assert.equal(inserted[0].tagName,'LABEL');
  const date=inserted[0].children[0];assert.equal(date.id,'sky-date');assert.equal(date.type,'date');
  assert.equal(date.attributes['aria-label'],'Star chart date in Detroit');
  assert.equal(changes,0);assert.equal(body.dataset.artStyle,'authentic');
  controls['art-style'].value='golden';controls['art-style'].onchange();
  assert.equal(body.dataset.artStyle,'golden');assert.equal(state.hour,17.55);assert.equal(state.clouds,'wispy');assert.equal(state.cycle,false);
  controls['sky-cycle'].disabled=true;
  controls['art-style'].value='noir';controls['art-style'].onchange();
  assert.equal(body.dataset.artStyle,'noir');assert.equal(state.hour,17.55);assert.equal(state.clouds,'wispy');
 }finally{if(prev)Object.defineProperty(globalThis,'document',prev);else delete(globalThis as any).document;}
});

test('asphalt keeps original texture allocation and one live road-wetness uniform',async()=>{
 const {finishAsphalt}=await import('./surfaceFinish.ts'),{ART_ROAD_WETNESS}=await import('./artDirection.ts');
 const m=new T.MeshStandardMaterial();finishAsphalt(m);
 const shader={vertexShader:T.ShaderLib.standard.vertexShader,fragmentShader:T.ShaderLib.standard.fragmentShader,uniforms:{}} as Parameters<T.Material['onBeforeCompile']>[0];
 m.onBeforeCompile(shader,{} as T.WebGLRenderer);
 assert.equal(shader.uniforms.belleArtRoadWetness,ART_ROAD_WETNESS);
 assert.match(shader.fragmentShader,/roughnessFactor=mix\(roughnessFactor,.36,clamp\(belleArtRoadWetness/);
 assert.equal(m.map,null);assert.equal(m.normalMap,null);m.dispose();
});

test('cinematic rider retains existing authored PBR materials and mesh geometry',async()=>{
 const T=await import('three');
 const {cinematicRider}=await import('./referenceActors.ts');
 const root=new T.Group(),g=new T.BoxGeometry(),m=new T.MeshStandardMaterial({roughness:.61,metalness:.25});
 const mesh=new T.Mesh(g,m);mesh.name='Armored rider suit';root.add(mesh);
 const result=cinematicRider(root);
 assert.equal(result.meshes,1);assert.equal(result.addedOutlines,0);
 assert.equal(mesh.geometry,g);assert.equal(mesh.material,m);
 assert.equal(m.roughness,.61);assert.equal(m.metalness,.25);
 assert.deepEqual(root.children,[mesh]);g.dispose();m.dispose();
});

test('Live Earth controls keep the Detroit clock independent of station weather and respect host priority',async()=>{
 const {connectSkySettings}=await import('./skySettings.ts');
 class Control{
  id='';style={cssText:''};checked=false;disabled=false;textContent='';href='';onchange?:()=>void;
  attributes=new Map<string,string>();contents:(Control|string)[]=[];
  setAttribute(k:string,v:string){this.attributes.set(k,v);}
  append(...items:(Control|string)[]){this.contents.push(...items);}
  closest(){return {before(){}};}
  querySelector(){return {};}
 }
 const nodes=new Map<string,Control>(),panel=new Control();
 for(const id of ['sky-hour','sky-clock','sky-cycle','sky-speed','sky-clouds','sky-preset'])nodes.set(id,new Control());
 const props=['document','location'].map(name=>[name,Object.getOwnPropertyDescriptor(globalThis,name)] as const);
 Object.defineProperty(globalThis,'document',{configurable:true,value:{
  getElementById:(id:string)=>nodes.get(id),createElement:()=>new Control(),
  querySelector:(name:string)=>name==='.sky-settings'?panel:null
 }});
 Object.defineProperty(globalThis,'location',{configurable:true,value:{href:'https://example.invalid/'}});
 try{
  const sky={
   settings:{hour:12,cycle:true,dayMinutes:60,clouds:'overcast'} as SkySettings,hour:12,configure(){},
   liveEarthSelected:false,liveTimeBlocked:false,liveWeatherRequested:true,liveEarthStatus:'Waiting',
   setLiveEarth(enabled:boolean){this.liveEarthSelected=enabled;},
   setLiveWeather(enabled:boolean){this.liveWeatherRequested=enabled;}
  };
  const refresh=connectSkySettings(sky);
  const [timeLabel,timeNote,weatherLabel,weatherNote,source]=(panel.contents[0] as Control).contents as Control[];
  const time=timeLabel.contents[0] as Control,weather=weatherLabel.contents[0] as Control;
  assert.equal(time.attributes.get('aria-describedby'),timeNote.id);
  assert.equal(weather.attributes.get('aria-describedby'),weatherNote.id);
  assert.equal(weatherNote.attributes.get('role'),'status');
  assert.equal(source.href,'https://www.weather.gov/');
  assert.equal(weather.disabled,true);
  time.checked=true;time.onchange!();
  assert.equal(sky.liveEarthSelected,true);assert.equal(weather.disabled,false);assert.equal(weather.checked,true);
  weather.checked=false;weather.onchange!();assert.equal(sky.liveWeatherRequested,false);
  assert.equal(sky.liveEarthSelected,true);assert.equal(weatherNote.textContent,'Using manual weather.');
  weather.checked=true;weather.onchange!();assert.equal(sky.liveWeatherRequested,true);
  sky.liveTimeBlocked=true;refresh();
  assert.equal(time.disabled,true);assert.equal(weather.disabled,true);
  assert.equal(timeNote.textContent,'Room sky takes priority.');
  weather.checked=false;weather.onchange!();assert.equal(sky.liveWeatherRequested,true);
 }finally{for(const [name,prior] of props){if(prior)Object.defineProperty(globalThis,name,prior);else Reflect.deleteProperty(globalThis,name);}}
});
