import test from 'node:test';import assert from 'node:assert/strict';
import {parseObservedWeather,observationSettings,windToward,visibilityFog,snowIntensity,evolveSnow,snowSurfaceName,snowSurfaceShader} from './detroitObservedWeather.ts';
const q=(value:number|null,unitCode:string)=>({value,unitCode,qualityControl:'V'});
test('station units and meteorological FROM direction map to world TOWARD direction',()=>{
 const w=parseObservedWeather({windSpeed:q(36,'wmoUnit:km_h'),windDirection:q(90,'wmoUnit:degree_(angle)'),visibility:q(1600,'wmoUnit:m'),temperature:q(-3,'wmoUnit:degC'),relativeHumidity:q(80,'wmoUnit:percent'),textDescription:'Light Snow'});
 assert.equal(w.windSpeed,10);assert.equal(w.windFrom,90);assert.equal(w.visibility,1600);assert.equal(w.humidity,.8);
 const s=observationSettings(w);assert.equal(s.windSpeed,10);assert(Math.sin(s.windDirection!)<-.9999);
 assert.equal(windToward(0),0);assert(Math.cos(windToward(180))<-.9999);assert.equal(w.precipitation,'snow');assert.equal(snowIntensity(w),.35);assert.equal(s.mode,'clear');
});
test('unknown and invalid fields do not fabricate measurements or active precipitation',()=>{
 const w=parseObservedWeather({windSpeed:q(null,'wmoUnit:km_h'),windDirection:q(0,'wmoUnit:degree_(angle)'),visibility:q(1,'unsupported'),precipitationLastHour:q(5,'wmoUnit:mm')});
 assert.equal(w.windSpeed,null);assert.equal(w.visibility,null);assert.equal(w.precipitation,'unknown');assert.equal(w.previousHourMm,5);assert.deepEqual(observationSettings(w),{});
 assert.equal(parseObservedWeather({windSpeed:{value:20,unitCode:'wmoUnit:km_h',qualityControl:'X'}}).windSpeed,null);
 assert.equal(parseObservedWeather({textDescription:'Freezing Rain'}).precipitation,'freezing-rain');
 assert.equal(parseObservedWeather({textDescription:'Rain and Snow'}).precipitation,'mixed');
});
test('reported visibility applies bounded aerial extinction',()=>{
 assert.equal(visibilityFog(null),null);assert(visibilityFog(300)!>visibilityFog(10000)!);
 assert(visibilityFog(0)!<=.008);
});
test('snow cover grows only during observed cold snowfall, melts when warm, never modifies geometry',()=>{
 const cold=parseObservedWeather({textDescription:'Heavy Snow',temperature:q(-3,'wmoUnit:degC')});
 const warm=parseObservedWeather({textDescription:'Fair',temperature:q(8,'wmoUnit:degC')});
 let cover=0;for(let i=0;i<36000;i++)cover=evolveSnow(cover,cold,.1);
 assert(cover>.999&&cover<=1);const after=evolveSnow(cover,warm,.1);assert(after<cover);
 assert.equal(evolveSnow(after,null,.1),after);assert.equal(evolveSnow(after,cold,NaN),after);
 assert(snowSurfaceName('Park lawn'));assert(!snowSurfaceName('Detroit reflective blue glass'));assert(!snowSurfaceName('Island asphalt'));
 const shader=snowSurfaceShader('#include <color_fragment>');assert.match(shader,/belleLiveSnowCover/);assert.equal(snowSurfaceShader(shader),shader);
});
