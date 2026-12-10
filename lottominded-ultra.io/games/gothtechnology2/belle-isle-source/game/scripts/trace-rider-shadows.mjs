/** Local diagnostics for a built Belle Isle scene. Run from a checkout with Playwright installed:
 * node scripts/trace-rider-shadows.mjs <dist> <report.json> [scratch pass, 1-based]
 * The original game determines success or failure. This observer only records fence signal times.
 */
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createCoopStaticServer} from './coop-static-server.mjs';

function observe(requestedPass) {
  const markers=[],pending=[];
  let pass=0,draws=0,truncated=false,device=null,active=false,object=null,timer=null;
  const events=window.__THREE_DEVTOOLS__??=new EventTarget();
  window.__riderShadowTrace=()=>({pass,draws,truncated,device,markers,pending:pending.length});
  events.addEventListener('observe',event=>{
    const renderer=event.detail;
    if(renderer?.domElement?.id!=='game'||typeof renderer.renderBufferDirect!=='function'||device!==null)return;
    const gl=renderer.getContext(),ext=gl.getExtension('WEBGL_debug_renderer_info');
    device=gl.getParameter(ext?.UNMASKED_RENDERER_WEBGL??gl.RENDERER);
    function poll(){
      timer=null;
      // GL fences are ordered. Stop at the first pending fence and yield to the game.
      while(pending.length){
        const {sync,row}=pending[0];
        const status=gl.clientWaitSync(sync,0,0);
        const elapsed=performance.now()-row.submittedMs;
        if(status===gl.TIMEOUT_EXPIRED&&elapsed<30000)break;
        row.state=status===gl.ALREADY_SIGNALED||status===gl.CONDITION_SATISFIED?'signaled':
          status===gl.TIMEOUT_EXPIRED?'observation-timeout':'wait-failed';
        row.observedMs=performance.now();gl.deleteSync(sync);pending.shift();
      }
      if(pending.length)timer=setTimeout(poll,20);
    }
    function mark(draw,edge,method,label){
      const row={draw,edge,method,object:label,submittedMs:performance.now(),state:'pending'};
      markers.push(row);
      const sync=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);
      if(!sync){row.state='unavailable';return;}
      pending.push({sync,row});
      if(timer===null)timer=setTimeout(poll,20);
    }
    const render=renderer.render,direct=renderer.renderBufferDirect;
    renderer.render=function(scene,camera){
      const target=renderer.getRenderTarget(),parent=active;
      const scratch=target?.width===1&&target.height===1&&camera.isOrthographicCamera&&
        document.querySelector('#loading')?.textContent==='Preparing rider shadows';
      active=scratch&&++pass===requestedPass;
      try{return render.call(this,scene,camera);}
      finally{active=parent;}
    };
    renderer.renderBufferDirect=function(camera,scene,geometry,material,mesh,group){
      const previous=object;
      object=active&&scene===null?(mesh.name||mesh.type):null;
      try{return direct.call(this,camera,scene,geometry,material,mesh,group);}
      finally{object=previous;}
    };
    function wrap(target,names){
      for(const method of names){
        const original=target?.[method];
        if(typeof original!=='function')continue;
        target[method]=function(...args){
          if(!active||object===null)return original.apply(this,args);
          const draw=++draws;
          if(draw>192){truncated=true;return original.apply(this,args);}
          mark(draw,'before',method,object);
          try{return original.apply(this,args);}
          finally{mark(draw,'after',method,object);}
        };
      }
    }
    wrap(gl,['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced']);
    wrap(gl.getExtension('WEBGL_multi_draw'),['multiDrawElementsWEBGL','multiDrawArraysWEBGL','multiDrawElementsInstancedWEBGL','multiDrawArraysInstancedWEBGL']);
  });
}

const [distArg,outputArg,passArg='1']=process.argv.slice(2),pass=Number(passArg);
if(!distArg||!outputArg||!Number.isSafeInteger(pass)||pass<1)throw Error('Expected a build directory, output file and optional positive pass number');
const dist=resolve(distArg),index=await readFile(resolve(dist,'index.html'));
const require=createRequire(resolve(import.meta.dirname,'../../../package.json'));
const {chromium}=require('@playwright/test');
const server=createCoopStaticServer(dist);
await new Promise((ok,fail)=>{server.once('error',fail);server.listen(0,'127.0.0.1',ok);});
let browser;
try{
  browser=await chromium.launch({channel:'chromium',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const page=await browser.newPage({viewport:{width:390,height:844}});
  const errors=[];
  page.on('pageerror',error=>errors.push(String(error)));
  await page.addInitScript(observe,pass);
  await page.goto('http://127.0.0.1:'+server.address().port+'/',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>['error','ready'].includes(document.querySelector('#welcome')?.dataset.state),null,{timeout:180000});
  await page.waitForFunction(()=>window.__riderShadowTrace().pending===0,null,{timeout:35000});
  const result=await page.evaluate(()=>({
    gameState:document.querySelector('#welcome').dataset.state,
    message:document.querySelector('#loading')?.textContent,trace:window.__riderShadowTrace()
  }));
  await writeFile(resolve(outputArg),JSON.stringify({indexSHA256:createHash('sha256').update(index).digest('hex'),
    browser:browser.version(),requestedPass:pass,errors,...result},null,2)+'\n');
  console.log(JSON.stringify({gameState:result.gameState,draws:result.trace.draws,truncated:result.trace.truncated}));
  if(!result.trace.draws||result.trace.truncated||result.trace.markers.some(row=>row.state!=='signaled'))process.exitCode=1;
}finally{try{await browser?.close();}finally{server.closeAllConnections();await new Promise(done=>server.close(done));}}
