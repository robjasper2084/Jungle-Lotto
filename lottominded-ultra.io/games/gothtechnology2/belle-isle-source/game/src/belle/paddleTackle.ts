import {FISH,type FishingSpot} from './fishingPlan.ts';
import type {Bait,PaddleFishingSession} from './paddleFishing.ts';
import type {ParkTerrain} from './terrain.ts';

type Entry={name:string;cm:number;kg?:number;spot:string;date:string;bait?:Bait};
const baits:Bait[]=['worm','minnow','grub'];
const labels={worm:'Worm',minnow:'Minnow',grub:'Grub'};
const storeKey='belle-fishing-journal-v1';
export class CatchLog{
 private recent:Entry[]=[];
 private records=new Map<string,number>();
 best=false;
 constructor(){
  try{
   const stored:unknown=JSON.parse(localStorage.getItem(storeKey)||'[]');
   if(Array.isArray(stored))this.recent=stored.filter(v=>typeof v?.name==='string'&&Number.isFinite(v.cm)&&typeof v.spot==='string'&&typeof v.date==='string').slice(-20);
   const scores=JSON.parse(localStorage.getItem('belle-length-records-v1')||'{}');
   for(const {name} of FISH)this.records.set(name,Math.max(Number.isFinite(scores?.[name])?scores[name]:0,...this.recent.filter(f=>f.name===name).map(f=>f.cm)));
  }catch{}
 }
 add(s:PaddleFishingSession,spot:string){
  const name=FISH[s.catchIndex].name;
  this.best=s.cm>(this.records.get(name)??0);
  if(this.best)this.records.set(name,s.cm);
  this.recent.push({name,cm:s.cm,kg:s.kg,spot,bait:s.bait,date:new Date().toISOString()});
  if(this.recent.length>20)this.recent.shift();
  try{
   localStorage.setItem(storeKey,JSON.stringify(this.recent));
   localStorage.setItem('belle-length-records-v1',JSON.stringify(Object.fromEntries(this.records)));
  }catch{}
 }
 summary(){
  const records=Array.from(this.records,([name,cm])=>cm?name+' '+cm+' cm':'').filter(Boolean);
  if(!this.recent.length)return 'Your catch journal will appear here. All fish are released.';
  const recent=this.recent.slice(-3).reverse().map(f=>{
   const weight=typeof f.kg==='number'?' · '+f.kg.toFixed(2)+' kg':'';
   const bait=f.bait&&baits.includes(f.bait)?' · '+labels[f.bait]:'';
   return f.name+' · '+f.cm+' cm'+weight+bait+'\n'+f.spot;
  });
  return 'Recent catches\n'+recent.join('\n')+'\n\nPersonal bests · '+records.join(' / ');
 }
}

/** Keep the unshortened target for recasts. A short release never aims at dry
 * ground or at a point inside the boat. A quick tap uses the complete cast. */
export class CastRange{
 readonly maximum:number;
 readonly minimum:number;
 readonly heading:number;
 private source:FishingSpot;
 constructor(spot:FishingSpot,s:PaddleFishingSession,terrain:ParkTerrain){
  this.source=spot;
  const dx=spot.cast[0]-spot.stand[0],dz=spot.cast[1]-spot.stand[1];
  this.maximum=Math.hypot(dx,dz);
  this.heading=Math.atan2(dx,dz);
  if(spot.id!=='paddle'){
   let near=this.maximum;
   for(let d=this.maximum-.2;d>=1;d-=.2){
    if(terrain.land(spot.stand[0]+dx*d/this.maximum,spot.stand[1]+dz*d/this.maximum))break;
    near=d;
   }
   s.landingRange=Math.min(this.maximum-.5,Math.max(1.5,near+.25));
  }
  this.minimum=Math.min(this.maximum,Math.max(spot.id==='paddle'?5:4,s.landingRange+.65));
  s.distance=this.maximum;
 }
 range(hold:number){
  if(hold<.18)return this.maximum;
  return this.minimum+(this.maximum-this.minimum)*Math.min(1,(hold-.18)/1.12);
 }
 target(range:number):FishingSpot{
  const spot=this.source,k=range/this.maximum;
  return {...spot,cast:[spot.stand[0]+(spot.cast[0]-spot.stand[0])*k,spot.stand[1]+(spot.cast[1]-spot.stand[1])*k]};
 }
}

