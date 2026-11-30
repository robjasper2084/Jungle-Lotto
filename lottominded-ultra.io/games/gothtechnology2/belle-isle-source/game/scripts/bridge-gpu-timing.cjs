const {chromium}=require(require.resolve('playwright-core',{paths:[require('node:path').resolve(__dirname,'../../..')]}));
const [url,label]=process.argv.slice(2);
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:process.platform!=='darwin',args:['--enable-gpu','--use-gl=angle','--use-angle='+(process.platform==='darwin'?'metal':'d3d11')]});
 try{
  const page=await browser.newPage({viewport:{width:1440,height:900},deviceScaleFactor:1,reducedMotion:'reduce'});
  page.setDefaultTimeout(120000);
  await page.addInitScript(()=>{
   localStorage.setItem('belle-graphics-v1',JSON.stringify({quality:'high',cap:60,antiAliasing:'automatic'}));
   const observer=window.__THREE_DEVTOOLS__=new EventTarget();
   window.census={go:false,frames:[],index:0,sites:[201,245,317,339,373,424,484,553]};
   observer.addEventListener('observe',({detail:r})=>{
    if(!r.isWebGLRenderer)return;
    const render=r.render,draw=r.renderBufferDirect,gl=r.getContext(),timer=gl.getExtension('EXT_disjoint_timer_query_webgl2');
    const names=['all','garden leaves','general foliage','grass and flowers','shore','river and sky','rider','streets and buildings','others'];
    let omit='all';const types=new WeakMap();
    function type(o,m){if(types.has(o))return types.get(o);let n=o.name+' '+(m.name||'')+' '+(o.parent?.name||''),t;
     if(/Sunset Point maple leaves|Reference shaded inner canopy/.test(n))t='garden leaves';
     else if(/^(Nearby |Distant )|birch leaves|maple leaves/i.test(n))t='general foliage';
     else if(/meadow grass|Reference late-summer|Reference flower/i.test(n))t='grass and flowers';
     else if(/shore|riprap|waterline|geology/i.test(n))t='shore';
     else if(/Detroit River|Lagoon ·|changing sky/i.test(n))t='river and sky';
     else if(/rider|Hero_|wheel_pivot|helmet|armored|ghoulies|EUC_/i.test(n))t='rider';
     else if(/street|ground|multi-draw|MacArthur|Aquarium|conservatory|masonry|building|Dossin|BoatClub/i.test(n))t='streets and buildings';
     else t='others';types.set(o,t);return t;}
    r.renderBufferDirect=function(c,s,g,m,o,grp){if(omit!=='all'&&type(o,m)===omit)return;return draw.apply(this,arguments);};
    r.render=function(scene,cam){
     const res=render.apply(this,arguments),q=window.census;
     if(!q.go||!cam.isPerspectiveCamera||r.getRenderTarget()||q.index>=q.sites.length||cam.position.x<q.sites[q.index])return res;
     const site=q.sites[q.index++];if(!timer)q.noTimer=true;
     const pos=cam.position.toArray(),results=[],priorAuto=r.shadowMap.autoUpdate,priorNeed=r.shadowMap.needsUpdate;
     try{r.shadowMap.autoUpdate=false;r.shadowMap.needsUpdate=false;
      for(let rep=0;rep<4;rep++)for(let i=0;i<names.length;i++){omit=names[(i+rep*5)%names.length];const query=timer?gl.createQuery():null;const begin=performance.now();if(timer)gl.beginQuery(timer.TIME_ELAPSED_EXT,query);try{render.apply(this,arguments);}finally{if(timer)gl.endQuery(timer.TIME_ELAPSED_EXT);}const submitted=performance.now();if(!timer)gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4));results.push({omit,query,cpu:submitted-begin,wall:performance.now()-begin});}
     }finally{omit='all';r.shadowMap.autoUpdate=priorAuto;r.shadowMap.needsUpdate=priorNeed;}
     const read=()=>{if(timer&&!results.every(e=>gl.getQueryParameter(e.query,gl.QUERY_RESULT_AVAILABLE))){setTimeout(read,25);return;}
      const disjoint=timer?!!gl.getParameter(timer.GPU_DISJOINT_EXT):null;const samples=results.map(e=>{const ms=timer?gl.getQueryParameter(e.query,gl.QUERY_RESULT)/1e6:null;if(timer)gl.deleteQuery(e.query);return {omit:e.omit,ms,cpu:e.cpu,wall:e.wall};});q.frames.push({site,pos,disjoint,samples});};setTimeout(read,40);return res;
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
  const heartbeat=setInterval(()=>page.keyboard.down('w').catch(()=>{}),450);
  await page.evaluate(()=>window.census.go=true); await page.waitForFunction(()=>window.census.frames.length===window.census.sites.length,{},{timeout:150000}); for(const duration of []){
   await page.waitForTimeout(duration);
   await page.evaluate(()=>window.census.go=true);
   await page.waitForFunction(()=>!window.census.go,{},{timeout:12000});
  }
  clearInterval(heartbeat);await page.keyboard.up('w');
  await page.waitForFunction(()=>window.census.frames.length===8);const data=await page.evaluate(()=>window.census.frames);
  require('node:fs').writeFileSync(label+'-gpu-timer.json',JSON.stringify(data,null,2));
  for(const f of data)console.log(f.site,f.disjoint??'',f.samples?.filter(x=>x.omit==='all').map(x=>x.ms)||'no WebGL timer');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});