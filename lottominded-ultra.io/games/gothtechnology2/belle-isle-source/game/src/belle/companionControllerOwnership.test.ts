import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import * as T from 'three';
import type {GLTF} from 'three/addons/loaders/GLTFLoader.js';
import {ElmwoodCompanion} from '../detroit/elmwood-companion.ts';
import {DogView} from '../detroit/dog-view.ts';
import {CompanionSurface,drying} from './companionSurface.ts';
import {DogFetch} from './dogFetch.ts';
import {GoSwim} from './goSwim.ts';
import {companionAnchor} from './companionSafety.ts';
import {FlightSolids} from './flightCollision.ts';

// Exercise the shipped constructors and dispatch methods. DOM, asset loading,
// and worker boundaries are supplied here; neither owner is rewritten for tests.
function shippedClass(file:string,name:string){
 const source=ts.createSourceFile(file,readFileSync(new URL(file,import.meta.url),'utf8'),ts.ScriptTarget.Latest,true);
 const declaration=source.statements.find((node):node is ts.ClassDeclaration=>ts.isClassDeclaration(node)&&node.name?.text===name);
 assert(declaration);
 return ts.transpileModule(declaration.getText(source).replace(/^export /,'').replaceAll('import.meta.url',JSON.stringify(new URL(file,import.meta.url).href)),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
}
const controllers=shippedClass('./liveParkCompanion.ts','LiveParkCompanion')+'\n'+shippedClass('./parkCompanion.ts','ParkCompanion');
class Element {
 onclick?:()=>void;
 children:unknown[]=[];style:Record<string,string>={};dataset:Record<string,string>={};checked=false;hidden=false;disabled=false;id='';textContent='';
 readonly tag:string;
 constructor(tag:string){this.tag=tag;}
 append(...nodes:unknown[]){this.children.push(...nodes);}
 insertBefore(node:unknown){this.children.push(node);}
 setAttribute(){}
 remove(){}
 closest(){return this;}
}
function fixture(preview:boolean){
 const counts={surface:0,navigation:0,behavior:0,audio:0,clock:0,observations:0,swim:0,pose:0},created:Element[]=[],events:string[]=[];
 const settings=new Element('settings'),body=new Element('body'),motion=new Element('input');motion.checked=true;
 const document={body,createElement(tag:string){const e=new Element(tag);created.push(e);return e;},createTextNode:(text:string)=>text,querySelector:(selector:string)=>selector==='#settings'?settings:selector==='#motion'?motion:new Element('restart')};
 class Surface extends CompanionSurface{constructor(...args:ConstructorParameters<typeof CompanionSurface>){super(...args);counts.surface++;}}
 class Audio{constructor(){counts.audio++;}stop(){}bark(){return Promise.resolve();}}
 class Clock{constructor(){counts.clock++;}sample(){return 0;}pause(){}}
 class Behavior{locked=false;mode='follow';generation=0;constructor(){counts.behavior++;}observePlayer(){counts.observations++;}tick(){return false;}enforce(){}reset(){}}
 class Swim{active=false;controlsHorizontal=false;mode='land';trip='idle';wetness=0;update(){counts.swim++;}}
 const deps={T,document,DogFetch,GoSwim,installDogVoice:()=>()=>{},window:{addEventListener:(name:string)=>events.push(name),removeEventListener(){}},localStorage:{getItem:()=>null,setItem(){}},ElmwoodCompanion,CompanionSurface:Surface,drying,DogBarkAudio:Audio,DogBehaviorClock:Clock,DogBehavior:Behavior,DogSwimming:Swim,DogChaseNavigation:class{},companionAnchor,
  getDisplayedWater:()=>({snapshot:()=>({reducedMotion:true})}),createDogSwimmingNavigation:()=>{counts.navigation++;return {environment:{},entries:[],pawSurface:{}};},boerboelModel:()=>{throw Error('No asset loading in an unchecked fixture');},dogWaterFollowAnchor:(dry:unknown)=>dry};
 const Constructor=new Function(...Object.keys(deps),controllers+'\nreturn ParkCompanion;')(...Object.values(deps));
 const terrain={map:{spawn:{x:0,z:0,heading:0}},land:()=>false,height:()=>2,rockTop:()=>-Infinity,beaches:[],sampleGround:(_x:number,_z:number,out:any)=>Object.assign(out,{height:2,offCourse:false}),raycast:()=>null,raycastObstacle:()=>null,raycastCompanion:()=>null};
 const scene=new T.Scene(),subject=new Constructor(scene,terrain,preview);
 return {subject,counts,created,events,settings,body,terrain,scene};
}

test('default companion constructs only the production owner and forwards the existing swimmer state',()=>{
 const f=fixture(false),live=f.subject.live;
 assert(live);assert.equal(f.subject.dog,live.dog);assert.equal(live.dog.stepHeight,2.6);
 assert.deepEqual({surface:f.counts.surface,navigation:f.counts.navigation,behavior:f.counts.behavior,audio:f.counts.audio,clock:f.counts.clock},{surface:1,navigation:0,behavior:0,audio:1,clock:0});
 assert.equal(f.created.filter(x=>x.tag==='details').length,1);assert.equal(f.settings.children.length,1);assert.equal(f.body.children.length,1);assert.deepEqual(f.events,[]);
 live.enabled=true;live.view={root:{visible:true},gait:'idle',update(){f.counts.pose++;}};
 f.subject.update({x:8,y:.1,z:9,headingY:.2,speed:0},1/60,true,false,false,true);
 assert.equal(live.anchor.x,8);assert.equal(live.anchor.z,9);assert.equal(live.surface.referenceY,.1);
 assert.equal(f.counts.pose,1);assert.equal(f.counts.swim,0);assert.equal(f.counts.observations,0);
 assert.equal(f.subject.snapshot(),null,'Production cannot masquerade as preview acceptance evidence');
});

test('live buttons interrupt fetch, hold on land, recall, and hide the toy on boarding',()=>{
 const f=fixture(false),live=f.subject.live;
 const click=(name:string)=>{
  const action=f.created.find(el=>el.dataset.dog===name)?.onclick;
  assert(action,'missing companion button '+name);action();
 };
 Object.assign(f.terrain,{land:()=>true,obstructed:()=>false});
 live.enabled=true;live.view={model:new T.Group(),root:{visible:true},gait:'idle',update(){}};
 const player={x:0,y:2,z:0,headingY:0,speed:0};live.dog.reset(player);
 const frame=(passenger=false)=>f.subject.update(player,1/15,true,true,passenger);
 frame();click('fetch');for(let i=0;i<6;i++)frame();
 const ball=f.scene.getObjectByName('Boerboel fetch ball');assert(ball?.visible);
 assert(live.dog.z>1);click('stay');assert(!ball.visible);assert(!f.subject.canBoardBoat);
 const held=[live.dog.x,live.dog.z];player.z=-3;
 for(const name of ['sit','down','stay']){
  click(name);for(let i=0;i<15;i++)frame();
  assert.deepEqual([live.dog.x,live.dog.z],held);
  if(name==='sit')assert(live.dog.sit>.98);else assert(live.dog.lie>.98);
 }
 click('come');for(let i=0;i<40;i++)frame();
 assert(live.dog.z<0);assert(f.subject.canBoardBoat);
 click('swim');assert.match(live.summary.textContent,/beach/);
 click('fetch');assert(ball.visible);frame(true);assert(!ball.visible);
 assert(live.tray.hidden);assert.equal(f.scene.children.filter(o=>o===ball).length,1);
});

test('preview constructs one preview owner and never advances the production controller',()=>{
 const f=fixture(true);
 assert.equal(f.subject.live,undefined);
 assert.deepEqual({surface:f.counts.surface,navigation:f.counts.navigation,behavior:f.counts.behavior,audio:f.counts.audio,clock:f.counts.clock},{surface:0,navigation:1,behavior:1,audio:1,clock:1});
 assert.equal(f.created.filter(x=>x.tag==='details').length,1);assert.equal(f.settings.children.length,1);assert.equal(f.body.children.length,1);assert.deepEqual(f.events,['belle:pet-command']);
 f.subject.enabled=true;f.subject.behavior.locked=true;f.subject.behavior.mode='stay';
 f.subject.view={root:{visible:true},gait:'idle',update(){f.counts.pose++;}};
 f.subject.update({x:8,y:.1,z:9,headingY:.2,speed:0},1/60,true,true,false,true);
 assert.equal(f.counts.observations,1);assert.equal(f.counts.swim,1);assert.equal(f.counts.pose,1);assert.equal(f.counts.surface,0);
});

test('production footing and preview paw IK never solve the same presented pose',()=>{
 const scene=new T.Group(),animations=['Dog_Idle','Dog_Trot','Dog_Run'].map(name=>new T.AnimationClip(name,1,[]));
 const view=new DogView({scene,animations} as GLTF),counts={footing:0,paws:0};
 const internals=view as any;
 internals.footing={restore(){},update(){counts.footing++;}};
 internals.pawIK={restore(){},bodyPose:()=>null,update(){counts.paws++;}};
 const dog={x:0,y:0,z:0,heading:0,groundPitch:0,groundRoll:0,speed:0} as ElmwoodCompanion;
 view.update(dog,1/60,{paddle:0,wet:0,rock:true,floor:()=>0,reduced:true});
 assert.deepEqual(counts,{footing:1,paws:0});
 view.update(dog,1/60);
 assert.deepEqual(counts,{footing:1,paws:1});
});

test('production rock traversal and selective preview supports retain all other collision kinds',()=>{
 const solids=new FlightSolids(),o={x:0,y:1,z:0},d={x:1,y:0,z:0};
 const close=(actual:number|null,expected:number)=>assert(actual!==null&&Math.abs(actual-expected)<1e-12,`${actual} versus ${expected}`);
 for(const [kind,x] of [['rock',1],['rock',3],['sign',5]] as const)solids.add({kind,x,z:0,bottom:0,top:2,radius:.2});
 close(solids.ray(o,d,8,.2),.6);close(solids.ray(o,d,8,.2,false),.6);
 close(solids.ray(o,d,8,.2,[]),.6);close(solids.ray(o,d,8,.2,[{x:1,z:0}]),2.6);
 close(solids.ray(o,d,8,.2,true),4.6);
 solids.add({kind:'tree',x:1,z:0,bottom:0,top:2,radius:.2});
 close(solids.ray(o,d,8,.2,true),.6);close(solids.ray(o,d,8,.2,[{x:1,z:0},{x:3,z:0}]),.6);
});
