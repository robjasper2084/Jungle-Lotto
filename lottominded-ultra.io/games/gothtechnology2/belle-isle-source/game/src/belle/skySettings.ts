import {installCinematicPresentation} from './cinematicPresentation.ts';
import {normalizeArtStyle,type ArtStyleId} from './artDirection.ts';
import {clockLabel,type SkySettings,type CloudType} from './skyModel.ts';
export function connectSkySettings(sky:{settings:SkySettings;hour:number;artStyle?:ArtStyleId;configure(next:Partial<SkySettings>):void;liveTime?:boolean;liveTimeBlocked?:boolean;liveTimeLabel?:string|null;setLiveTime?(enabled:boolean):void;setArtStyle?(next:ArtStyleId,applyTime?:boolean):void}){
 const input=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T;
 const hour=input<HTMLInputElement>('sky-hour'),label=input<HTMLOutputElement>('sky-clock'),cycle=input<HTMLInputElement>('sky-cycle'),speed=input<HTMLSelectElement>('sky-speed'),clouds=input<HTMLSelectElement>('sky-clouds'),preset=input<HTMLSelectElement>('sky-preset'),visualStyle=document.getElementById('art-style') as HTMLSelectElement|null;
 const liveLabel=document.createElement('label'),live=document.createElement('input'),liveNote=document.createElement('p');
 live.type='checkbox';live.id='sky-live-detroit';live.setAttribute('aria-describedby','sky-live-detroit-note');liveLabel.append(live,document.createTextNode(' Real-time Detroit sky (solo)'));liveNote.id='sky-live-detroit-note';
 if(sky.setLiveTime){cycle.closest('fieldset')?.append(liveLabel,liveNote);live.onchange=()=>{sky.setLiveTime?.(live.checked);refresh();};}
 const initial=sky.settings;cycle.checked=initial.cycle;speed.value=String(initial.dayMinutes);clouds.value=initial.clouds;
 const refresh=()=>{const state=sky.settings;cycle.checked=state.cycle&&!(sky.liveTime&&!sky.liveTimeBlocked);speed.value=String(state.dayMinutes);clouds.value=state.clouds;label.value=sky.liveTimeLabel??clockLabel(sky.hour);if(sky.setLiveTime){live.checked=!!sky.liveTime;live.disabled=cycle.disabled||!!sky.liveTimeBlocked;const note=sky.liveTimeBlocked?'Room sky takes priority.':sky.liveTime?'Detroit local time and solar lighting. Manual time controls exit live mode. Clouds and moon remain simulated.':'Use the current Detroit time, date and approximate solar position. No GPS required.';if(liveNote.textContent!==note)liveNote.textContent=note;}if(document.activeElement!==hour)hour.value=String(sky.hour);if(visualStyle)visualStyle.value=normalizeArtStyle(sky.artStyle);if(document.body?.dataset)document.body.dataset.artStyle=normalizeArtStyle(sky.artStyle);};
 if(!preset.querySelector('option[value="17.55"]')){const option=document.createElement('option');option.value='17.55';option.textContent='Photo-reference sunset · clear';preset.append(option);}
 const choose=(value:number)=>{sky.configure({hour:value,cycle:false});cycle.checked=false;hour.value=String(sky.hour);label.value=clockLabel(sky.hour);};
 hour.oninput=()=>{choose(Number(hour.value));preset.value='';};
 preset.onchange=()=>{if(preset.value){choose(Number(preset.value));if(preset.value==='17.55'){sky.configure({clouds:'clear'});clouds.value='clear';}}};
 if(visualStyle)visualStyle.onchange=()=>{sky.setArtStyle?.(normalizeArtStyle(visualStyle.value),!cycle.disabled);preset.value='';refresh();};cycle.onchange=()=>sky.configure({cycle:cycle.checked});speed.onchange=()=>sky.configure({dayMinutes:Number(speed.value)});clouds.onchange=()=>sky.configure({clouds:clouds.value as CloudType});refresh();installCinematicPresentation(sky);return refresh;
}