export class TackleControls{
 private bait:Bait='worm';
 private drag=55;
 private baitButton:HTMLButtonElement;
 private distance:HTMLElement;
 private brake:HTMLElement;
 private dragControls:HTMLElement;
 private view:HTMLButtonElement;
 private hint:HTMLElement;
 private next=0;
 private runPanel:HTMLElement;
 private left:HTMLButtonElement;
 private right:HTMLButtonElement;
 private action:HTMLButtonElement;
 private strength:HTMLMeterElement;
 private session?:PaddleFishingSession;
 private controls:HTMLElement;
 private power:HTMLProgressElement;
 private allowed:()=>boolean;
 constructor(ui:HTMLElement,view:()=>void,allowed:()=>boolean){
  this.allowed=allowed;
  this.action=ui.querySelector('#fish-action')!;
  this.runPanel=document.createElement('div');
  this.runPanel.className='paddle-fight';this.runPanel.hidden=true;
  this.runPanel.innerHTML=`<button type="button" data-turn="-1">← Left</button>
   <label>Fish energy<meter min="0" max="1" value="1"></meter></label>
   <button type="button" data-turn="1">Right →</button>`;
  this.left=this.runPanel.querySelector('[data-turn="-1"]')!;
  this.right=this.runPanel.querySelector('[data-turn="1"]')!;
  this.strength=this.runPanel.querySelector('meter')!;
  ui.querySelector('.fishing-meters')!.after(this.runPanel);
  const controls=this.controls=document.createElement('div');
  controls.className='tackle-controls';
  controls.innerHTML=`
   <button type="button" data-bait></button>
   <span class="line-distance"></span>
   <div class="drag-controls">
    <button type="button" aria-label="Decrease drag" data-drag="-1">−</button>
    <span></span>
    <button type="button" aria-label="Increase drag" data-drag="1">+</button>
   </div>
   <button type="button" data-rod-view>View</button>`;
  this.baitButton=controls.querySelector('[data-bait]')!;
  this.distance=controls.querySelector('.line-distance')!;
  this.brake=controls.querySelector('.drag-controls span')!;
  this.dragControls=controls.querySelector('.drag-controls')!;
  this.view=controls.querySelector('[data-rod-view]')!;
  this.hint=ui.querySelector('p')!;
  this.power=document.createElement('progress');
  this.power.className='cast-power';this.power.max=1;this.power.hidden=true;
  this.power.setAttribute('aria-label','Cast power');
  ui.querySelector('.fishing-actions')!.before(this.power,controls);
  const bind=(el:HTMLButtonElement,fn:()=>void)=>{
   el.onclick=()=>{
    if(!this.allowed())return;
    fn();document.getElementById('game')?.focus({preventScroll:true});
   };
  };
  bind(this.left,()=>this.session?.counter(-1));bind(this.right,()=>this.session?.counter(1));
  bind(this.baitButton,()=>this.adjust(0));bind(this.view,view);
  controls.querySelectorAll<HTMLButtonElement>('[data-drag]').forEach(b=>bind(b,()=>this.adjust(Number(b.dataset.drag))));
 }
 private paint(){
  this.brake.textContent='Drag '+this.drag+'%';
  this.baitButton.textContent=labels[this.bait];
  this.baitButton.setAttribute('aria-label','Change bait, currently '+labels[this.bait]);
 }
 open(s:PaddleFishingSession,afloat:boolean){
  this.session=s;
  this.view.hidden=!afloat;
  s.bait=this.bait;s.drag=this.drag/100;
  this.paint();
 }
 adjust(dir:number){
  const s=this.session;
  if(!s)return;
  if(dir){
   this.drag=Math.max(15,Math.min(100,this.drag+dir*10));s.drag=this.drag/100;
  }else if(s.phase==='lost'||s.phase==='ready'){
   s.bait=this.bait=baits[(baits.indexOf(this.bait)+1)%baits.length];
  }
  this.paint();
 }
 update(s:PaddleFishingSession,range:CastRange,hold:number,force=false){
  const ready=s.phase==='ready'||s.phase==='lost',charging=ready&&hold>=.18;
  if(!force&&!charging&&s.elapsed<this.next)return;
  this.next=s.elapsed+.09;
  const fight=s.paddlePlay&&s.phase==='reeling';
  this.runPanel.hidden=!fight;
  this.action.classList.toggle('paddle-flash',s.attackWindow);
  if(fight){
   this.strength.value=s.stamina;
   this.left.disabled=this.right.disabled=!s.rodDirection;
   this.left.classList.toggle('paddle-flash',s.rodDirection<0);
   this.right.classList.toggle('paddle-flash',s.rodDirection>0);
  }
  this.controls.hidden=s.phase==='caught';
  this.power.hidden=!charging;
  this.baitButton.hidden=!ready||charging;
  this.dragControls.hidden=charging;
  const distance=ready?range.range(hold):s.lineOut;
  this.distance.textContent=distance.toFixed(1)+' m';
  if(charging){
   this.power.value=Math.min(1,(hold-.18)/1.12);
   this.message('Release to cast.');
  }else if(s.paddlePlay&&s.phase==='waiting'){
   this.message(s.feedback||(s.attackWindow?'Twitch now!':'Tap Twitch when it lights up to draw a bite.'));
  }else if(fight&&s.rodDirection){
   this.message(s.rodDirection<0?'Run! Pull left · A':'Run! Pull right · D');
  }else if(fight&&s.feedback&&s.tension<.78){
   this.message(s.feedback);
  }else if(s.phase==='reeling'){
   this.message(s.tension>.8?'Ease off the reel!':s.tension<.15?'Slack line · reel now':s.running?'Fish running · ease the drag':s.stamina<.3?'Fish tiring · bring it in':'Hold to reel. Release to ease tension.');
  }
 }
 private message(text:string){if(this.hint.textContent!==text)this.hint.textContent=text;}
}
