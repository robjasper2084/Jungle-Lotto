import * as T from 'three';
import {galleryContent} from './serengetiVenue.ts';

// Scene 02 • Original studio tour. Blender's 24 linear camera keys, in
// metres, XYZ Euler radians and mm focal length. Never tween across cuts.
const shots=[
 ["Jefferson",1,68,[1.926016569,-17.068799973,3.96239996,1.605093718,8e-09,-0.28128612,26.0],[5.025585175,-7.010399818,1.828799963,1.657657385,1.3e-08,-0.144714251,26.0]],
 ["Enter",69,156,[5.225939751,-3.96239996,1.645920038,1.590750694,3e-09,-0.06563855,21.0],[5.65169239,2.514600039,1.645920038,1.608840942,2.3e-08,0.243088409,21.0]],
 ["Gallery",157,240,[5.474526882,0.746760011,1.621536016,1.609091043,-1.7e-08,0.149663731,20.0],[5.65839529,0.993647993,1.551432014,1.62411046,-9e-09,0.191738889,20.0]],
 ["Bar",241,324,[7.728077412,7.208519936,1.652016044,1.563776731,3e-09,-0.674628377,21.0],[7.911946297,7.455408096,1.581912041,1.577634931,3e-08,-0.676794112,21.0]],
 ["Dinner",325,408,[6.603522778,17.922239304,1.706879973,1.497558594,1.32e-07,2.450225115,23.0],[6.754933834,17.675352097,1.63677597,1.507217765,1.18e-07,2.408429861,23.0]],
 ["Service",409,492,[8.6533041,24.993600845,1.524000049,1.570796371,-8e-09,0.07697165,22.0],[8.837173462,25.240488052,1.453896046,1.58809185,2e-09,0.126909539,22.0]],
 ["Kitchen",493,576,[8.591655731,30.083759308,1.996440053,1.433745027,-9.7e-08,-0.899660885,24.0],[8.775524139,30.330648422,1.92633605,1.438695908,4.1e-08,-0.913327396,24.0]],
 ["Green stage",577,660,[5.589038372,6.940296173,6.644639969,1.525891423,-3e-09,2.926794291,21.0],[5.740449905,6.693408012,6.574535847,1.53927803,-1.7e-08,2.882640123,21.0]],
 ["Podcast",661,744,[9.520091057,5.257800102,6.394703865,1.493026733,1.07e-07,3.07595396,24.0],[9.671502113,5.010911942,6.32460022,1.510433912,-9.7e-08,3.019707441,24.0]],
 ["Edit suite",745,828,[3.040127039,13.002767563,6.62330389,1.363889456,0.0,0.020844061,21.0],[3.223995686,13.249655724,6.553199768,1.371527553,1e-09,0.0941303,21.0]],
 ["Cellar",829,912,[6.415912628,16.459199905,-1.554479957,1.532036543,-3.3e-08,2.701826572,23.0],[6.567323685,16.212312698,-1.62458396,1.541290283,3.8e-08,2.666827917,23.0]],
 ["Salon",913,996,[8.926570892,15.239999771,-1.493520021,1.514801383,4.2e-08,-2.731899023,22.0],[9.077981949,14.99311161,-1.563624024,1.524265289,-7.1e-08,-2.739017487,22.0]],
] as const;
const fps=24,total=996,metresPerFoot=.3048,aspect=1440/900;
type Action=['Door'|'Window',[number,number,number],number];
type Batch=[string,number,number,number];
type Pivot={kind:string;node:T.Group;base:number;travel:number};
export function studioPose(frame:number){
 const shot=shots.find(s=>frame<=s[2])??shots[shots.length-1];
 const [name,first,last,a,b]=shot;
 const t=T.MathUtils.clamp((frame-first)/(last-first),0,1);
 const [x,y,z,rx,ry,rz,lens]=a.map((v,i)=>v+(b[i]-v)*t);
 // All 57 F-curves use the same keyed fraction of the per-object travel.
 const ramp=(i:number,j:number)=>T.MathUtils.clamp((frame-i)/(j-i),0,1);
 const open=ramp(42,75)-ramp(230,267)+ramp(540,577)-ramp(725,765);
 return {name,first,x,y,z,rx,ry,rz,lens,open};
}

