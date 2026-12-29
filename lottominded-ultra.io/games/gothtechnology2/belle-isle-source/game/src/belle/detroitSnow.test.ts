import {test} from 'node:test';import assert from 'node:assert/strict';
import {advanceSnowCover} from './detroitSnow.ts';
test('snow accumulates gradually in freezing snowfall and stays under full coverage',()=>{let cover=0;for(let i=0;i<6000;i++)cover=advanceSnowCover(cover,.1,-3,true);assert.ok(Math.abs(cover-.5)<1e-9);assert.equal(advanceSnowCover(cover,.1,-3,false),cover);});
test('warm conditions melt snow, unknown conditions do not fabricate snow, pause does not catch up',()=>{assert.ok(advanceSnowCover(.5,.1,7,false)<.5);assert.equal(advanceSnowCover(0,.1,null,true),0);assert.equal(advanceSnowCover(.5,NaN,-3,true),.5);assert.equal(advanceSnowCover(.5,200,-3,true),advanceSnowCover(.5,.1,-3,true));assert.equal(advanceSnowCover(-5,.1,null,false),0);});

import {evolveSnow,parseObservedWeather} from './detroitObservedWeather.ts';
test('current cover uses observed intensity while the previous half-life remains a separate reference',()=>{
 const report=parseObservedWeather({rawMessage:'SN',temperature:{value:-3,unitCode:'wmoUnit:degC'}});
 let cover=0;
 for(let i=0;i<6000;i++)cover=evolveSnow(cover,report,.1);
 assert.ok(Math.abs(cover-.1)<1e-9);
 assert.equal(evolveSnow(cover,null,.1),cover);
 assert.equal(evolveSnow(cover,report,200),evolveSnow(cover,report,.1));
});
