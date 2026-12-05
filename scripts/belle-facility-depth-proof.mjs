/**
 * Diagnostic only: a bounded real Three r185 shadow-program preparation
 * fixture, not game performance, scene equivalence, or release acceptance.
 * No game code or existing acceptance driver is changed by this experiment.
 */
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';

const root=resolve(import.meta.dirname,'..');
const parent=resolve(root,'lottominded-ultra.io/games/gothtechnology2');
const game=resolve(parent,'belle-isle-source/game');
const require=createRequire(resolve(parent,'package.json'));
const {chromium}=require('@playwright/test');
const output=resolve(root,'artifacts/facility-depth-proof');
await mkdir(output,{recursive:true});
const head=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
const tree=execFileSync('git',['rev-parse','HEAD^{tree}'],{cwd:root,encoding:'utf8'}).trim();
const report={diagnosticOnly:true,releaseAcceptance:false,head,tree,passed:false,scope:'Synthetic two-tile facility fixture using installed Three and native Metal. No full-game or physical-device result.'};
let server,browser;
try{
 assert.equal(head,process.env.GITHUB_SHA,'Must use exact diagnostic checkout');
 const dependency=JSON.parse(await readFile(resolve(game,'node_modules/three/package.json'),'utf8'));
 assert.equal(dependency.version,'0.185.1');
 const files={};
 report.three={version:dependency.version,modules:{}};
 for(const file of ['three.module.js','three.core.js']){
  files['/three/'+file]=await readFile(resolve(game,'node_modules/three/build',file));
  report.three.modules[file]=createHash('sha256').update(files['/three/'+file]).digest('hex');
 }
 server=createServer((req,res)=>{
  if(req.url==='/'){res.writeHead(200,{'Content-Type':'text/html'});res.end('<!doctype html><meta charset="utf-8"><title>Facility depth diagnostic</title>');return;}
  if(req.url==='/favicon.ico'){res.writeHead(204);res.end();return;}
  if(files[req.url]){res.writeHead(200,{'Content-Type':'text/javascript'});res.end(files[req.url]);return;}
  res.writeHead(404);res.end();
 });
 await new Promise((done,fail)=>{server.once('error',fail);server.listen(0,'127.0.0.1',done);});
 assert.equal(process.platform,'darwin','Native fixture requires macOS');
 browser=await chromium.launch({channel:'chrome',headless:false,args:['--enable-gpu','--use-gl=angle','--use-angle=metal']});
 const page=await browser.newPage({viewport:{width:640,height:480}});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
 await page.goto('http://127.0.0.1:'+server.address().port+'/',{waitUntil:'domcontentloaded'});
 report.fixture=await page.evaluate(async()=>{
  const T=await import('/three/three.module.js');
  const width=240,height=180;
  const hash=async(bytes)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
  const pixelDiff=(a,b)=>{let differingBytes=0,maximumDelta=0;for(let i=0;i<a.length;i++){const d=Math.abs(a[i]-b[i]);if(d)differingBytes++;maximumDelta=Math.max(maximumDelta,d);}return {bytes:a.length,differingBytes,maximumDelta};};
  async function trial(mode){
   const renderer=new T.WebGLRenderer({antialias:false,preserveDrawingBuffer:true});
   renderer.setSize(width,height);renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap;renderer.shadowMap.autoUpdate=true;
   const gl=renderer.getContext(),debug=gl.getExtension('WEBGL_debug_renderer_info');
   const gpu=String(gl.getParameter(debug?.UNMASKED_RENDERER_WEBGL??gl.RENDERER));
   const multiDraw=renderer.extensions.has('WEBGL_multi_draw');
   const scene=new T.Scene();scene.background=new T.Color(0x7aa0c1);
   const camera=new T.PerspectiveCamera(48,width/height,.1,100);camera.position.set(5,7,12);camera.lookAt(0,0,0);
   const light=new T.DirectionalLight(0xffffff,2);light.position.set(3,9,4);light.castShadow=true;
   Object.assign(light.shadow.camera,{left:-8,right:8,top:8,bottom:-8,near:.5,far:40});light.shadow.camera.updateProjectionMatrix();light.shadow.mapSize.set(256,256);
   scene.add(light,light.target,new T.AmbientLight(0xffffff,.5));
   // Preserve one common light topology in every trial.
   for(let i=0;i<4;i++){const l=new T.SpotLight(0xffffff,0);l.position.set(i,5,-5);scene.add(l,l.target);}
   const floor=new T.Mesh(new T.PlaneGeometry(20,20),new T.MeshStandardMaterial({color:0xbababa}));floor.rotation.x=-Math.PI/2;floor.receiveShadow=true;scene.add(floor);
   function batch(side,x){
    const box=new T.BoxGeometry(1.4,2.8,1.4),mat=new T.MeshStandardMaterial({side,color:0xa05235});
    const m=new T.BatchedMesh(2,box.attributes.position.count*2,box.index.count*2,mat);
    for(let i=0;i<2;i++){const id=m.addInstance(m.addGeometry(box));m.setMatrixAt(id,new T.Matrix4().makeTranslation(x+i*2,1.4,0));m.setVisibleAt(id,side!==T.DoubleSide);}
    m.name='Mapped park facilities';m.userData.warmIslandShaders=true;m.castShadow=true;m.receiveShadow=true;m.sortObjects=false;m.visible=side!==T.DoubleSide;
    m.computeBoundingBox();m.computeBoundingSphere();scene.add(m);box.dispose();return m;
   }
   const ordinary=batch(T.FrontSide,-4),hidden=batch(T.DoubleSide,0);
   const target=new T.WebGLRenderTarget(width,height);
   const draw=renderer.renderBufferDirect,link=gl.linkProgram.bind(gl);
   let phase='prime-light-layout',links=0;
   const depthDraws=[];
   const snapshot=()=>({visible:hidden.visible,frustumCulled:hidden.frustumCulled,perObjectFrustumCulled:hidden.perObjectFrustumCulled,tiles:[hidden.getVisibleAt(0),hidden.getVisibleAt(1)],side:hidden.material.side,castShadow:hidden.castShadow,receiveShadow:hidden.receiveShadow,matrix:[0,1].map(i=>{const m=new T.Matrix4();hidden.getMatrixAt(i,m);return m.toArray();}),bounds:hidden.boundingSphere.toJSON?hidden.boundingSphere.toJSON():{center:hidden.boundingSphere.center.toArray(),radius:hidden.boundingSphere.radius}});
   const geometryIdentity=async()=>({position:await hash(hidden.geometry.attributes.position.array),index:await hash(hidden.geometry.index.array)});
   const before=snapshot(),geometryBefore=await geometryIdentity();
   let restored,geometryAfter,frozen,live,failure=null;
   try{
    gl.linkProgram=function(program){links++;return link(program);};
    renderer.renderBufferDirect=function(cam,sc,geo,material,object,group){
     const depth=sc===null;
     // Match the existing real shadow preparation path: no color draws in this phase.
     if(phase==='warm'&&!depth)return;
     const countBefore=links;
     const prepareOnly=phase==='warm'&&mode==='candidate'&&object===hidden&&depth;
     const colorWrite=material.colorWrite,depthWrite=material.depthWrite;
     try{
      if(prepareOnly){material.colorWrite=false;material.depthWrite=false;}
      draw.call(this,cam,sc,geo,material,object,group);
     }finally{if(prepareOnly){material.colorWrite=colorWrite;material.depthWrite=depthWrite;}}
     if(depth)depthDraws.push({phase,object:object===hidden?'hidden':object===ordinary?'ordinary':'other',side:material.side,linkCalls:links-countBefore,key:renderer.properties.get(material).currentProgram?.cacheKey??null,writesRestored:material.colorWrite===colorWrite&&material.depthWrite===depthWrite,drawCount:object.isBatchedMesh?object._multiDrawCount:null});
    };
    renderer.setRenderTarget(target);
    // Three r185 builds shadow programs before setting up the main view's lights.
    // Prime that exact topology with an ordinary color render, while the native
    // shadow scheduler is idle. The first failed fixture linked the no-light
    // warm variant, not the eventual gameplay depth program. Keep the negative
    // controls, original write checks, and full live readback unchanged.
    renderer.shadowMap.autoUpdate=false;renderer.shadowMap.needsUpdate=false;
    renderer.render(scene,camera);
    renderer.shadowMap.autoUpdate=true;renderer.shadowMap.needsUpdate=true;
    phase='warm';
    try{
     if(mode!=='baseline'){hidden.visible=true;hidden.frustumCulled=false;hidden.perObjectFrustumCulled=false;hidden.setVisibleAt(0,true);}
     renderer.render(scene,camera);
    }finally{
     hidden.setVisibleAt(0,before.tiles[0]);hidden.setVisibleAt(1,before.tiles[1]);
     hidden.visible=before.visible;hidden.frustumCulled=before.frustumCulled;hidden.perObjectFrustumCulled=before.perObjectFrustumCulled;
    }
    restored=snapshot();geometryAfter=await geometryIdentity();
    // Observe existing shadow output, not a freshly regenerated shadow map.
    phase='frozen';renderer.shadowMap.autoUpdate=false;renderer.shadowMap.needsUpdate=false;light.shadow.autoUpdate=false;light.shadow.needsUpdate=false;
    renderer.render(scene,camera);
    frozen=new Uint8Array(width*height*4);renderer.readRenderTargetPixels(target,0,0,width,height,frozen);
    // Then use the unmodified native path when both actual facility tiles become visible.
    phase='live';renderer.shadowMap.autoUpdate=true;light.shadow.autoUpdate=true;renderer.shadowMap.needsUpdate=true;
    hidden.visible=true;hidden.setVisibleAt(0,true);hidden.setVisibleAt(1,true);renderer.render(scene,camera);
    live=new Uint8Array(width*height*4);renderer.readRenderTargetPixels(target,0,0,width,height,live);
   }catch(error){failure=error.stack||String(error);}
   const glError=gl.getError(),lost=gl.isContextLost();
   renderer.renderBufferDirect=draw;
   const publicResult={mode,gpu,multiDraw,depthDraws,before,restored,geometryBefore,geometryAfter,glError,lost,failure,frozenHash:frozen?await hash(frozen):null,liveHash:live?await hash(live):null};
   renderer.setRenderTarget(null);target.dispose();light.shadow.dispose();for(const m of [floor,ordinary,hidden]){m.geometry.dispose();m.material.dispose();if(m.isBatchedMesh)m.dispose();}renderer.dispose();
   return {publicResult,frozen,live};
  }
  const baseline=await trial('baseline'),candidate=await trial('candidate'),negative=await trial('negative-writes-enabled');
  return {revision:T.REVISION,baseline:baseline.publicResult,candidate:candidate.publicResult,negative:negative.publicResult,comparison:{frozen:baseline.frozen&&candidate.frozen?pixelDiff(baseline.frozen,candidate.frozen):null,live:baseline.live&&candidate.live?pixelDiff(baseline.live,candidate.live):null,negative:baseline.frozen&&negative.frozen?pixelDiff(baseline.frozen,negative.frozen):null}};
 });
 report.browserErrors=errors;
 const {baseline,candidate,negative,comparison,revision}=report.fixture;
 assert.equal(revision,'185');assert.deepEqual(errors,[]);
 for(const t of [baseline,candidate,negative]){
  assert.match(t.gpu,/Metal/i);assert.doesNotMatch(t.gpu,/SwiftShader|llvmpipe|software rasterizer/i);assert.equal(t.multiDraw,true,'Actual multi-draw support required');
  assert.equal(t.failure,null);assert.equal(t.lost,false);assert.equal(t.glError,0);
  assert.deepEqual(t.before,t.restored,'Restore visibility, matrix, bounds and sidedness');
  assert.deepEqual(t.geometryBefore,t.geometryAfter,'Geometry must be unchanged');
  assert(t.depthDraws.every(d=>d.writesRestored),'Native material write flags must be restored');
  assert(!t.depthDraws.some(d=>d.phase==='frozen'),'Frozen shadow observation must not regenerate shadows');
 }
 const select=(t,phase)=>t.depthDraws.filter(d=>d.phase===phase&&d.object==='hidden');
 const baselineLive=select(baseline,'live'),candidateWarm=select(candidate,'warm'),candidateLive=select(candidate,'live');
 assert.equal(select(baseline,'warm').length,0);
 assert(baselineLive.length>0&&baselineLive.some(d=>d.linkCalls>0),'Negative baseline must reproduce a cold depth link');
 assert.equal(candidateWarm.length,1);assert.equal(candidateWarm[0].drawCount,1);assert.equal(candidateWarm[0].side,2);
 assert(candidateWarm[0].linkCalls>0,'Candidate must prepare the missing actual program');
 assert(candidateLive.length>0&&candidateLive.every(d=>d.linkCalls===0),'No new live hidden-batch depth links allowed');
 assert(candidateWarm[0].key&&baselineLive.some(d=>d.key===candidateWarm[0].key)&&candidateLive.every(d=>d.key===candidateWarm[0].key),'Require identical actual native cache key');
 assert.equal(comparison.frozen?.differingBytes,0,'Existing shadowed pixels must not change');
 assert.equal(comparison.live?.differingBytes,0,'Live fixture pixels must be identical');
 assert(comparison.negative?.differingBytes>0,'Negative control must reveal ghost shadow writes');
 report.passed=true;
}catch(error){report.failure=error.stack||String(error);process.exitCode=1;}
finally{
 if(browser)await browser.close().catch(error=>{report.cleanupError=String(error);report.passed=false;process.exitCode=1;});
 if(server)await new Promise(done=>server.close(done));
 await writeFile(resolve(output,'report.json'),JSON.stringify(report,null,2)+'\n');
 console.log(JSON.stringify({passed:report.passed,head:report.head,tree:report.tree,failure:report.failure,comparison:report.fixture?.comparison},null,2));
}
