import test from 'node:test';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {fileURLToPath} from 'node:url';
import {buildSync} from 'esbuild';

// Exercise the real radio, transport and speaker bus without a stream or device.
const bundle=buildSync({entryPoints:[fileURLToPath(new URL('./rideRadio.ts',import.meta.url))],bundle:true,format:'cjs',platform:'node',
 loader:{'.css':'empty'},write:false}).outputFiles[0].text;
function fixture(saved){
 const elements=[],nodes=[],storage=new Map([['belle-radio-bass',saved]]);
 const element=()=>({
  classList:{toggle(){},remove(){}},dataset:{},style:{},append(){},replaceChildren(){},focus(){document.activeElement=this;},closest(){},
  addEventListener(){},removeEventListener(){},remove(){},setAttribute(name,value){this[name]=value;},
 });
 const document={...element(),hidden:false,body:element(),querySelector(){},getElementById(){},
  createElement(tag){const e={...element(),tag};elements.push(e);return e;}};
 const player={paused:true,volume:1,muted:false,plays:0,hasAttribute(name){return !!this[name];},
  removeAttribute(name){delete this[name];},load(){},pause(){this.paused=true;},
  async play(){this.plays++;this.paused=false;this.onplaying?.();}};
 const param=()=>({value:0,setTargetAtTime(v,time,delay){this.value=v;this.delay=delay;}});
 const node=(kind,props={})=>{
  const n={kind,...props,outputs:new Set(),connect(dest){this.outputs.add(dest);},
   disconnect(dest){if(dest)assert(this.outputs.delete(dest));else this.outputs.clear();}};
  nodes.push(n);return n;
 };
 let contexts=0;
 const context={currentTime:1,state:'suspended',destination:node('destination'),
  async resume(){this.state='running';},async close(){this.state='closed';},
  createMediaElementSource(){return node('source');},createGain(){return node('gain',{gain:param()});},
  createBiquadFilter(){return node('filter',{frequency:param(),gain:param(),Q:param()});},
  createPanner(){return node('panner');},
  createDynamicsCompressor(){return node('compressor',{threshold:param(),ratio:param(),knee:param(),attack:param(),release:param()});},
  createAnalyser(){return node('analyser',{reads:0,sample:0,getFloatTimeDomainData(buffer){
   if(this.buffer)assert.equal(this.buffer,buffer);
   this.buffer=buffer;this.reads++;buffer.fill(this.sample);
  }});}
 };
 const module={exports:{}};
 runInNewContext(bundle,{module,document,window:{...element(),matchMedia:()=>({matches:false})},
  localStorage:{getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value)},
  Audio:function(){return player;},AudioContext:function(){contexts++;return context;},Option:function(){},setTimeout,clearTimeout});
 const radio=new module.exports.RideRadio(element());
 const input=name=>elements.find(e=>e['aria-label']===name);
 return {radio,context,player,document,nodes,storage,contexts:()=>contexts,bass:input('Radio bass'),volume:input('Radio volume'),
  async play(){radio.tunePreset(2);await new Promise(setImmediate);}};
}

test('bass is neutral by default, keyboard adjustable, saved and silent before user playback',()=>{
 const f=fixture(),b=f.bass;
 assert.deepEqual([b.type,b.min,b.max,b.step,b.value,b['aria-valuetext']],['range','-6','6','1','0','0 dB']);
 for(const [value,label] of [['4','+4 dB'],['-3','-3 dB'],['12','+6 dB'],['-12','-6 dB'],['invalid','0 dB']]){
  b.value=value;b.oninput();assert.equal(b['aria-valuetext'],label);assert.equal(f.storage.get('belle-radio-bass'),b.value);
 }
 assert.equal(f.contexts(),0);assert.equal(f.player.plays,0);assert.equal(f.radio.trunkBass(true,false,1),0);
 f.radio.setDashboard(()=>{});b.focus();b.oninput();assert.equal(f.document.activeElement,b);
 b.onpointerup();assert.equal(f.document.activeElement.tag,'summary');
 f.radio.dispose();
});

test('one bass shelf feeds compression, volume and the existing limited speaker output',async t=>{
 const f=fixture('4');t.after(()=>f.radio.dispose());await f.play();
 const first=node=>[...node.outputs][0],source=f.nodes.find(n=>n.kind==='source');
 const shelf=first(source),compressor=first(shelf),volume=first(compressor);
 assert.equal(shelf.type,'lowshelf');assert.equal(shelf.frequency.value,120);assert.equal(shelf.gain.value,4);
 assert.equal(compressor.kind,'compressor');assert.equal(volume.kind,'gain');
 const speakers=f.nodes.filter(n=>n.outputs.has(f.context.destination));
 assert.equal(speakers.length,1);
 const limiter=f.nodes.find(n=>n.outputs.has(speakers[0]));
 assert.equal(limiter.kind,'compressor');assert.equal(limiter.threshold.value,-2);
 const count=f.nodes.length,level=volume.gain.value;
 f.bass.value='-5';f.bass.oninput();
 assert.equal(shelf.gain.value,-5);assert(shelf.gain.delay>0);assert.equal(volume.gain.value,level);
 assert.equal(f.nodes.length,count);assert.equal(f.player.plays,1);assert.equal(f.contexts(),1);
 assert.equal(f.radio.signal,'Live');
});
