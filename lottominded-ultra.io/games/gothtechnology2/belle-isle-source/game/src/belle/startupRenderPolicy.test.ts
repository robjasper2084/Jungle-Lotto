import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import {pauseSoftwareStartupScene} from './startupRenderPolicy.ts';

const readMain=()=>readFileSync(new URL('./main.ts',import.meta.url),'utf8');

// The recovery repair inserted graphicsGuard.presented before the original
// prepared/ready transition. Check its actual AST and execute the shipped
// render/publication statements, rather than requiring the pre-repair spelling.
function initialFrameSource(main:string){
 const source=ts.createSourceFile('main.ts',main,ts.ScriptTarget.Latest,true,ts.ScriptKind.TS);
 const nodes:ts.Node[]=[];
 const visit=(node:ts.Node)=>{nodes.push(node);ts.forEachChild(node,visit);};visit(source);
 const frames=nodes.filter((node):node is ts.FunctionDeclaration=>ts.isFunctionDeclaration(node)&&node.name?.text==='frame');
 assert.equal(frames.length,1,'The real game owns one frame callback');
 const body=frames[0].body;assert(body);
 const readyCalls=nodes.filter((node):node is ts.CallExpression=>ts.isCallExpression(node)&&node.expression.getText(source)==='startup.ready');
 assert.equal(readyCalls.length,1,'Ready is published exactly once in the game source');
 const readyStatement=readyCalls[0].parent;assert(ts.isExpressionStatement(readyStatement));
 const readyBody=readyStatement.parent;assert(ts.isBlock(readyBody));
 const ready=readyBody.parent;assert(ts.isIfStatement(ready)&&ready.thenStatement===readyBody);
 assert.equal(ready.expression.getText(source),'!prepared','The transition remains one-shot');
 assert.equal(ready.elseStatement,undefined);
 const text=(node:ts.Node)=>node.getText(source).replace(/\s+/g,'');
 assert.deepEqual(readyBody.statements.map(text),[
  'graphicsGuard.presented(gameGl);','prepared=true;','startup.ready(destinations.length);','graphicsGuard.ready();',
  'activities?.refreshAvailability();','trials?.refreshAvailability();','coop?.refreshAvailability();',
 ],'A real presentation precedes Ready and releases the original availability gates');
 const statements=body.statements,readyIndex=statements.indexOf(ready);
 assert(readyIndex>0,'The readiness transition belongs to the real frame body');
 const check=statements[readyIndex-1];
 assert.equal(text(check),'if(!prepared&&!graphicsGuard.check(gameGl))return;','A failed post-render context check cannot publish Ready');
 const renders=statements.filter((node):node is ts.TryStatement=>ts.isTryStatement(node)&&node.tryBlock.getText(source).includes('renderer.render(scene,camera)'));
 assert.equal(renders.length,1,'The real render submission is retained');
 const render=renders[0],presentations=statements.filter(node=>text(node)==='startup.presented(canvas);');
 assert.equal(presentations.length,1);
 const presented=presentations[0];
 assert(statements.indexOf(render)<statements.indexOf(presented)&&statements.indexOf(presented)<readyIndex-1,'Rendering and presentation precede the context and readiness gates');
 assert.match(main,/let prepared=false,starting=false;/);
 assert(main.includes('start.onclick=async()=>{if(starting||!prepared)return;'));
 assert(main.includes('renderer.setAnimationLoop(frame)'));
 return [render,presented,check,ready].map(node=>node.getText(source)).join('\n');
}

