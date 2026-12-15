// Opt-in geographic survey review. No second renderer, no fabricated depth grid.
// Uploaded review files cannot authorize submarine movement.
import * as T from 'three';
import {validateReviewGrid,createShorelineMask,buildSurveyRiverbed} from './seabreacherZGeography.mjs';
import {prepareGeographicPilot} from './seabreacherZGeoPilot.mjs';
import {createSeabreacherZVisual} from './seabreacherZVisual.mjs';
import {chooseSurveyInspection} from './seabreacherZGeoInspection.mjs';
import {installSeabreacherReviewChrome} from './seabreacherZReviewChrome.mjs';
import {createSeabreacherCinematic} from './seabreacherZCinematic.mjs';
import {installZCinematicControls} from './seabreacherZCinematicControls.mjs';
const sourceBase='https://data.ngdc.noaa.gov/platforms/ocean/nos/coast/H12001-H14000';
const expected=['H13618','H13619'];
const sha=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
const text=bytes=>JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
const digest=s=>typeof s==='string'&&/^[0-9a-f]{64}$/.test(s);
export async function readGeographicReview(packBytes,reportBytes,mapBytes){
 if(!crypto.subtle||packBytes.byteLength>8000000||reportBytes.byteLength>200000||mapBytes.byteLength>12000000)throw Error('Survey review file budget exceeded or secure hashing unavailable');
 const [packSha256,mapSha256]=await Promise.all([sha(packBytes),sha(mapBytes)]);
 const pack=text(packBytes),report=text(reportBytes),map=text(mapBytes),g=validateReviewGrid(pack);
 if(report.status!=='review-only'||report.packSha256!==packSha256||report.gameMapSha256!==mapSha256||report.totalCells!==g.cols*g.rows||g.cols*g.rows>12000)throw Error('Review receipt does not match current map or survey pack');
 if(!Array.isArray(pack.sources)||pack.sources.length!==expected.length||!pack.sources.every((s,i)=>s.id===expected[i]&&s.url===sourceBase+'/'+s.id+'/BAG/'+s.id+'_MB_50cm_LWD_1of1.bag'&&digest(s.sha256)&&typeof s.verticalDatum==='string'&&typeof s.horizontalDatum==='string'&&typeof s.transform==='string'))throw Error('Unexpected survey source catalog');
 if(pack.cells.some(c=>c!==null&&(!Number.isInteger(c.source)||c.source<0||c.source>=expected.length)))throw Error('Invalid source index');
 const mask=createShorelineMask(pack,map);
 if(mask.receipt.surveyed!==report.coveredCells||!mask.receipt.surveyed)throw Error('Coverage receipt mismatch or empty survey');
 return {pack,map,mask,identity:{packSha256,mapSha256},grid:g};
}
function releaseGroup(group){
 const geometries=new Set(),materials=new Set();
 group.traverse(o=>{if(o.isMesh){geometries.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:[o.material])materials.add(m);if(o.isInstancedMesh)o.dispose();}});
 for(const g of geometries)g.dispose();for(const m of materials)m.dispose();group.removeFromParent();
}
function buildSceneGroup(r,mask){
 const group=new T.Group(),g=r.grid,bed=new T.MeshStandardMaterial({vertexColors:true,roughness:.95,side:T.DoubleSide});
 const chunks=buildSurveyRiverbed(r.pack,mask);
 let triangles=0;
 for(const c of chunks){
  const geo=new T.BufferGeometry();geo.setAttribute('position',new T.BufferAttribute(c.positions,3));geo.setAttribute('color',new T.BufferAttribute(c.colors,3));geo.setIndex(new T.BufferAttribute(c.indices,1));geo.computeVertexNormals();geo.computeBoundingSphere();
  const m=new T.Mesh(geo,bed);m.position.set(c.x,0,c.z);m.name='Survey riverbed chunk';group.add(m);triangles+=c.indices.length/3;
 }
 if(!chunks.length)bed.dispose();
 const excluded=[];for(let i=0;i<g.cols*g.rows;i++)if(mask.isExcluded(i))excluded.push(i);
 if(excluded.length){
  const geometry=new T.PlaneGeometry(g.cellSize,g.cellSize).rotateX(-Math.PI/2),mat=new T.MeshBasicMaterial({color:0x938476,transparent:true,opacity:.4,depthWrite:false,side:T.DoubleSide});
  const overlay=new T.InstancedMesh(geometry,mat,excluded.length);overlay.name='Mapped exclusions — review overlay, not a physical floor';
  const matrix=new T.Matrix4();for(let j=0;j<excluded.length;j++){const i=excluded[j],col=i%g.cols,row=Math.floor(i/g.cols);matrix.makeTranslation(g.originX+(col+.5)*g.cellSize,.05,g.originZ+(row+.5)*g.cellSize);overlay.setMatrixAt(j,matrix);}
  overlay.instanceMatrix.needsUpdate=true;overlay.computeBoundingSphere();group.add(overlay);
 }
 return {group,triangles};
}
export function openSeabreacherGeographicReview(hooks){
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(58,1,.08,2200);
 scene.background=new T.Color(0x193e49);scene.add(new T.HemisphereLight(0xcdeaf1,0x546451,2.1));
 const inspectionFog=new T.FogExp2(0x315e64,.045);
 const sun=new T.DirectionalLight(0xe5f2df,2.1);sun.position.set(300,500,120);scene.add(sun);
 const dialog=document.createElement('dialog');dialog.id='seabreacher-geographic-review';dialog.setAttribute('aria-labelledby','z-geographic-title');
 dialog.style.cssText='position:fixed;inset:auto 0 max(8px,env(safe-area-inset-bottom)) 0;margin:0 auto;width:min(760px,calc(100vw - 18px));max-height:55dvh;overflow:auto;background:#09252deb;color:#e2faf4;border:1px solid #508f94;border-radius:12px;padding:12px;font:14px system-ui;box-sizing:border-box;';
 dialog.innerHTML='<strong id="z-geographic-title">DETROIT RIVER · SEABREACHER Z SURVEY REVIEW</strong><details id="z-geo-files" open><summary>Survey files</summary><p>Load the matched depth-pack.json and report.json from the NOAA import artifact. Files stay in this tab. Historical game data, not real navigation.</p><div style="display:grid;gap:6px"><label>Depth pack <input id="z-geo-pack" type="file" accept=".json,application/json"></label><label>Import receipt <input id="z-geo-receipt" type="file" accept=".json,application/json"></label></div><button id="z-geo-load">Inspect survey</button></details><div style="display:flex;flex-wrap:wrap;gap:6px;margin:6px 0"><button id="z-geo-exit">Return to Belle Isle</button><button id="z-geo-left">Rotate left</button><button id="z-geo-right">Rotate right</button><button id="z-geo-near">Zoom in</button><button id="z-geo-far">Zoom out</button><button id="z-geo-inspection" disabled>Inspect underwater</button><button id="z-geo-pilot" disabled>Geographic diving locked</button><button id="z-geo-cinematic" disabled aria-pressed="false">Cinematic water</button><button id="z-geo-4k" disabled aria-pressed="false">Force 4K HDR</button></div><output id="z-geo-optics-status" style="display:block;color:#b2e4dc;font-size:12px" aria-live="polite"></output><output id="z-geo-status" role="status">No survey loaded. No geographic navigation authorized.</output><div id="z-geo-controls" hidden><p>W/S throttle · A/D steer · Q/E depth · Emergency recovery</p><button id="z-geo-emergency">Emergency surface</button><button id="z-geo-stop">Return to survey overview</button></div>';
 for(const b of dialog.querySelectorAll('button')){b.type='button';b.style.cssText='min-width:44px;min-height:44px;padding:6px 10px;background:#19383c;color:#e2faf4;border:1px solid #527980;border-radius:6px;font:inherit';}
 const removeChrome=installSeabreacherReviewChrome(dialog);
 const get=id=>dialog.querySelector('#'+id),status=get('z-geo-status'),load=get('z-geo-load'),pilotButton=get('z-geo-pilot'),controls=get('z-geo-controls'),inspect=get('z-geo-inspection');
 let disposed=false,loading=false,visual=null,river=null,pilot=null,running=false,emergency=false,deadMan=false,angle=.5,distance=750,centerX=0,centerZ=0,nextUI=0;
 let inspection=null,underwater=false,sequence=0;
 const captureEvidence=new URLSearchParams(location.search).get('z-geo-evidence')==='1';
 const keys=new Set(),target=new T.Vector3();
 const cinematic=installZCinematicControls(dialog,'z-geo',()=>{
  if(!river||!inspection||!underwater||running)throw Error('Survey inspection not active');
  const g=river.grid,cols=inspection.ids.map(i=>i%g.cols),rows=inspection.ids.map(i=>Math.floor(i/g.cols));
  const bounds={minX:g.originX+Math.min(...cols)*g.cellSize,maxX:g.originX+(Math.max(...cols)+1)*g.cellSize,minZ:g.originZ+Math.min(...rows)*g.cellSize,maxZ:g.originZ+(Math.max(...rows)+1)*g.cellSize,minimumDepth:inspection.minimumDepth};
  return createSeabreacherCinematic({scene,camera,sun,beds:group.children.filter(o=>o.name==='Survey riverbed chunk'),bounds});
 });cinematic.setEligible(false);
 function clearReview(){
  cinematic.setEligible(false);cinematic.reset('Cinematic optics available in submerged survey inspection');
  running=false;emergency=false;deadMan=false;keys.clear();pilot=null;river=null;inspection=null;underwater=false;inspect.disabled=true;inspect.textContent='Inspect underwater';for(const id of ['covered','excluded','candidates','triangles','inspectionAvailable','reviewView','cameraReceipt','renderSequence','packSha256','mapSha256'])delete dialog.dataset[id];controls.hidden=true;pilotButton.disabled=true;pilotButton.textContent='Geographic diving locked';
  if(visual){visual.dispose();visual=null;}if(group){releaseGroup(group);group=null;}
 }
 let group=null;
 function stopPilot(){running=false;keys.clear();controls.hidden=true;pilotButton.disabled=true;pilotButton.textContent='Reload review to restart pilot';if(visual)visual.root.visible=false;inspect.disabled=!inspection;}
 function signal(){keys.clear();if(running&&pilot?.controller.snapshot().pose.depth>.05)deadMan=true;}
 function hidden(){if(document.hidden)signal();}
 function down(e){if(!dialog.open||!running||!['KeyW','KeyS','KeyA','KeyD','KeyQ','KeyE'].includes(e.code)||e.altKey||e.ctrlKey||e.metaKey)return;e.preventDefault();e.stopPropagation();keys.add(e.code);}
 function up(e){keys.delete(e.code);}
 load.onclick=async()=>{
  if(loading||disposed)return;
  const pf=get('z-geo-pack').files?.[0],rf=get('z-geo-receipt').files?.[0];
  if(!pf||!rf){status.textContent='Select both matching review files.';return;}
  if(pf.size>8000000||rf.size>200000){status.textContent='Review files exceed the permitted size.';return;}
  loading=true;load.disabled=true;clearReview();status.textContent='Checking survey and current map receipts…';
  try{
   const mapResponse=await fetch('./belle/map.json',{cache:'no-store'});if(!mapResponse.ok)throw Error('Current map unavailable');
   const r=await readGeographicReview(await pf.arrayBuffer(),await rf.arrayBuffer(),await mapResponse.arrayBuffer());
   if(disposed)return;
   // The current host intentionally provides no approval. A later trusted host must
   // independently review source bytes, exclusion polygons, full-column cells and
   // current world collision before returning this capability.
   const authorization=hooks.authorize?.(r.identity);
   if(authorization)pilot=prepareGeographicPilot({...r,approval:authorization.approval,obstacleClear:authorization.obstacleClear});
   const mask=pilot?.mask??r.mask,built=buildSceneGroup(r,mask);group=built.group;scene.add(group);river=r;
   centerX=r.grid.originX+r.grid.cols*r.grid.cellSize/2;centerZ=r.grid.originZ+r.grid.rows*r.grid.cellSize/2;
   distance=Math.max(r.grid.cols,r.grid.rows)*r.grid.cellSize*1.05;angle=.5;
   const q=mask.receipt;status.textContent=q.surveyed+' / '+q.total+' surveyed cells · '+q.excluded+' mapped exclusions · '+q.wetCandidates+' shoreline candidates · '+built.triangles+' triangles. '+(pilot?'Reviewed game pilot available.':'Read-only; no approved geographic clearance.');
   dialog.dataset.covered=String(q.surveyed);dialog.dataset.excluded=String(q.excluded);dialog.dataset.candidates=String(q.wetCandidates);dialog.dataset.triangles=String(built.triangles);
   inspection=chooseSurveyInspection(r.pack,mask);inspect.disabled=!inspection;dialog.dataset.inspectionAvailable=String(!!inspection);dialog.dataset.packSha256=r.identity.packSha256;dialog.dataset.mapSha256=r.identity.mapSha256;
   pilotButton.disabled=!pilot;if(pilot)pilotButton.textContent='Start reviewed geographic pilot';get('z-geo-files').open=false;
  }catch(e){clearReview();if(!disposed)status.textContent='Survey rejected: '+String(e?.message??e);}
  finally{loading=false;if(!disposed)load.disabled=false;}
 };
 get('z-geo-exit').onclick=()=>dialog.close();get('z-geo-left').onclick=()=>angle-=.25;get('z-geo-right').onclick=()=>angle+=.25;
 get('z-geo-near').onclick=()=>distance=Math.max(35,distance*.8);get('z-geo-far').onclick=()=>distance=Math.min(1100,distance*1.25);
 inspect.onclick=()=>{if(!inspection||running)return;underwater=!underwater;inspect.textContent=underwater?'Survey overview':'Inspect underwater';};
 pilotButton.onclick=()=>{if(!pilot||running)return;underwater=false;inspect.textContent='Inspect underwater';inspect.disabled=true;visual=createSeabreacherZVisual({hullSheet:false});scene.add(visual.root);running=true;controls.hidden=false;pilotButton.disabled=true;nextUI=0;};
 get('z-geo-emergency').onclick=()=>{emergency=true;keys.clear();};get('z-geo-stop').onclick=stopPilot;
 const dispose=()=>{if(disposed)return;disposed=true;clearReview();cinematic.dispose();window.removeEventListener('keydown',down,true);window.removeEventListener('keyup',up,true);window.removeEventListener('blur',signal);document.removeEventListener('visibilitychange',hidden);window.removeEventListener('pagehide',pagehide);if(dialog.open)dialog.close();dialog.remove();removeChrome();scene.clear();hooks.closed();};
 const pagehide=e=>{if(e.persisted)signal();else dispose();};dialog.addEventListener('close',dispose,{once:true});document.body.append(dialog);
 try{dialog.showModal();}catch(e){dispose();throw e;}
 window.addEventListener('keydown',down,true);window.addEventListener('keyup',up,true);window.addEventListener('blur',signal);document.addEventListener('visibilitychange',hidden);window.addEventListener('pagehide',pagehide);
 return {get active(){return !disposed&&dialog.open;},dispose,suspendInput:signal,frame(renderer,dt,reduced){
  if(disposed||!dialog.open)return;
  if(running&&pilot&&visual){
   const s=pilot.controller.advance(dt,{throttle:Number(keys.has('KeyW'))-Number(keys.has('KeyS')),steer:Number(keys.has('KeyD'))-Number(keys.has('KeyA')),dive:Number(keys.has('KeyQ'))-Number(keys.has('KeyE')),emergency,deadMan},pilot.env),p=s.pose;
   visual.apply(s,0);const y=-p.depth;camera.position.set(p.x-Math.sin(p.heading)*6.4,y+2,p.z-Math.cos(p.heading)*6.4);target.set(p.x,y,p.z);nextUI-=dt;
   if(nextUI<=0){nextUI=.12;status.textContent='Reviewed game pilot · depth '+p.depth.toFixed(1)+' m · '+s.mode+(s.emergency?' · '+s.emergency:'');}
  }else if(underwater&&inspection){const p=inspection.position,q=inspection.target;camera.position.set(p.x,p.y,p.z);target.set(q.x,q.y,q.z);}
  else{camera.position.set(centerX+Math.sin(angle)*distance*.65,distance*.8,centerZ+Math.cos(angle)*distance*.65);target.set(centerX,-5,centerZ);}
  camera.lookAt(target);const aspect=renderer.domElement.clientWidth/Math.max(1,renderer.domElement.clientHeight);if(aspect>0&&camera.aspect!==aspect){camera.aspect=aspect;camera.updateProjectionMatrix();}
  cinematic.setEligible(!!(river&&inspection&&underwater&&!running));
  const optics=cinematic.frame(renderer,{dt,reduced},()=>{scene.fog=underwater&&!running?inspectionFog:null;scene.background.set(underwater&&!running?0x315e64:0x193e49);renderer.render(scene,camera);});
  if(captureEvidence&&river){dialog.dataset.renderSequence=String(++sequence);dialog.dataset.reviewView=running?'pilot':underwater?'underwater':'overview';dialog.dataset.cameraReceipt=JSON.stringify({position:camera.position.toArray(),target:target.toArray(),inspection:underwater?inspection:null,drawCalls:optics?.drawCalls??renderer.info.render.calls,triangles:optics?.triangles??renderer.info.render.triangles});}
 }};
}
