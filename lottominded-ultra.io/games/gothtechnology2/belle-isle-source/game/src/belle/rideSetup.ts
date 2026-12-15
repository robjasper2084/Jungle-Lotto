import {DETROIT_RIVER_REALISM_ENABLED} from './riverRealismFlag.ts';
import {carNames,roadId,driverChoices} from './carNames.mjs';
import {normalizeRideChoice,isCadillacVariant,startupRideChoice,rideName,type RideChoice} from './rideChoice.ts';
import {SPEED_22,SPEED_22_LABEL} from './wheelProfile.ts';
import './rideSetup.css';
const storageKey='belle-ride-setup-v1';
const vehicleIcons:Record<string,string>={
 jetson:'<path d="M23 20V9h18v11M26 8l6-4 6 4M18 25h28M10 12h13m18 0h13M10 22h13m18 0h13"/><ellipse cx="10" cy="9" rx="8" ry="3"/><ellipse cx="10" cy="15" rx="8" ry="3"/><ellipse cx="54" cy="9" rx="8" ry="3"/><ellipse cx="54" cy="15" rx="8" ry="3"/><ellipse cx="10" cy="21" rx="8" ry="3"/><ellipse cx="10" cy="27" rx="8" ry="3"/><ellipse cx="54" cy="21" rx="8" ry="3"/><ellipse cx="54" cy="27" rx="8" ry="3"/>',
 corleo:'<path d="m17 12 10-4h16l7 6-6 6H21l-6-6Zm7 7-6 7v4m12-11-3 7v4m12-11 5 7v4m2-11 8 7v4M34 8V3h7M13 11l-5 2"/>',
 cadillac:'<path d="m7 19 5-7 12-2 5-6h17l7 9 6 3v9H5v-6Zm18-9h23m-13-6v6M12 16h39"/><circle cx="17" cy="25" r="5"/><circle cx="48" cy="25" r="5"/>',
};
export function createRideSetup(screen:HTMLElement){
 let choice=startupRideChoice(null);try{choice=startupRideChoice(JSON.parse(localStorage.getItem(storageKey)||'null'));}catch{}
 const requested=new URLSearchParams(location.search).get('ride');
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
  const card=document.createElement('label');card.dataset.road=id;
  card.innerHTML='<input type="radio" name="startup-vehicle" value="'+id+'"><span><span class="ride-preview-slot" aria-hidden="true" data-status=""><svg viewBox="0 0 64 32">'+vehicleIcons.cadillac+'</svg></span><strong>'+title+'</strong><small>MacArthur Bridge · drive or sprint</small></span>';
  setup.querySelector('.ride-options')!.append(card);
 }
 const marine:Record<string,string>={race:'Hydrofest race boat',red:'Sea Creature',silver:'Detroit Rise'};
 if(DETROIT_RIVER_REALISM_ENABLED)Object.assign(marine,{jetski:'Belle Isle 325 · Jet ski',speed:'Offshore speedboat'});
 let water=requested&&Object.hasOwn(marine,requested)?requested:'';
 if(water)choice.vehicle='onewheel';
 for(const [id,title] of Object.entries(marine)){
  const card=document.createElement('label');card.style.order='-1';card.dataset.marine=id;
  card.innerHTML='<input type="radio" name="startup-vehicle" value="'+id+'"><span><span class="ride-preview-slot" aria-hidden="true" data-status=""><svg viewBox="0 0 64 32"><path d="M4 17L58 13L49 23H13ZM15 15L25 7H34L43 14M5 27Q10 24 16 27T28 27T40 27T54 27"/></svg></span><strong>'+title+'</strong><small>Detroit Boat Club · '+(id==='race'?'Explore and race':id==='silver'?'Exploration submarine':id==='red'?'No. 21 · Dive and leap':'Explore the river surface')+'</small></span>';
  setup.querySelector('.ride-options')!.append(card);
 }
 const fitted=document.createElement('fieldset');fitted.className='fitted-ride-choice';fitted.innerHTML='<legend>Pilot &amp; finish</legend><label>Pilot<select name="startup-pilot" aria-label="Vehicle pilot"><option value="professional">Professional · olive</option><option value="maverick">Maverick · graphite</option></select></label><label data-jetson-livery>Jetson finish<select name="startup-livery" aria-label="Jetson finish"><option value="industrial">Industrial</option><option value="sport_red">Sport red</option><option value="sport_blue">Sport blue</option><option value="detroit">I ♥ Detroit · 1701</option></select></label>';setup.querySelector('.camera-choice')!.before(fitted);
 const wheel=document.createElement('fieldset');wheel.className='fitted-ride-choice wheel-model-choice';
 wheel.innerHTML='<legend>One wheel model</legend><select name="startup-wheel" aria-label="One wheel model"></select>';
 const model=wheel.querySelector('select')!;
 model.add(new Option('Classic','euc'));model.add(new Option(SPEED_22_LABEL,SPEED_22));
 setup.querySelector('[value="hoverbike"]')!.closest('label')!.after(wheel);
 const persist=()=>{try{localStorage.setItem(storageKey,JSON.stringify(choice));}catch{}};
 const sync=()=>{wheel.hidden=!!water||choice.vehicle!=='onewheel';model.value=choice.wheelModel??'euc';setup.querySelectorAll<HTMLInputElement>('input').forEach(input=>{input.checked=input.value===(input.name==='startup-vehicle'?(water||choice.vehicle):choice.camera);});fitted.hidden=choice.vehicle!=='jetson'&&choice.vehicle!=='corleo';fitted.querySelector<HTMLElement>('[data-jetson-livery]')!.hidden=choice.vehicle!=='jetson';setup.querySelector<HTMLSelectElement>('[name=startup-pilot]')!.value=choice.pilot??'professional';setup.querySelector<HTMLSelectElement>('[name=startup-livery]')!.value=choice.livery??'industrial';screen.dataset.vehicle=water||choice.vehicle;screen.dataset.camera=choice.camera;};
 setup.addEventListener('change',()=>{const selected=setup.querySelector<HTMLInputElement>('input[name="startup-vehicle"]:checked')?.value||'';
 water=Object.hasOwn(marine,selected)?selected:'';
 choice=normalizeRideChoice({wheelModel:water?undefined:model.value,vehicle:water?'onewheel':selected,camera:setup.querySelector<HTMLInputElement>('input[name="startup-camera"]:checked')?.value,pilot:setup.querySelector<HTMLSelectElement>('[name=startup-pilot]')?.value,livery:setup.querySelector<HTMLSelectElement>('[name=startup-livery]')?.value});persist();sync();});sync();
 return {get choice(){return {...choice,water,station:false};},get name(){return marine[water]||rideName(choice);},setCamera(camera:RideChoice['camera']){choice={...choice,camera};persist();sync();},disable(disabled:boolean){setup.querySelectorAll('fieldset').forEach(field=>field.disabled=disabled);}};
}