async function studioScene(pack:Blob,renderer:T.WebGLRenderer){
 // galleryContent authenticates the entire pack before it is decompressed.
 // Its data spans are fixed to that digest. Read only assets and JSON strings.
 if(pack.size!==17920691)throw Error('Incompatible gallery pack');
 const value=async(a:number,b:number)=>JSON.parse(await pack.slice(a,b).text());
 const [,actions]=await value(883791,954753) as [unknown,Record<string,Action>];
 const batches=await value(954762,978171) as Batch[];
 const scene=new T.Scene(),pivots=new Map<string,Pivot>();
 for(const [id,[kind,[x,y,z],travel]] of Object.entries(actions)){
  const node=new T.Group();node.name=id;
  node.position.set(x+y*.065733,y,z);
  scene.add(node);pivots.set(id,{node,kind,base:z,travel});
 }
 async function geometry(){
  const raw=atob(await pack.slice(2737138,11745594).text());
  const bytes=new Uint8Array(raw.length);
  for(let i=0;i<bytes.length;i++)bytes[i]=raw.charCodeAt(i);
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
 }
 const uniforms:Record<string,T.IUniform>={evening:{value:.16},exposure:{value:1.02},mirror:{value:1}};
 async function textures(){
  const sources=await value(11749069,17902442) as Record<string,string>;
  const loader=new T.TextureLoader();
  await Promise.all(Object.entries(sources).map(async([id,url])=>{
   const map=await loader.loadAsync(url);
   if(id==='texBake'){map.flipY=false;map.generateMipmaps=false;map.minFilter=T.LinearFilter;}
   else if(id==='texWorld')map.flipY=false;
   else if(id!=='texSign'){
    map.wrapS=map.wrapT=T.RepeatWrapping;
    map.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());
   }
   uniforms[id]={value:map};
  }));
 }
 const [buf,vertexShader,fragmentShader,skyVertex,skyFragment]=await Promise.all([
  geometry(),value(17903028,17903494),value(17903510,17909362),
  value(17909663,17909873),value(17909889,17910325),textures()
 ]);
 // Keep the venue's baked illumination, room reflections, signage and art.
 const params={uniforms,vertexShader,fragmentShader,side:T.DoubleSide,glslVersion:T.GLSL3} as const;
 const solid=new T.RawShaderMaterial(params);
 const glass=new T.RawShaderMaterial({...params,transparent:true,depthWrite:false,forceSinglePass:true});
 let offset=0;
 for(const [id,transparent,n,count] of batches){
  const raw=new DataView(buf,offset,22*n),pivot=pivots.get(id)?.node,pos=pivot?.position;
  const coords=new Float32Array(3*n),uv=new Int16Array(4*n),albedo=new Uint8Array(4*n),rad=new Uint8Array(4*n);
  for(let j=0;j<n;j++){
   const a=j*22;
   coords[j*3]=raw.getInt16(a,true)*.01-(pos?.x??0);
   coords[j*3+1]=raw.getInt16(a+2,true)*.01-(pos?.y??0);
   coords[j*3+2]=raw.getInt16(a+4,true)*.01-(pos?.z??0);
   for(let k=0;k<4;k++){
    uv[j*4+k]=raw.getInt16(a+6+2*k,true);
    albedo[j*4+k]=raw.getUint8(a+14+k);
    rad[j*4+k]=raw.getUint8(a+18+k);
   }
  }
  offset+=22*n;
  const Idx=n<65536?Uint16Array:Uint32Array,len=count*Idx.BYTES_PER_ELEMENT;
  const indices=new Idx(buf.slice(offset,offset+len));offset+=len;
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.BufferAttribute(coords,3));
  g.setAttribute('mapping',new T.BufferAttribute(uv,4));
  g.setAttribute('albedo',new T.BufferAttribute(albedo,4));
  g.setAttribute('radiance',new T.BufferAttribute(rad,4));
  g.setIndex(new T.BufferAttribute(indices,1));g.computeBoundingSphere();
  (pivot??scene).add(new T.Mesh(g,transparent?glass:solid));
 }
 if(offset!==buf.byteLength||pivots.size!==57)throw Error('Incomplete gallery');
 const sky=new T.Mesh(new T.BoxGeometry(),new T.RawShaderMaterial({
  ...params,vertexShader:skyVertex,fragmentShader:skyFragment,depthWrite:false
 }));
 sky.frustumCulled=false;sky.renderOrder=15;scene.add(sky);
 const camera=new T.PerspectiveCamera(50,aspect,.025/metresPerFoot,500);
 function render(frame:number){
  const p=studioPose(frame);
  for(const {node,kind,travel,base} of pivots.values()){
   if(kind==='Door')node.rotation.z=travel*p.open;
   else node.position.z=base+travel*p.open;
  }
  camera.position.set(p.x,p.y,p.z).divideScalar(metresPerFoot);
  // Blender XYZ is extrinsic. Both cameras look down local -Z with +Y up.
  camera.rotation.set(p.rx,p.ry,p.rz,'ZYX');
  camera.fov=2*Math.atan(18/(aspect*p.lens))*180/Math.PI;
  camera.updateProjectionMatrix();
  renderer.render(scene,camera);
  return p;
 }
 return {render};
}