function firstFrameFixture(main=readMain()){
 const events:string[]=[],scene={},camera={},canvas={},gameGl={};
 let contextReady=true,renderFails=false,presentationFails=false;
 const deps={scene,camera,canvas,gameGl,now:0,hero:{rider:{}},race:undefined,photo:undefined,heroOptics:undefined,
  renderer:{render:(actualScene:unknown,actualCamera:unknown)=>{assert.equal(actualScene,scene);assert.equal(actualCamera,camera);events.push('render');if(renderFails)throw Error('render failed');}},
  swimmer:{submerged:{end:()=>events.push('submerged.end')}},submissionProbe:{cancelFrame:()=>events.push('submission.cancel')},renderProbe:{cancelFrame:()=>events.push('probe.cancel')},
  graphicsGuard:{check:(gl:unknown)=>{assert.equal(gl,gameGl);events.push('check');return contextReady;},presented:(gl:unknown)=>{assert.equal(gl,gameGl);events.push('guard.presented');if(presentationFails)throw Error('presentation failed');},ready:()=>events.push('guard.ready')},
  startup:{presented:(actualCanvas:unknown)=>{assert.equal(actualCanvas,canvas);events.push('startup.presented');},ready:(count:number)=>{assert.equal(count,37);events.push('startup.ready');}},
  destinations:Array(37),activities:{refreshAvailability:()=>events.push('activities')},trials:{refreshAvailability:()=>events.push('trials')},coop:{refreshAvailability:()=>events.push('coop')},
 };
 const subject=new Function(...Object.keys(deps),`let prepared=false;return {get prepared(){return prepared;},frame(){${initialFrameSource(main)}}};`)(...Object.values(deps)) as {readonly prepared:boolean;frame:()=>void};
 return {subject,events,setContextReady:(value:boolean)=>{contextReady=value;},failRender:()=>{renderFails=true;},failPresentation:()=>{presentationFails=true;}};
}

test('software rendering rests behind the chooser or a previously painted paused view',()=>{
 for(const [open,painted] of [[true,false],[false,true],[true,true]] as const)
  assert.equal(pauseSoftwareStartupScene(true,true,false,open,false,painted),true);
 for(const [software,ready,active,open,vr] of [
  [false,true,false,true,false],
  [true,false,false,true,false],
  [true,true,true,true,false],
  [true,true,false,false,false],
  [true,true,false,true,true],
 ] as const)assert.equal(pauseSoftwareStartupScene(software,ready,active,open,vr,false),false);
 for(const [software,ready,riding,vr] of [[false,true,false,false],[true,false,false,false],[true,true,true,false],[true,true,false,true]] as const)
  assert.equal(pauseSoftwareStartupScene(software,ready,riding,false,vr,true),false);
});

test('the real game still owns initial GPU readiness, hover choice, and resumed frame loop',()=>{
 const main=readFileSync(new URL('./main.ts',import.meta.url),'utf8');
 const startup=readFileSync(new URL('./startup.ts',import.meta.url),'utf8');
 assert(main.includes("gpuDebug?.UNMASKED_RENDERER_WEBGL??gameGl.RENDERER"));
 assert(main.includes("pauseSoftwareStartupScene(softwareStartup,prepared,active||starting,startup.pickerOpen"));
 assert(main.includes("renderedPausedRevision===pausedRevision"));
 initialFrameSource(main);
 assert(main.includes("renderer.setAnimationLoop(frame)"));
 assert(startup.includes("setSoftwarePreview(value:boolean){softwarePreview=value;refreshPreview();}"));
 assert(startup.includes("rideSetup.classList.add('preview-static')"));
 assert(startup.includes("done.onclick=()=>{picker.open=false"));
 assert(startup.includes("if(!ready||leaving)return;leaving=true;preview?.dispose();"));
});

test('actual initial-frame statements publish Ready once after render and healthy context confirmation',()=>{
 const f=firstFrameFixture();assert.equal(f.subject.prepared,false);f.subject.frame();
 assert.equal(f.subject.prepared,true);
 assert.deepEqual(f.events,['render','submerged.end','startup.presented','check','guard.presented','startup.ready','guard.ready','activities','trials','coop']);
 f.events.length=0;f.subject.frame();
 assert.deepEqual(f.events,['render','submerged.end','startup.presented'],'Resumed frames still render without repeating initial readiness');
});

test('actual initial-frame failures retain the unprepared state and never release chooser or activity gates',()=>{
 const lost=firstFrameFixture();lost.setContextReady(false);lost.subject.frame();
 assert.equal(lost.subject.prepared,false);
 assert.deepEqual(lost.events,['render','submerged.end','startup.presented','check']);
 assert.equal(pauseSoftwareStartupScene(true,lost.subject.prepared,false,true,false,true),false);
 lost.events.length=0;lost.setContextReady(true);lost.subject.frame();
 assert.equal(lost.subject.prepared,true);assert.equal(lost.events.filter(event=>event==='startup.ready').length,1);
 const brokenRender=firstFrameFixture();brokenRender.failRender();
 assert.throws(()=>brokenRender.subject.frame(),/render failed/);assert.equal(brokenRender.subject.prepared,false);
 assert.deepEqual(brokenRender.events,['render','submission.cancel','probe.cancel','submerged.end']);
 const brokenPresentation=firstFrameFixture();brokenPresentation.failPresentation();
 assert.throws(()=>brokenPresentation.subject.frame(),/presentation failed/);assert.equal(brokenPresentation.subject.prepared,false);
 assert.deepEqual(brokenPresentation.events,['render','submerged.end','startup.presented','check','guard.presented']);
});

