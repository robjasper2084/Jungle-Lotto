import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import {StarCalendar,detroitCivilToUtc,detroitToday} from './starCalendar.ts';
import {DEFAULT_SKY,normalizeSky} from './skyModel.ts';
import {detroitSkyAt} from './detroitLiveEarth.ts';

// Execute the actual merged time selectors without constructing a WebGL scene.
// These CPU checks do not certify rendered stars, weather, or native performance.
const raw=readFileSync(new URL('./islandSky.ts',import.meta.url),'utf8');
const source=ts.createSourceFile('islandSky.ts',raw,ts.ScriptTarget.ESNext,true,ts.ScriptKind.TS);
function find(predicate:(node:ts.Node)=>boolean):ts.Node{
 const matches:ts.Node[]=[];
 function visit(node:ts.Node){if(predicate(node))matches.push(node);ts.forEachChild(node,visit);}
 visit(source);assert.equal(matches.length,1,'Unambiguous actual runtime selector');return matches[0];
}
function variable(name:string){
 const node=find(n=>ts.isVariableDeclaration(n)&&n.name.getText(source)===name) as ts.VariableDeclaration;
 assert(node.initializer);return node.initializer.getText(source);
}
function getter(name:string){
 const node=find(n=>ts.isGetAccessorDeclaration(n)&&n.name.getText(source)===name) as ts.GetAccessorDeclaration;
 assert(node.body);return '(()=>'+node.body.getText(source)+')()';
}
function evaluate(expression:string,context:Record<string,unknown>){
 return vm.runInNewContext(ts.transpileModule(expression,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,context);
}
function frame(){
 const starCalendar=new StarCalendar('2026-06-12',10);
 return {starCalendar,visualHour:22,look:null as object|null,sharedEnvironment:{active:false},
  shared:{} as {utcMs?:number},live:null as ReturnType<typeof detroitSkyAt>|null,detroitCivilToUtc};
}

test('Live Earth stars consume the same observation instant as the rendered Sun and Moon',()=>{
 for(const instant of ['2026-12-13T04:59:59Z','2026-12-13T05:00:01Z','2026-11-01T06:30:00Z']){
  const f=frame();f.live=detroitSkyAt(Date.parse(instant));
  assert.notEqual(f.starCalendar.utcMs,f.live.timestamp);
  assert.equal(evaluate(variable('starInstant'),f),f.live.timestamp);
 }
});

test('catalog time retains preview, solo, precise room and legacy room behavior',()=>{
 const expression=variable('starInstant'),f=frame();
 assert.equal(evaluate(expression,f),f.starCalendar.utcMs);
 f.look={};assert.equal(evaluate(expression,f),detroitCivilToUtc(f.starCalendar.date,22));
 f.look=null;f.sharedEnvironment.active=true;
 assert.equal(evaluate(expression,f),detroitCivilToUtc(f.starCalendar.date,22));
 f.shared.utcMs=Date.parse('2026-11-01T06:30:00Z');
 assert.equal(evaluate(expression,f),f.shared.utcMs,'The second autumn 01:30 is retained');
});

test('shared sky and title preview retain precedence over the live observation',()=>{
 const available=variable('liveAvailable'),active=variable('liveActive');
 for(const shared of [false,true])for(const titlePreview of [false,true]){
  const context={liveSelected:true,goldLight:false,sharedEnvironment:{active:shared},titlePreview};
  const liveAvailable=evaluate(available,context) as ()=>boolean;
  const liveActive=evaluate(active,{...context,liveAvailable}) as ()=>boolean;
  assert.equal(liveActive(),!shared&&!titlePreview);
 }
});

test('live settings show the Detroit calendar date and use solar lighting hour for lamps',()=>{
 const sample=detroitSkyAt(Date.parse('2026-12-13T02:00:00Z'));
 const context={liveActive:()=>true,liveClock:{sample:()=>sample},detroitToday,
  titlePreview:false,starCalendar:new StarCalendar('2026-06-12',10),
  sharedEnvironment:{date:'2026-05-01',hour:()=>9},hour:10};
 assert.equal(evaluate(getter('renderDate'),context),'2026-12-12');
 assert.equal(evaluate(getter('renderHour'),context),sample.lightingHour);
 assert.equal(evaluate(getter('renderDate'),{...context,liveActive:()=>false}),'2026-05-01');
});

test('choosing a manual chart date leaves Live Earth and synchronizes the calendar once',()=>{
 const configure=find(n=>ts.isFunctionDeclaration(n)&&n.name?.text==='configure');
 const starCalendar=new StarCalendar('2026-06-12',10),calls:boolean[]=[],saved:string[]=[];
 const context={starCalendar,settings:{...DEFAULT_SKY,date:starCalendar.date,hour:10},hour:10,goldLight:true,
  normalizeSky,liveActive:()=>false,setLiveEarth:(value:boolean)=>calls.push(value),
  localStorage:{setItem:(_key:string,value:string)=>saved.push(value)},next:{date:'2026-12-12',hour:21}};
 evaluate(configure.getText(source)+'\nconfigure(next);',context);
 assert.deepEqual(calls,[false]);assert.equal(starCalendar.date,'2026-12-12');assert.equal(starCalendar.hour,21);
 assert.equal(starCalendar.utcMs,Date.parse('2026-12-13T02:00:00Z'));
 assert.equal(context.goldLight,false);assert.equal(saved.length,1);
 assert.equal(JSON.parse(saved[0]).utcMs,starCalendar.utcMs);
});

test('date-only and hour-only Live Earth edits retain the other visible clock field',()=>{
 const configure=find(n=>ts.isFunctionDeclaration(n)&&n.name?.text==='configure');
 const live=detroitSkyAt(Date.parse('2026-12-13T02:30:00Z'));
 for(const [next,date,hour] of [
  [{date:'2026-12-20'},'2026-12-20',21.5],
  [{hour:8},'2026-12-12',8],
 ] as const){
  const calendar=new StarCalendar('2026-06-12',10);let active=true,samples=0;
  const context={starCalendar:calendar,settings:{...DEFAULT_SKY,date:calendar.date,hour:10},hour:10,goldLight:false,
   normalizeSky,detroitToday,liveActive:()=>active,liveClock:{sample:()=>{assert(active,'Capture before leaving Live Earth');samples++;return live;}},
   setLiveEarth:(value:boolean)=>{active=value;},localStorage:{setItem(){}},next};
  evaluate(configure.getText(source)+'\nconfigure(next);',context);
  assert.equal(active,false);assert.equal(samples,1);assert.equal(calendar.date,date);assert.equal(calendar.hour,hour);
  assert.equal(calendar.utcMs,detroitCivilToUtc(date,hour));
 }
});
