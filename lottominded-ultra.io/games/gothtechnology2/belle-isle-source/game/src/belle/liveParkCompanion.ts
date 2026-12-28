import {DogFetch} from './dogFetch.ts';
import {GoSwim} from './goSwim.ts';
import {installDogVoice} from './dogVoice.ts';
import * as T from 'three';
import type {GLTF} from 'three/addons/loaders/GLTFLoader.js';
import {ElmwoodCompanion,type DogCommand,type DogTarget} from '../detroit/elmwood-companion.ts';
import {getDisplayedWater} from './displayedWater.ts';
import {MeadowChase} from './meadowChase.ts';
import {planChase,type ChasePlan} from './chasePlan.ts';
import {CompanionSurface,drying} from './companionSurface.ts';
import {DogView} from '../detroit/dog-view.ts';
import {DogBarkAudio} from '../detroit/elmwood-dog-audio.ts';
import type {ParkTerrain} from './terrain.ts';
import {companionAnchor,type CompanionAnchor} from './companionSafety.ts';
/** Existing production swimming and chase owner, selected only outside wildlife preview. */
export class LiveParkCompanion {
 readonly dog:ElmwoodCompanion;private view?:DogView;private enabled=false;private loading?:Promise<void>;private audio=new DogBarkAudio();private anchor:CompanionAnchor;private inVehicle=false;
 private tray=document.createElement('details');private summary=document.createElement('summary');private toggle=document.createElement('input');private status=document.createElement('p');private current='';
 private surface:CompanionSurface;
 private fetch?:DogFetch;
 private goSwim?:GoSwim;
 private removeVoice?:()=>void;
 get paddleState():'follow'|'hold'|'off'{return !this.enabled?'off':this.canBoardBoat?'follow':'hold';}
 get canBoardBoat(){return this.enabled&&!['sit','stay','down'].includes(this.dog.command);}
 private reduced=document.querySelector<HTMLInputElement>('#motion');
 private wet=0;
 private swimming=false;
 private meadow?:MeadowChase;
 private targets:DogTarget[]=[];
 private worker?:Worker;
 private localPlanner=false;
 private epoch=0;
 private refresh=0;
 private elapsed=0;
 private last={x:Infinity,z:Infinity,y:0,heading:0,sit:0};
 private depth=0;
 private rock=false;
 private outing?:{kind:'swim'|'shore'|'rocks';point:{x:number;z:number};seconds:number};
 private feedback='';private feedbackTime=0;
 private explore(kind:'swim'|'shore'|'rocks'){
  if(!this.enabled||!this.view||this.inVehicle)return;
  const point=this.meadow?undefined:this.surface.excursion(this.dog,kind);
  if(!point){
   this.feedback=this.meadow?'Recall from the meadow first':kind==='rocks'?'Move closer to shoreline rocks':kind==='shore'?'Move closer to shore':'Move closer to shallow water';
   this.feedbackTime=3;this.report();return;
  }
  this.order('follow');this.outing={kind,point,seconds:0};this.report();
 }
 constructor(private scene:T.Scene,private terrain:ParkTerrain,private loadModel:()=>Promise<GLTF>){
  this.surface=new CompanionSurface(terrain,(x,z)=>getDisplayedWater(scene)?.height(x,z)??0);
  this.dog=new ElmwoodCompanion(this.surface);this.dog.stepHeight=2.6;
  this.anchor={...terrain.map.spawn,headingY:terrain.map.spawn.heading,speed:0};
  const field=document.createElement('fieldset');field.className='vr-settings';const legend=document.createElement('legend');legend.textContent='Boerboel companion';const label=document.createElement('label');this.toggle.type='checkbox';this.toggle.id='boerboel-enabled';label.append(this.toggle,document.createTextNode('Bring your Boerboel'));this.status.id='companion-status';this.status.setAttribute('role','status');this.status.textContent='Choose Fetch on open ground or Go swim at a beach. Use Come to call your dog back.';field.append(legend,label,this.status);document.querySelector('#settings')!.insertBefore(field,document.querySelector('#restart'));
  this.tray.id='companion-tray';this.tray.hidden=true;this.summary.textContent='Boerboel · Following';this.tray.append(this.summary);const commands=document.createElement('div');commands.className='companion-commands';for(const [command,title] of [['follow','Follow'],['sit','Sit'],['stay','Stay'],['down','Lay down'],['come','Come'],['fetch','Fetch'],['swim','Go swim'],['chase','Chase'],['bark','Bark']] as [DogCommand|'fetch'|'swim',string][]){const button=document.createElement('button');button.style.minHeight='44px';button.textContent=title;button.dataset.dog=command;button.onclick=()=>{this.order(command);if(command==='bark')void this.audio.bark().catch(()=>{this.status.textContent='Bark audio unavailable';});this.report();};commands.append(button);}
  for(const [kind,label] of [['shore','Return to shore'],['rocks','Run on rocks']] as const){
   const button=document.createElement('button');button.type='button';button.dataset.dog=kind;button.textContent=label;
   button.onclick=()=>this.explore(kind);commands.append(button);
  }
  this.tray.append(commands);document.body.append(this.tray);this.removeVoice=installDogVoice(commands);
  this.toggle.onchange=()=>void this.setEnabled(this.toggle.checked);try{if(localStorage.getItem('belle-boerboel')==='on'){this.toggle.checked=true;void this.setEnabled(true);}}catch{}
 }
 async setEnabled(value:boolean){this.enabled=value;this.toggle.checked=value;try{localStorage.setItem('belle-boerboel',value?'on':'off');}catch{}if(!value){this.outing=undefined;this.fetch?.cancel();this.goSwim?.cancel();if(this.meadow){this.leaveMeadow();this.dog.reset(this.anchor);}if(this.view)this.view.root.visible=false;this.tray.hidden=true;this.audio.stop();return;}this.status.textContent='Preparing your Boerboel…';try{if(!this.loading)this.loading=(async()=>{const asset=await this.loadModel();this.view=new DogView(asset);this.view.root.visible=this.enabled&&!this.inVehicle;this.scene.add(this.view.root);this.dog.reset(this.anchor);})();await this.loading;this.report();}catch(e){this.loading=undefined;this.enabled=false;this.toggle.checked=false;this.status.textContent='Companion could not load. Try the switch again.';console.warn(e);}}
 private leaveMeadow(){
  this.meadow?.close();this.meadow=undefined;
  this.scene.userData.chasingDog=null;
 }
 private order(command:DogCommand|'fetch'|'swim'){
  if(!this.enabled||!this.view||this.inVehicle)return;
  const d=this.dog;
  if(command!=='bark'){
   if(command!=='fetch')this.fetch?.cancel();
   if(command==='come'&&this.goSwim?.active)this.goSwim.returnToShore();
   else if(command!=='swim')this.goSwim?.cancel();
  }
  if(command==='fetch'||command==='swim'){
   if(this.meadow){this.status.textContent='Call your dog out of the meadow first.';return;}
   if(command==='fetch'){
    this.fetch??=new DogFetch(this.scene,this.terrain,this.view.model);
    if(!this.fetch.start(d,this.anchor,!this.swimming))return;
   }else{
    this.goSwim??=new GoSwim(this.surface);
    if(!this.goSwim.start(d,this.anchor))return;
   }
   command='follow';
  }
  if(command!=='bark'){
   this.outing=undefined;this.feedbackTime=0;
   this.epoch++;
   this.targets=[];
   this.scene.userData.chasingDog=null;
  }
  if(command==='chase'){
   const {meadowGate,preserveBounds,herdTargets}=this.scene.userData;
   if(meadowGate&&preserveBounds&&herdTargets?.length&&Math.hypot(this.dog.x-meadowGate.x,this.dog.z-meadowGate.z)<=25){
    this.meadow??=new MeadowChase(meadowGate,preserveBounds);
    this.meadow.start(this.dog,herdTargets);
    return;
   }
   this.plan(true);
  }
  this.dog.order(command,this.targets);
 }
 private plan(initial=false){
  const {herdTargets,forestTargets,birdTargets,preserveBounds}=this.scene.userData;
  const {x,z}=this.dog,targets:DogTarget[]=[];
  const nearby=(animals:DogTarget[]|undefined,kind:'bird'|'deer')=>{
   for(const p of animals??[]){
    if((p.x-x)**2+(p.z-z)**2>45**2)continue;
    targets.push({kind,id:kind+':'+p.id,x:p.x,z:p.z,radius:kind==='deer'?.56:.15});
   }
  };
  nearby(herdTargets,'deer');nearby(forestTargets,'deer');
  if(!forestTargets||!targets.length)nearby(birdTargets,'bird');
  const plan:ChasePlan={epoch:this.epoch,dog:{x,z},targets,previous:this.targets,bounds:forestTargets?undefined:preserveBounds};
  this.refresh=.2;
  if(!this.worker&&!this.localPlanner){
   try{
    this.worker=new Worker(new URL('./chase.worker.ts',import.meta.url),{type:'module'});
    this.worker.onmessage=({data})=>{
     if(data.epoch===this.epoch&&this.dog.command==='chase')this.targets=data.targets;
    };
    this.worker.onerror=()=>{this.worker?.terminate();this.worker=undefined;this.localPlanner=true;};
   }catch{this.localPlanner=true;}
  }
  if(initial||!this.worker)this.targets=planChase(plan);
  else this.worker.postMessage(plan);
 }
 private report(waiting=false){
  const d=this.dog;
  const held=d.command==='sit'||d.command==='down'||d.command==='stay';
  const ride=document.body.classList?.contains('is-paddling')?'Paddling with you':document.body.classList?.contains('on-boat')?'Riding on the boat':'Riding in the Cadillac';
  const text=this.feedbackTime>0?this.feedback:this.outing?.kind==='rocks'?(this.rock?'Running on rocks':'Heading to the rocks'):
   this.outing?.kind==='shore'?'Returning to shore':this.outing?.kind==='swim'?(this.swimming?'Swimming':'Going for a swim'):
   this.inVehicle?ride:this.fetch?.label||this.goSwim?.label||(this.swimming?
   held?'Holding in water':d.command==='chase'?'Swimming in pursuit':'Paddling':
   waiting?'Waiting on shore':d.note.replace('say come','choose Come'));
  this.tray.dataset.command=this.fetch?.active?'fetch':this.goSwim?.active?'swim':d.command;
  if(text===this.current)return;
  this.current=text;this.summary.textContent='Boerboel · '+text;this.status.textContent=text;
 }
 update(rider:CompanionAnchor&{y:number},dt:number,active:boolean,running:boolean,vehiclePassenger=false,swimmer=false){
  const land=this.terrain.land(rider.x,rider.z,rider.y),height=this.terrain.height(rider.x,rider.z,rider.y);
  const next=companionAnchor(this.anchor,rider,land||swimmer,height);
  const waiting=next.x!==rider.x||next.z!==rider.z;this.anchor=next;
  if(!waiting)this.surface.referenceY=rider.y;
  if(vehiclePassenger||!active){this.fetch?.cancel();this.goSwim?.cancel();}
  if(vehiclePassenger&&!this.inVehicle){this.outing=undefined;this.leaveMeadow();this.audio.stop();}
  if(this.inVehicle&&!vehiclePassenger)this.dog.reset(this.anchor);
  this.inVehicle=vehiclePassenger;
  this.scene.userData.chasingDog=null;
  if(!this.view)return;
  this.view.root.visible=this.enabled&&active&&!vehiclePassenger;this.tray.hidden=!this.view.root.visible;
  if(vehiclePassenger){if(this.enabled)this.report();return;}
  if(!this.enabled||!active)return;
  const d=this.dog,t=running?dt:0;
  this.feedbackTime-=t;
  this.fetch?.advance(d,this.anchor,t);
  const period=1/15;
  this.elapsed=Math.min(this.elapsed+t,2*period);
  if(running){
   this.refresh-=t;
   if(!this.meadow&&d.command==='chase'&&this.refresh<=0)this.plan();
   while(this.elapsed>=period){
    this.elapsed-=period;
    const {x,y,z,heading}=d;
    Object.assign(this.last,{x,y,z,heading,sit:d.sit});
    if(!this.meadow?.step(d,this.anchor,this.scene.userData.herdTargets??[],period)){
     this.meadow=undefined;
     const trip=this.outing;
     if(trip){
      trip.seconds+=period;
      const arrived=Math.hypot(d.x-trip.point.x,d.z-trip.point.z)<.22;
      if(arrived||trip.seconds>10||Math.hypot(d.x-this.anchor.x,d.z-this.anchor.z)>22){
       this.outing=undefined;
       d.order(arrived&&trip.kind!=='rocks'?'stay':'come');
      }
     }
     this.goSwim?.advance(d,this.anchor,period);
     d.update(this.anchor,period,d.command==='chase'?this.targets:undefined,this.fetch?.goal??this.goSwim?.goal??this.outing?.point);
    }
    d.y=this.surface.floor(d.x,d.z);
    this.depth=this.surface.depth;this.rock=this.surface.rock;
    this.swimming=this.depth>=.46;
    d.maxSpeed=this.swimming?2.65:this.rock?4.8:Infinity;
   }
  }
  if(d.command==='chase'||(this.meadow&&d.command==='follow'))this.scene.userData.chasingDog={x:d.x,z:d.z};
  this.wet=drying(this.wet,this.depth,t);
  if(this.depth>.28)d.sit=d.lie=0;
  // Physics and path queries run at 15 Hz. Render the rig every frame without
  // advancing or mutating the actual collision position.
  const lie=d.lie;d.lie=Math.max(lie,this.fetch?.crouch??0);
  this.view.update(d,t,{paddle:this.swimming?1:0,wet:this.wet,rock:this.rock,floor:this.surface.floor,reduced:this.reduced?.checked,
   last:this.last,alpha:this.elapsed/period});
  d.lie=lie;this.fetch?.draw();
  this.report(waiting);this.tray.dataset.gait=this.view.gait;
 }
 relocate(){this.outing=undefined;this.fetch?.cancel();this.goSwim?.cancel();this.leaveMeadow();if(this.enabled)this.dog.reset(this.anchor);}
 dispose(){
  this.fetch?.dispose();this.goSwim?.cancel();this.removeVoice?.();
  this.leaveMeadow();this.epoch++;this.worker?.terminate();this.worker=undefined;
  this.audio.stop();this.view?.mixer.stopAllAction();
  if(this.view){this.view.mixer.uncacheRoot(this.view.model);this.view.root.removeFromParent();}
  this.tray.remove();this.status.closest('fieldset')?.remove();
 }
}
