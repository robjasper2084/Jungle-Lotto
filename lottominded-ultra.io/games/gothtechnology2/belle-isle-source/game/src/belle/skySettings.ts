import {installCinematicPresentation} from './cinematicPresentation.ts';
import {normalizeArtStyle,type ArtStyleId} from './artDirection.ts';
import {clockLabel,type SkySettings,type CloudType} from './skyModel.ts';
export function connectSkySettings(sky:{settings:SkySettings;hour:number;artStyle?:ArtStyleId;liveEarthSelected?:boolean;liveEarthAllowed?:boolean;liveEarthFullWeather?:boolean;liveEarthActive?:boolean;liveEarthClock?:string;liveEarthStatus?:string;setLiveEarth?(enabled:boolean):void;configure(next:Partial<SkySettings>):void;setArtStyle?(next:ArtStyleId,applyTime?:boolean):void}){
 const input=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T;
 const hour=input<HTMLInputElement>('sky-hour'),label=input<HTMLOutputElement>('sky-clock'),cycle=input<HTMLInputElement>('sky-cycle'),speed=input<HTMLSelectElement>('sky-speed'),clouds=input<HTMLSelectElement>('sky-clouds'),preset=input<HTMLSelectElement>('sky-preset'),visualStyle=document.getElementById('art-style') as HTMLSelectElement|null;
 let refreshLive=()=>{};
 if(sky.setLiveEarth){
  const livePanel=document.createElement('div');
  const liveLabel=document.createElement('label'),liveToggle=document.createElement('input'),liveNote=document.createElement('p'),liveHud=document.createElement('small');
  liveToggle.type='checkbox';liveToggle.id='detroit-live-earth';liveLabel.className='check-row';liveLabel.append(liveToggle,' Detroit Live Earth · real time');
  liveNote.id='detroit-live-earth-status';liveToggle.setAttribute('aria-describedby',liveNote.id);livePanel.append(liveLabel,liveNote);
  const fullWeather=document.createElement('a');const reload=new URL(location.href);reload.searchParams.set('liveEarth','1');fullWeather.href=reload.href;fullWeather.textContent='Open Live Earth with full weather';fullWeather.hidden=true;livePanel.append(fullWeather);
  liveHud.id='detroit-live-earth-clock';liveHud.hidden=true;liveHud.style.cssText='font-variant-numeric:tabular-nums;white-space:nowrap';
  document.querySelector('.sky-settings')?.append(livePanel);document.querySelector('.location-chip')?.append(liveHud);
  refreshLive=()=>{liveToggle.checked=!!sky.liveEarthSelected;liveToggle.disabled=cycle.disabled||sky.liveEarthAllowed===false;const status=sky.liveEarthStatus??'';if(liveNote.textContent!==status)liveNote.textContent=status;fullWeather.hidden=sky.liveEarthAllowed===false||!!sky.liveEarthFullWeather||cycle.disabled;if(liveHud.hidden!==!sky.liveEarthActive)liveHud.hidden=!sky.liveEarthActive;const liveText=sky.liveEarthActive?'DETROIT · '+sky.liveEarthClock:'';if(liveHud.textContent!==liveText)liveHud.textContent=liveText;};
  liveToggle.onchange=()=>{if(liveToggle.disabled)return;sky.setLiveEarth?.(liveToggle.checked);refresh();};
 }
 const initial=sky.settings;cycle.checked=initial.cycle;speed.value=String(initial.dayMinutes);clouds.value=initial.clouds;
 const refresh=()=>{const state=sky.settings;refreshLive();cycle.checked=state.cycle;speed.value=String(state.dayMinutes);clouds.value=state.clouds;label.value=sky.liveEarthActive?sky.liveEarthClock??clockLabel(sky.hour):clockLabel(sky.hour);if(document.activeElement!==hour)hour.value=String(sky.hour);const style=normalizeArtStyle(sky.artStyle);if(visualStyle&&visualStyle.value!==style)visualStyle.value=style;if(document.body?.dataset&&document.body.dataset.artStyle!==style)document.body.dataset.artStyle=style;};
 if(!preset.querySelector('option[value="17.55"]')){const option=document.createElement('option');option.value='17.55';option.textContent='Photo-reference sunset · clear';preset.append(option);}
 const choose=(value:number)=>{sky.configure({hour:value,cycle:false});cycle.checked=false;hour.value=String(sky.hour);label.value=clockLabel(sky.hour);};
 hour.oninput=()=>{choose(Number(hour.value));preset.value='';};
 preset.onchange=()=>{if(preset.value){choose(Number(preset.value));if(preset.value==='17.55'){sky.configure({clouds:'clear'});clouds.value='clear';}}};
 if(visualStyle)visualStyle.onchange=()=>{sky.setArtStyle?.(normalizeArtStyle(visualStyle.value),!cycle.disabled);preset.value='';refresh();};cycle.onchange=()=>sky.configure({cycle:cycle.checked});speed.onchange=()=>sky.configure({dayMinutes:Number(speed.value)});clouds.onchange=()=>sky.configure({clouds:clouds.value as CloudType});refresh();installCinematicPresentation(sky);return refresh;
}
