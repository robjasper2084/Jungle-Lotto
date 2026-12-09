import assert from 'node:assert/strict';
import {createReadStream} from 'node:fs';
import {mkdir,stat,readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {PUBLIC_VIDEO_PINS,PUBLIC_VIDEO_SOURCE} from './share-public-videos.mjs';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {resolve,extname,sep} from 'node:path';
const repo=resolve(import.meta.dirname,'..'),root=resolve(repo,'_site');
const require=createRequire(resolve(repo,'lottominded-ultra.io/games/gothtechnology2/package.json'));
const {chromium}=require('playwright');
const mime={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.jpeg':'image/jpeg','.mp4':'video/mp4','.mp3':'audio/mpeg','.json':'application/json'};
const server=createServer(async(req,res)=>{
  try{
    const pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
    if(!pathname.startsWith('/Jungle-Lotto/')){res.writeHead(404).end();return;}
    let file=resolve(root,pathname.slice('/Jungle-Lotto/'.length));
    if(!file.startsWith(root+sep)){res.writeHead(403).end();return;}
    if((await stat(file)).isDirectory())file=resolve(file,'index.html');
    const size=(await stat(file)).size;
    res.writeHead(200,{'Content-Type':mime[extname(file)]||'application/octet-stream','Content-Length':size});
    createReadStream(file).pipe(res);
  }catch{res.writeHead(404).end('Not found');}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin=`http://127.0.0.1:${server.address().port}`;
const browser=await chromium.launch({headless:true});
const output=resolve(process.env.PAGES_BROWSER_OUTPUT || resolve(repo,'output/pages-browser'));await mkdir(output,{recursive:true});
// Exercise the immutable publication URLs with real network and video
// decoding. The diagnostic player does not mock requests or use a local copy.
async function verifyPinnedVideoPlayback(){
  const manifest=JSON.parse(await readFile(resolve(root,'pages-artifact-manifest.json'),'utf8'));
  const receipt=manifest.publicVideoSharing;
  assert.equal(receipt.source,PUBLIC_VIDEO_SOURCE);
  assert.equal(receipt.files,PUBLIC_VIDEO_PINS.length);
  assert.equal(receipt.assets.length,PUBLIC_VIDEO_PINS.length);
  for(const pin of PUBLIC_VIDEO_PINS){
    const record=receipt.assets.find(a=>a.path===pin.path);
    assert.ok(record,'Missing exact video receipt: '+pin.path);
    assert.equal(record.gitBlob,pin.gitBlob);
    const url=PUBLIC_VIDEO_SOURCE+pin.path;
    for(const loader of pin.loaders){
      const body=await readFile(resolve(root,'lottominded-ultra.io',loader),'utf8');
      assert.ok(body.includes(url),'Packaged loader missing exact remote URL: '+loader);
    }
    const response=await fetch(url,{signal:AbortSignal.timeout(90000)});
    assert.equal(response.status,200,'Remote video must be retrievable: '+url);
    assert.equal(response.url,url,'Unexpected final video URL');
    const bytes=Buffer.from(await response.arrayBuffer());
    assert.equal(bytes.length,record.bytes);
    assert.equal(createHash('sha256').update(bytes).digest('hex'),record.sha256);
    assert.equal(createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex'),pin.gitBlob);
    console.log('PASS remote exact bytes: '+pin.path+' sha256='+record.sha256+' bytes='+bytes.length);
    for(const [name,options] of [
      ['desktop',{viewport:{width:1440,height:900}}],
      ['phone-touch',{viewport:{width:393,height:852},isMobile:true,hasTouch:true,deviceScaleFactor:1}],
    ]){
      const context=await browser.newContext(options);
      try{
        const page=await context.newPage();
        await page.goto(origin+'/Jungle-Lotto/pages-artifact-manifest.json');
        await page.setContent('<video controls muted playsinline preload="metadata" style="width:90vw;max-width:720px"></video><button id="play">Play</button>');
        await page.evaluate(source=>{
          const video=document.querySelector('video');
          window.__videoProbe={frames:0,error:null};
          video.addEventListener('error',()=>{window.__videoProbe.error=video.error?.message||'media error';});
          if(typeof video.requestVideoFrameCallback!=='function')throw Error('Decoded video frame probe unavailable');
          const frame=()=>{window.__videoProbe.frames++;video.requestVideoFrameCallback(frame);};
          video.requestVideoFrameCallback(frame);
          video.src=source;
          document.querySelector('#play').addEventListener('click',()=>{video.play().catch(e=>{window.__videoProbe.error=e.message;});});
        },url);
        const play=page.locator('#play');
        if(name==='phone-touch')await play.tap();else await play.click();
        await page.waitForFunction(()=>{
          const v=document.querySelector('video'),p=window.__videoProbe;
          if(p.error)throw Error(p.error);
          return Number.isFinite(v.duration)&&v.duration>1&&v.videoWidth>0&&v.videoHeight>0&&v.currentTime>0.35&&p.frames>=2;
        },null,{timeout:60000});
        const seek=await page.evaluate(()=>{
          const v=document.querySelector('video'),p=window.__videoProbe;
          v.pause();
          const time=v.duration*0.6;
          const frames=p.frames;
          v.currentTime=time;
          return {time,frames};
        });
        await page.waitForFunction(({time})=>{
          const v=document.querySelector('video'),p=window.__videoProbe;
          if(p.error)throw Error(p.error);
          return !v.seeking&&v.readyState>=2&&Math.abs(v.currentTime-time)<0.25;
        },seek,{timeout:45000});
        if(name==='phone-touch')await play.tap();else await play.click();
        await page.waitForFunction(({time,frames})=>{
          const v=document.querySelector('video'),p=window.__videoProbe;
          if(p.error)throw Error(p.error);
          return !v.seeking&&v.currentTime>time+0.15&&p.frames>=frames+2;
        },seek,{timeout:60000});
        const result=await page.evaluate(()=>{
          const v=document.querySelector('video');
          v.pause();
          return {src:v.currentSrc,width:v.videoWidth,height:v.videoHeight,duration:v.duration,currentTime:v.currentTime,decodedFrames:window.__videoProbe.frames};
        });
        assert.equal(result.src,url);
        await page.screenshot({path:resolve(output,name+'-'+pin.path.split('/').at(-1)+'.png')});
        console.log('PASS remote video playback and seek '+name+' '+JSON.stringify(result));
      }finally{await context.close();}
    }
  }
}

try{
  await verifyPinnedVideoPlayback();
  for(const [name,viewport] of [['desktop',{width:1440,height:900}],['mobile',{width:390,height:844}]]){
    const context=await browser.newContext({viewport,reducedMotion:'reduce'}),page=await context.newPage();
    const errors=[],shared=[];page.on('pageerror',e=>errors.push(e.message));
    page.on('response',r=>{if(r.status()>=400)errors.push(`${r.status()} ${r.url()}`);if(r.url().includes('/games/shadow-ops-canvas/assets/'))shared.push(r.url());});
    await page.goto(origin+'/Jungle-Lotto/lottominded-ultra.io/games/gothtechnology2/#underground-rewards');
    await page.getByText('Choose a game',{exact:true}).click();
    await page.locator('[data-open-reward-game="static-wars"]').click();
    await page.locator('#underground-dialog [data-underground-loading]').waitFor({state:'hidden',timeout:60000});
    const frame=page.frames().find(f=>f.parentFrame()===page.mainFrame());
    await frame.getByRole('button',{name:'Solo Run',exact:true}).click();
    const skip=frame.getByRole('button',{name:'Skip Intro',exact:true});if(await skip.isVisible())await skip.click();
    await frame.waitForFunction(()=>window.RahbeArcadeGame.getStats().mode==='playing');
    await frame.locator('#game').focus();await page.keyboard.down('d');await page.keyboard.down('j');
    await frame.waitForFunction(()=>window.RahbeArcadeGame.getStats().score>0,null,{timeout:30000});
    await page.keyboard.up('d');await page.keyboard.up('j');
    await page.screenshot({path:resolve(output,name+'-shared-shadow-assets.png')});
    await page.locator('#underground-dialog [data-close-dialog]').click();
    assert.ok(shared.length>10,'game media must load through the existing shared asset URLs');
    await page.locator('[data-open-reward-game="vault-rush"]').click();
    await page.locator('#underground-dialog [data-underground-loading]').waitFor({state:'hidden',timeout:60000});
    const vault=page.frames().find(f=>f.parentFrame()===page.mainFrame());
    await vault.locator('#start').click();
    await vault.waitForFunction(()=>window.RahbeArcadeGame.getStats().score>0,null,{timeout:30000});
    await vault.locator('#pause').click();
    await page.screenshot({path:resolve(output,name+'-packaged-vault-rush.png')});
    await vault.locator('#arcade-link').click();
    await page.locator('#underground-dialog').waitFor({state:'hidden'});
    await page.locator('#underground-dialog iframe').waitFor({state:'detached'});
    assert.equal(page.frames().length,1,'Vault Rush must return to the outer storefront');
    await page.locator('[data-open-reward-game="gothtechnology"]').click();
    await page.locator('#underground-dialog [data-underground-loading]').waitFor({state:'hidden',timeout:60000});
    const fighter=page.frames().find(f=>f.parentFrame()===page.mainFrame()),canvas=fighter.locator('#game');
    const box=await canvas.boundingBox();
    await canvas.click({position:{x:280/1280*box.width,y:575/720*box.height}});
    await fighter.waitForFunction(()=>window.__gothTechnologyGame.phase==='gameSelect');
    const grid=await canvas.boundingBox();
    await canvas.click({position:{x:1048/1280*grid.width,y:340/720*grid.height}});
    await fighter.waitForURL('**/opengw-levels/?arcade=1');
    await fighter.getByRole('button',{name:'Start Sector 1',exact:true}).click();
    await fighter.waitForFunction(()=>window.RahbeArcadeGame.getStats().seconds>=2);
    await fighter.locator('#bombAction:visible, .td-battle [data-control="bomb"]:visible').click();
    await fighter.waitForFunction(()=>window.RahbeArcadeGame.getStats().score>0);
    await fighter.locator('#pauseAction:visible, .td-battle .td-menu:visible').click();
    await page.waitForFunction(()=>Object.values(JSON.parse(localStorage.getItem('gothtechnology.arcade.discount-preview.v2')).runs).some(run=>run.game==='static-wave'&&run.score>0));
    assert.equal(await page.locator('#underground-title').textContent(),'2084 Static WAV');
    await page.screenshot({path:resolve(output,name+'-packaged-static-wav.png')});
    await page.locator('#underground-dialog [data-close-dialog]').click();
    assert.equal(await page.locator('a[href*="c-files"]').count(),0);
    const removed=await context.request.get(origin+'/Jungle-Lotto/lottominded-ultra.io/games/gothtechnology2/c-files/');
    assert.equal(removed.status(),404);
    assert.deepEqual(errors,[]);console.log(`PASS ${name}: packaged Shadow Ops, Vault Rush, and Game Grid Static WAV play and bank rewards; C-Files removed; no browser errors`);
    await page.goto(origin+'/Jungle-Lotto/lotto%20mind%20refined/');
    await page.locator('.hud-allowance').waitFor();
    const enter=page.getByRole('button',{name:'Enter LottoMind App',exact:true});if(await enter.isVisible())await enter.click();
    await page.getByRole('button',{name:'GOTHTECHNOLOGY × LottoMind',exact:true}).click();
    await page.getByRole('button',{name:'Shop GOTHTECHNOLOGY',exact:true}).click();
    await page.locator('.gt-product').first().waitFor();
    assert.equal(await page.locator('.gt-product').count(),19);
    assert.equal(await page.locator('.gt-product-copy > small').first().textContent(),'Knight Protocol');
    await page.getByLabel('Search products',{exact:true}).fill('hoodie');
    assert.equal(await page.locator('[data-gt-count]').textContent(),'2 products');
    await page.getByText('Pricing & details',{exact:true}).first().click();
    assert.ok(await page.locator('.gt-product details').first().evaluate(node=>node.open));
    await page.screenshot({path:resolve(output,name+'-packaged-companion.png')});
    assert.deepEqual(errors,[]);console.log(`PASS ${name}: packaged LottoMind loads the shared catalog, named collections and pricing dropdowns`);
    await context.close();
  }
}finally{await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
