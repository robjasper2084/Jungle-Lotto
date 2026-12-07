/** DOM/CSS fixture only: real guard/dialog/styles, synthetic interruption events,
 * no WebGL context, full-game execution, native GPU or performance certification.
 * Uses an already installed browser; never downloads one. Optional overrides:
 * BELLE_UI_BROWSER_PATH or BELLE_UI_BROWSER_CHANNEL=chrome. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';

const game=resolve(import.meta.dirname,'..'),device=process.env.BELLE_RECOVERY_DEVICE??'desktop';
assert(['desktop','phone'].includes(device),'BELLE_RECOVERY_DEVICE must be desktop or phone');
const viewport=device==='phone'?{width:390,height:844}:{width:1440,height:900};
const output=resolve(game,'output/graphics-recovery',device,'ui');
const gameRequire=createRequire(resolve(game,'package.json')),browserRequire=createRequire(resolve(game,'../../package.json'));
const report={version:1,scope:'DOM/CSS fixture; synthetic events; no WebGL or full-game evidence',device,viewport,passed:false,
 nativeGpuVerified:false,performanceVerified:false,physicalDeviceVerified:false,sources:[],cases:[],errors:[]};
await mkdir(output,{recursive:true});
const save=()=>writeFile(resolve(output,'report.json'),JSON.stringify(report,null,2)+'\n');
let browser;
try{
 const files=['src/belle/graphicsGuard.ts','src/belle/graphicsRecovery.ts','src/belle/style.css',
  'src/belle/loadingFilm.css','src/belle/wintergarden.css','src/belle/riverPilot.mjs'];
 const sources=new Map(await Promise.all(files.map(async file=>{
  const bytes=await readFile(resolve(game,file));report.sources.push({file,sha256:createHash('sha256').update(bytes).digest('hex')});
  return[file,bytes.toString()];
 })));
 const river=sources.get('src/belle/riverPilot.mjs').match(/\bcss\.textContent=`([^`]+)`;/)?.[1];
 assert(river&&!river.includes('${'),'Expected the actual static riverPilot CSS template');
 const css=['style.css','loadingFilm.css','wintergarden.css'].map(file=>sources.get('src/belle/'+file)).join('\n')+'\n'+river;
 const {build}=gameRequire('esbuild');
 const bundle=await build({entryPoints:[resolve(game,'src/belle/graphicsGuard.ts')],bundle:true,write:false,
  format:'iife',globalName:'BelleGraphicsGuard',platform:'browser',target:'es2022'});
 const {chromium}=browserRequire('playwright');
 const executablePath=process.env.BELLE_UI_BROWSER_PATH,channel=process.env.BELLE_UI_BROWSER_CHANNEL;
 assert(!(executablePath&&channel),'Choose either browser path or channel');
 browser=await chromium.launch({headless:true,...(executablePath?{executablePath}:channel?{channel}:{})});
 report.browser={name:'Chromium',version:browser.version(),headless:true,executablePath:executablePath??null,channel:channel??null};
 for(const mode of ['island','river','wintergarden'])for(const motion of ['no-preference','reduce']){
   const id=[device,mode,motion].join('-'),result={id,device,viewport,mode,motion,passed:false,states:[],screenshots:[],errors:[]};
   report.cases.push(result);
   const context=await browser.newContext({viewport,deviceScaleFactor:1,isMobile:device==='phone',hasTouch:device==='phone',reducedMotion:motion});
   const page=await context.newPage();page.setDefaultTimeout(5000);
   page.on('pageerror',error=>result.errors.push(error.stack??String(error)));
   page.on('console',message=>{if(message.type()==='error')result.errors.push(message.text());});
   const capture=async label=>{const file=id+'-'+label+'.png';await page.screenshot({path:resolve(output,file)});result.screenshots.push(file);};
   try{
    await page.setContent('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><title>Graphics recovery DOM fixture</title><body><canvas id="game"></canvas><header><nav><button id="outside">Island control</button></nav></header></body></html>');
    await page.addStyleTag({content:css});await page.addScriptTag({content:bundle.outputFiles[0].text});
    await page.evaluate(mode=>{
     let previous=document.querySelector('#outside');
     if(mode!=='island'){
      const prior=document.createElement('dialog');
      if(mode==='river')prior.id='river-pilot';else{prior.className='wintergarden';document.body.classList.add('wintergarden-active');}
      prior.innerHTML='<button id="mode-control" type="button">Mode control</button>';
      document.body.append(prior);prior.showModal();previous=prior.querySelector('button');
     }
     previous.focus();
     const canvas=document.querySelector('#game'),state={lost:false,attempts:0,resumes:0,status:[],previous};
     const guard=BelleGraphicsGuard.guardGraphics(canvas,message=>state.status.push(message));
     guard.connect({context:()=>({isContextLost:()=>state.lost}),suspend(){},
      async restore(){if(++state.attempts===1)throw Error('Intentional DOM fixture preparation failure');},resume(){state.resumes++;}});
     window.fixture={guard,state,canvas,
      lose(){state.lost=true;canvas.dispatchEvent(new Event('webglcontextlost',{cancelable:true}));},
      restore(){state.lost=false;canvas.dispatchEvent(new Event('webglcontextrestored'));}};
    },mode);
    const inspect=async phase=>{
     await page.waitForFunction(phase=>window.fixture.guard.snapshot().phase===phase,phase);
     await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
     const state=await page.evaluate(()=>{
      const dialog=document.querySelector('.graphics-recovery'),style=getComputedStyle(dialog),rect=dialog.getBoundingClientRect();
      const focus=document.activeElement,focusRect=focus.getBoundingClientRect(),buttons=[...dialog.querySelectorAll('button')].filter(button=>!button.hidden);
      const message=document.getElementById(dialog.getAttribute('aria-describedby'));
      return{phase:window.fixture.guard.snapshot().phase,open:dialog.open,modal:dialog.matches(':modal'),display:style.display,visibility:style.visibility,
       rect:{x:rect.x,y:rect.y,width:rect.width,height:rect.height},horizontalOverflow:dialog.scrollWidth>dialog.clientWidth,
       labelled:document.getElementById(dialog.getAttribute('aria-labelledby'))?.textContent,described:message?.textContent,
       live:message?.getAttribute('aria-live'),role:message?.getAttribute('role'),
       focusInside:dialog.contains(focus),focusVisible:focusRect.width>0&&focusRect.height>0&&getComputedStyle(focus).visibility==='visible',
       focusAction:focus.hasAttribute('data-retry')?'retry':focus.hasAttribute('data-reload')?'reload':focus.tagName,
       buttons:buttons.map(button=>{const r=button.getBoundingClientRect();return{text:button.textContent,width:r.width,height:r.height,
        inViewport:r.x>=0&&r.y>=0&&r.right<=innerWidth&&r.bottom<=innerHeight,
        hit:button.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))};}),
       reducedMotion:matchMedia('(prefers-reduced-motion: reduce)').matches,
       animations:dialog.getAnimations({subtree:true}).filter(animation=>animation.playState==='running').length};
     });
     result.states.push(state);
     assert.equal(state.open,true);assert.equal(state.modal,true);assert.equal(state.display,'grid');assert.equal(state.visibility,'visible');
     assert.deepEqual(state.rect,{x:0,y:0,...viewport});assert.equal(state.horizontalOverflow,false);
     assert(state.labelled&&state.described);assert.equal(state.live,'polite');assert.equal(state.role,'status');
     assert.equal(state.focusInside,true,'Initial focus must remain inside the native modal');
     assert.equal(state.focusVisible,true,'Native modal must not retain focus on its hidden Retry action');
     assert(state.buttons.length>0);for(const button of state.buttons){assert(button.width>=44&&button.height>=44);assert(button.inViewport);assert(button.hit);}
     assert.equal(state.reducedMotion,motion==='reduce');if(motion==='reduce')assert.equal(state.animations,0);
     return state;
    };
    await page.evaluate(()=>window.fixture.lose());const lost=await inspect('lost');
    assert.equal(lost.buttons.length,1);assert.equal(lost.buttons[0].text,'Reload island');await capture('lost');
    await page.keyboard.press('Escape');assert.equal(await page.locator('.graphics-recovery').evaluate(dialog=>dialog.open&&dialog.matches(':modal')),true);
    await page.evaluate(()=>window.fixture.restore());const failed=await inspect('failed');assert.equal(failed.buttons.length,2);
    // Native dialogs can briefly give the browser chrome focus (activeElement
    // becomes BODY). Neither forward nor reverse traversal may reach the game.
    const visited=[];
    for(const key of ['Tab','Tab','Tab','Shift+Tab','Shift+Tab','Shift+Tab']){
     await page.keyboard.press(key);
     const focus=await page.evaluate(()=>{const dialog=document.querySelector('.graphics-recovery'),active=document.activeElement;
      return{inside:dialog.contains(active),browserChrome:active===document.body,retry:active.hasAttribute('data-retry'),reload:active.hasAttribute('data-reload')};});
     visited.push(focus);assert(focus.inside||focus.browserChrome,'Keyboard focus escaped to a background game control');
    }
    assert(visited.some(f=>f.retry)&&visited.some(f=>f.reload),'Both visible actions must be keyboard reachable');result.keyboardTraversal=visited;
    await page.locator('[data-retry]').focus();
    const outline=await page.locator('[data-retry]').evaluate(button=>({style:getComputedStyle(button).outlineStyle,width:parseFloat(getComputedStyle(button).outlineWidth)}));
    assert.notEqual(outline.style,'none');assert(outline.width>=2,'Keyboard focus must be visible');
    await capture('retry');await page.keyboard.press('Enter');
    await page.waitForFunction(()=>window.fixture.guard.snapshot().phase==='ready');
    assert.equal(await page.locator('.graphics-recovery').count(),0);
    assert.deepEqual(await page.evaluate(()=>({focus:document.activeElement===window.fixture.state.previous,attempts:window.fixture.state.attempts,resumes:window.fixture.state.resumes})),{focus:true,attempts:2,resumes:1});
    await page.evaluate(()=>window.fixture.canvas.dispatchEvent(new Event('webglcontextcreationerror')));
    const unavailable=await inspect('unavailable');assert.equal(unavailable.labelled,'Graphics unavailable');assert.equal(unavailable.buttons.length,1);
    await page.keyboard.press('Escape');assert.equal(await page.locator('.graphics-recovery').evaluate(dialog=>dialog.open),true);
    assert.deepEqual(result.errors,[]);result.passed=true;
   }catch(error){result.errors.push(error.stack??String(error));try{await capture('failure');}catch{}}
   finally{await page.evaluate(()=>window.fixture?.guard.dispose()).catch(()=>{});await context.close();if(result.errors.length)result.passed=false;await save();}
 }
 assert.equal(report.cases.length,6);assert.equal(report.cases.every(result=>result.passed),true,'One or more DOM/CSS fixtures failed');
 report.passed=true;
}catch(error){report.errors.push(error.stack??String(error));process.exitCode=1;}
finally{
 await browser?.close().catch(error=>{report.errors.push(error.stack??String(error));report.passed=false;process.exitCode=1;});
 await save();console.log(JSON.stringify({passed:report.passed,cases:report.cases.length,scope:report.scope,report:resolve(output,'report.json')}));
}
