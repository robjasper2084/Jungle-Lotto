import {installCinematicPresentation} from './cinematicPresentation.ts';
import {normalizeArtStyle,type ArtStyleId} from './artDirection.ts';
import {clockLabel,type SkySettings,type CloudType} from './skyModel.ts';
import {validStarDate} from './starCalendar.ts';
export function connectSkySettings(sky:{settings:SkySettings;hour:number;renderDate?:string;artStyle?:ArtStyleId;liveEarthSelected?:boolean;liveEarthAllowed?:boolean;liveEarthFullWeather?:boolean;liveEarthActive?:boolean;liveEarthClock?:string;liveEarthStatus?:string;liveWeatherRequested?:boolean;liveTimeBlocked?:boolean;setLiveWeather?(enabled:boolean):void;setLiveEarth?(enabled:boolean):void;configure(next:Partial<SkySettings>):void;setArtStyle?(next:ArtStyleId,applyTime?:boolean):void}){
 const input=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T;
 const hour=input<HTMLInputElement>('sky-hour'),label=input<HTMLOutputElement>('sky-clock'),cycle=input<HTMLInputElement>('sky-cycle'),speed=input<HTMLSelectElement>('sky-speed'),clouds=input<HTMLSelectElement>('sky-clouds'),preset=input<HTMLSelectElement>('sky-preset'),visualStyle=document.getElementById('art-style') as HTMLSelectElement|null;
 let refreshLive=()=>{};
 if(sky.setLiveEarth){
  const livePanel=document.createElement('div');
  const liveLabel=document.createElement('label'),liveToggle=document.createElement('input'),liveNote=document.createElement('p'),liveHud=document.createElement('small');
  liveToggle.type='checkbox';liveToggle.id='detroit-live-earth';liveLabel.className='check-row';liveLabel.append(liveToggle,' Detroit Live Earth · real time');
  liveNote.id='detroit-live-earth-status';liveToggle.setAttribute('aria-describedby',liveNote.id);livePanel.append(liveLabel,liveNote);
  let refreshStation=()=>{};
  if(sky.setLiveWeather){
   const station=document.createElement('input'),weatherLabel=document.createElement('label'),weatherNote=document.createElement('p'),source=document.createElement('a');
   station.id='sky-live-weather';station.type='checkbox';weatherLabel.className='check-row';
   weatherNote.id='sky-live-weather-note';weatherNote.setAttribute('role','status');station.setAttribute('aria-describedby',weatherNote.id);
   weatherLabel.append(station,' Detroit station weather (solo)');
   source.href='https://www.weather.gov/';source.target='_blank';source.rel='noopener';source.textContent='NOAA / National Weather Service · KDET';
   livePanel.append(weatherLabel,weatherNote,source);
   station.onchange=()=>{if(station.disabled)return;sky.setLiveWeather?.(station.checked);refresh();};
   refreshStation=()=>{
    station.disabled=liveToggle.disabled||!sky.liveEarthSelected;
    station.checked=!!sky.liveWeatherRequested;
    const note=station.disabled?'Available in solo Live Earth.':station.checked?'Uses KDET observations when fresh.':'Using manual weather.';
    if(weatherNote.textContent!==note)weatherNote.textContent=note;
   };
  }
  const fullWeather=document.createElement('a');const reload=new URL(location.href);reload.searchParams.set('liveEarth','1');fullWeather.href=reload.href;fullWeather.textContent='Open Live Earth with full weather';fullWeather.hidden=true;livePanel.append(fullWeather);
  liveHud.id='detroit-live-earth-clock';liveHud.hidden=true;liveHud.style.cssText='font-variant-numeric:tabular-nums;white-space:nowrap';
  document.querySelector('.sky-settings')?.append(livePanel);document.querySelector('.location-chip')?.append(liveHud);
  refreshLive=()=>{liveToggle.checked=!!sky.liveEarthSelected;liveToggle.disabled=cycle.disabled||sky.liveEarthAllowed===false||!!sky.liveTimeBlocked;refreshStation();const status=sky.liveTimeBlocked?'Room sky takes priority.':sky.liveEarthStatus??'';if(liveNote.textContent!==status)liveNote.textContent=status;fullWeather.hidden=liveToggle.disabled||!!sky.liveEarthFullWeather||sky.liveWeatherRequested===false;liveHud.hidden=!sky.liveEarthActive;const liveText=sky.liveEarthActive?'DETROIT · '+sky.liveEarthClock:'';if(liveHud.textContent!==liveText)liveHud.textContent=liveText;};
  liveToggle.onchange=()=>{if(liveToggle.disabled)return;sky.setLiveEarth?.(liveToggle.checked);refresh();};
 }
 const initial=sky.settings;cycle.checked=initial.cycle;speed.value=String(initial.dayMinutes);clouds.value=initial.clouds;
 const dateLabel=document.createElement('label'),date=document.createElement('input');dateLabel.textContent='Star chart date · Detroit';date.type='date';date.id='sky-date';date.min='2000-01-01';date.max='2100-12-31';date.setAttribute('aria-label','Star chart date in Detroit');dateLabel.append(date);hour.closest('label')?.before(dateLabel);
 const credits=document.getElementById('guide')?.querySelector('.credits');if(credits){const source=document.createElement('a');source.href='https://github.com/astronexus/HYG-Database/tree/c7f7f883fe678cc7680169a50ccd7dcc49b060ce/hyg';source.textContent='HYG v4.1 by Astronexus';source.target='_blank';source.rel='noopener';const license=document.createElement('a');license.href='https://creativecommons.org/licenses/by-sa/4.0/';license.textContent='CC BY-SA 4.0';license.target='_blank';license.rel='noopener';credits.append(' Star positions: ',source,' (',license,'). Adapted magnitude-limited catalog with estimated star colors.');}
 const refresh=()=>{const state=sky.settings;refreshLive();cycle.checked=state.cycle;speed.value=String(state.dayMinutes);clouds.value=state.clouds;label.value=sky.liveEarthActive?sky.liveEarthClock??clockLabel(sky.hour):clockLabel(sky.hour);if(document.activeElement!==hour)hour.value=String(sky.hour);if(document.activeElement!==date)date.value=sky.renderDate??state.date??'';if(visualStyle)visualStyle.value=normalizeArtStyle(sky.artStyle);if(document.body?.dataset)document.body.dataset.artStyle=normalizeArtStyle(sky.artStyle);};
 date.onchange=()=>{if(validStarDate(date.value))sky.configure({date:date.value});refresh();};
 if(!preset.querySelector('option[value="17.55"]')){const option=document.createElement('option');option.value='17.55';option.textContent='Photo-reference sunset · clear';preset.append(option);}
 const choose=(value:number)=>{sky.configure({hour:value,cycle:false});cycle.checked=false;hour.value=String(sky.hour);label.value=clockLabel(sky.hour);};
 hour.oninput=()=>{choose(Number(hour.value));preset.value='';};
 preset.onchange=()=>{if(preset.value){choose(Number(preset.value));if(preset.value==='17.55'){sky.configure({clouds:'clear'});clouds.value='clear';}}};
 if(visualStyle)visualStyle.onchange=()=>{sky.setArtStyle?.(normalizeArtStyle(visualStyle.value),!cycle.disabled);preset.value='';refresh();};cycle.onchange=()=>sky.configure({cycle:cycle.checked});speed.onchange=()=>sky.configure({dayMinutes:Number(speed.value)});clouds.onchange=()=>sky.configure({clouds:clouds.value as CloudType});refresh();installCinematicPresentation(sky);return refresh;
}