export async function studioTour(host:HTMLElement){
 const ui=document.createElement('div');ui.id='studio-tour';
 ui.innerHTML=`<style>
 #studio-tour{position:fixed;inset:0;display:grid;place-items:center;background:#080a0b;color:#fff;font:500 15px system-ui,sans-serif;isolation:isolate;color-scheme:dark}
 #studio-tour canvas{display:block;max-width:100%;max-height:100%}
 #studio-tour nav{box-sizing:border-box;position:absolute;bottom:max(16px,env(safe-area-inset-bottom));display:flex;align-items:center;gap:4px;max-width:calc(100% - 24px);padding:6px;background:#0b0e10d9;border:1px solid #ffffff33;backdrop-filter:blur(18px);border-radius:23px;box-shadow:0 8px 28px #0004}
 #studio-tour :is(a,button,select){display:inline-flex;align-items:center;justify-content:center;color:#fff;font:inherit;text-decoration:none;min-height:44px;box-sizing:border-box;background:transparent;border:none;border-radius:15px;padding:0 13px;cursor:pointer}
 #studio-tour select{padding:0 8px;max-width:154px;background:#ffffff0c}
 #studio-tour :is(a,button,select):hover{background:#ffffff24}
 #studio-tour :is(a,button,select):focus-visible{outline:2px solid #fff}
 #studio-tour button{width:78px;color:#111;background:#fff}
 #studio-tour button:hover{color:#111;background:#eee}
 #studio-tour [hidden]{display:none}
 #studio-tour input{margin:0 10px;accent-color:#fff;width:clamp(100px,21vw,300px);height:44px;cursor:pointer}
 #studio-tour output{font-variant-numeric:tabular-nums;white-space:nowrap;padding:0 6px}
 #studio-tour p{position:absolute;text-align:center;max-width:85%;background:#111c;padding:1rem;border-radius:16px}
 @media(max-width:730px){
  #studio-tour nav{display:grid;grid-template-columns:auto 1fr auto auto;font-size:14px}
  #studio-tour input{grid-row:1;grid-column:1/4;width:calc(100% - 16px);height:30px}
  #studio-tour output{grid-row:1;grid-column:4;justify-self:end}
  #studio-tour :is(a,button,select){padding:0 8px;width:auto;min-width:0}
 }
 </style>
 <p role="status">Opening Serengeti Galleries…</p>
 <nav aria-label="Studio tour">
  <button type="button" hidden>Play</button>
  <select aria-label="Choose a room" hidden></select>
  <input type="range" aria-label="Tour position" min="1" max="996" step="1" value="1" hidden>
  <output hidden></output>
  <a href="./blender.html">Jefferson</a><a href="./">Game</a>
 </nav>`;
 host.replaceChildren(ui);
 const status=ui.querySelector('p')!,button=ui.querySelector('button')!,chapter=ui.querySelector('select')!;
 const scrub=ui.querySelector('input')!,clock=ui.querySelector('output')!;
 const controller=new AbortController();
 window.addEventListener('pagehide',e=>{if(!e.persisted)controller.abort();});
 const timeout=setTimeout(()=>controller.abort(),90000);
 try{
  const pack=await galleryContent('walk',controller.signal);
  clearTimeout(timeout);
  status.textContent='Lighting the rooms…';
  const renderer=new T.WebGLRenderer({antialias:true,powerPreference:'high-performance'});
  renderer.debug.onShaderError=()=>{throw Error('Shader compilation failed');};
  const {render}=await studioScene(pack,renderer);
  const canvas=renderer.domElement;
  canvas.setAttribute('aria-label','Serengeti Galleries • Studio tour');
  ui.prepend(canvas);
  shots.forEach(([name,first])=>chapter.add(new Option(name,String(first))));
  let frame=1,playing=!matchMedia('(prefers-reduced-motion: reduce)').matches;
  let elapsed=0,last=performance.now(),pending=0,stalled=false;
  function draw(){
   if(stalled)return;
   const p=render(frame);
   scrub.value=String(frame);chapter.value=String(p.first);
   clock.value='0:'+String(Math.round(frame/fps)).padStart(2,'0')+' / 0:42';
   scrub.setAttribute('aria-valuetext',p.name+' • frame '+frame);
  }
  function fit(){
   const width=Math.min(ui.clientWidth,ui.clientHeight*aspect);
   renderer.setPixelRatio(devicePixelRatio||1);
   renderer.setSize(width,width/aspect);
   draw();
  }
  function loop(now:number){
   if(!playing||document.hidden||stalled)return;
   elapsed+=Math.max(0,now-last);last=now;
   const next=Math.min(total,1+Math.floor(elapsed*fps/1000));
   if(next!==frame){frame=next;draw();}
   if(elapsed>=total*1000/fps)play(false);
   else pending=requestAnimationFrame(loop);
  }
  function play(active:boolean){
   cancelAnimationFrame(pending);
   playing=active;last=performance.now();
   button.textContent=playing?'Pause':frame===total?'Replay':'Play';
   if(active&&!document.hidden&&!stalled)pending=requestAnimationFrame(loop);
  }
  function seek(n:number){
   frame=n;elapsed=(n-1)*1000/fps;draw();play(playing);
  }
  function toggle(){
   if(!playing&&frame===total)seek(1);
   play(!playing);
  }
  fit();status.hidden=true;
  for(const el of [button,chapter,scrub,clock])el.hidden=false;
  button.onclick=toggle;
  scrub.oninput=()=>{play(false);seek(+scrub.value);};
  chapter.onchange=()=>seek(+chapter.value);
  canvas.addEventListener('webglcontextlost',e=>{
   e.preventDefault();stalled=true;status.textContent='Restoring the gallery…';status.hidden=false;
  });
  canvas.addEventListener('webglcontextrestored',()=>{stalled=false;fit();play(playing);status.hidden=true;});
  window.addEventListener('resize',fit);
  document.addEventListener('visibilitychange',()=>play(playing));
  document.addEventListener('keydown',e=>{
   if(e.target!==document.body&&e.target!==canvas)return;
   if(e.code==='Space'){e.preventDefault();if(!e.repeat)toggle();}
  });
  play(playing);
 }catch(error){
  console.error('Serengeti Galleries',error);
  status.innerHTML='The studio tour could not load. <a href="./blender.html?interior">Try again</a>';
 }finally{clearTimeout(timeout);}
}