test('readiness contract rejects missing, premature, repeated, or unguarded publication and lost frame ownership',()=>{
 const main=readMain();
 const readiness=main.slice(main.indexOf('  if(!prepared&&!graphicsGuard.check(gameGl))return;'),main.indexOf('  if(eligibleFrame&&!blocked()){samples.push('));
 assert(readiness.length>0&&readiness.includes('startup.ready(destinations.length);'));
 const mutations:[string,string][]=[
  ['missing prepared transition',main.replace('prepared=true;startup.ready','startup.ready')],
  ['missing Ready publication',main.replace('startup.ready(destinations.length);','')],
  ['missing presentation receipt',main.replace('graphicsGuard.presented(gameGl);','')],
  ['missing healthy-context check',main.replace('if(!prepared&&!graphicsGuard.check(gameGl))return;','')],
  ['repeated publication',main.replace('if(!prepared){graphicsGuard.presented','if(true){graphicsGuard.presented')],
  ['Ready before prepared',main.replace('prepared=true;startup.ready(destinations.length);','startup.ready(destinations.length);prepared=true;')],
  ['wrong destination count',main.replace('startup.ready(destinations.length);','startup.ready(0);')],
  ['premature readiness',main.replace(readiness,'').replace('const locationRenderStart=',readiness+'const locationRenderStart=')],
  ['duplicate readiness',main.replace('renderer.setAnimationLoop(frame);','startup.ready(destinations.length);renderer.setAnimationLoop(frame);')],
  ['missing resume loop',main.replace('renderer.setAnimationLoop(frame);','')],
  ['unguarded ride start',main.replace('if(starting||!prepared)return;','if(starting)return;')],
 ];
 for(const [label,changed] of mutations){assert.notEqual(changed,main,label+' must change real source');assert.throws(()=>initialFrameSource(changed),label);}
});

test('software OneWheel camera preparation holds the painted title and releases on either outcome',async()=>{
 const main=readFileSync(new URL('./main.ts',import.meta.url),'utf8');
 const start=main.indexOf('const holdWheelPreview='),end=main.indexOf('setWheelProfile(core,choice.wheelModel)',start);
 assert(start>0&&end>start);
 const run=new Function('softwareStartup','choice','active','vr','scenePreparing','fail',`
  return (async()=>{
   let resetFrameClock=false,held,called=0,error;
   const renderer={},camera={},photo={async prepareCarriedCamera(){
    await Promise.resolve();called++;held=scenePreparing;if(fail)throw Error('camera');
   }};
   try{${main.slice(start,end)}}catch(e){error=e.message;}
   return {held,scenePreparing,resetFrameClock,called,error};
  })();
 `);
 for(const fail of [false,true])for(const busy of [false,true]){
  assert.deepEqual(await run(true,{vehicle:'onewheel'},false,undefined,busy,fail),
   {held:true,scenePreparing:busy,resetFrameClock:true,called:1,error:fail?'camera':undefined});
 }
 for(const [software,vehicle,water,active,xr] of [
  [false,'onewheel','',false,false],[true,'hoverbike','',false,false],[true,'onewheel','canoe',false,false],
  [true,'onewheel','',true,false],[true,'onewheel','',false,true]
 ] as const)assert.deepEqual(await run(software,{vehicle,water},active,{active:xr},false,false),
  {held:false,scenePreparing:false,resetFrameClock:false,called:1,error:undefined});
});

test('the frame policy reads the cached picker without searching the DOM',()=>{
 const main=readFileSync(new URL('./main.ts',import.meta.url),'utf8');
 const startup=readFileSync(new URL('./startup.ts',import.meta.url),'utf8');
 const line=main.split('\n').find(value=>value.includes('if(softwareStartup&&pauseSoftwareStartupScene('));
 assert.ok(line?.includes('startup.pickerOpen'));
 assert.ok(!line?.includes('querySelector'));
 assert.ok(startup.includes('get pickerOpen(){return picker.open;}'));
});
