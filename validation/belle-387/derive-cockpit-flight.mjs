/** Supplemental validation driver generator. Does not edit either original driver. */
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
const dir=import.meta.dirname,sourcePath=resolve(dir,'sustained-flight-v3-profile.mjs');
const originalBytes=await readFile(sourcePath),source=originalBytes.toString('utf8');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const blob=createHash('sha1').update('blob '+originalBytes.length+'\0').update(originalBytes).digest('hex');
if(blob!=='98b3746fbee0366667bc25499fbb77503eccb33f')throw Error('Flight driver changed: '+blob);
const edits=[
  [
    "'output/hover-v3-native'",
    "'output/hover-v3-cockpit-validation'"
  ],
  [
    "+(hoverV3?'&hoverPhysics=v3':'')",
    "+(hoverV3?'&hoverPhysics=v3&gds-capture=1':'')"
  ],
  [
    "  if(!Number.isFinite(report.hoverV3.before.altitude)||report.hoverV3.before.altitude>36.5)throw Error('V3 flight altitude invalid');",
    "  if(!Number.isFinite(report.hoverV3.before.altitude)||report.hoverV3.before.altitude>36.5)throw Error('V3 flight altitude invalid');\n  // Trusted actual camera selection, not a pose or rendering override.\n  if(await page.locator('#view').getAttribute('aria-pressed')!=='true'){\n   await page.locator('#game').focus();await page.keyboard.press('v');\n  }\n  await expect(page.locator('#view')).toHaveAttribute('aria-pressed','true');\n  await expect.poll(async()=>await page.evaluate(()=>window.__gdsCamera?.()?.fovDegrees??0)).toBeGreaterThan(71.8);\n  report.acceptanceScope='SUPPLEMENTAL MOVING COCKPIT: original V3 input and all original checks retained; camera telemetry overhead, not classic acceptance or physical certification';"
  ],
  [
    " const holdStarted=performance.now();",
    " // Read-only observations on the game's own HUD frame receipts, not a new animation loop.\n if(hoverV3)await page.evaluate(()=>{\n  const profile=document.querySelector('#profile'),hud=document.querySelector('#hover-hud'),canvas=document.querySelector('#game'),view=document.querySelector('#view');\n  if(!profile||!hud||!canvas||!view||typeof window.__gdsCamera!=='function')throw Error('Actual camera and HUD evidence unavailable');\n  const rows=[],contextEvents=[];let start=null,end=null,detached=false;\n  const value=(node,key)=>Number(node?.dataset[key]??NaN);\n  const record=()=>{\n   if(start===null||end!==null)return;\n   let camera=null,error=null;\n   try{camera=window.__gdsCamera();}catch(e){error=String(e);}\n   rows.push({t:performance.now()-start,frames:value(profile,'activeFrames'),\n    x:value(hud,'x'),y:value(hud,'y'),z:value(hud,'z'),speed:value(hud,'speed'),\n    altitude:Number(document.querySelector('#hover-altitude')?.textContent??NaN),\n    mode:document.querySelector('#hover-mode')?.textContent??null,vehicle:hud.dataset.vehicle??null,\n    flightPhysics:hud.dataset.flightPhysics??null,fpp:view.getAttribute('aria-pressed')==='true',\n    hidden:document.hidden,focused:document.hasFocus(),camera,error});\n  };\n  const observer=new MutationObserver(record);observer.observe(profile,{attributes:true,attributeFilter:['data-active-frames']});\n  const down=e=>{if(e.isTrusted&&e.code==='KeyW'&&start===null){start=performance.now();record();}};\n  const up=e=>{if(e.isTrusted&&e.code==='KeyW'&&start!==null&&end===null){record();end=performance.now();}};\n  const context=e=>contextEvents.push({type:e.type,t:performance.now()});\n  document.addEventListener('keydown',down,true);document.addEventListener('keyup',up,true);\n  canvas.addEventListener('webglcontextlost',context);canvas.addEventListener('webglcontextrestored',context);\n  window.__belleCockpitWitness=()=>{\n   if(!detached){record();observer.disconnect();document.removeEventListener('keydown',down,true);document.removeEventListener('keyup',up,true);canvas.removeEventListener('webglcontextlost',context);canvas.removeEventListener('webglcontextrestored',context);detached=true;}\n   return {start,end,wallMs:start!==null&&end!==null?end-start:null,rows,contextEvents};\n  };\n });\n const holdStarted=performance.now();"
  ],
  [
    "  report.hoverV3.after=await page.locator('#hover-hud').evaluate(e=>({...e.dataset,altitude:Number(document.querySelector('#hover-altitude')?.textContent)}));",
    "  report.hoverV3.after=await page.locator('#hover-hud').evaluate(e=>({...e.dataset,altitude:Number(document.querySelector('#hover-altitude')?.textContent)}));\n  report.cockpitWitness=await page.evaluate(()=>window.__belleCockpitWitness?.()??null);"
  ],
  [
    "  report.passed=report.baselinePassed&&Object.values(v.checks).every(Boolean);",
    "  report.passed=report.baselinePassed&&Object.values(v.checks).every(Boolean);\n  // All collected rows are retained. HUD receipts are sampled observations,\n  // not a claim of exact frame-by-frame camera or GPU timing.\n  const w=report.cockpitWitness,rows=w?.rows??[];\n  const good=r=>[r.t,r.frames,r.x,r.y,r.z,r.speed,r.altitude,r.camera?.fovDegrees,...(r.camera?.position??[])].every(Number.isFinite)&&\n   r.camera?.position?.length===3&&r.camera?.direction?.length===3&&r.camera.direction.every(Number.isFinite)&&\n   r.fpp&&r.camera.scene==='exterior'&&Math.abs(r.camera.fovDegrees-72)<.2&&!r.error&&!r.hidden&&r.focused&&r.vehicle===hoverV3&&r.flightPhysics===hoverV3;\n  const airborne=r=>good(r)&&r.altitude>.8&&['IN FLIGHT','CRUISE','BOOST'].includes(r.mode);\n  let movingMs=0,maxGapMs=0,monotonic=true,nearBody=0;\n  for(let i=0;i<rows.length;i++){\n   const r=rows[i];if(good(r)&&Math.hypot(r.camera.position[0]-r.x,r.camera.position[1]-r.y,r.camera.position[2]-r.z)<=12)nearBody++;\n   if(i){const a=rows[i-1],dt=r.t-a.t;maxGapMs=Math.max(maxGapMs,dt);\n    if(dt<0||r.frames<a.frames)monotonic=false;\n    if(dt>0&&dt<=1500&&airborne(a)&&airborne(r)&&a.speed>1&&r.speed>1&&r.frames>a.frames)movingMs+=dt;\n   }\n  }\n  const spanMs=rows.length>1?rows.at(-1).t-rows[0].t:0;\n  report.cockpitChecks={trustedHeldW:w?.wallMs>=90000,strictOriginalActiveWindow:stats.activeSeconds>=90,\n   witnessCoverage:rows.length>=100&&spanMs>=88000&&maxGapMs<=2000&&monotonic,\n   actualFppCamera:rows.length>0&&rows.every(good)&&nearBody/rows.length>=.9,\n   actualAirborneAtBoundaries:rows.length>1&&airborne(rows[0])&&airborne(rows.at(-1)),\n   observedMovingCockpit: movingMs>=30000,\n   noContextEvents:w?.contextEvents?.length===0};\n  report.cockpitSummary={rows:rows.length,spanMs,maxGapMs,nearBody,movingMs,note:'Moving milliseconds are supported by consecutive HUD/camera observations, not exact continuous-flight or frame-level attribution.'};\n  report.passed=report.passed&&Object.values(report.cockpitChecks).every(Boolean);\n  if(!report.passed)report.errors.push('Cockpit gate failures: '+Object.entries(report.cockpitChecks).filter(([,ok])=>!ok).map(([name])=>name).join(', '));"
  ],
  [
    " report.elapsedWallMs=Date.now()-begin;\n await writeFile(resolve(output,'report.json')",
    " if(hoverV3&&page&&!report.cockpitWitness)report.cockpitWitness=await page.evaluate(()=>window.__belleCockpitWitness?.()??null).catch(error=>({captureError:String(error)}));\n report.elapsedWallMs=Date.now()-begin;\n await writeFile(resolve(output,'report.json')"
  ]
];
let result=source;
for(const [before,after] of edits){if(result.split(before).length!==2)throw Error('Non-unique flight contract: '+before);result=result.replace(before,after);}
let restored=result;for(const [before,after] of [...edits].reverse()){if(restored.split(after).length!==2)throw Error('Non-unique reversal');restored=restored.replace(after,before);}
if(restored!==source)throw Error('Unreviewed driver byte difference');
await writeFile(resolve(dir,'cockpit-flight-validation.generated.mjs'),result,{flag:'wx'});
const receipt={sourceBlob:blob,sourceSha256:sha(originalBytes),derivedSha256:sha(result),reversibleEdits:edits.length,originalRestored:true,releaseAcceptance:false};
await writeFile(resolve(dir,'cockpit-flight-validation-derivation.json'),JSON.stringify(receipt,null,2)+'\n');
console.log(JSON.stringify(receipt));
