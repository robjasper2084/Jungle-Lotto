import {test} from 'node:test';
import assert from 'node:assert/strict';
import {dogVoiceCommand,installDogVoice} from './dogVoice.ts';

test('whole English commands distinguish Sit, Stay, Go swim, Down, Come, Lay and Fetch',()=>{
 const phrases={
  sit:['Sit','Sit down.'],stay:['Stay!','Stay there'],swim:['Go swim','Swim from beach'],
  down:['Lay','Down','Lie down','Lay down'],come:['Come','Come here','Come back please!'],
  fetch:['Fetch','Hey Boerboel, go fetch!','please fetch the ball.'],shore:['Return to shore'],
  bark:['Bark','Speak'],follow:['Follow me','Heel'],chase:['Chase']
 };
 for(const [command,examples] of Object.entries(phrases))
  for(const example of examples)assert.equal(dogVoiceCommand(example),command,example);
 for(const phrase of ['','do not chase','don’t fetch','I said sit','Sit then bark','come and stay','please','sit()','constructor','Sit at 1, 2','go swim tomorrow'])
  assert.equal(dogVoiceCommand(phrase),null,phrase);
});

// Model only the DOM and speech boundaries. No microphone or network access.
function fixture(support='SpeechRecognition'){
 const clicked:string[]=[];
 const recognizers:Speech[]=[];
 let closed=false,observe=()=>{},timeout=()=>{};
 class Speech {
  continuous=true;interimResults=true;aborted=false;
  onresult!:(e:unknown)=>void;onerror!:(e:unknown)=>void;
  start(){recognizers.push(this);}
  abort(){this.aborted=true;}
 }
 const win=Object.assign(new EventTarget(),{
  [support]:Speech,isSecureContext:true,getComputedStyle:()=>({visibility:'visible'}),
  setTimeout:(f:()=>void)=>{timeout=f;return 1;},clearTimeout:()=>{timeout=()=>{};},
  MutationObserver:class{constructor(f:()=>void){observe=f;}observe(){}disconnect(){observe=()=>{};}}
 });
 class Control extends EventTarget {
  get ownerDocument():unknown{return doc;}
  children:Control[]=[];dataset:Record<string,string>={};style={};textContent='';disabled=false;isConnected=true;
  append(...nodes:Control[]){this.children.push(...nodes);}
  remove(){this.isConnected=false;}
  setAttribute(){}
  closest(){return closed?this:null;}
  getClientRects(){return [1];}
  querySelector(selector:string){return this.children.find(c=>c.dataset.dog&&selector==='button[data-dog="'+c.dataset.dog+'"]');}
  onclick=()=>{};
  click(){if(this.dataset.dog)clicked.push(this.dataset.dog);else this.onclick();}
 }
 const doc=Object.assign(new EventTarget(),{defaultView:win,hidden:false,createElement:()=>new Control()});
 const commands=new Control(),buttons=new Map<string,Control>();
 for(const name of ['come','sit','stay','down','fetch','swim']){
  const button=new Control();button.dataset.dog=button.textContent=name;commands.append(button);buttons.set(name,button);
 }
 const dispose=installDogVoice(commands as unknown as HTMLElement);
 const row=commands.children.at(-1)!,[voice,note,guide]=row.children;
 return {voice,note,guide,row,buttons,dispose,recognizers,clicked,win,doc,
  close:()=>{closed=true;observe();},expire:()=>timeout(),listen:()=>{voice.click();return recognizers.at(-1)!;}};
}
const result=(transcript:string,isFinal=true,confidence=.9)=>({resultIndex:0,results:[{isFinal,0:{transcript,confidence}}]});

test('Voice is opt-in, keeps Tools open and routes one final result through its matching button',()=>{
 for(const api of ['SpeechRecognition','webkitSpeechRecognition']){
  const f=fixture(api);
  assert.equal(f.recognizers.length,0);assert.equal(f.voice.dataset.keepMenu,'');
  for(const phrase of ['Sit','Stay','Go swim','Down','Come','Lay','Lay down','Lie down','Fetch'])assert(f.guide.textContent.includes(phrase));
  const mic=f.listen(),receive=mic.onresult;
  assert(!mic.continuous&&!mic.interimResults);
  receive(result('sit',false));assert.equal(f.clicked.length,0);
  receive(result('Go swim'));assert(mic.aborted);
  f.listen();receive(result('Stay'));f.recognizers[1].onresult(result('Lay'));
  f.listen().onresult(result('Fetch'));
  assert.deepEqual(f.clicked,['swim','down','fetch']);f.dispose();
 }
});

test('disabled and absent commands, low confidence, silence and blocked microphones never dispatch',()=>{
 const f=fixture();f.buttons.get('swim')!.disabled=true;
 for(const word of ['Go swim','Bark','no stay'])f.listen().onresult(result(word));
 f.listen().onresult(result('fetch',true,.2));
 f.listen().onerror({error:'no-speech'});assert.match(f.note.textContent,/No speech/);
 f.listen().onerror({error:'not-allowed'});assert.match(f.note.textContent,/blocked/);
 assert.deepEqual(f.clicked,[]);f.dispose();
 const unsupported=fixture('unavailable');assert(unsupported.voice.disabled);assert.match(unsupported.note.textContent,/buttons/);unsupported.dispose();
});

test('cancel, timeout, focus loss, hidden or closed Tools and controller disposal retire pending results',()=>{
 for(const reason of ['cancel','timeout','blur','pagehide','hidden','close','dispose']){
  const f=fixture(),mic=f.listen(),receive=mic.onresult;
  if(reason==='cancel')f.voice.click();
  if(reason==='timeout')f.expire();
  if(reason==='blur'||reason==='pagehide')f.win.dispatchEvent(new Event(reason));
  if(reason==='hidden'){f.doc.hidden=true;f.doc.dispatchEvent(new Event('visibilitychange'));}
  if(reason==='close')f.close();
  if(reason==='dispose')f.dispose();
  assert(mic.aborted,reason);receive(result('Come'));assert.deepEqual(f.clicked,[]);f.dispose();assert(!f.row.isConnected);
 }
});
