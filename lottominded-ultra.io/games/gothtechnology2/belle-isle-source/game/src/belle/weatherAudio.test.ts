import test from 'node:test';
import assert from 'node:assert/strict';
import {WeatherState,sampleWeather,type WeatherSnapshot} from './weatherState.ts';
import {WeatherAudio,weatherAudioMix,thunderSpatial} from './weatherAudio.ts';
const live={running:true,reducedMotion:false,quality:'high' as const,night:0};
const listener={x:170,y:3,z:80,forwardX:0,forwardZ:-1};
test('weather sound needs nature permission, foreground play, and separate thunder opt-in',()=>{
 const state=new WeatherState({mode:'storm'});const frame=state.update(.1,live),local=sampleWeather(frame,170,3,80),settings=state.getSettings();
 assert.equal(weatherAudioMix(frame,local,settings,true,.5,false).thunder,false);
 settings.thunder=true;assert.equal(weatherAudioMix(frame,local,settings,true,.5,false).thunder,true);
 for(const [enabled,volume,indoors]of [[false,.5,false],[true,0,false],[true,.5,true]] as const){const mix=weatherAudioMix(frame,local,settings,enabled,volume,indoors);assert.equal(mix.master,0);assert.equal(mix.thunder,false);}
 assert.equal(weatherAudioMix({...frame,running:false},local,settings,true,.5,false).master,0);
});
test('thunder attenuation and pan follow the event location and listener heading',()=>{
 const frame={...new WeatherState().getSnapshot(),lightningX:370,lightningY:3,lightningZ:80};
 const front=thunderSpatial(frame,listener),back=thunderSpatial(frame,{...listener,forwardZ:1});assert.equal(front.pan,1);assert.equal(back.pan,-1);assert(front.delay>0&&front.delay<1);assert(front.gain>0);
 const distant=thunderSpatial({...frame,lightningX:5000},listener);assert.equal(distant.gain,0);assert(distant.delay<=7);
});
function audioFixture(){
 const param=()=>({value:0,setTargetAtTime(){},setValueAtTime(){},linearRampToValueAtTime(){},exponentialRampToValueAtTime(){},cancelScheduledValues(){}});
 const nodes:any[]=[];const node=()=>{const n:any={gain:param(),frequency:param(),Q:param(),pan:param(),playbackRate:param(),connect(){return arguments[0];},disconnect(){n.disconnected=true;}};nodes.push(n);return n;};
 const context:any={currentTime:0,state:'running',destination:{},createGain:node,createBiquadFilter:node,createStereoPanner:node,createBufferSource(){const n=node();n.start=(at=0)=>{n.started=at;};n.stop=(at?:number)=>{n.stopped=at??context.currentTime;};return n;}};
 return{context:context as AudioContext,nodes};
}
test('weather uses the existing context, caps scheduled thunder and cancels every voice on pause',()=>{
 const {context,nodes}=audioFixture(),audio=new WeatherAudio(context,{} as AudioBuffer),state=new WeatherState({mode:'storm',thunder:true});state.update(.1,live);
 let frame:WeatherSnapshot={...state.getSnapshot(),lightningEventId:1,lightningX:370,lightningY:3,lightningZ:80};
 const source={getSettings:()=>state.getSettings(),getSnapshot:()=>frame,sample:(x:number,y:number,z:number)=>sampleWeather(frame,x,y,z)};
 audio.update(source,listener,true,.5,false);assert.equal(audio.diagnostics.voices,1);audio.update(source,listener,true,.5,false);assert.equal(audio.diagnostics.voices,1);
 frame={...frame,lightningEventId:2};audio.update(source,listener,true,.5,false);frame={...frame,lightningEventId:3};audio.update(source,listener,true,.5,false);assert.equal(audio.diagnostics.voices,2);assert.equal(audio.diagnostics.contextOwned,false);
 frame={...frame,running:false};audio.update(source,listener,true,.5,false);assert.equal(audio.diagnostics.voices,0);assert(nodes.filter(n=>n.started!==undefined&&!n.loop).every(n=>n.disconnected));
 audio.dispose();audio.dispose();
});
test('muted or unpermitted historical events cannot play later after enabling sound',()=>{
 const {context}=audioFixture(),audio=new WeatherAudio(context,{} as AudioBuffer),state=new WeatherState({mode:'storm',thunder:false});state.update(.1,live);
 const frame={...state.getSnapshot(),lightningEventId:9,lightningX:170,lightningY:30,lightningZ:80};const source={getSettings:()=>state.getSettings(),getSnapshot:()=>frame,sample:(x:number,y:number,z:number)=>sampleWeather(frame,x,y,z)};
 audio.update(source,listener,true,.5,false);state.configure({thunder:true});audio.update(source,listener,true,.5,false);assert.equal(audio.diagnostics.voices,0);audio.dispose();
});
