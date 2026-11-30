const {chromium}=require(require.resolve('playwright-core',{paths:[require('node:path').resolve(__dirname,'../../..')]}));
const [url]=process.argv.slice(2);
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:process.platform!=='darwin',args:['--enable-gpu','--use-gl=angle','--use-angle='+(process.platform==='darwin'?'metal':'d3d11')]});
 try{
  const page=await browser.newPage({viewport:{width:1440,height:900},deviceScaleFactor:1,reducedMotion:'reduce'});
  page.setDefaultTimeout(120000);
  await page.addInitScript(()=>{
   localStorage.setItem('belle-graphics-v1',JSON.stringify({quality:'high',cap:60,antiAliasing:'automatic'}));
   const observer=window.__THREE_DEVTOOLS__=new EventTarget();
   window.census={go:false,frames:[]};
   observer.addEventListener('observe',({detail:r})=>{
    if(!r.isWebGLRenderer)return;
    const render=r.render,direct=r.renderBufferDirect;
    let current=null,start=0,prev=0;
    const seen=new Set(),fresh=[];
    r.render=function(scene,cam){
     if(!window.census.go||r.getRenderTarget()||!cam.isPerspectiveCamera)return render.apply(this,arguments);
     const begin=performance.now(),p=cam.position,delta=prev?begin-prev:0;
     prev=begin;start ||=begin;
     const f={programs:r.info.programs?.length,textures:r.info.memory.textures,geometry:r.info.memory.geometries,t:begin-start,x:p.x,z:p.z,gap:delta,draws:[],newDraws:[],gl:[]};
     current=f;
     try{return render.apply(this,arguments);}finally{f.cpu=performance.now()-begin;current=null;
      window.census.frames.push(f);
     }
    };
    const gl=r.getContext();
    for(const name of ['compileShader','linkProgram','getProgramParameter','texImage2D','compressedTexImage2D','texStorage2D','generateMipmap','texSubImage2D','bufferSubData','bufferData','drawElements','drawElementsInstanced','drawArrays','drawArraysInstanced','useProgram','getUniformLocation','getActiveUniform']){
     const original=gl[name];
     gl[name]=function(){if(!current)return original.apply(this,arguments);const t=performance.now();try{return original.apply(this,arguments);}finally{const ms=performance.now()-t;const src=name==='bufferSubData'?arguments[2]:null;const bytes=name==='bufferData'?(arguments[1]?.byteLength??arguments[1]):src?((arguments[4]||src.length-(arguments[3]||0))*(src.BYTES_PER_ELEMENT||1)):0;const asset=['compileShader','linkProgram','texImage2D','compressedTexImage2D','texStorage2D','generateMipmap'].includes(name);if(ms>4||current.x>140&&current.x<320&&(asset||bytes>65536))current.gl.push([name,+ms.toFixed(1),bytes,...(current.label||[])]);}};
    }
    r.renderBufferDirect=function(camera,scene,g,m,o,group){
     const key=o.id+'|'+g.id+'|'+m.id,first=!seen.has(key);
     if(first)seen.add(key);
     if(!current)return direct.apply(this,arguments);
     const label=[o.name||o.parent?.name,m.name,g.attributes.position?.count,o.count];
     if(first)current.newDraws.push(label);current.label=label;
     const before=performance.now();
     try{return direct.apply(this,arguments);}finally{const ms=performance.now()-before;current.label=null;if(ms>4)current.draws.push([+ms.toFixed(1),...label]);}
    };
   });
  });
  await page.goto(url,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>document.querySelector('#welcome')?.dataset.state==='ready');
  await page.locator('.cinema-ride-picker > summary').click();
  await page.locator('input[name=startup-vehicle][value=onewheel]').check();
  await page.getByRole('button',{name:'Use this ride',exact:true}).click();
  await page.locator('#start').click();
  await page.waitForFunction(()=>!document.body.classList.contains('at-start')&&!document.querySelector('dialog[open]'));
  if(!await page.locator('#ride-menu').isVisible())await page.locator('#tools-toggle').click();
  await page.locator('#settings-open').click();
  await page.locator('#quality').selectOption('high');
  await page.locator('[data-close=settings]').click();
  await page.locator('#game').focus();
  await page.keyboard.down('w');
  const cdp=await page.context().newCDPSession(page);await cdp.send('Profiler.enable');await cdp.send('Profiler.setSamplingInterval',{interval:1000});await cdp.send('Profiler.start');const heartbeat=setInterval(()=>page.keyboard.down('w').catch(()=>{}),450);
  await page.evaluate(()=>{window.census.go=true;});await page.waitForFunction(()=>window.census.frames.some(f=>f.x>525),{},{timeout:180000});
  clearInterval(heartbeat);await page.keyboard.up('w');const cp=await cdp.send('Profiler.stop');require('node:fs').writeFileSync('bridge-renderer.cpuprofile',JSON.stringify(cp.profile));
  const data=await page.evaluate(()=>window.census.frames);
  require('node:fs').writeFileSync(process.argv[3]||'bridge-early-trace.json',JSON.stringify(data));
  console.log('Frames with events',data.length,'worst gaps',data.sort((a,b)=>b.gap-a.gap).slice(0,5).map(f=>[f.x,f.z,f.gap,f.cpu,f.draws.slice(0,2),f.gl.slice(0,2)]));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});