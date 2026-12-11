// Separate native Mac diagnostics. The sustained desktop ride owns the acceptance result.
import {createRequire} from 'node:module';
import {join,resolve} from 'node:path';
import {writeFile,mkdir} from 'node:fs/promises';
import {createCoopStaticServer} from './coop-static-server.mjs';
const game=resolve(import.meta.dirname,'..');
const output=join(game,'output/sustained-profile/full/desktop');
await mkdir(output,{recursive:true});
const {chromium}=createRequire(resolve(game,'../../package.json'))('@playwright/test');
const server=createCoopStaticServer(join(game,'dist'));
await new Promise(done=>server.listen(0,'127.0.0.1',done));
let browser;
try {
 browser=await chromium.launch({channel:'chrome',headless:process.platform!=='darwin',args:['--enable-gpu','--use-gl=angle','--use-angle='+(process.platform==='darwin'?'metal':'d3d11')]});
 const page=await browser.newPage({viewport:{width:1440,height:900},deviceScaleFactor:1,isMobile:false,hasTouch:false,reducedMotion:'reduce'});
 page.setDefaultTimeout(240000);
 page.on('pageerror',e=>console.log('Page error',e.message.slice(0,200)));
 await page.addInitScript(()=>{
  // Read the renderer selected by the native browser.
  Object.defineProperty(navigator,'platform',{value:'MacIntel'});
  Object.defineProperty(navigator,'maxTouchPoints',{value:0});
  const gl=WebGL2RenderingContext.prototype,read=gl.getParameter;
  gl.getParameter=function(p){if(p===0x9246){window.originalGPU=read.apply(this,arguments);return window.originalGPU;}return read.apply(this,arguments)};
  localStorage.setItem('belle-graphics-v1',JSON.stringify({quality:'high',cap:60,antiAliasing:'automatic'}));
 });
 await page.addInitScript(function hook(){
 const events=window.__THREE_DEVTOOLS__??=new EventTarget();
 let sample=null,active=null;
 window.check814={rows:[],warm:[],running:false,warmBridge:[]};

 const q=window.check814;
 const gl2=WebGL2RenderingContext.prototype;
 let uploads=[],seen=new Set(),prog;
 const use=gl2.useProgram;
 gl2.useProgram=function(p){prog=p;return use.apply(this,arguments)};
 for(const name of ['bufferData','texStorage2D','texImage2D','texSubImage2D','createVertexArray','linkProgram']){
  const fn=gl2[name];
  gl2[name]=function(){
   if(q.running){
    const bytes=name==='bufferData'?(arguments[1]?.byteLength??arguments[1]):0;
    const rec=[name,bytes,active?.name??'before direct'];
    if(uploads.length<150)uploads.push(rec);
   }
   return fn.apply(this,arguments);
  };
 }
 for(const method of ['linkProgram','compileShader','getUniformLocation','getProgramParameter','useProgram','getActiveUniform']){
  const gl=WebGL2RenderingContext.prototype,fn=gl[method];
  gl[method]=function(){
   if(!sample||!active)return fn.apply(this,arguments);
   const t=performance.now();
   try{return fn.apply(this,arguments)}finally{
    const dt=performance.now()-t; if(dt>2||method==='linkProgram')active.gl.push([method,+dt.toFixed(2)]);
   }
  }
 }
 events.addEventListener('observe',event=>{
  const r=event.detail;if(r?.domElement?.id!=='game'||typeof r.renderBufferDirect!=='function')return;
  const render=r.render,direct=r.renderBufferDirect;
  r.renderBufferDirect=function(view,scene,geo,mat,obj,group){
   if(!sample){
    if(q.running||scene!==null||!/^MacArthur/.test(obj.name)||!(geo.drawRange.count>0))return direct.apply(this,arguments);
    try{return direct.apply(this,arguments);}
    finally{
     const program=r.properties.get(mat).currentProgram?.id;
     if(program!==undefined){
      const key=[geo.id,mat.id,obj.isInstancedMesh?obj.id:0,program].join('/');
      if(!seen.has(key)&&q.warmBridge.length<240)q.warmBridge.push({name:obj.name,geometry:geo.id,material:mat.id,program,count:geo.drawRange.count,key,view:[view.position.x,view.position.y,view.position.z]});
      seen.add(key);
     }
    }
   }
   sample.calls++;const old=active,t=performance.now(),n=r.info.programs.length;
   active={gl:[],name:(obj.name||obj.parent?.name||'')+' '+(mat.name||mat.type)};
   try{return direct.apply(this,arguments)}finally{
    const key=[geo.id,mat.id,obj.isInstancedMesh?obj.id:0,r.properties.get(mat).currentProgram?.id].join('/');
    if(!seen.has(key)){seen.add(key);if(q.running&&uploads.length<150)uploads.push(['firstBinding',geo.id,active.name]);}
    const dt=performance.now()-t;
    const added=r.info.programs.slice(n);
    if(dt>=4||active.gl.length||added.length)sample.slow.push({name:obj.name||obj.parent?.name||obj.parent?.parent?.name,mat:mat.name||mat.type,kind:obj.type,geo:geo.id,ms:+dt.toFixed(2),gl:active.gl,programs:added.map(p=>({id:p.id,key:p.cacheKey.slice(0,120),lights:p.cacheKey.includes('spotLight')}))});
    active=old;
   }
  };
  r.render=function(scene,view){
   if(!scene.isScene||!view.isPerspectiveCamera||r.getRenderTarget())return render.apply(this,arguments);
   const d=Math.hypot(view.position.x,view.position.z);if(q.running)q.distance=d;
   if(q.running&&!(d>=0&&d<250))return render.apply(this,arguments);
   const sx=view.position.x,sz=view.position.z;

   const lights=[];scene.traverseVisible(o=>{if(o.isSpotLight)lights.push([o.name||o.parent?.name,o.intensity,o.distance])});
   const old=sample,t=performance.now();
   sample={calls:0,d:+d?.toFixed(2),sx:+sx.toFixed(1),sz:+sz.toFixed(1),lights,slow:[],before:r.info.programs.length};
   try{return render.apply(this,arguments)}finally{
    sample.uploads=uploads;uploads=[];sample.ms=+(performance.now()-t).toFixed(2);sample.after=r.info.programs.length;
    (q.running?q.rows:q.warm).push(sample);sample=old;
   }
  }
 });
});
 const started=Date.now(),failed=[];
 page.on('response',r=>{if(r.status()>=400)failed.push([r.status(),new URL(r.url()).pathname]);});
 await page.goto('http://127.0.0.1:'+server.address().port+'/?profile=manual&renderTrace=0',{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>['error','ready'].includes(document.querySelector('#welcome')?.dataset.state));
 if(await page.locator('#welcome').getAttribute('data-state')!=='ready')throw Error(await page.locator('#loading').textContent());
 const nativeRenderer=await page.evaluate(()=>window.originalGPU);
 if(process.platform==='darwin'&&!/Metal/i.test(String(nativeRenderer)))throw Error('Native ANGLE Metal unavailable');
 const readyMs=Date.now()-started;
 await page.evaluate(()=>{
  const picker=document.querySelector('.cinema-ride-picker');picker.open=true;
  [...picker.querySelectorAll('label')].find(el=>el.textContent.includes('One wheel')).click();
  [...picker.querySelectorAll('label')].find(el=>/third.person/i.test(el.textContent))?.click();
  [...picker.querySelectorAll('button')].find(el=>el.textContent.includes('Use this ride')).click();
  document.querySelector('#start').click();
 });
 await page.waitForFunction(()=>document.querySelector('#welcome').hidden);
 await page.evaluate(()=>document.querySelector('#game').focus());
 await page.waitForTimeout(1200);

 await page.evaluate(()=>{window.check814.running=true;document.querySelector('#ride-profile > button').click();document.querySelector('#game').focus();});
 console.log('Started',readyMs);
 await page.keyboard.down('w');
 const tick=setInterval(()=>page.keyboard.down('w').catch(()=>{}),450);
 try{
  const session=await page.context().newCDPSession(page);
  await page.waitForFunction(()=>window.check814.distance>=88,null,{timeout:108000});
  const finished=new Promise(resolve=>session.once('Tracing.tracingComplete',resolve));
  await session.send('Tracing.start',{transferMode:'ReturnAsStream',traceConfig:{
   recordMode:'recordContinuously',
   includedCategories:['toplevel','devtools.timeline','blink.user_timing','gpu','viz','renderer.scheduler'],
  }});
  await page.evaluate(()=>performance.mark('Belle Isle bridge trace begin'));
  await page.waitForFunction(()=>window.check814.distance>=168,null,{timeout:108000});
  await page.evaluate(()=>performance.mark('Belle Isle bridge trace end'));
  await session.send('Tracing.end');
  const {stream}=await finished;
  if(!stream)throw Error('Missing browser trace stream');
  const chunks=[];let bytes=0;
  try {
   for(;;){
    const chunk=await session.send('IO.read',{handle:stream,size:524288});
    const data=Buffer.from(chunk.data,chunk.base64Encoded?'base64':'utf8');
    bytes+=data.length;if(bytes>64*1024*1024)throw Error('Bridge trace exceeds the capture limit');
    chunks.push(data);
    if(chunk.eof)break;
   }
  }finally{await session.send('IO.close',{handle:stream});await session.detach();}
  const trace=JSON.parse(Buffer.concat(chunks).toString('utf8'));
  const tags=trace.traceEvents.filter(e=>e.name==='Belle Isle bridge trace begin'||e.name==='Belle Isle bridge trace end');
  if(tags.length!==2)throw Error('Missing bridge trace location markers');
  const begin=tags.find(e=>e.name.endsWith('begin')).ts,end=tags.find(e=>e.name.endsWith('end')).ts;
  const events=trace.traceEvents.filter(e=>Number.isFinite(e.dur)&&e.ts>=begin&&e.ts<=end);
  const summary={head:process.env.GITHUB_SHA??null,bytes,durationMs:(end-begin)/1000,events:events.length,longest:events.sort((a,b)=>b.dur-a.dur).slice(0,35).map(e=>({name:e.name,category:e.cat,process:e.pid,thread:e.tid,startMs:(e.ts-begin)/1000,ms:e.dur/1000}))};
  console.log('Chrome trace',JSON.stringify({bytes,durationMs:summary.durationMs,events:summary.events}));
  await writeFile(join(output,'bridge-browser-trace.json'),JSON.stringify(summary,null,2));
  await page.waitForFunction(()=>window.check814.distance>=176,null,{timeout:108000});
  const capture=await page.evaluate(()=>({gpu:window.originalGPU,high:document.querySelector('#quality').value,cap:document.querySelector('#fps').value,...window.check814}));
  await writeFile(join(output,'bridge-render-submissions.json'),JSON.stringify({head:process.env.GITHUB_SHA??null,readyMs,...capture}));
  const top=capture.rows.sort((a,b)=>b.ms-a.ms)[0];
  console.log('Bridge diagnostic',capture.gpu,capture.warm.length,capture.rows.length,JSON.stringify(top)?.slice(0,660));
 }finally{clearInterval(tick);await page.keyboard.up('w');}
}finally{await browser?.close();server.closeAllConnections();server.close();}
