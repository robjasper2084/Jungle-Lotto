import {fitBoerboelCoat} from './wildlifeCoat.ts';
import {DogFetch} from './dogFetch.ts';
import {installDogVoice} from './dogVoice.ts';
import {applyRealisticMaterials} from './realisticMaterials.ts';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {ElmwoodCompanion,type DogCommand} from '../detroit/elmwood-companion.ts';
import {DogView} from '../detroit/dog-view.ts';
import {DogBarkAudio} from '../detroit/elmwood-dog-audio.ts';
import type {ParkTerrain} from './terrain.ts';
import {companionAnchor,type CompanionAnchor} from './companionSafety.ts';
import {getDisplayedWater} from './displayedWater.ts';
import {DogSwimming,dogEntryPoint,nearestDogSwimEntry,DOG_WATER_LIMITS,type SwimmingDog,type DogWaterPoint} from './dogSwimming.ts';
import {createDogSwimmingNavigation} from './dogSwimmingNavigation.ts';
import {installDogWetCoat} from './dogSwimmingCoat.ts';
import {DogBehavior,readPetCommand,dogDirectSteering,moveDogNavigation,type PetCommand} from './dogBehavior.ts';
import {DogChaseNavigation} from './dogChaseNavigation.ts';
import {createDogChasePlanner} from './dogChaseClient.ts';
import {dogChaseTargetEligible,type DogChaseTarget} from './dogChasePlan.ts';
import {dogWaterFollowAnchor} from './dogFollowAnchor.ts';
import {cancelDogClamber,dogIsClambering} from './dogRockLocomotion.ts';
import {dogRockInspection} from './dogRockInspection.ts';
import {DogBehaviorClock} from './dogBehaviorClock.ts';
import {LiveParkCompanion} from './liveParkCompanion.ts';
let sharedBoerboel:Promise<Awaited<ReturnType<GLTFLoader['loadAsync']>>>|undefined;
/** The cabin and ground companion share asset data, while each owns its skeleton. */
export function boerboelModel(){
 return sharedBoerboel??=new GLTFLoader().loadAsync('./exports/glb/DS_Boerboel_01/DS_Boerboel_Elmwood.glb').then(asset=>{
  applyRealisticMaterials(asset.scene,'Boerboel');fitBoerboelCoat(asset.scene);return asset;
 }).catch(error=>{sharedBoerboel=undefined;throw error;});
}
export class ParkCompanion {
 readonly dog:ElmwoodCompanion;private view?:DogView;private enabled=false;private loading?:Promise<void>;private audio!:DogBarkAudio;private anchor!:CompanionAnchor;private inVehicle=false;
 private tray!:HTMLDetailsElement;private summary!:HTMLElement;private toggle!:HTMLInputElement;private status!:HTMLParagraphElement;private current='';
 private live?:LiveParkCompanion;
 private fetch?:DogFetch;
 private removeVoice?:()=>void;
 get paddleState():'follow'|'hold'|'off'{if(this.live)return this.live.paddleState;return !this.enabled?'off':this.canBoardBoat?'follow':'hold';}
 get canBoardBoat(){return this.live?this.live.canBoardBoat:this.enabled&&!this.behavior?.locked;}
 private swim?:DogSwimming;private swimNavigation?:ReturnType<typeof createDogSwimmingNavigation>;private coat?:ReturnType<typeof installDogWetCoat>;
 private swimButton?:HTMLButtonElement;private shoreButton?:HTMLButtonElement;private entryAge=0;private entryAvailable=false;
 private behavior?:DogBehavior;private chaseNavigation?:DogChaseNavigation;private chasePlanner?:ReturnType<typeof createDogChasePlanner>;
 private targetProvider:()=>readonly DogChaseTarget[]=()=>[];private steering:DogWaterPoint|null=null;private navRevision=-1;private acceptedRequest=-1;
 private decisionClock!:DogBehaviorClock;
 private commandListener=(event:Event)=>{const command=readPetCommand((event as CustomEvent<unknown>).detail);if(command)this.order(command);};
 constructor(private scene:T.Scene,private terrain:ParkTerrain,enableSwimming=false){
  if(!enableSwimming){this.live=new LiveParkCompanion(scene,terrain,boerboelModel);this.dog=this.live.dog;return;}
  this.audio=new DogBarkAudio();this.decisionClock=new DogBehaviorClock();
  this.tray=document.createElement('details');this.summary=document.createElement('summary');this.toggle=document.createElement('input');this.status=document.createElement('p');
  const ground={height:0,normal:{x:0,y:1,z:0},surface:'pavement' as const,offCourse:false};
  this.dog=new ElmwoodCompanion({sampleGround:(x,z,out)=>{terrain.sampleGround(x,z,ground);out.height=ground.height;Object.assign(out.normal,ground.normal);out.offCourse=ground.offCourse;out.surface='pavement';return out;},raycast:(...args)=>terrain.raycast(...args),raycastObstacle:(origin,direction,distance,width)=>terrain.raycastObstacle(origin,direction,distance,width)});
  this.anchor={...terrain.map.spawn,headingY:terrain.map.spawn.heading,speed:0};
  const surface=getDisplayedWater(scene);
  if(enableSwimming&&surface){this.swimNavigation=createDogSwimmingNavigation(terrain,surface);this.swim=new DogSwimming(this.swimNavigation.environment);this.behavior=new DogBehavior();this.chaseNavigation=new DogChaseNavigation(terrain,this.swimNavigation.environment);}
  const field=document.createElement('fieldset');field.className='vr-settings';const legend=document.createElement('legend');legend.textContent='Boerboel companion';
  const label=document.createElement('label');this.toggle.type='checkbox';this.toggle.id='boerboel-enabled';label.append(this.toggle,document.createTextNode('Bring your Boerboel'));
  this.status.id='companion-status';this.status.setAttribute('role','status');this.status.textContent=this.swim?'Sit, Stay and Lay hold your dog in place. Come recalls your dog; Chase follows nearby wildlife. Shallow beach routes allow swimming.':'A fawn Boerboel with a black mask. Follows on land and waits while you fly over water.';
  field.append(legend,label,this.status);document.querySelector('#settings')!.insertBefore(field,document.querySelector('#restart'));
  this.tray.id='companion-tray';this.tray.hidden=true;this.summary.textContent='Boerboel · Following';this.tray.append(this.summary);
  const commands=document.createElement('div');commands.className='companion-commands';
  const choices:[PetCommand,string][]=[['follow','Follow'],['sit','Sit'],['stay','Stay'],['lay','Lay down'],['come','Come'],['fetch','Fetch'],['bark','Bark']];if(this.behavior)choices.splice(5,0,['chase','Chase']);
  for(const [command,title]of choices){const button=document.createElement('button');button.textContent=title;button.dataset.dog=command==='lay'?'down':command;button.style.minHeight='44px';button.onclick=()=>this.dispatch(command);commands.append(button);}
  if(this.swim){
   this.swimButton=document.createElement('button');this.swimButton.dataset.dog='swim';this.swimButton.textContent='Go swim';this.swimButton.disabled=true;this.swimButton.style.minHeight='44px';this.swimButton.onclick=()=>this.dispatch('swim');
   this.shoreButton=document.createElement('button');this.shoreButton.dataset.dog='shore';this.shoreButton.textContent='Return to shore';this.shoreButton.disabled=true;this.shoreButton.style.minHeight='44px';this.shoreButton.onclick=()=>this.dispatch('shore');commands.append(this.swimButton,this.shoreButton);
  }
  this.tray.append(commands);document.body.append(this.tray);this.removeVoice=installDogVoice(commands);window.addEventListener('belle:pet-command',this.commandListener);
  this.toggle.onchange=()=>void this.setEnabled(this.toggle.checked);try{if(localStorage.getItem('belle-boerboel')==='on'){this.toggle.checked=true;void this.setEnabled(true);}}catch{}
 }
 async setEnabled(value:boolean){
  if(this.live)return this.live.setEnabled(value);
  return this.setEnabledPreview(value);
 }
 private dispatch(command:PetCommand){window.dispatchEvent(new CustomEvent('belle:pet-command',{detail:{command}}));}
 private order(command:PetCommand){
  if(!this.enabled||!this.view||this.inVehicle)return;
  if(command==='fetch'&&!this.behavior?.locked){
   this.fetch??=new DogFetch(this.scene,this.terrain,this.view.model);
   if(!this.fetch.start(this.dog,this.anchor,!this.swim?.active)){this.report();return;}
  }else if(command!=='bark')this.fetch?.cancel();
  if(this.behavior){
   if(!this.behavior.issue(command,this.dog)){this.status.textContent='Choose Come or Chase to release the hold.';return;}
   if(command!=='bark'){this.chasePlanner?.cancel(this.behavior.generation);this.steering=null;this.dog.speed=0;this.acceptedRequest=-1;}
  }
  const legacy:DogCommand=command==='lay'?'down':command==='shore'?'come':command==='swim'||command==='fetch'?'follow':command;
  this.dog.order(legacy);
  if(this.behavior)this.dog.command=legacy;
  if(command==='swim'&&this.swimNavigation&&this.swim){
   const entry=nearestDogSwimEntry(this.swimNavigation.entries,this.swimNavigation.environment,this.dog);
   if(!entry||!this.swim.start(entry,this.dog)){this.behavior?.issue('follow',this.dog);this.status.textContent='Move beside a clear, shallow beach entry to swim.';return;}
   this.entryAge=1;
  }else if(command==='sit'||command==='stay'||command==='lay')this.swim?.hold();
  else if(command==='shore')this.swim?.returnToShore();
  else if(command==='come'||command==='chase'||command==='follow'||command==='fetch')this.swim?.releaseToNavigation();
  if(command==='bark')void this.audio.bark().catch(()=>{this.status.textContent='Bark audio unavailable';});
  this.report();
 }
 private async setEnabledPreview(value:boolean){
  this.enabled=value;this.toggle.checked=value;try{localStorage.setItem('belle-boerboel',value?'on':'off');}catch{}
  if(!value){this.fetch?.cancel();if(this.view)this.view.root.visible=false;this.tray.hidden=true;this.audio.stop();this.behavior?.interruptPlanning();if(this.behavior)this.chasePlanner?.cancel(this.behavior.generation);return;}
  if(this.behavior)this.chasePlanner??=createDogChasePlanner();
  this.status.textContent='Preparing your Boerboel…';
  try{if(!this.loading)this.loading=(async()=>{const asset=await boerboelModel();this.view=new DogView(asset);if(this.swim)this.coat=installDogWetCoat(this.view.model);if(this.swimNavigation)this.view.setPawSurface(this.swimNavigation.pawSurface);this.view.root.visible=this.enabled&&!this.inVehicle;this.scene.add(this.view.root);this.dog.reset(this.anchor);})();await this.loading;this.report();}
  catch(e){this.loading=undefined;this.enabled=false;this.toggle.checked=false;this.status.textContent='Companion could not load. Try the switch again.';console.warn(e);}
 }
 private report(waiting=false){
  const b=this.behavior;
  const held=b?.locked?(b.mode==='lay'?'Lying down':b.mode==='sit'?'Sitting':'Staying')+' · Come or Chase to release':undefined;
  const swimming=this.swim?.active?(this.swim.blocked?'Waiting for a clear water route':this.swim.trip==='approach'?'Walking to shallow water':this.swim.trip==='returning'?'Returning to shore':this.swim.trip==='treading'?'Paddling in place':this.swim.mode==='wading'?'Wading into the river':'Swimming'):undefined;
  const pursuit=b?.mode==='chase'?(this.chasePlanner?.status==='unavailable'?'Chase unavailable · choose Come':b.targetId?'Chasing nearby wildlife':this.chaseNavigation?.preparing?'Finding a clear chase route':this.chasePlanner?.latest?.status==='no-target'?'No nearby wildlife to chase':'Planning a chase'):undefined;
  const ride=this.inVehicle?(document.body.classList?.contains('is-paddling')?'Paddling with you':document.body.classList?.contains('on-boat')?'Riding on the boat':'Riding in the Cadillac'):undefined;
  const text=ride??held??(this.fetch?.label||undefined)??pursuit??swimming??(b?.mode==='come'?'Returning to you':waiting?'Waiting on shore':b?'Following':this.dog.note.replace('say come','choose Come'));
  this.tray.dataset.command=this.fetch?.active?'fetch':b?.mode??this.dog.command;if(text===this.current)return;this.current=text;this.summary.textContent='Boerboel · '+text;this.status.textContent=text;
 }
 /** The root world supplies simulation positions; events never supply targets. */
 setTargets(provider:()=>readonly DogChaseTarget[]){this.targetProvider=provider;}
 pauseClock(){if(!this.live)this.decisionClock.pause();}
 private decide(){
  const b=this.behavior!,navigation=this.chaseNavigation!,env=this.swimNavigation!.environment;
  if(this.fetch?.active||b.locked){this.steering=null;return;}
  if(b.mode==='chase'){
   navigation.update(this.dog);
   const grid=navigation.grid;
   if(this.chasePlanner?.status==='unavailable'){b.acceptRoute(b.generation,null,[],true);this.steering=null;return;}
   let targets:readonly DogChaseTarget[]|undefined;
   const currentTargets=()=>targets??=this.targetProvider();
   const eligible=(id:string|null)=>id!==null&&currentTargets().some(target=>target.id===id&&dogChaseTargetEligible(this.dog,target));
   if(b.targetId!==null&&!eligible(b.targetId))b.acceptRoute(b.generation,null,[]);
   // Recentring invalidates every old waypoint, not the command's still-valid
   // selected animal. Keep that intent only while it passes the worker's same
   // eligibility rule; movement waits for a matching new-revision reply.
   if(!grid){b.acceptRoute(b.generation,b.targetId,[]);this.steering=null;return;}
   if(grid.revision!==this.navRevision){this.navRevision=grid.revision;b.acceptRoute(b.generation,b.targetId,[]);this.acceptedRequest=-1;}
   const latest=this.chasePlanner?.latest;
   if(latest&&latest.generation===b.generation&&latest.navRevision===grid.revision&&latest.requestId!==this.acceptedRequest){
    const targetId=eligible(latest.targetId)?latest.targetId:null;
    b.acceptRoute(latest.generation,targetId,targetId?latest.path:[],latest.status==='blocked'||latest.status==='invalid-grid');this.acceptedRequest=latest.requestId;
   }
   if(b.chaseDue())this.chasePlanner?.request({generation:b.generation,dog:{x:this.dog.x,z:this.dog.z,speed:Math.max(3,this.dog.speed)},targets:currentTargets(),nav:grid});
   b.advanceWaypoint(this.dog);this.steering=b.waypoint;return;
  }
  if(dogIsClambering(this.dog))return;
  const desired=b.desired(this.anchor);this.steering=desired?dogDirectSteering(env,this.dog,desired):null;
 }
 update(rider:CompanionAnchor&{y:number},dt:number,active:boolean,running:boolean,vehiclePassenger=false,swimmer=false){
  if(this.live){this.live.update(rider,dt,active,running,vehiclePassenger,swimmer);return;}
  // This is the same authoritative pose consumed by main's GPS-follow mode.
  // There is no additional location request or coordinate supplied by a command.
  this.behavior?.observePlayer(rider);
  const wallElapsed=this.decisionClock.sample(performance.now()/1000);
  // Boarding a vehicle does not silently release a previously commanded hold.
  if(this.behavior?.locked)vehiclePassenger=false;
  const dry=companionAnchor(this.anchor,rider,this.terrain.land(rider.x,rider.z),this.terrain.height(rider.x,rider.z));
  const next=this.swimNavigation?dogWaterFollowAnchor(dry,rider,this.swimNavigation.environment,vehiclePassenger):dry,waiting=next.x!==rider.x||next.z!==rider.z;this.anchor=next;
  if(vehiclePassenger||!active)this.fetch?.cancel();
  if(vehiclePassenger&&!this.inVehicle){this.audio.stop();this.behavior?.reset();if(this.behavior)this.chasePlanner?.cancel(this.behavior.generation);}
  if(this.inVehicle&&!vehiclePassenger){this.swim?.reset();this.dog.reset(this.anchor);}
  if(vehiclePassenger){this.swim?.reset();cancelDogClamber(this.dog);}this.inVehicle=vehiclePassenger;
  if(!this.view)return;this.view.root.visible=this.enabled&&active&&!vehiclePassenger;this.tray.hidden=!this.enabled||!active||vehiclePassenger;
  if(vehiclePassenger){if(this.enabled)this.report();return;}if(!this.enabled||!active)return;
  const elapsed=running?Math.max(0,Math.min(.25,dt)):0;
  this.fetch?.advance(this.dog,this.anchor,elapsed);
  if(this.behavior){
   if(this.behavior.tick(running?wallElapsed:0))this.decide();
   this.behavior.enforce(this.dog,elapsed);this.dog.watchHandler(this.behavior.chasing||this.fetch?.active?undefined:rider);
   if(!this.behavior.locked&&!this.swim?.controlsHorizontal){
    if(this.behavior.mode==='chase'){this.behavior.advanceWaypoint(this.dog);this.steering=this.chasePlanner?.status==='unavailable'?null:this.behavior.waypoint;}
    moveDogNavigation(this.dog,this.fetch?.goal??this.steering,elapsed,this.swimNavigation!.environment,this.fetch?.active||this.behavior.mode==='chase'?6.2:4.4);
   }
   this.dog.barking=Math.max(0,this.dog.barking-elapsed);this.dog.excitement+=((this.behavior.chasing?.9:.15)-this.dog.excitement)*(1-Math.exp(-elapsed*3));
  }else if(running&&!this.swim?.active)this.dog.update(this.anchor,dt,undefined,this.fetch?.goal);
  if(this.swim){
   this.swim.update(this.dog,elapsed,getDisplayedWater(this.scene)?.snapshot().reducedMotion??false,!!this.behavior,running?wallElapsed:0);this.coat?.update(this.swim.wetness);
   // A hold fixes horizontal location/heading while buoyancy retains vertical
   // support. The dog cannot be forced into a submerged Sit/Lay animation.
   if(this.behavior?.locked)this.behavior.enforce(this.dog,0);
   if(this.behavior?.mode==='swim'&&!this.swim.active)this.behavior.issue('follow',this.dog);
   this.entryAge+=elapsed;if(this.entryAge>.5){this.entryAge=0;const nav=this.swimNavigation!;this.entryAvailable=!this.behavior?.locked&&!this.swim.active&&!!nearestDogSwimEntry(nav.entries,nav.environment,this.dog);}
   this.swimButton!.disabled=!!this.behavior?.locked||this.swim.active||!this.entryAvailable;this.shoreButton!.disabled=!!this.behavior?.locked||!this.swim.active;
   this.tray.dataset.waterMode=this.swim.mode;this.tray.dataset.swimRoute=this.swim.trip;
  }
  const lie=this.dog.lie;this.dog.lie=Math.max(lie,this.fetch?.crouch??0);
  this.view.update(this.dog,elapsed);this.dog.lie=lie;this.fetch?.draw();this.report(waiting);this.tray.dataset.gait=this.view.gait;
 }
 relocate(rider?:CompanionAnchor&{y:number}){
  if(this.live){this.live.relocate();return;}
  this.fetch?.cancel();
  if(rider){this.behavior?.observePlayer(rider);if(this.terrain.land(rider.x,rider.z)&&!this.terrain.obstructed(rider.x,rider.z,.28))this.anchor={x:rider.x,z:rider.z,headingY:rider.headingY,speed:rider.speed};else return;}
  if(this.enabled&&!this.behavior?.locked){this.behavior?.reset();if(this.behavior)this.chasePlanner?.cancel(this.behavior.generation);this.swim?.reset();cancelDogClamber(this.dog);this.dog.reset(this.anchor);const dog=this.dog as SwimmingDog;dog.rockSupport=null;dog.rockNormal=null;dog.rockTraction=1;this.swim?.update(this.dog,0);this.view?.resetPaws();this.steering=null;}
 }
 get presence(){if(this.live)return null;if(!this.enabled||!this.view?.root.visible)return null;return Object.assign(this.dog,{chasing:this.behavior?.chasing??false,targetId:this.behavior?.targetId??null});}
 /** Read-only acceptance evidence. No setters or camera/simulation shortcuts. */
 snapshot(){if(this.live)return null;const dog=this.dog as ElmwoodCompanion&SwimmingDog;return Object.freeze({enabled:this.enabled,loaded:!!this.view,mode:this.swim?.mode??'land',position:Object.freeze({x:dog.x,y:dog.y,z:dog.z}),heading:dog.heading,wetness:dog.wetness??0,paddlePhase:dog.paddlePhase??0,routeState:this.swim?.trip??'idle',blocked:this.swim?.blocked??false,entryAllowed:this.entryAvailable,entryCount:this.swimNavigation?.entries.length??0,gait:this.view?.gait??'idle',behavior:this.fetch?.active?'fetch':this.behavior?.mode??this.dog.command,locked:this.behavior?.locked??false,lock:this.behavior?.lock??null,chasing:this.behavior?.chasing??false,targetId:this.behavior?.targetId??null,behaviorTicks:this.behavior?.behaviorTicks??0,chaseRequests:this.behavior?.chaseRequests??0,workerStatus:this.chasePlanner?.status??'idle',worker:this.chasePlanner?.snapshot()??null,navigationCells:this.chaseNavigation?.sampledCells??0,navigationSamplesLastTick:this.chaseNavigation?.lastSamples??0,recallCoordinate:this.behavior?.recallCoordinate??null,pawIK:this.view?.pawSnapshot()??null,rockSupport:dog.rockSupport??null,rockNormal:dog.rockNormal?Object.freeze({...dog.rockNormal}):null,rockTraction:dog.rockTraction??1,clambering:dogIsClambering(dog),clamberPhase:dog.clamberPhase??0});}
 swimInspection(){const entry=this.swimNavigation?.entries.slice().sort((a,b)=>Math.hypot(a.x-1949,a.z-184)-Math.hypot(b.x-1949,b.z-184))[0];if(!entry)return null;const p=dogEntryPoint(entry,-DOG_WATER_LIMITS.entryInset);return Object.freeze({...p,heading:Math.atan2(entry.nx,entry.nz),beachId:entry.id.split(':')[0]});}
 rockInspection(){return this.swimNavigation?dogRockInspection(this.terrain):null;}
 dispose(){if(this.live){this.live.dispose();return;}this.fetch?.dispose();this.removeVoice?.();window.removeEventListener('belle:pet-command',this.commandListener);this.chasePlanner?.dispose();this.audio.stop();this.coat?.dispose();this.view?.mixer.stopAllAction();if(this.view){this.view.mixer.uncacheRoot(this.view.model);this.view.root.removeFromParent();}this.tray.remove();this.status.closest('fieldset')?.remove();}
}
