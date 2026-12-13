import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {jasperLines} from './jasperLines.ts';
import {JasperSpeech} from './jasperSpeech.ts';
import {HoverAudio} from './hoverAudio.ts';

function setup(t:import('node:test').TestContext){
 const requests:string[]=[],started:string[]=[],stopped:string[]=[];
 const context={
  decodeAudioData:(bytes:ArrayBuffer)=>Promise.resolve(new TextDecoder().decode(bytes)),
  createBufferSource(){
   return {buffer:'',connect(){},disconnect(){},onended:()=>{},
    start(){started.push(this.buffer);},
    stop(){stopped.push(this.buffer);this.onended();}};
  }
 } as unknown as AudioContext;
 t.mock.method(globalThis,'fetch',async (url:string)=>{
  const name=new URL(url).pathname.split('/').at(-1)!;
  requests.push(name);
  return new Response(name);
 });
 return {speech:new JasperSpeech(context,{} as AudioNode),started,stopped,requests};
}
const tick=()=>new Promise<void>(resolve=>setImmediate(resolve));

test('every flight announcement has a matching local recording in the saved voice',async t=>{
 const {speech,started,requests}=setup(t);
 const {voice}=JSON.parse(readFileSync(new URL('./audio/elevenlabs.json',import.meta.url),'utf8'));
 assert.equal(voice.alerts.length,Object.keys(jasperLines).length);
 speech.warm();await tick();
 for(const [name,text] of Object.entries(jasperLines)){
  const file='jasper-'+name+'.mp3';
  assert.ok(readFileSync(new URL('./audio/'+file,import.meta.url)).length>1000);
  assert.ok(voice.alerts.some((a:{key:string;text:string})=>a.key===name&&a.text===text));
  speech.announce(text,'warning');await tick();
  assert.equal(started.at(-1),file);speech.stop();
 }
 assert.equal(requests.length,6);
});
test('warnings preempt the greeting, contact preempts warnings and same-frame alerts never overlap',async t=>{
 const {speech,started,stopped}=setup(t);
 speech.introduce();await tick();speech.announce(jasperLines.obstacle,'warning');
 speech.announce(jasperLines.caution,'warning');await tick();
 speech.announce(jasperLines.impact,'critical');speech.announce(jasperLines.stabilizing,'critical');
 speech.announce(jasperLines.clear,'info');await tick();
 assert.deepEqual(started,['jasper.mp3','jasper-obstacle.mp3','jasper-impact.mp3']);
 assert.deepEqual(stopped,started.slice(0,2));
 speech.stop();assert.deepEqual(stopped,started);
});
test('pause or a more urgent line invalidates pending audio, even while decoding',async t=>{
 const {speech,started}=setup(t);
 speech.announce(jasperLines.terrain,'warning');speech.stop();await tick();
 assert.deepEqual(started,[]);
 speech.announce(jasperLines.caution,'warning');speech.announce(jasperLines.impact,'critical');await tick();
 assert.deepEqual(started,['jasper-impact.mp3']);
});
test('sound off, voice off and loss of focus stop Jasper',async t=>{
 const {speech,started,stopped}=setup(t);
 const original=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:()=>null,setItem(){}}});
 t.after(()=>{if(original)Object.defineProperty(globalThis,'localStorage',original);else Reflect.deleteProperty(globalThis,'localStorage');});
 const audio=new HoverAudio();Object.assign(audio,{speech});
 audio.announce(jasperLines.obstacle,'warning');await tick();audio.setVoice(false);
 audio.announce(jasperLines.impact,'critical');await tick();assert.equal(started.length,1);
 audio.setVoice(true);audio.announce(jasperLines.caution,'warning');await tick();
 audio.update(0,0,0,false,false,false,false);
 audio.toggle();audio.announce(jasperLines.clear,'info');await tick();
 assert.equal(started.length,2);assert.deepEqual(stopped,started);
});
