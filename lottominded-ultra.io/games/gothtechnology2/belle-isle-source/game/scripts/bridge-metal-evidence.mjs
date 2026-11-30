import {mkdir,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {createCoopStaticServer} from './coop-static-server.mjs';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.BRIDGE_PLAYWRIGHT||'@playwright/test');
const mac=process.platform==='darwin',game=resolve(import.meta.dirname,'..'),out=resolve(game,'output/bridge-metal-trace');
const server=createCoopStaticServer(resolve(game,'dist'));
await new Promise(ok=>server.listen(0,'127.0.0.1',ok));await mkdir(out,{recursive:true});
let browser;
try {
 browser=await chromium.launch({channel:mac?'chrome':undefined,executablePath:mac?undefined:process.env.BRIDGE_CHROME,headless:!mac,args:['--enable-gpu','--use-gl=angle','--use-angle='+(mac?'metal':'d3d11')]});
 const page=await browser.newPage({viewport:{width:1440,height:900},deviceScaleFactor:1,reducedMotion:'reduce'});
 page.setDefaultTimeout(180000);
 await page.addInitScript(()=>{
  localStorage.setItem('belle-graphics-v1',JSON.stringify({quality:'high',cap:60,antiAliasing:'automatic'}));
  let renderer,frame=0,start=0,now=0,position,active=false,seq=0,poll=0,queryCount=0,dropped=0,disjoint=0,peak=0;
  let timer;const pending=[],frames=[],groups=new Map(),long=[],sampledFrames=new Set(),uploads=[],framesOverBudget=[];
  function group(key){if(!groups.has(key))groups.set(key,{key,draws:0,cpuMs:0,gpuCount:0,gpuMs:0,maxGpu:0});return groups.get(key);}
  function tick(t){
   if(active){
    frame++;position=window.__gdsCamera?.()?.position;
    frames.push([frame,position?.[0],position?.[2],now?t-now:null]);now=t;seq=0;
    if(timer&&pending.length){
     const gl=renderer.getContext();
     if(gl.getParameter(timer.GPU_DISJOINT_EXT)){disjoint++;for(const item of pending)gl.deleteQuery(item.q);pending.length=0;}
     else {let n=0;while(n++<96&&pending.length&&gl.getQueryParameter(pending[0].q,gl.QUERY_RESULT_AVAILABLE)){
      const item=pending.shift(),ms=gl.getQueryParameter(item.q,gl.QUERY_RESULT)/1e6;
      if(Number.isFinite(ms)){const g=group(item.key);g.gpuMs+=ms;g.gpuCount++;g.maxGpu=Math.max(g.maxGpu,ms);}
      gl.deleteQuery(item.q);poll++;
     }}
    }
   }
   requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
  window.__THREE_DEVTOOLS__=new EventTarget();
  window.__THREE_DEVTOOLS__.addEventListener('observe',e=>{
   const r=e.detail;if(!r.renderBufferDirect||r.domElement?.id!=='game')return;
   renderer=r;const gl=r.getContext();timer=gl.getExtension('EXT_disjoint_timer_query_webgl2');
   let drawName='',renderDepth=0;
   for(const fn of ['bufferData','bufferSubData']){
    const upload=gl[fn];
    gl[fn]=function(target,offset,data){
     if(!active||!renderDepth)return upload.apply(this,arguments);
     const start=performance.now();
     try{return upload.apply(this,arguments);}
     finally{
      const source=fn==='bufferData'?offset:data,bytes=typeof source==='number'?source:source?.byteLength??0;
      const ms=performance.now()-start;
      if(uploads.length<6000&&(ms>=2||fn==='bufferData'))uploads.push({frame,x:position?.[0],z:position?.[2],object:drawName,fn,target,bytes,ms});
     }
    };
   }
   const render=r.render;
   r.render=function(scene){
    if(!active||renderDepth)return render.apply(this,arguments);
    const start=performance.now();renderDepth++;
    try{return render.apply(this,arguments);}
    finally{
     renderDepth--;const ms=performance.now()-start;
     if(ms>=35&&framesOverBudget.length<1000)framesOverBudget.push({frame,x:position?.[0],z:position?.[2],ms,scene:scene?.name,target:!!r.getRenderTarget()});
    }
   };
   const original=r.renderBufferDirect;
   r.renderBufferDirect=function(cam,scene,geo,mat,obj,groupIndex){
    if(!active)return original.apply(this,arguments);
    const previous=drawName;drawName=obj.name||obj.parent?.name||obj.type;
    if(frame%4!==0){
     const entered=performance.now();
     try{return original.apply(this,arguments);}
     finally{const cost=performance.now()-entered;if(cost>=24&&long.length<2000)long.push({key:'unsampled|'+(scene?'color':'depth')+'|'+(mat.name||mat.type)+'|'+drawName,frame,x:position?.[0],z:position?.[2],cost});drawName=previous;}
    }
    const x=position?.[0]??0,segment=x<45?'approach':x<390?'span':x<455?'landing':x<525?'clock':x<595?'shelter':'newsboy';
    const key=segment+'|'+(scene?'color':'depth')+'|'+(mat.name||mat.type)+'|'+(obj.name||obj.parent?.name||obj.type);
    const info=group(key);info.draws++;seq++;
    const sample=timer&&frame%12===0&&seq%19===(Math.floor(frame/12)*7)%19;
    let q;
    if(sample&&pending.length<2048){q=gl.createQuery();if(q){gl.beginQuery(timer.TIME_ELAPSED_EXT,q);queryCount++;sampledFrames.add(frame);}}
    else if(sample)dropped++;
    const start=performance.now();
    try{return original.apply(this,arguments);}
    finally{const cost=performance.now()-start;info.cpuMs+=cost;
     if(q){gl.endQuery(timer.TIME_ELAPSED_EXT);pending.push({q,key});peak=Math.max(peak,pending.length);}
     if(cost>=8&&long.length<2000)long.push({key,frame,x,z:position?.[2],cost});drawName=previous;
    }
   };
  });
  window.bridgeTrace={start(){start=performance.now();now=0;active=true;},stop(){
   active=false;const gl=document.querySelector('#game').getContext('webgl2'),ext=gl.getExtension('WEBGL_debug_renderer_info');
   return {renderer:gl.getParameter(ext?.UNMASKED_RENDERER_WEBGL??gl.RENDERER),contextLost:gl.isContextLost(),timerSupported:!!timer,queryCount,poll,disjoint,dropped,peak,sampledFrames:sampledFrames.size,duration:performance.now()-start,frames,groups:[...groups.values()],long,uploads,framesOverBudget};}};
 });
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const url=(process.env.BRIDGE_URL||'http://127.0.0.1:'+server.address().port+'/')+'?profile=1&gds-capture=1&locationPerf=1';
 await page.goto(url,{waitUntil:'domcontentloaded'});await page.locator('#welcome[data-state="ready"]').waitFor();
 await page.locator('.cinema-ride-picker > summary').click();await page.locator('.ride-options label').filter({hasText:'One wheel'}).click();
 await page.getByRole('button',{name:'Use this ride',exact:true}).click();await page.locator('#start').click();
 await page.waitForFunction(()=>!document.body.classList.contains('at-start'));
 await page.locator('#location-perf > summary').click();
 if(!await page.locator('#ride-menu').isVisible())await page.locator('#tools-toggle').click();
 await page.locator('#settings-open').click();await page.locator('#ride-profile summary').click();
 await page.getByRole('button',{name:'Start 10-minute capture'}).click();await page.locator('[data-close="settings"]').click();await page.locator('#game').focus();
 const cdp=await page.context().newCDPSession(page);await cdp.send('Profiler.enable');await cdp.send('Profiler.setSamplingInterval',{interval:2000});await cdp.send('Profiler.start');
 await page.evaluate(()=>window.bridgeTrace.start());await page.keyboard.down('w');
 const heartbeat=setInterval(()=>page.keyboard.down('w').catch(()=>{}),1000);
 try{await page.waitForTimeout(90000);}
 finally{clearInterval(heartbeat);await page.keyboard.up('w');}
 const data=await page.evaluate(()=>window.bridgeTrace.stop());data.errors=errors;data.runtime='e97b1ab3b76cc10717cbedb2137c2894fff029d5';data.acceptance=false;
 const {profile}=await cdp.send('Profiler.stop');await writeFile(resolve(out,'cpu.cpuprofile'),JSON.stringify(profile));
 await writeFile(resolve(out,'trace.json'),JSON.stringify(data));
 console.log(JSON.stringify({renderer:data.renderer,queries:data.poll,timerSupported:data.timerSupported,frames:data.frames.length,long:data.long.length,errors}));
 if(mac&&!/Metal/i.test(data.renderer))throw Error('The native Metal backend was unavailable.');
} finally{await browser?.close();server.close();}
