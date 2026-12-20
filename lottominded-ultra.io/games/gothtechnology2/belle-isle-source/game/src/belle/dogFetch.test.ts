import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {DogFetch} from './dogFetch.ts';
import {readPetCommand,moveDogNavigation} from './dogBehavior.ts';
import {ElmwoodCompanion} from '../detroit/elmwood-companion.ts';
import {DogView} from '../detroit/dog-view.ts';
import {CompanionSurface} from './companionSurface.ts';
import {ParkTerrain,type ParkMap} from './terrain.ts';

const bytes=readFileSync(new URL('../../public/exports/glb/DS_Boerboel_01/DS_Boerboel_Elmwood.glb',import.meta.url));
const loader=new GLTFLoader();
loader.register(()=>({name:'FETCH_GEOMETRY_ONLY',loadTexture:()=>Promise.resolve(new T.Texture())}));
const asset=await loader.parseAsync(Uint8Array.from(bytes).buffer,'');
const terrain={
 land:()=>true,height:()=>0,raycastObstacle:()=>null,obstructed:()=>false,
 rockTop:()=>-Infinity,raycastCompanion:()=>null,sampleGround:(_x:number,_z:number,out:object)=>Object.assign(out,{height:0,normal:{x:0,y:1,z:0},offCourse:false})
} as unknown as ParkTerrain;
function fixture(t=terrain){
 const scene=new T.Scene(),view=new DogView(asset),dog=new ElmwoodCompanion(new CompanionSurface(t,()=>0));
 const player={x:0,z:0,headingY:0,speed:0};dog.reset(player);scene.add(view.root);
 const fetch=new DogFetch(scene,t,view.model),ball=scene.getObjectByName('Boerboel fetch ball')!;
 return {scene,view,dog,player,fetch,ball};
}

test('Fetch uses only authoritative heading, shortens blocked throws and cannot throw over water or through obstacles',()=>{
 assert.equal(readPetCommand({command:'fetch',x:500,z:-200}),'fetch');
 const f=fixture();
 assert(!f.fetch.start(f.dog,f.player,false));assert(!f.ball.visible);
 assert(!fixture({...terrain,land:()=>false} as unknown as ParkTerrain).fetch.start(f.dog,f.player));
 assert(!fixture({...terrain,raycastObstacle:()=>2} as unknown as ParkTerrain).fetch.start(f.dog,f.player));
 f.player.headingY=Math.PI/2;
 const restricted=fixture({...terrain,raycastObstacle:(_o:unknown,_d:unknown,length:number)=>length>9?9:null} as unknown as ParkTerrain);
 const task=restricted.fetch;
 assert(task.start(f.dog,f.player));assert(Math.abs(task.goal!.x-8)<.4);
 assert(!task.start(f.dog,f.player),'a repeated command cannot create a second ball');
 task.advance(f.dog,f.player,.3);task.draw();const frozen=restricted.ball.position.clone();
 for(let i=0;i<120;i++){task.advance(f.dog,f.player,0);task.draw();}
 assert(frozen.equals(restricted.ball.position));
 task.cancel();assert(!restricted.ball.visible);assert.equal(task.goal,undefined);
 assert(task.start(f.dog,f.player));task.advance(f.dog,f.player,16);assert(!task.active);
 task.dispose();assert.equal(restricted.ball.parent,null);
});

test('shipped Boerboel runs out, lowers its muzzle, carries back to the moving player and drops the ball on both navigation paths',t=>{
 for(const live of [true,false]){
  const {fetch,dog,view,ball,player}=fixture();
  const last={x:dog.x,y:dog.y,z:dog.z,heading:dog.heading,sit:0};
  const flat={paddle:0,wet:0,rock:false,floor:()=>0,last,alpha:0},environment={
   sample:()=>({floor:0,surface:0,wet:false,dx:0,dz:0,tag:'Ground' as const}),clear:()=>true};
  const jaw=view.model.getObjectByName('jaw')!;
  assert(fetch.start(dog,player));
  const dt=1/60;
  let apex=0,range=0,carried=0,drop=Infinity,lowest=Infinity,carryFrames=0,highestSpeed=0;
  for(let i=0;i<600&&fetch.active;i++){
   fetch.advance(dog,player,dt);
   if(live){
    if(i%4===0){Object.assign(last,{x:dog.x,y:dog.y,z:dog.z,heading:dog.heading,sit:dog.sit});dog.update(player,1/15,undefined,fetch.goal);}
    flat.alpha=(i%4)/4;
   }
   else moveDogNavigation(dog,fetch.goal??null,dt,environment,6.2);
   const lie=dog.lie;dog.lie=Math.max(lie,fetch.crouch);
   view.update(dog,dt,live?flat:undefined);dog.lie=lie;fetch.draw();
   const p=ball.position;apex=Math.max(apex,p.y);range=Math.max(range,p.z);
   highestSpeed=Math.max(highestSpeed,dog.speed);
   const socket=jaw.localToWorld(new T.Vector3(0,.162,.062));
   if(fetch.crouch>.9)lowest=Math.min(lowest,socket.y);
   if(fetch.label==='Bringing it back'){
    assert(socket.distanceTo(p)<.0001,'toy follows the skinned jaw');
    if(carryFrames<60)player.x+=.025;
    carried=Math.max(carried,dog.speed);carryFrames++;
   }
   if(fetch.label==='Good dog!'){
    const gap=(p.x-dog.x)*Math.sin(dog.heading)+(p.z-dog.z)*Math.cos(dog.heading);
    assert(gap>.48,'released ball must stay ahead of the chest and paws');
    if(p.y<.09)drop=Math.min(drop,Math.hypot(p.x-player.x,p.z-player.z));
   }
   assert(p.y>.04,'ball stays above the ground');
  }
  t.diagnostic(JSON.stringify({live,apex,range,highestSpeed,lowest,carried,carryFrames,drop}));
  assert(apex>2&&range>11&&highestSpeed>5);
  assert(lowest<.2&&lowest>.045&&carried>4&&carryFrames>40);
  assert(drop<1.1);assert(!fetch.active&&!ball.visible);
 }
});

test('live companion takes the full route at Belle Isle spawn without leaving dry ground or regrouping',()=>{
 const map=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8')) as ParkMap;
 const t=new ParkTerrain(map),{dog,fetch}=fixture(t);
 const player={x:map.spawn.x,z:map.spawn.z,headingY:map.spawn.heading,speed:0};
 dog.reset(player);assert(fetch.start(dog,player));
 let peak=0,returned=false;
 for(let i=0;i<180&&fetch.active;i++){
  fetch.advance(dog,player,1/15);dog.update(player,1/15,undefined,fetch.goal);
  assert(t.land(dog.x,dog.z,dog.y));
  const range=Math.hypot(dog.x-player.x,dog.z-player.z);
  if(fetch.label==='Good dog!'&&range<1.35)returned=true;
  peak=Math.max(peak,range);
 }
 assert(peak>11);assert(returned&&!fetch.active);assert.equal(dog.recoveries,0);
});
