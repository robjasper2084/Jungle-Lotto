import {DETROIT_RIVER_REALISM_ENABLED} from './riverRealismFlag.ts';
import {roster,raceTeam} from './raceTeams.mjs';
import {carNames,roadId,driverChoices,isPatrol} from './carNames.mjs';
import {normalizeRideChoice,isCadillacVariant,startupRideChoice,rideName,type RideChoice} from './rideChoice.ts';
import {bikeRider,type BikeRider} from './bikeRiderChoice.ts';
import {SPEED_22,SPEED_22_LABEL} from './wheelProfile.ts';
import './rideSetup.css';
const storageKey='belle-ride-setup-v1';
const riderNames:Record<BikeRider,string>={officer:'Detroit Police','hi-vis':'High-vis officer',hero:'Hero'};
function riderPicker(){
 const group=document.createElement('fieldset');group.className='bike-rider-choice';
 const legend=document.createElement('legend');legend.textContent='Choose your rider';group.append(legend);
 for(const [id,title] of Object.entries(riderNames)){
  const label=document.createElement('label'),radio=document.createElement('input'),card=document.createElement('b');
  radio.type='radio';radio.name='startup-bike-rider';radio.value=id;
  const icon=document.createElementNS('http://www.w3.org/2000/svg','svg');
  icon.setAttribute('viewBox','0 0 36 30');icon.setAttribute('aria-hidden','true');
  icon.innerHTML=id==='hero'
   ?'<path d="M5 29q0-6 9-8h8q9 2 9 8M13 12v3a5 5 0 0010 0v-3M11 11l1-9h12l1 9zM7 11h22M12 8h12"/>'
   :'<path d="M4 29q0-5 9-7l5 6 5-6q9 2 9 7M10 11a8 9 0 0116 0v5l-5 5h-6l-5-5z"/><path fill="currentColor" d="M10 10h16l-2 4H12z"/><path d="M10 24l2 5M26 24l-2 5"/>';
  card.append(icon,title);label.append(radio,card);group.append(label);
 }
 return group;
}
const vehicleIcons:Record<string,string>={
 jetson:'<path d="M23 20V9h18v11M26 8l6-4 6 4M18 25h28M10 12h13m18 0h13M10 22h13m18 0h13"/><ellipse cx="10" cy="9" rx="8" ry="3"/><ellipse cx="10" cy="15" rx="8" ry="3"/><ellipse cx="54" cy="9" rx="8" ry="3"/><ellipse cx="54" cy="15" rx="8" ry="3"/><ellipse cx="10" cy="21" rx="8" ry="3"/><ellipse cx="10" cy="27" rx="8" ry="3"/><ellipse cx="54" cy="21" rx="8" ry="3"/><ellipse cx="54" cy="27" rx="8" ry="3"/>',
 corleo:'<path d="m17 12 10-4h16l7 6-6 6H21l-6-6Zm7 7-6 7v4m12-11-3 7v4m12-11 5 7v4m2-11 8 7v4M34 8V3h7M13 11l-5 2"/>',
 cadillac:'<path d="m7 19 5-7 12-2 5-6h17l7 9 6 3v9H5v-6Zm18-9h23m-13-6v6M12 16h39"/><circle cx="17" cy="25" r="5"/><circle cx="48" cy="25" r="5"/>',
};
export function createRideSetup(screen:HTMLElement){
 let saved:{bikeRiders?:Partial<Record<'hoverbike'|'patrol-hover',BikeRider>>}|null=null;
 try{saved=JSON.parse(localStorage.getItem(storageKey)||'null');}catch{}
 const previous=normalizeRideChoice(saved);
 const bikeRiders={
  hoverbike:bikeRider('hoverbike',saved?.bikeRiders?.hoverbike??(previous.vehicle==='hoverbike'?previous.bikeRider:undefined)),
  'patrol-hover':bikeRider('patrol-hover',saved?.bikeRiders?.['patrol-hover']??(previous.vehicle==='patrol-hover'?previous.bikeRider:undefined)),
 };
 let choice=startupRideChoice(saved);
 const query=new URLSearchParams(location.search);
 const requested=query.get('ride');
 if(requested==='patrol-hover'||requested==='patrol-mustang')choice=normalizeRideChoice({vehicle:requested,camera:'tpp'});
 if(requested==='jetson')choice=normalizeRideChoice({...choice,vehicle:'jetson',camera:'tpp',livery:new URLSearchParams(location.search).get('skin')==='detroit'?'detroit':choice.livery});
 if(isCadillacVariant(requested))choice={vehicle:roadId(requested)&&!driverChoices.includes(requested)?'chrysler-black':requested,camera:'tpp'};
 const setup=document.createElement('div');setup.className='ride-setup';
 setup.innerHTML='<fieldset class="vehicle-choice"><legend>Choose your ride</legend><div class="ride-options"><label><input type="radio" name="startup-vehicle" value="onewheel"><span><span class="ride-preview-slot" aria-hidden="true" data-status=""><svg viewBox="0 0 64 32" aria-hidden="true"><rect x="25" y="3" width="14" height="26" rx="7"/><path d="M29 8v16m6-16v16M14 23h11m14 0h11"/></svg></span><strong>One wheel</strong><small>Classic or Speed 22 · 70 mph</small></span></label><label><input type="radio" name="startup-vehicle" value="hoverbike"><span><span class="ride-preview-slot" aria-hidden="true" data-status=""><svg viewBox="0 0 64 32" aria-hidden="true"><path d="m14 19 13-8h12l12 8M21 19h22M30 11l-3-6h7"/><ellipse cx="14" cy="22" rx="10" ry="4"/><ellipse cx="50" cy="22" rx="10" ry="4"/></svg></span><strong>Hoverbike</strong><small>Lift off. Cruise over the island.</small></span></label></div></fieldset><fieldset class="camera-choice"><legend>Camera view</legend><label><input type="radio" name="startup-camera" value="fpp"><span>FPP <small>First person</small></span></label><label><input type="radio" name="startup-camera" value="tpp"><span>TPP <small>Third person</small></span></label></fieldset>';
 screen.querySelector('.cinema-actions')!.before(setup);
 for(const [id,label,help]of [['jetson','Jetson ONE','Eight rotors. Open cockpit flight.'],['corleo','CORLEO robot horse','Cheetah walk, trot and sprint.'],['cadillac','Silver Cadillac','Fleetwood Brougham · hydraulics and trunk audio.'],['hydraulic-cadillac','Hydraulic Cadillac','Wine-red Fleetwood · six hydraulic switches.']]){
  const card=document.createElement('label');card.innerHTML='<input type="radio" name="startup-vehicle" value="'+id+'"><span><span class="ride-preview-slot" aria-hidden="true" data-status=""><svg viewBox="0 0 64 32" aria-hidden="true">'+vehicleIcons[id==='hydraulic-cadillac'?'cadillac':id]+'</svg></span><strong>'+label+'</strong><small>'+help+'</small></span>';setup.querySelector('.ride-options')!.append(card);
 }
 for(const id of driverChoices){
  const title=carNames[id];
  const detail=isPatrol(id)?'Electric · 313'+' · B lights · N wail · Y yelp':'MacArthur Bridge · drive or sprint';
  const card=document.createElement('label');card.dataset.road=id;
  card.innerHTML='<input type="radio" name="startup-vehicle" value="'+id+'"><span><span class="ride-preview-slot" aria-hidden="true" data-status=""><svg viewBox="0 0 64 32">'+vehicleIcons.cadillac+'</svg></span><strong>'+title+'</strong><small>'+detail+'</small></span>';
  setup.querySelector('.ride-options')!.append(card);
 }
 const bikeCard=document.createElement('label');bikeCard.dataset.patrolBike='true';
 bikeCard.innerHTML='<input type="radio" name="startup-vehicle" value="patrol-hover"><span><span class="ride-preview-slot" aria-hidden="true" data-status=""><svg viewBox="0 0 64 32"><path d="m14 19 13-8h12l12 8M21 19h22M30 11l-3-6h7M15 12h7m21 0h7"/><ellipse cx="14" cy="22" rx="10" ry="4"/><ellipse cx="50" cy="22" rx="10" ry="4"/></svg></span><strong>Detroit Police Hoverbike</strong><small>517 · High performance · Lights &amp; sirens</small></span>';
 setup.querySelector('.ride-options')!.append(bikeCard);
 const civilianCard=setup.querySelector('[value="hoverbike"]')!.closest('label')!;
 const riders=riderPicker();
 const marine:Record<string,string>={kayak:'Fishing kayak',canoe:'Touring canoe',race:'Hydrofest race boat',red:'Sea Creature',silver:'Detroit Rise'};
 if(DETROIT_RIVER_REALISM_ENABLED)Object.assign(marine,{jetski:'Belle Isle 325 · Jet ski',speed:'Offshore speedboat'});
 let water=requested&&Object.hasOwn(marine,requested)?requested:'';
 if(water)choice={vehicle:'onewheel',camera:choice.camera};
 else if(choice.vehicle==='hoverbike'||choice.vehicle==='patrol-hover')choice.bikeRider=bikeRiders[choice.vehicle];
 for(const [id,title] of Object.entries(marine)){
  const card=document.createElement('label');card.style.order='-1';card.dataset.marine=id;
  if(id==='kayak'||id==='canoe'){
   const art=id==='kayak'?new URL('./assets/paddle-kayak.webp',import.meta.url):new URL('./assets/paddle-canoe.webp',import.meta.url);
   const detail=id==='kayak'?'Paddle, motor & fish':'Paddle & fish';
   card.style.order='-2';
   card.innerHTML='<input type="radio" name="startup-vehicle" value="'+id+'"><span><span class="paddle-card-art" aria-hidden="true"><img alt="" draggable="false" loading="lazy"></span><strong>'+title+'</strong><small>'+detail+'</small></span>';
   card.querySelector('img')!.src=art.href;
   setup.querySelector('.ride-options')!.append(card);
   continue;
  }
  const detail=id==='race'?'Six Hydrofest teams':id==='speed'?'Offshore · 8.2 m':'Explore the river';
  card.innerHTML='<input type="radio" name="startup-vehicle" value="'+id+'"><span><span class="ride-preview-slot" aria-hidden="true" data-status=""><svg viewBox="0 0 64 32"><path d="M4 17L58 13L49 23H13ZM15 15L25 7H34L43 14M5 27Q10 24 16 27T28 27T40 27T54 27"/></svg></span><strong>'+title+'</strong><small>Detroit Boat Club · '+detail+'</small></span>';
  setup.querySelector('.ride-options')!.append(card);
 }
 const crew=document.createElement('fieldset');crew.className='fitted-ride-choice boat-crew';
 crew.innerHTML='<legend>Boat Club</legend><label>Hydrofest team<select name="startup-team"></select></label><label hidden>Launch at<select name="startup-launch"><option>Blue Heron Lagoon</option></select></label><label class="boat-passenger"><input type="checkbox" name="startup-dog">Bring your Boerboel</label>';
 const teams=crew.querySelector('select')!,passenger=crew.querySelector('input')!;
 const launch=crew.querySelector<HTMLSelectElement>('[name=startup-launch]')!;
 for(const team of roster)teams.add(new Option('U-'+team.number+' · '+team.name,team.id));
 teams.value=raceTeam(query.get('team')).id;
 // Respect an explicit opt-out and re-read the in-game preference on each return.
 const syncPassenger=()=>{try{passenger.checked=localStorage.getItem('belle-boerboel')!=='off';}catch{passenger.checked=true;}};
 syncPassenger();
 setup.querySelector('[data-marine="red"]')!.before(crew);
 const fitted=document.createElement('fieldset');fitted.className='fitted-ride-choice';fitted.innerHTML='<legend>Pilot &amp; finish</legend><label>Pilot<select name="startup-pilot" aria-label="Vehicle pilot"><option value="professional">Professional · olive</option><option value="maverick">Maverick · graphite</option></select></label><label data-jetson-livery>Jetson finish<select name="startup-livery" aria-label="Jetson finish"><option value="industrial">Industrial</option><option value="sport_red">Sport red</option><option value="sport_blue">Sport blue</option><option value="detroit">I ♥ Detroit · 1701</option></select></label>';setup.querySelector('.camera-choice')!.before(fitted);
 const wheel=document.createElement('fieldset');wheel.className='fitted-ride-choice wheel-model-choice';
 wheel.innerHTML='<legend>One wheel model</legend><select name="startup-wheel" aria-label="One wheel model"></select>';
 const model=wheel.querySelector('select')!;
 model.add(new Option('Classic','euc'));model.add(new Option(SPEED_22_LABEL,SPEED_22));
 civilianCard.after(wheel);
 const persist=()=>{try{localStorage.setItem(storageKey,JSON.stringify({...choice,bikeRiders}));}catch{}};
 const sync=()=>{
  if(choice.vehicle==='hoverbike'||choice.vehicle==='patrol-hover'){
   const card=choice.vehicle==='patrol-hover'?bikeCard:civilianCard;
   if(card.nextElementSibling!==riders)card.after(riders);
   riders.querySelectorAll('input').forEach(input=>input.checked=input.value===choice.bikeRider);
  }else riders.remove();
  const paddling=water==='kayak'||water==='canoe';
  crew.style.order=paddling?'-2':'-1';
  crew.querySelector('legend')!.textContent=paddling?'Paddling':'Boat Club';
  crew.hidden=!paddling&&water!=='race'&&water!=='speed';
  launch.parentElement!.hidden=!paddling;
  passenger.parentElement!.hidden=!paddling&&water!=='speed';
  teams.parentElement!.hidden=water!=='race';
  const team=raceTeam(teams.value);
  const racer=setup.querySelector<HTMLElement>('[data-marine="race"]')!;
  racer.querySelector('small')!.textContent='U-'+team.number+' · '+team.name;
  racer.style.setProperty('--team-accent','#'+team.accent);
  racer.style.setProperty('--team-base','#'+team.base);
  racer.dataset.team=team.id;
  wheel.hidden=!!water||choice.vehicle!=='onewheel';model.value=choice.wheelModel??'euc';setup.querySelectorAll<HTMLInputElement>('input[name="startup-vehicle"],input[name="startup-camera"]').forEach(input=>{input.checked=input.value===(input.name==='startup-vehicle'?(water||choice.vehicle):choice.camera);});fitted.hidden=choice.vehicle!=='jetson'&&choice.vehicle!=='corleo';fitted.querySelector<HTMLElement>('[data-jetson-livery]')!.hidden=choice.vehicle!=='jetson';setup.querySelector<HTMLSelectElement>('[name=startup-pilot]')!.value=choice.pilot??'professional';setup.querySelector<HTMLSelectElement>('[name=startup-livery]')!.value=choice.livery??'industrial';screen.dataset.vehicle=water||choice.vehicle;screen.dataset.camera=choice.camera;};
 setup.addEventListener('change',event=>{const selected=setup.querySelector<HTMLInputElement>('input[name="startup-vehicle"]:checked')?.value||'';
 water=Object.hasOwn(marine,selected)?selected:'';
 const bike=selected==='hoverbike'||selected==='patrol-hover'?selected:undefined;
 if(bike&&event.target instanceof HTMLInputElement&&event.target.name==='startup-bike-rider')bikeRiders[bike]=bikeRider(bike,event.target.value);
 choice=normalizeRideChoice({bikeRider:bike?bikeRiders[bike]:undefined,wheelModel:water?undefined:model.value,vehicle:water?'onewheel':selected,camera:setup.querySelector<HTMLInputElement>('input[name="startup-camera"]:checked')?.value,pilot:setup.querySelector<HTMLSelectElement>('[name=startup-pilot]')?.value,livery:setup.querySelector<HTMLSelectElement>('[name=startup-livery]')?.value});persist();sync();});sync();
 return {
  get choice(){return {...choice,water,station:false,team:teams.value,boatDog:(water==='speed'||water==='kayak'||water==='canoe')&&passenger.checked,launchIndex:launch.selectedIndex};},
  get name(){return water==='race'?'Hydrofest U-'+teams.value:marine[water]||rideName(choice);},
  setPaddleLaunches(names:readonly string[]){launch.replaceChildren(...names.map(name=>new Option(name)));},
  setCamera(camera:RideChoice['camera']){choice={...choice,camera};persist();sync();},
  disable(disabled:boolean){if(!disabled)syncPassenger();setup.querySelectorAll('fieldset').forEach(field=>field.disabled=disabled);}
 };
}
