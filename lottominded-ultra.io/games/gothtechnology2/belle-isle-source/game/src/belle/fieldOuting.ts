import type {RideCore} from '../../runtime/ride-core/src/ridecore.ts';
import type {CadillacRide} from './cadillacRide.ts';
import type {Gear} from './parkedCar.ts';
import type {ParkTerrain} from './terrain.ts';
import type {FishingSpot} from './fishingPlan.ts';
import {bankFishingSpot} from './bankFishing.ts';
import './fieldOuting.css';

type Hooks={
 car:()=>CadillacRide|undefined;
 enabled:()=>boolean;
 yaw:()=>number;
 fish:(spot:FishingSpot)=>void;
 resume:()=>void;
 focus:()=>void;
};
const items:Record<Gear,string>={rod:'Fishing kit',camera:'Camera',wheel:'EUC'};
const actions=['enter','trunk','rod','camera','wheel','fish'] as const;
type Action=typeof actions[number];

/** The same actions serve touch, the keyboard and the existing mount control.
 * All eligibility is rechecked on activation, including after a menu or pause. */
export function fieldOuting(core:RideCore,terrain:ParkTerrain,hooks:Hooks){
 const panel=document.createElement('section');
 panel.className='field-outing';panel.setAttribute('aria-label','Parked car and equipment');panel.hidden=true;
 const status=document.createElement('span'),tools=document.createElement('div');
 const notice=document.createElement('span');notice.setAttribute('role','status');
 panel.append(status,tools,notice);document.body.append(panel);
 const buttons=new Map<Action,HTMLButtonElement>();
 for(const action of actions){
  const b=document.createElement('button');b.type='button';b.hidden=true;
  const choose=()=>{activate(action);hooks.focus();refresh();};
  // A joystick drag can suppress the next compatibility click on touch.
  // Handle a completed tap directly, without firing a second time on click.
  let tap:PointerEvent|undefined,handledTouch=false;
  b.onpointerdown=e=>{
   handledTouch=false;
   tap=e.pointerType==='touch'&&e.button===0?e:undefined;
  };
  b.onpointercancel=()=>{tap=undefined;};
  b.onpointerup=e=>{
   if(!tap||tap.pointerId!==e.pointerId)return;
   const down=tap;tap=undefined;handledTouch=true;
   if(Math.hypot(e.clientX-down.clientX,e.clientY-down.clientY)>12)return;
   if(b.contains(document.elementFromPoint(e.clientX,e.clientY)))choose();
  };
  b.onclick=e=>{if(!handledTouch||e.detail===0)choose();};
  tools.append(b);buttons.set(action,b);
 }
 let messageUntil=0;
 function notify(text:string){
  notice.textContent=text;messageUntil=performance.now()+3000;
 }
 function activate(action:Action){
  const car=hooks.car(),parked=car?.parked,p=core.current;
  if(!car||!parked||!hooks.enabled())return;
  if(!parked.ready(p)){notify('Stop and stand on foot first.');return;}
  notice.textContent='';
  if(action==='enter'){
   if(!parked.atDoor(p)||!parked.reachable(p,false)){notify('Walk up to the driver door.');return;}
   if(parked.gear.size){notify('Return your gear at the back of the car.');return;}
   if(!car.reenter()){notify('Close the trunk before getting in.');return;}
   hooks.resume();return;
  }
  if(action==='fish'){
   if(!parked.gear.has('rod'))return;
   const spot=bankFishingSpot(terrain,{x:p.x,y:p.y,z:p.z,headingY:p.headingY+hooks.yaw()});
   if(spot)hooks.fish(spot);
   else notify('Stand close to a clear bank and look across the water.');
   return;
  }
  if(!parked.atRear(p)||!parked.reachable(p,true)){notify('Move closer to the rear bumper.');return;}
  if(action==='trunk'){
   if(!car.toggleParkedTrunk().accepted)notify('The trunk needs more clearance.');
   return;
  }
  if(car.hasTrunk&&(!car.rearTarget||car.rearOpen<.96)){notify('Open the trunk fully first.');return;}
  const stowing=parked.gear.has(action);
  if(action==='wheel'){
   if(stowing){
    if(!parked.canStow(p,{x:p.parkX,y:p.parkY,z:p.parkZ})){
     notify('Dismount the EUC behind the car, then stand beside it.');return;
    }
   }else{
    const point=parked.wheelSpot(p);
    if(!point||!core.placeWheel({position:{x:point.x,y:point.y,z:point.z},headingY:point.headingY})){
     notify('Leave room for the wheel on either side.');return;
    }
   }
  }
  if(stowing)parked.gear.delete(action);else parked.gear.add(action);
  notify(stowing?items[action]+' stowed.':action==='wheel'?'Press F or Ride to mount.':action==='rod'?'Face open water and choose Fish here.':'Press P or Take photos to aim.');
 }
 function mount(){
  const parked=hooks.car()?.parked,p=core.current;
  if(!parked||p.footMode!==2||!hooks.enabled())return false;
  if(parked.atDoor(p)&&(!parked.gear.has('wheel')||Math.hypot(p.x-p.parkX,p.z-p.parkZ)>1.3)){
   activate('enter');return true;
  }
  if(parked.gear.has('wheel'))return false;
  if(parked.atRear(p)&&hooks.car()?.hasTrunk)activate('trunk');
  else notify('Walk to the driver door or the rear bumper.');
  return true;
 }
 function key(e:KeyboardEvent){
  if(e.altKey||e.metaKey||e.ctrlKey||!hooks.car()?.parked||!hooks.enabled())return false;
  if(e.code==='KeyF'){
   if(!e.repeat&&!mount())return false;
  }else if(e.code==='KeyT'&&hooks.car()?.hasTrunk){
   if(!e.repeat)activate('trunk');
  }else if(e.code==='KeyK'&&hooks.car()?.parked?.gear.has('rod')){
   if(!e.repeat)activate('fish');
  }else return false;
  e.preventDefault();return true;
 }
 function show(action:Action,visible:boolean,label:string){
  const button=buttons.get(action)!;
  button.hidden=!visible;
  if(visible&&button.textContent!==label)button.textContent=label;
 }
 function refresh(){
  const car=hooks.car(),parked=car?.parked,p=core.current;
  if(!car||!parked||!hooks.enabled()){panel.hidden=true;return;}
  const foot=p.footMode===2,door=foot&&parked.atDoor(p),rear=foot&&parked.atRear(p);
  const open=rear&&(!car.hasTrunk||car.rearTarget&&car.rearOpen>=.96);
  const distance=Math.round(Math.hypot(parked.pose.x-p.x,parked.pose.z-p.z));
  const wheel=parked.gear.has('wheel'),wheelDistance=Math.round(Math.hypot(p.x-p.parkX,p.z-p.parkZ));
  const bearing=p.headingY+hooks.yaw()-Math.atan2(parked.pose.x-p.x,parked.pose.z-p.z);
  const direction='↑↗→↘↓↙←↖'[(Math.round(bearing*4/Math.PI)%8+8)%8];
  const title=(rear?(car.hasTrunk?'Trunk':'Rear storage'):door?'Driver door':direction+' Car · '+distance+' m')
   +(foot&&wheel&&wheelDistance>2?'  /  EUC · '+wheelDistance+' m':'');
  if(status.textContent!==title)status.textContent=title;
  show('enter',door,'Enter · F');
  show('trunk',rear&&car.hasTrunk,(car.rearTarget?'Close':'Open')+' trunk · T');
  for(const gear of ['rod','camera','wheel'] as const)show(gear,open,(parked.gear.has(gear)?'Stow ':'Take ')+items[gear]);
  show('fish',foot&&!open&&parked.gear.has('rod'),'Fish here · K');
  if(notice.textContent&&(!foot||performance.now()>=messageUntil))notice.textContent='';
  if(!wheel&&foot){
   const label=door?'Enter':rear&&car.hasTrunk?'Trunk':'Car';
   document.getElementById('mount-label')!.textContent=label;
   document.getElementById('mount')!.setAttribute('aria-label',label+' (F)');
  }
  panel.hidden=false;
 }
 return {mount,key,refresh,hide(){panel.hidden=true;notice.textContent='';}};
}
