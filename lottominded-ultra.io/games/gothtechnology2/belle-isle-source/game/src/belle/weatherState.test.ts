import test from 'node:test';
import assert from 'node:assert/strict';
import {DEFAULT_WEATHER,WeatherState,normalizeWeather,sampleWeather,weatherCellWeight,WEATHER_CELLS,WEATHER_FIELD_GLSL,WEATHER_WIND_GLSL,type WeatherSettings} from './weatherState.ts';
const live={running:true,reducedMotion:false,quality:'high' as const,night:0};
test('weather preferences are finite, bounded and preserve explicit sound opt-in',()=>{
 assert.deepEqual(normalizeWeather({mode:'bad',rain:NaN,humidity:Infinity,fog:-Infinity,windSpeed:NaN,windDirection:NaN,particles:'yes',thunder:'yes'} as unknown as WeatherSettings),DEFAULT_WEATHER);
 assert.equal(normalizeWeather({windSpeed:100}).windSpeed,20);assert.equal(normalizeWeather({rain:-2}).rain,0);
 assert.equal(normalizeWeather({thunder:false}).thunder,false);assert.equal(normalizeWeather({thunder:true}).thunder,true);
});
test('rain is world anchored with nonzero city coverage and localized intensity',()=>{
 const state=new WeatherState({mode:'rain',rain:1}),frame=state.getSnapshot();
 for(const[x,z]of [[-1800,-100],[366.499,952.504],[2630,1110],[2004.118,718.319],[170,80]]){const s=sampleWeather(frame,x,2,z);assert(s.rain>=.2&&s.rain<=1);}
 assert.equal(weatherCellWeight(170,80),1);assert.equal(weatherCellWeight(-9000,4000),.2);
 assert.equal(sampleWeather(frame,170,2,80).rain,sampleWeather(frame,170,200,80).rain);
 assert.match(WEATHER_FIELD_GLSL,/\.2\+\.8\*max/);
 for(const c of WEATHER_CELLS)assert(WEATHER_FIELD_GLSL.includes(`vec3(${c.x}.,${c.z}.,${c.radius}.)`));
});
test('paused time cannot accumulate catch-up and reduced motion preserves simulation without visual motion',()=>{
 const state=new WeatherState({mode:'storm'});state.update(1,live);const first=state.getSnapshot();assert.equal(first.simulationTime,.1);
 state.update(900,{...live,running:false});assert.equal(state.getSnapshot().simulationTime,first.simulationTime);
 for(let i=0;i<900;i++)state.update(.1,{...live,reducedMotion:true});
 const reduced=state.getSnapshot();assert(reduced.simulationTime>89);assert.equal(reduced.visualTime,first.visualTime);assert.equal(reduced.lightning,0);
 state.update(-1,live);state.update(NaN,live);assert(Number.isFinite(state.getSnapshot().simulationTime));
});
test('storms use one bounded broad pulse and never flash under reduced motion or pause',()=>{
 const state=new WeatherState({mode:'storm',rain:1});let events=0,last=0,lastTime=-Infinity,peak=0;
 for(let i=0;i<1000;i++){const f=state.update(.1,live);peak=Math.max(peak,f.lightning);assert(f.lightning>=0&&f.lightning<=.28);if(f.lightningEventId!==last){assert(f.simulationTime-lastTime>=20);lastTime=f.simulationTime;last=f.lightningEventId;events++;}}
 assert(events>=3&&events<=5);assert(peak>.2);
 const frozen=state.update(.1,{...live,running:false});assert.equal(frozen.lightning,0);
 for(let i=0;i<1000;i++)assert.equal(state.update(.1,{...live,reducedMotion:true}).lightning,0);
});
test('global wetness rises with rain and decays smoothly after drying independent of local cells',()=>{
 const state=new WeatherState({mode:'rain',rain:1});for(let i=0;i<200;i++)state.update(.1,live);
 const wet=state.getSnapshot();assert(wet.wetness>.95);assert.equal(sampleWeather(wet,170,0,80).wetness,sampleWeather(wet,-1000,0,-1000).wetness);
 state.configure({mode:'clear',humidity:.35});state.update(.1,live);const start=state.getSnapshot().wetness;assert(start>.9);
 for(let i=0;i<500;i++)state.update(.1,live);assert(state.getSnapshot().wetness<start*.4);
});
test('altitude wind shear is finite, bounded and changes direction at height',()=>{
 const frame=new WeatherState({windSpeed:20,windDirection:0}).getSnapshot();const low=sampleWeather(frame,0,0,0),high=sampleWeather(frame,0,400,0);
 assert.equal(low.windX,0);assert(high.windX<0);assert(Math.hypot(high.windX,high.windZ)>Math.hypot(low.windX,low.windZ)*1.5);
 assert(Math.hypot(high.windX,high.windZ)<=Math.hypot(low.windX,low.windZ)*1.600001);
 for(const y of [NaN,Infinity,-100,0,10000])assert(Object.values(sampleWeather(frame,0,y,0)).every(Number.isFinite));
 assert.match(WEATHER_WIND_GLSL,/height-10\.\)\/290\./);assert.match(WEATHER_WIND_GLSL,/1\.\+shear\*\.6/);
});
test('snapshots and settings cannot mutate the owner and sampling reuses caller storage',()=>{
 const state=new WeatherState(),a=state.getSnapshot();(a as {wetness:number}).wetness=1;assert.equal(state.getSnapshot().wetness,0);
 const settings=state.getSettings();settings.thunder=true;assert.equal(state.getSettings().thunder,false);
 const out=sampleWeather(a,170,0,80);assert.equal(sampleWeather(state.getSnapshot(),0,0,0,out),out);
});
