/** Candidate-only Maple High daylight witness on the actual built Belle Isle game.
 * Captures canvas images after the production camera/light/shadow update.
 * It is not a physical iPad measurement or a surveyed match to owner photographs. */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createCoopStaticServer} from './coop-static-server.mjs';
const game=resolve(import.meta.dirname,'..');
const require=createRequire(resolve(game,'../../package.json'));
const {chromium}=require('@playwright/test');
const style=['normal','reference','reference-original'].includes(process.env.MAPLE_REVIEW_STYLE)?process.env.MAPLE_REVIEW_STYLE:'normal';
const out=resolve(game,'output/maple-daylight',style);
await mkdir(out,{recursive:true});
const report={source:process.env.MAPLE_REVIEW_SOURCE_SHA||process.env.GITHUB_SHA||null,style,passed:false,hardwareCertified:false,limitations:['Native-browser software graphics, not iPad GPU timing','Camera is an estimated same-composition view, not a pixel-registered match to owner screenshots','Consecutive renderer frames show flicker candidates but do not by themselves certify color/shadow temporal parity'],frames:[],temporal:[],errors:[],settings:{quality:'high',hour:12.5,clouds:'clear',cap:30},visualFlickerCertified:false,physicalIpadFpsCertified:false};
const server=createCoopStaticServer(resolve(game,'dist'));
await new Promise((yes,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',yes);});
let browser,page;
try{
 browser=await chromium.launch({channel:'chromium',headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--gpu-watchdog-timeout-seconds=60']});
 const context=await browser.newContext({viewport:{width:1466,height:850},deviceScaleFactor:1,reducedMotion:'no-preference'});
 await context.addInitScript(()=>{
   const hub=new EventTarget();window.__THREE_DEVTOOLS__=hub;
   const state=window.__mapleWitness={frames:0,prepared:0,capture:false,frame:null,scene:null,renderer:null,pose:null,last:null,burst:null};
   const observed=new WeakSet();
   hub.addEventListener('observe',e=>{
     const renderer=e.detail;if(!renderer?.isWebGLRenderer||renderer.domElement?.id!=='game')return;
     if(state.renderer)return;state.renderer=renderer;
     const original=renderer.render;
     renderer.render=function(scene,camera){
       if(renderer.getRenderTarget()!==null||!scene?.getObjectByName?.('Belle Isle changing sky'))return original.call(this,scene,camera);
       state.scene=scene;state.cam=camera;
       if(camera?.isPerspectiveCamera&&!observed.has(camera)){
         observed.add(camera);const look=camera.lookAt;
         camera.lookAt=function(...args){
           if(!state.pose)return look.apply(this,args);
           this.position.set(...state.pose.position);this.fov=state.pose.fov;this.aspect=innerWidth/innerHeight;
           const result=look.call(this,...state.pose.target);
           this.updateProjectionMatrix();this.updateMatrixWorld();state.prepared++;return result;
         };
       }
       const result=original.call(this,scene,camera);state.frames++;
       if(state.capture||state.burst?.frames.length<state.burst?.limit){
         const mesh=scene.getObjectByName('Nearby maple leaves');
         let shadowLight=null;
         scene.traverse(o=>{if(!shadowLight&&o.isDirectionalLight&&o.castShadow&&o.shadow?.map)shadowLight=o;});
         const t=state.tree;
         const crownUv=t&&shadowLight&&mesh?.position.clone().set(t.x,t.crownY,t.z).applyMatrix4(shadowLight.shadow.matrix).toArray();
         const crownInShadowMap=!!(mesh?.castShadow&&crownUv?.every(v=>v>0&&v<1));
         const metadata={crownInShadowMap,crownUv,at:performance.now(),gameFrame:state.frames,prepared:state.prepared,
           drawCalls:renderer.info.render.calls,triangles:renderer.info.render.triangles,
           activeMaples:mesh?.count||0,quality:document.querySelector('#quality')?.value,
           shadowMap:renderer.shadowMap.enabled,shadowLightReady:!!shadowLight,
           shadowMapSize:shadowLight?.shadow.map?{width:shadowLight.shadow.map.width,height:shadowLight.shadow.map.height}:null};
         if(state.capture){
           state.last=metadata;
           state.frame=renderer.domElement.toDataURL('image/png');state.capture=false;
         }
         if(state.burst?.frames.length<state.burst?.limit){
           const burst=state.burst;
           try{
             const canvas=renderer.domElement,gl=renderer.getContext();
             const w=Math.min(256,Math.floor(canvas.width*.25));
             const h=Math.min(160,Math.floor(canvas.height*.20));
             const x=Math.floor((canvas.width-w)/2);
             // Default WebGL pixel origin is bottom left; this is a consistent
             // central receiver-region sample, not a claim of tracked leaf pixels.
             const y=burst.mode==='ground-shadow'?Math.floor(canvas.height*.08):Math.floor(canvas.height*.28);
             const pixels=new Uint8Array(w*h*4);
             gl.readPixels(x,y,w,h,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
             let diff=null;
             if(burst.previous){
               let sum=0,changed=0,veryChanged=0;
               const n=w*h;
               for(let i=0;i<pixels.length;i+=4){
                 const d=(Math.abs(pixels[i]-burst.previous[i])+Math.abs(pixels[i+1]-burst.previous[i+1])+Math.abs(pixels[i+2]-burst.previous[i+2]))/3;
                 sum+=d;
                 if(d>=8)changed++;
                 if(d>=32)veryChanged++;
               }
               diff={meanAbsRGB:sum/n,changedFraction:changed/n,largeChangeFraction:veryChanged/n};
             }
             burst.previous=pixels;
             burst.frames.push({...metadata,roi:{x,y,width:w,height:h},
               adjacent:diff,picture:canvas.toDataURL('image/png')});
           }catch(error){burst.error=String(error);}
         }
       }
       return result;
     };
   });
 });
 page=await context.newPage();page.setDefaultTimeout(90000);
 page.on('pageerror',e=>report.errors.push('pageerror '+String(e)));
 page.on('response',r=>{if(r.status()>=400)report.errors.push('HTTP '+r.status()+' '+r.url());});
 const url=new URL('http://127.0.0.1:'+server.address().port+'/');
 url.searchParams.set('profile','1');
 if(style.startsWith('reference'))url.searchParams.set('sunset','reference');
 if(style==='reference')url.searchParams.set('maple-crown-review','1');
 await page.goto(url.href,{waitUntil:'domcontentloaded',timeout:30000});
 await page.waitForFunction(()=>['ready','error'].includes(document.querySelector('#welcome')?.dataset.state),null,{timeout:180000});
 assert.equal(await page.locator('#welcome').getAttribute('data-state'),'ready',await page.locator('#loading').textContent());
 await page.locator('.cinema-ride-picker > summary').click();
 await page.locator('.ride-options label').filter({hasText:'One wheel'}).click();
 await page.getByRole('button',{name:'Use this ride',exact:true}).click();
 await page.locator('#start').click();
 if(!await page.locator('#ride-menu').isVisible())await page.locator('#tools-toggle').click();
 await page.locator('#map-open').click();
 // Same real guided visit across all styles, near the iPad's MacArthur landing photos.
 await page.locator('#guide-search').fill('MacArthur Bridge overlook');
 const card=page.locator('#landmarks .landmark').filter({has:page.locator('h3').filter({hasText:/MacArthur Bridge overlook/i})}).first();
 await card.waitFor({state:'visible',timeout:30000});
 report.guideDestination=await card.locator('h3').innerText();
 await card.getByRole('button',{name:/Travel/}).click();
 await page.locator('#guide').waitFor({state:'hidden',timeout:60000});
 if(!await page.locator('#ride-menu').isVisible())await page.locator('#tools-toggle').click();
 await page.locator('#settings-open').click();
 await page.locator('#quality').selectOption('high');
 await page.locator('#fps').selectOption('30');
 if(await page.locator('#sky-cycle').isChecked())await page.locator('#sky-cycle').uncheck();
 await page.locator('#sky-clouds').selectOption('clear');
 await page.locator('#sky-hour').evaluate(el=>{el.value='12.5';el.dispatchEvent(new Event('input',{bubbles:true}));});
 await page.locator('[data-close="settings"]').click();
 // Move the actual rider so the live shadow camera and near-detail ring
 // cover the selected mapped tree. Camera-only framing cannot do this.
 const sample=()=>page.evaluate(()=>{
   const {scene,cam}=window.__mapleWitness;
   let light;
   scene?.traverse(o=>{if(!light&&o.isDirectionalLight&&o.castShadow&&o.shadow?.map)light=o;});
   if(!light||!cam)throw Error('No shadow camera at the overlook');
   return {extent:light.shadow.camera.right,anchor:light.target.position.toArray(),heading:cam.getWorldDirection(cam.position.clone()).toArray()};
 });
 await page.waitForFunction(()=>window.__mapleWitness?.cam&&document.querySelector('#place')?.textContent.includes('MacArthur Bridge'),null,{timeout:60000});
 await page.locator('#game').focus();
 const firstFrame=await page.evaluate(()=>window.__mapleWitness.frames);
 await page.waitForFunction(before=>window.__mapleWitness.frames>=before+4&&!document.querySelector('dialog[open]'),firstFrame,{timeout:60000});
 const {anchor}=await sample();
 const {trees}=JSON.parse(await readFile(resolve(game,'dist/belle/nature/placements.json'),'utf8'));
 const distance=t=>Math.hypot(t.x-anchor[0],t.z-anchor[2]);
 const target=trees.filter(t=>t.id==='maple').sort((a,b)=>distance(a)-distance(b))[0];
 assert(target&&distance(target)<150,'Expected a mapped maple by the bridge');
 report.approach={anchor,target,arrived:false};
 let steering,lastProgress=Date.now(),closest=Infinity;
 await page.keyboard.down('ArrowUp');
 try{
   const deadline=Date.now()+180000;
   while(Date.now()<deadline){
     const {anchor:p,heading:d,extent}=await sample();
     const x=target.x-p[0],z=target.z-p[2];
     report.approach.last={anchor:p,heading:d};
     if(Math.hypot(x,z)<closest-1){closest=Math.hypot(x,z);lastProgress=Date.now();}
     if(Date.now()-lastProgress>25000)throw Error('No progress approaching the bridge maple');
     // Stop within the live shadow extent, before the roadside barrier.
     // Each capture still requires the projected crown inside the actual map.
     if(Math.hypot(x,z)<Math.min(42,extent*.76)){report.approach.arrived=true;break;}
     // Cross Riverbank Road south of the obstacle on the direct bearing.
     const aimZ=p[0]>target.x+45?z+22:z;
     const turn=Math.atan2(x*d[2]-aimZ*d[0],x*d[0]+aimZ*d[2]);
     const key=turn>.16?'ArrowLeft':turn<-.16?'ArrowRight':null;
     if(steering!==key){
       if(steering)await page.keyboard.up(steering);
       if(key)await page.keyboard.down(key);
       steering=key;
     }
     await page.waitForTimeout(110);
   }
 }finally{
   await page.keyboard.up('ArrowUp');
   if(steering)await page.keyboard.up(steering);
 }
 assert(report.approach.arrived,'Rider must approach the mapped bridge maple');
 await page.waitForFunction(()=>window.__mapleWitness?.scene?.getObjectByName?.('Nearby maple leaves')?.count>0,null,{timeout:120000});
 const tree=await page.evaluate(target=>{
   const mesh=window.__mapleWitness.scene.getObjectByName('Nearby maple leaves');
   mesh.geometry.computeBoundingBox();const bbox=mesh.geometry.boundingBox;
   let best=null;
   for(let i=0;i<mesh.count;i++){
     const m=mesh.matrixWorld.clone();mesh.getMatrixAt(i,m);m.premultiply(mesh.matrixWorld);
     const e=m.elements,x=e[12],y=e[13],z=e[14],scaleY=Math.hypot(e[4],e[5],e[6]);
     const height=Math.max(5,bbox.max.y*scaleY);
     const crownY=y+(bbox.max.y+bbox.min.y)*.5*scaleY;
     if(!Number.isFinite(height)||height>80)continue;
     if(Math.hypot(target.x-x,target.z-z)<.01)best={x,y,z,height,crownY,instance:i};
   }
   window.__mapleWitness.tree=best;
   return best;
 },target);
 assert(tree,'A real near maple must be visible from the MacArthur Bridge overlook; do not substitute a different view');
 report.tree=tree;
 const x=tree.x,y=tree.y,z=tree.z,h=tree.height;
 const poses=[
   {name:'daylight-maple-full-and-shadow',position:[x+h*1.12,y+h*.76,z+h*.99],target:[x,y+h*.48,z],fov:64},
   {name:'daylight-maple-underside',position:[x+Math.max(1.6,h*.11),y+Math.max(1.7,h*.13),z+Math.max(2,h*.14)],target:[x,y+h*.72,z],fov:72},
   {name:'daylight-maple-ground-shadow-a',position:[x+h*.80,y+h*.85,z+h*.70],target:[x,y+0.2,z],fov:62},
   {name:'daylight-maple-ground-shadow-b',position:[x+h*.80,y+h*.85,z+h*.70],target:[x,y+0.2,z],fov:62}
 ];
 for(const pose of poses){
   await page.evaluate(value=>{const s=window.__mapleWitness;s.pose=value;s.capture=false;s.frame=null;},pose);
   const count=await page.evaluate(()=>window.__mapleWitness.prepared);
   await page.waitForFunction(old=>window.__mapleWitness.prepared>=old+3,count,{timeout:90000});
   if(pose.name.endsWith('-b'))await page.waitForTimeout(850);
   await page.evaluate(()=>{const s=window.__mapleWitness;s.frame=null;s.capture=true;});
   await page.waitForFunction(()=>typeof window.__mapleWitness.frame==='string',null,{timeout:90000});
   const shot=await page.evaluate(()=>({data:window.__mapleWitness.frame,last:window.__mapleWitness.last}));
   const data=Buffer.from(shot.data.replace(/^data:image\/png;base64,/,''),'base64');
   assert(data.length>16000,'Screenshot empty');
   await writeFile(resolve(out,pose.name+'.png'),data);
   report.frames.push({name:pose.name,file:pose.name+'.png',pose,bytes:data.length,...shot.last});
 }
 // Two independent sequences of actual consecutive renderer frames: one
 // showing the crown with its ground receiver, one framed on the ground.
 // The toDataURL/readPixels observers add timing overhead: never use the
 // intervals measured here as a physical iPad FPS result.
 for(const mode of ['full-and-shadow','ground-shadow']){
   const pose=mode==='ground-shadow'?poses[2]:poses[0];
   await page.evaluate(value=>{
     const s=window.__mapleWitness;s.pose=value.pose;s.capture=false;s.frame=null;
     s.burst={mode:value.mode,limit:8,frames:[],previous:null,error:null};
   },{pose,mode});
   const starting=await page.evaluate(()=>window.__mapleWitness.prepared);
   await page.waitForFunction(before=>window.__mapleWitness.prepared>=before+8||!!window.__mapleWitness.burst?.error,
     starting,{timeout:90000});
   await page.waitForFunction(()=>window.__mapleWitness.burst?.frames.length===8||!!window.__mapleWitness.burst?.error,
     null,{timeout:90000});
   const payload=await page.evaluate(()=>{
     const {mode,frames,error}=window.__mapleWitness.burst;
     window.__mapleWitness.burst=null;
     return{mode,frames,error};
   });
   assert.equal(payload.error,null,'Consecutive-frame capture error');
   assert.equal(payload.frames.length,8,'Eight real consecutive rendered frames required');
   const series=[];
   for(const [index,frame] of payload.frames.entries()){
     const data=Buffer.from(frame.picture.replace(/^data:image\/png;base64,/,''),'base64');
     assert(data.length>16000,'Empty consecutive-frame screenshot');
     const file='temporal-'+mode+'-'+String(index).padStart(2,'0')+'.png';
     await writeFile(resolve(out,file),data);
     const {picture,...rest}=frame;
     series.push({...rest,file,bytes:data.length});
   }
   for(let i=1;i<series.length;i++){
     assert.equal(series[i].gameFrame,series[i-1].gameFrame+1,'Frames must be truly consecutive, never sampled or selectively dropped');
     assert(series[i].at>series[i-1].at,'Frame times must increase');
   }
   assert(series.every(row=>row.crownInShadowMap&&row.shadowMap&&row.shadowLightReady&&row.activeMaples>0&&row.quality==='high'),
     'Temporal recording requires real High maple shadows on every sample');
   report.temporal.push({mode,frames:series,limitations:['Readback causes overhead: not an FPS benchmark',
     'ROI pixel change is a diagnostic only; actual no-flicker and position parity require reviewing the recorded images']});
 }
 assert(report.frames.every(f=>f.crownInShadowMap&&f.prepared>0&&f.shadowMap&&f.activeMaples>0),'Native lighting camera/shadow pipeline must be active');
 assert.equal(report.guideDestination.toLowerCase().includes('macarthur bridge'),true,'Wrong geographic guide destination');
 assert.deepEqual(report.errors,[]);
 report.passed=true;
}catch(e){report.errors.push(String(e?.stack||e));process.exitCode=1;}
finally{await browser?.close().catch(e=>report.errors.push('Browser close '+e));server.closeAllConnections?.();await new Promise(ok=>server.close(ok));await writeFile(resolve(out,'report.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report,null,2));}
