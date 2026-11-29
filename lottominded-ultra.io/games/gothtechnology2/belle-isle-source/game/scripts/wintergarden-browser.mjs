import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {createCoopStaticServer} from './coop-static-server.mjs';
import {galleryRenderer,launchGalleryBrowser} from './gallery-renderer.mjs';

const game=resolve(import.meta.dirname,'..');
const {chromium,expect}=createRequire(resolve(game,'../../package.json'))('@playwright/test');
const phone=process.env.ENV_GALLERY_DEVICE==='phone';
const output=resolve(game,'output/wintergarden',phone?'phone':'desktop');
const server=createCoopStaticServer(resolve(game,'dist'));
const report={device:phone?'phone viewport':'desktop',errors:[],completed:[]};
let browser,page;

async function walk(key,until,arg){
 await page.keyboard.down(key);
 try{await page.waitForFunction(until,arg,{timeout:45000});}
 finally{await page.keyboard.up(key);}
}

try{
 await mkdir(output,{recursive:true});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 browser=await launchGalleryBrowser(chromium,'chrome');
 page=await browser.newPage({viewport:phone?{width:390,height:844}:{width:1440,height:900},
  deviceScaleFactor:1,isMobile:phone,hasTouch:phone,reducedMotion:phone?'reduce':'no-preference'});
 page.setDefaultTimeout(60000);
 page.on('pageerror',error=>report.errors.push(error.message));
 const chunks=[];
 page.on('response',response=>{
  if(/\/wintergarden-[^/]+\.js(?:\?|$)/i.test(response.url()))chunks.push(response.status());
 });
 const url=new URL(process.env.WINTERGARDEN_TEST_URL||'http://127.0.0.1:'+server.address().port+'/');
 url.searchParams.set('profile','1');
 url.searchParams.set('gds-capture','1');
 await page.goto(url.href,{waitUntil:'domcontentloaded'});
 await page.locator('#welcome[data-state="ready"]').waitFor({timeout:180000});
 report.renderer=await galleryRenderer(page);
 await page.locator('.cinema-ride-picker > summary').click();
 await page.locator('.ride-options label').filter({hasText:'One wheel'}).click();
 await page.getByRole('button',{name:'Use this ride',exact:true}).click();
 await page.locator('#start').click();
 await page.waitForFunction(()=>!document.body.classList.contains('at-start'),null,{timeout:150000});
 if(!await page.locator('#ride-menu').isVisible())await page.locator('#tools-toggle').click();
 await page.locator('#map-open').click();
 const card=page.locator('#landmarks .landmark').filter({has:page.getByRole('heading',{name:'RenCen Wintergarden',exact:true})});
 await card.getByRole('button',{name:'Visit Riverwalk entrance'}).click();
 const entry=page.locator('.wintergarden-entry');
 const rideTools=page.locator('#tools-toggle');
 const activate=control=>phone?control.tap():control.click();
 await expect(rideTools).toBeVisible();
 await expect(entry).toBeEnabled({timeout:60000});
 assert.equal(chunks.length,0,'Interior module loaded before entry');
 await activate(entry);
 const dialog=page.getByRole('dialog',{name:'RenCen Wintergarden'});
 await expect(dialog).toBeVisible();
 await expect(rideTools).toBeHidden();
 const observe=()=>window.__gdsCamera();
 await page.waitForFunction(()=>window.__gdsCamera().lastInteriorFrame>0);
 const lobby=await page.evaluate(observe);
 assert.equal(lobby.scene,'wintergarden');
 assert.deepEqual(lobby.position,[0,1.63,15]);
 assert.deepEqual(chunks,[200],'Expected one lazy-loaded interior module');
 report.completed.push('Guide travel and on-foot river entrance');
 await page.screenshot({path:resolve(output,'lobby.jpg'),type:'jpeg'});
 // Count intervals between submitted interior frames on the shared game renderer.
 report.frameTiming=await page.evaluate(()=>new Promise((resolve,reject)=>{
  const intervals=[];let previous=0;
  const timeout=setTimeout(()=>reject(Error('No sustained interior frames')),45000);
  function poll(){
   const now=window.__gdsCamera().lastInteriorFrame;
   if(now>previous){if(previous)intervals.push(now-previous);previous=now;}
   if(intervals.length<180){requestAnimationFrame(poll);return;}
   clearTimeout(timeout);intervals.sort((a,b)=>a-b);
   resolve({samples:intervals.length,medianMs:intervals[90],p95Ms:intervals[170],maxMs:intervals.at(-1)});
  }
  requestAnimationFrame(poll);
 }));
 if(phone){
  const button=dialog.getByRole('button',{name:'Walk forward'});const box=await button.boundingBox();
  assert(box,'Missing touch movement control');
  const session=await page.context().newCDPSession(page);
  await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:box.x+box.width/2,y:box.y+box.height/2}]});
  try{await page.waitForFunction(()=>window.__gdsCamera().position[2]<13);}
  finally{await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});}
  report.completed.push('Touch walking');
 }
 await walk('d',()=>window.__gdsCamera().position[0]>8.9);
 await walk('w',()=>window.__gdsCamera().position[2]<11.1);
 await dialog.getByRole('button',{name:'Information kiosk'}).click();
 await expect(dialog.getByRole('complementary',{name:'Wintergarden information'})).toBeVisible();
 await page.keyboard.press('Escape');
 await expect(dialog.getByRole('complementary',{name:'Wintergarden information'})).toBeHidden();
 report.completed.push('Lobby kiosk and keyboard dismissal');
 await walk('a',()=>window.__gdsCamera().position[0]<-21.7);
 await walk('w',()=>window.__gdsCamera().position[2]<-10.3);
 await dialog.getByRole('button',{name:'Upper gallery',exact:true}).click();
 await expect(dialog.locator('[data-level]')).toHaveText('Upper gallery',{timeout:30000});
 const gallery=await page.evaluate(observe);assert(gallery.position[1]>12);
 await walk('s',()=>window.__gdsCamera().position[0]<-24);
 await page.screenshot({path:resolve(output,'upper-gallery.jpg'),type:'jpeg'});
 await walk('w',()=>window.__gdsCamera().position[0]>-20.3);
 await dialog.getByRole('button',{name:'Mezzanine',exact:true}).click();
 await expect(dialog.locator('[data-level]')).toHaveText('Mezzanine',{timeout:30000});
 report.completed.push('Glass elevator and upper-level walking');
 for(let i=0;i<3;i++){
  await activate(dialog.getByRole('button',{name:'Return to Riverwalk'}));
  await expect(entry).toBeVisible({timeout:45000});
  await expect(entry).toBeEnabled();
  const outside=await page.evaluate(observe);
  assert.equal(outside.scene,'exterior');
  await expect(rideTools).toBeVisible();
  assert(Math.hypot(outside.position[0]+3085,outside.position[2]-2073)<8,'Wrong exit location');
  if(i<2){
   await activate(entry);
   await expect(dialog.locator('[data-level]')).toHaveText('Riverwalk lobby');
  }
 }
 assert.deepEqual(chunks,[200],'Repeat entry fetched an additional interior module');
 report.completed.push('Repeated return to the same Riverwalk entrance');
 assert.deepEqual(report.errors,[]);
} catch(error){
 report.failure=String(error);
 if(page)await page.screenshot({path:resolve(output,'failure.jpg'),type:'jpeg',timeout:10000}).catch(()=>{});
 throw error;
} finally{
 try{await writeFile(resolve(output,'report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report));}
 finally{await browser?.close();server.closeAllConnections();server.close();}
}
