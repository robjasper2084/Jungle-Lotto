import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {proveGalleryFrame} from './gallery-renderer.mjs';

async function check(prove){
 let runs=0;
 for(const [sequence,failure,lose,expectFrames] of [
   [[1],null,null,2],[[2],null,null,2],[[3,3,2],null,null,4],[[4],/WAIT_FAILED/,null,0],
   [[2],/lost context while waiting/,'during',0],[[2],/before presentation/,'after',2],
   [[5],/unexpected fence/,null,0],[[6],/timed out/,null,0],[[7],/driver exception/,null,0],
   [[3,2],/timed out/,'late',1]
 ]){
  let now=0,frames=0,lost=false,flushed=0,deleted=0;
  const queue=[],sync={},renderer={
   ALREADY_SIGNALED:1,CONDITION_SATISFIED:2,TIMEOUT_EXPIRED:3,WAIT_FAILED:4,SYNC_GPU_COMMANDS_COMPLETE:5,
   isContextLost:()=>lost,flush:()=>flushed++,fenceSync:()=>sync,
   clientWaitSync(s,flags,wait){
    if(s!==sync||flags!==0||wait!==0)throw Error('unexpected query');
    if(lose==='during')lost=true;
    const result=sequence.shift();
    if(result===6){now+=60001;return 1;}
    if(result===7)throw Error('test');
    return result;
   },
   deleteSync(s){if(s!==sync)throw Error('wrong sync');deleted++;}
  };
  const outcome=prove({getContext:()=>renderer},{now:()=>now},cb=>queue.push(cb)).then(v=>v,e=>e);
  while(queue.length){
   if(++frames>8)throw Error('poll limit');
   if(lose==='after')lost=true;
   now+=lose==='late'?60001:15;
   queue.shift()();
  }
  const got=await outcome;
  if(flushed!==1||deleted!==1||frames!==expectFrames||(failure?!failure.test(String(got)):got.gpuFence!==true))
    throw Error('unexpected proof '+String(got));
  runs++;
 }
 return runs;
}

test('zone capture requires a live context, confirmed fence and both presentation callbacks',async t=>{
 // Browser globals are absent in the Node runner. Replace them only for the
 // duration of each simulation and always restore the originals.
 const runner=(canvas,clock,enqueue)=>{
  const original=Object.getOwnPropertyDescriptor(globalThis,'requestAnimationFrame');
  const time=t.mock.method(performance,'now',clock.now);
  globalThis.requestAnimationFrame=callback=>{enqueue(callback);};
  const restore=()=>{
   time.mock.restore();
   if(original)Object.defineProperty(globalThis,'requestAnimationFrame',original);
   else delete globalThis.requestAnimationFrame;
  };
  return proveGalleryFrame(canvas).finally(restore);
 };
 assert.equal(await check(runner),10);
});

test('Jefferson waits for the game frame after settings and propagates a failed GPU proof before travel',async()=>{
 const source=readFileSync(new URL('./jefferson-gallery.mjs',import.meta.url),'utf8');
 const begin=source.indexOf('async function configure('),end=source.indexOf('async function travel(',begin);
 assert.ok(begin>0&&end>begin);
 const start=source.indexOf('await page.locator(\'#start\').click');
 const first=source.indexOf('report.launchFrame=await painted()',start);
 assert.ok(start>0&&first>start&&first<source.indexOf('let currentHour;',start));
 const configure=new Function('page','openMenu','quality','fps','remaining','painted',
  source.slice(begin,end)+';return configure;');
 for(const fail of [true,false]){
  const events=[],page={locator:selector=>({
   click:async()=>events.push(selector),isChecked:async()=>false,
   selectOption:async value=>events.push(selector+'='+value)
  })};
  const proof={activeFramesBefore:4,activeFramesAfter:7,gpuFence:{complete:true}};
  const setup=configure(page,async()=>events.push('menu'),'smooth','30',()=>5000,async()=>{
   events.push('fence');if(fail)throw Error('lost context');return proof;
  });
  if(fail)await assert.rejects(setup('12'),/lost context/);
  else assert.deepEqual(await setup('12'),proof);
  assert.deepEqual(events,['menu','#settings-open','#sky-preset=12','#quality=smooth','#fps=30','[data-close="settings"]','fence']);
 }
});
