import assert from 'node:assert/strict';
import test from 'node:test';
import {prepareBeachWaterline} from './visual-review-evidence.mjs';

/** Simulates only the harness' trusted-input and UI assertions.
 * It is not a game render, beach arrival, or release-acceptance substitute. */
function fixture({opens=true}={}){
  let guide='closed',frames=0;
  const actions=[];
  const locator=selector=>({
    selector,
    getAttribute:async name=>{
      if(selector==='#profile'&&name==='data-active-frames')return String(++frames);
      if(selector==='#view'&&name==='aria-pressed')return 'true';
      throw Error('Unexpected attribute read: '+selector+'/'+name);
    },
    fill:async value=>{
      assert.equal(selector,'#guide-search');
      assert.equal(guide,'open','Cannot search a Guide that did not open');
      assert.equal(value,'Belle Isle Beach');actions.push('search');
    },
    filter:({has})=>{assert.equal(selector,'#landmarks .landmark');assert.equal(has.role,'heading');return locator('#beach-row');},
    getByRole:(role,{name})=>{assert.equal(selector,'#beach-row');assert.equal(role,'button');assert.equal(name,'Walk onto the beach');return locator('#beach-action');},
    focus:async()=>{assert.equal(selector,'#game');actions.push('focus');},
    evaluate:async fun=>{assert.equal(selector,'#game');assert.equal(typeof fun,'function');actions.push('game-frame');return {place:'Belle Isle Beach',mode:'ON FOOT'};}
  });
  const page={locator,getByRole:(role,{name})=>({role,name})};
  const tap=async(target,opts)=>{
    actions.push('tap:'+target.selector);
    if(target.selector==='#map-open'){
      assert.deepEqual(opts,{noWaitAfter:true},'Must not wait for browser navigation after a trusted click');
      if(opens)guide='open';
    }else if(target.selector==='#beach-action'){
      assert.equal(guide,'open');
      guide='closed';
    }else assert.equal(target.selector,'#tools-toggle');
  };
  const expect=target=>({
    toBeVisible:async options=>{
      assert.equal(target.selector,'#guide');
      assert.deepEqual(options,{timeout:90_000},'Original 90s Guide readiness allowance is unchanged');
      assert.equal(guide,'open','Actual UI state must confirm the Guide opened');
      actions.push('guide-open-verified');
    },
    toHaveText:async value=>{
      assert.equal(guide,'closed','Arrival evidence must be after Guide closes');
      assert.equal(target.selector==='#ride-mode'?'ON FOOT':'Belle Isle Beach',value);
    },
    toHaveAttribute:async(name,value)=>{
      assert.equal(target.selector,'#view');assert.equal(name,'aria-pressed');assert.equal(value,'true');
    },
    not:{
      toBeVisible:async()=>{assert.equal(target.selector,'#guide');assert.equal(guide,'closed');},
      toHaveClass:async regexp=>{assert.equal(target.selector,'body');assert(regexp instanceof RegExp);}
    }
  });
  expect.poll=fn=>({toBeGreaterThan:async n=>{assert(Number(await fn())>n);}});
  const bounded=async(promise,ms,label)=>{
    assert.equal(ms,50_000);assert.equal(label,'Beach frame evidence');
    return await promise;
  };
  return {page,tap,expect,bounded,actions};
}

test('trusted Guide click skips navigation wait but requires the actual visible Guide before travel',async()=>{
  const t=fixture();
  const result=await prepareBeachWaterline(t);
  assert.equal(result.action,'Walk onto the beach');
  assert.equal(result.frame.place,'Belle Isle Beach');
  assert.deepEqual(t.actions.slice(0,4),['tap:#tools-toggle','tap:#map-open','guide-open-verified','search']);
  assert(t.actions.indexOf('guide-open-verified')<t.actions.indexOf('tap:#beach-action'));
  assert(t.actions.includes('game-frame'));
});

test('Guide that never opens must fail; no fake beach travel or evidence is produced',async()=>{
  const t=fixture({opens:false});
  await assert.rejects(prepareBeachWaterline(t),/Actual UI state must confirm/);
  assert.deepEqual(t.actions,['tap:#tools-toggle','tap:#map-open']);
});
