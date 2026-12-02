import {createRequire} from 'node:module';
import {writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const suite = resolve(process.argv[2]);
const game = resolve(suite, 'belle-isle-source/game');
const {chromium} = createRequire(resolve(suite, 'package.json'))('@playwright/test');
const {createCoopStaticServer} = await import(pathToFileURL(resolve(game, 'scripts/coop-static-server.mjs')));
const server = createCoopStaticServer(resolve(game, 'dist'));
await new Promise(r => server.listen(0, '127.0.0.1', r));
const mac = process.platform === 'darwin';
let browser;
try {
 browser = await chromium.launch({channel:'chrome',headless:!mac,args:['--enable-gpu','--use-gl=angle','--use-angle='+(mac?'metal':'d3d11'),'--disable-software-rasterizer']});
 const page = await browser.newPage({viewport:{width:1440,height:900},deviceScaleFactor:1,reducedMotion:'reduce'});
 page.setDefaultTimeout(180000);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>{
  localStorage.setItem('belle-season-month','10');
  localStorage.setItem('belle-graphics-v1',JSON.stringify({quality:'high',cap:60,antiAliasing:'automatic'}));
  window.__THREE_DEVTOOLS__=new EventTarget();
  window.__THREE_DEVTOOLS__.addEventListener('observe',({detail:r})=>{
   if(typeof r.renderBufferDirect!=='function'||r.domElement.id!=='game')return;
   const gl=r.getContext(),ext=gl.getExtension('WEBGL_debug_renderer_info');
   const d=window.landingProbe={mode:'baseline',times:null,calls:0,omitted:0,gpu:gl.getParameter(ext?.UNMASKED_RENDERER_WEBGL??gl.RENDERER),size:[gl.drawingBufferWidth,gl.drawingBufferHeight]};
   const groups=new WeakMap();
   function category(obj){
    if(groups.has(obj))return groups.get(obj);
    let s=obj.name+' '+(obj.material?.name??'');
    for(let p=obj.parent;p&&!p.isScene;p=p.parent)s+=' '+p.name;
    let result='other';
    if(/foliage|canopy|leaves|meadow|woodland|cottonwood|sycamore|jefferson.+(?:detail|canopy)|maple|willow|riprap|reference garden|limestone shore|native ecology/i.test(s))result='plants-and-stones';
    else if(/water|lagoon|river rolling|ripple|foam|Belle Isle changing sky|cloud|ship wake/i.test(s))result='water-and-sky';
    else if(/MacArthur|Jefferson|bridge|mapped secondary buildings|mapped park facilities|street detail/i.test(s))result='bridge-and-buildings';
    else if(/rider|helmet|EUC_|onewheel|char1|hero |articulated|ghoulies|suspension|cockpit/i.test(s))result='rider';
    groups.set(obj,result);return result;
   }
   const draw=r.renderBufferDirect;
   r.renderBufferDirect=function(cam,scene,geometry,mat,obj){
    const cls=category(obj);const shadow=mat.isMeshDepthMaterial||mat.isMeshDistanceMaterial;
    d.calls++;
    if(d.mode==='no-submissions'||d.mode===cls||(d.mode==='shadows'&&shadow)){d.omitted++;return;}
    return draw.apply(this,arguments);
   };
   const render=r.render;
   r.render=function(scene,cam){
    if(scene.isScene&&scene.fog&&!r.getRenderTarget()){
     d.view={scene,cam,renderer:r};
     d.size=[gl.drawingBufferWidth,gl.drawingBufferHeight];
     if(d.times)d.times.push(performance.now());
    }
    return render.apply(this,arguments);
   };
  });
 });
 await page.goto('http://127.0.0.1:'+server.address().port+'/?profile=1&gds-capture=1');
 await page.locator('#welcome[data-state="ready"]').waitFor();
 await page.locator('.cinema-ride-picker > summary').click();
 await page.locator('.ride-options label').filter({hasText:'One wheel'}).click();
 await page.getByRole('button',{name:'Use this ride',exact:true}).click();
 await page.locator('#start').click();
 await page.waitForFunction(()=>!document.body.classList.contains('at-start'));await page.waitForTimeout(3500);
 await page.locator('#game').focus();await page.keyboard.down('w');
 try {
  await page.waitForFunction(()=>window.__gdsCamera?.()?.position?.[0]>=380);
  // Replay the scene left by a genuine ride at the recorded bridge stall.
  // Simulation and HUD work stay outside this rendering-only comparison.
  await page.evaluate(()=>{
   const {renderer,scene,cam}=window.landingProbe.view;
   renderer.setAnimationLoop(null);
   let previousShadow=-Infinity,frames=0;
   function replay(now){
    frames++;
    if(frames>=2&&now-previousShadow>=100){
     renderer.shadowMap.needsUpdate=true;frames=0;previousShadow=now;
    }
    renderer.render(scene,cam);requestAnimationFrame(replay);
   }
   requestAnimationFrame(replay);
  });
 } finally {await page.keyboard.up('w');}
 const state=await page.evaluate(()=>({gpu:window.landingProbe.gpu,size:window.landingProbe.size,position:window.__gdsCamera().position}));
 if((mac&&!/Apple.*Metal|Metal.*Apple/i.test(state.gpu))||state.size.join('x')!=='1440x900')throw Error(JSON.stringify(state));
 const report={diagnostic:true,scope:'Fixed-scene render replay including High shadow refreshes. Gameplay simulation is stopped.',state,errors,rows:[]};
 const exclusions=['plants-and-stones','water-and-sky','bridge-and-buildings','rider','shadows','no-submissions'];
 const modes=['baseline',...exclusions,'baseline',...exclusions.reverse(),'baseline'];
 for(const mode of modes){
  const row=await page.evaluate(async mode=>{
   const d=window.landingProbe;d.mode=mode;
   await new Promise(r=>setTimeout(r,1500));d.calls=d.omitted=0;d.times=[];
   await new Promise(r=>setTimeout(r,7000));
   const t=d.times;d.times=null;
   const ms=t.slice(1).map((v,i)=>v-t[i]).sort((a,b)=>a-b);
   if(ms.length<5)throw Error('Too few observed frames for '+mode);
   return {mode,p50:ms[Math.floor(ms.length*.5)],p95:ms[Math.floor(ms.length*.95)],mean:ms.reduce((a,b)=>a+b,0)/ms.length,frames:ms.length,omitted:d.omitted,submissions:d.calls,position:window.__gdsCamera().position};
  },mode);
  if(Math.hypot(...row.position.map((v,i)=>v-state.position[i]))>.05)throw Error('Camera moved during comparison');
  console.log(JSON.stringify(row));report.rows.push(row);
  await writeFile('bridge-probe.json',JSON.stringify(report,null,2));
 }
 if(errors.length)throw Error(errors.join('\n'));
} finally {await browser?.close();await new Promise(r=>server.close(r));}
