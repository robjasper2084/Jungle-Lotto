// Exercise the built Boat Club ride with real input. This does not replace the
// separate dive lab, physical-device checks or sustained frame-time gates.
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {createCoopStaticServer} from './coop-static-server.mjs';
import {createNativeTouchSequence} from './native-touch-sequence.mjs';

const game=resolve(import.meta.dirname,'..'),{chromium}=createRequire(resolve(game,'../../package.json'))('@playwright/test');
const [craft='red',device='desktop']=process.argv.slice(2);
assert(['red','silver'].includes(craft)&&['desktop','phone'].includes(device));
const phone=device==='phone',out=resolve(game,'output/river-explorer',craft+'-'+device);
await mkdir(out,{recursive:true});
const server=createCoopStaticServer(resolve(game,'dist'));
await new Promise((ok,fail)=>server.once('error',fail).listen(0,'127.0.0.1',ok));
const report={craft,device,passed:false,errors:[],captures:[]};
let browser,page;
try{
 const args=process.platform==='win32'?['--use-angle=d3d11']:process.platform==='darwin'?['--use-angle=metal']:[];
 browser=await chromium.launch({channel:'chrome',args:[...args,'--enable-gpu']});
 const context=await browser.newContext({viewport:phone?{width:390,height:844}:{width:1440,height:900},
  hasTouch:phone,deviceScaleFactor:1,reducedMotion:phone?'reduce':'no-preference'});
 page=await context.newPage();
 page.on('pageerror',error=>report.errors.push(error.message));
 page.on('console',message=>{if(message.type()==='error')report.errors.push(message.text().slice(0,400));});
 page.on('response',response=>{if(response.status()>=400)report.errors.push(response.status()+' '+response.url());});
 const pilot=page.locator('#river-pilot'),control=id=>pilot.locator('[data-exp="'+id+'"]');
 const toggle=pilot.locator('.exp-toggle'),wave=()=>pilot.evaluate(el=>el.wave);
 const capture=async name=>{
  const state=await wave();
  report.captures.push({name,state});
  console.log(name,state.camera,state.mode,state.depth,state.light);
  await page.screenshot({path:resolve(out,name+'.png')});
 };
 const press=el=>phone?el.tap({timeout:9000}):el.click({timeout:9000});
 const expand=async open=>{
  if(await toggle.getAttribute('aria-expanded')!==String(open))await press(toggle);
 };
 const touch=async(el,move,ms)=>{
  const box=await el.boundingBox();assert(box);
  const contact={id:1,x:box.x+box.width/2,y:box.y+box.height/2};
  const hit=await page.evaluate(({x,y})=>document.elementFromPoint(x,y)?.closest('#r-zone,[data-cmd=surface]')?.id??null,contact);
  if(move)assert.equal(hit,'r-zone','The visible steering ring must receive the touch');
  else assert.notEqual(hit,null,'The Surface button must receive the touch');
  const client=await context.newCDPSession(page),sequence=createNativeTouchSequence((cmd,payload)=>client.send(cmd,payload));
  try{
   await sequence.dispatch('touchStart',[contact]);
   if(move)await sequence.dispatch('touchMove',[{id:1,x:contact.x+35,y:contact.y-60}]);
   await page.waitForTimeout(ms);
   await sequence.dispatch('touchEnd',[]);
  }finally{await sequence.cancelActive();await client.detach();}
 };
 const wait=(f,timeout=8000)=>page.waitForFunction(f,undefined,{timeout});
 await page.goto('http://127.0.0.1:'+server.address().port+'/?profile=1&ride='+craft,{waitUntil:'domcontentloaded'});
 await wait(()=>['ready','error'].includes(document.querySelector('#welcome')?.dataset.state),160000);
 assert.equal(await page.locator('#welcome').getAttribute('data-state'),'ready');
 report.renderer=await page.evaluate(()=>{
  const gl=document.querySelector('#game').getContext('webgl2');
  const ext=gl.getExtension('WEBGL_debug_renderer_info');
  return gl.getParameter(ext?ext.UNMASKED_RENDERER_WEBGL:gl.RENDERER);
 });
 assert.doesNotMatch(report.renderer,/swiftshader|llvmpipe/i);
 await page.locator('#start').click();
 await wait(()=>document.querySelector('#river-pilot[open]')?.wave,150000);
 assert.equal(await pilot.getAttribute('data-craft'),craft);
 assert.equal(await pilot.getAttribute('data-depth-source'),'authored-game-bed');
 await capture('launch');
 if(phone)await expand(true);else await page.keyboard.press('h');
 assert.equal(await toggle.getAttribute('aria-expanded'),'true');
 await capture('controls');await press(control('dock'));
 await wait(()=>document.querySelector('#river-pilot').dataset.station==='guiding');
 await wait(()=>document.querySelector('#river-pilot').wave.depth>2,20000);
 await capture('dive');
 await wait(()=>document.querySelector('#river-pilot').wave.docked==='club-observatory',45000);
 const docked=await wave();assert.equal(docked.depth,3.25);
 await expand(true);await capture('docked');await press(control('enter'));
 await wait(()=>document.querySelector('#river-pilot').wave.camera==='station');
 await capture('habitat');
 // The floating input zone extends behind the helm bar. Aim at the visible
 // steering ring, not the centre of the invisible 38vh gesture rectangle.
 if(phone)await touch(pilot.locator('#r-ring'),true,1050);
 else{
  await page.keyboard.down('w');await page.keyboard.down('a');await page.waitForTimeout(1000);
  await page.keyboard.up('a');await page.keyboard.up('w');
 }
 const walk=await wave();assert.equal(walk.x,docked.x);assert.equal(walk.z,docked.z);
 assert(Math.hypot(walk.walk.x,walk.walk.z)>.02&&Math.abs(walk.walk.heading)>.03);
 await capture('walk');await press(control('return'));
 await wait(()=>document.querySelector('#river-pilot').wave.camera==='chase');
 await press(control('dock'));await wait(()=>!document.querySelector('#river-pilot').wave.docked);
 await press(control('observe'));await wait(()=>document.querySelector('#river-pilot').wave.light!=='off');
 await capture('lamps');await press(control('hover'));await press(control('down'));
 await wait(()=>document.querySelector('#river-pilot').wave.trim>0);
 const trim=await wave();assert(trim.hold>2.95);assert(['dim','survey'].includes(trim.light));
 await press(control('level'));await expand(false);
 for(const name of ['cockpit','orbit','follow','periscope','chase']){
  await press(pilot.locator('[data-view="'+name+'"]'));
  // Scope falls back to chase at depth, then becomes available at the surface.
  await page.waitForFunction(mode=>document.querySelector('#river-pilot').wave.camera===mode,
   name==='periscope'?'chase':name,{timeout:8000});
  if(name==='cockpit'||name==='orbit')await capture(name);
 }
 if(phone)await touch(pilot.locator('[data-cmd=surface]'),false,500);
 else{await page.keyboard.down('g');await page.waitForTimeout(500);await page.keyboard.up('g');}
 await wait(()=>document.querySelector('#river-pilot').wave.depth<.01,18000);
 const recovery=await wave();assert.equal(recovery.hold,null);assert.equal(recovery.light,'off');
 await capture('recovery');await press(pilot.locator('[data-view=periscope]'));
 await wait(()=>document.querySelector('#river-pilot').wave.camera==='periscope');
 await capture('scope');await press(pilot.locator('.water-home'));
 await pilot.waitFor({state:'detached',timeout:6000});
 await page.screenshot({path:resolve(out,'menu.png')});
 assert.deepEqual(report.errors,[]);report.passed=true;console.log('Ride returned to menu.');
}catch(error){
 report.errors.push(String(error.stack));
 await page?.screenshot({path:resolve(out,'failed.png'),timeout:10000}).catch(()=>{});
 throw error;
}finally{
 await browser?.close();server.close();
 await writeFile(resolve(out,'report.json'),JSON.stringify(report,null,2)+'\n');
}
