/** Component integration only: real source UI, renderer, controller and RTC;
 * BroadcastChannel substitutes for the remote room service, without accounts. */
import * as T from 'three';
import {IslandTrials} from '../../src/belle/islandTrials.ts';
import {ParkTerrain,type ParkMap} from '../../src/belle/terrain.ts';
import {alignScottMap} from '../../src/belle/fountainLayout.ts';
import {HoverController} from '../../src/belle/hoverController.ts';
import {SkyCircuitPeer,circuitPacket} from '../../src/belle/skyCircuitPeer.ts';
import {createSkyEnvironment} from '../../src/belle/skyEnvironment.ts';
import type {TrialPose} from '../../src/belle/trialRules.ts';
import type {BelleOnlineRooms} from '../../src/belle/onlineRooms.ts';
const ids=['11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222'];
const index=new URLSearchParams(location.search).get('rider')==='guest'?1:0,self=ids[index];
const room=new BroadcastChannel('sky-circuit-component-'+(new URLSearchParams(location.search).get('room')??'check'));
const data=await (await fetch('/belle/map.json')).json() as ParkMap;alignScottMap(data);
const terrain=new ParkTerrain(data),scene=new T.Scene();scene.background=new T.Color('#122b43');
const canvas=document.querySelector<HTMLCanvasElement>('#game')!,renderer=new T.WebGLRenderer({canvas,antialias:false});
renderer.setPixelRatio(1);const camera=new T.PerspectiveCamera(63,innerWidth/innerHeight,.1,3000);
const simulation=new HoverController(terrain,data.spawn);
let paused=false,connected=true,boost=0,wind={x:0,z:0},peer:TrialPose|null=null,received=0,relayed=0;
const held=new Set<string>();let members=ids.map((id,i)=>({id,name:i?'Guest':'Host',circuit:1 as const,joined:i,protocol:'belle-isle-explore-v2' as const,voice:false as const}));
let trials:IslandTrials;
const transport=new SkyCircuitPeer(self,{signal:data=>room.postMessage({sender:self,signal:data}),receive:(sender,message)=>{received++;trials.receiveCircuit(sender,message);}});
const sendCircuit=(value:unknown)=>{const packet=circuitPacket(value);if(!packet)return false;if(packet.kind==='pose'&&transport.sendPose(packet))return true;relayed++;room.postMessage({sender:self,data:packet});return connected;};
const online={self,get online(){return connected;},get isHost(){return self===ids[0];},hostId:ids[0],get members(){return members;},get circuitConnection(){return transport.connection;},sendCircuit,startCircuitPeers:(id:string,participants:readonly string[])=>transport.start(id,participants),stopCircuitPeers:()=>transport.stop(),open(){},openPublicBrowser(){}} as unknown as BelleOnlineRooms;
room.onmessage=({data:message})=>{if(message.sender===self)return;if(message.disconnect){members=members.filter(p=>p.id!==message.sender);return;}if(message.signal)transport.receiveSignal(message.sender,message.signal);else if(message.data)trials.receiveCircuit(message.sender,message.data);};
const environment=createSkyEnvironment(2084,{hour:16.7,cycle:true,dayMinutes:20,clouds:'changing'});
trials=new IslandTrials(scene,data,terrain,canvas,{
 renderer,
 ready:()=>true,available:()=>true,running:()=>!paused&&!document.querySelector('dialog[open]'),reducedMotion:()=>matchMedia('(prefers-reduced-motion:reduce)').matches,
 clear:()=>{held.clear();simulation.stop();trials?.suspend();},
 prepare:async(course,signal,room)=>!signal.aborted&&simulation.startFlight(room?.spawn??course.start),
 leave:()=>{held.clear();simulation.stop();},online:()=>online,environment:()=>environment,
 flight:()=>({speed:simulation.pose.speed,airborne:simulation.flying&&!simulation.landed,requestBoost:false,brake:held.has('Space'),throttle:Number(held.has('KeyW'))-Number(held.has('KeyS')),collision:simulation.collision}),
 assistance:(value,gust,teammate)=>{boost=value;wind=gust;peer=teammate;}
});
window.addEventListener('keydown',event=>{if((event.target as HTMLElement)?.closest('input,select,textarea,button,summary'))return;if(trials.key(event))return;if(['KeyW','KeyS','ArrowLeft','ArrowRight','KeyE','KeyQ','Space'].includes(event.code)){event.preventDefault();held.add(event.code);}});
window.addEventListener('keyup',event=>{held.delete(event.code);trials.keyUp(event.code);});
document.querySelector<HTMLButtonElement>('#component-pause')!.onclick=()=>{paused=!paused;held.clear();trials.suspend();document.querySelector('#component-pause')!.textContent=paused?'Resume component':'Pause component';};
document.querySelector<HTMLButtonElement>('#component-disconnect')!.onclick=()=>{connected=false;members=members.filter(p=>p.id!==self);transport.stop();room.postMessage({sender:self,disconnect:true});};
const resize=()=>{renderer.setSize(innerWidth,innerHeight,false);camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();};resize();window.addEventListener('resize',resize);
let last=performance.now(),frames=0;
function frame(now:number){const elapsed=(now-last)/1000;last=now;const dt=Math.min(.05,elapsed);
 if(trials.active&&!trials.inputLocked&&!paused&&!document.querySelector('dialog[open]'))simulation.advance(dt,{throttle:Number(held.has('KeyW'))-Number(held.has('KeyS')),steer:Number(held.has('ArrowRight'))-Number(held.has('ArrowLeft')),lift:Number(held.has('KeyE'))-Number(held.has('KeyQ')),brake:held.has('Space'),boost:false,wingmanBoost:boost,wind});
 const p=simulation.pose;trials.update(elapsed,{...p,vehicle:'hoverbike',onFoot:false},now);
 camera.position.set(p.x-Math.sin(p.heading)*6,p.y+3,p.z-Math.cos(p.heading)*6);camera.lookAt(p.x,p.y+1,p.z);
 renderer.render(scene,camera);frames++;requestAnimationFrame(frame);
}requestAnimationFrame(frame);
Object.defineProperty(window,'skyCircuitComponent',{value:{read:()=>({self,frames,received,relayed,connection:transport.connection,pose:{...simulation.pose},boost,teamCamera:!!peer,paused,connected,sceneCalls:renderer.info.render.calls}),stop:()=>{transport.stop();room.close();renderer.dispose();}}});
document.body.dataset.componentReady='true';
