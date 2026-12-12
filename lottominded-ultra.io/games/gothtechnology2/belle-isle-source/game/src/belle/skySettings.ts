import {installCinematicPresentation} from './cinematicPresentation.ts';
import {normalizeArtStyle,type ArtStyleId} from './artDirection.ts';
import {clockLabel,type SkySettings,type CloudType} from './skyModel.ts';
import {validStarDate} from './starCalendar.ts';
export function connectSkySettings(sky:{settings:SkySettings;hour:number;renderDate?:string;artStyle?:ArtStyleId;configure(next:Partial<SkySettings>):void;setArtStyle?(next:ArtStyleId,applyTime?:boolean):void}){
 const input=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T;
 const hour=input<HTMLInputElement>('sky-hour'),label=input<HTMLOutputElement>('sky-clock'),cycle=input<HTMLInputElement>('sky-cycle'),speed=input<HTMLSelectElement>('sky-speed'),clouds=input<HTMLSelectElement>('sky-clouds'),preset=input<HTMLSelectElement>('sky-preset'),visualStyle=document.getElementById('art-style') as HTMLSelectElement|null;
 const initial=sky.settings;cycle.checked=initial.cycle;speed.value=String(initial.dayMinutes);clouds.value=initial.clouds;
 const dateLabel=document.createElement('label'),date=document.createElement('input');dateLabel.textContent='Star chart date · Detroit';date.type='date';date.id='sky-date';date.min='2000-01-01';date.max='2100-12-31';date.setAttribute('aria-label','Star chart date in Detroit');dateLabel.append(date);hour.closest('label')?.before(dateLabel);
 const credits=document.getElementById('guide')?.querySelector('.credits');if(credits){const source=document.createElement('a');source.href='https://github.com/astronexus/HYG-Database/tree/c7f7f883fe678cc7680169a50ccd7dcc49b060ce/hyg';source.textContent='HYG v4.1 by Astronexus';source.target='_blank';source.rel='noopener';const license=document.createElement('a');license.href='https://creativecommons.org/licenses/by-sa/4.0/';license.textContent='CC BY-SA 4.0';license.target='_blank';license.rel='noopener';credits.append(' Star positions: ',source,' (',license,'). Adapted magnitude-limited catalog with estimated star colors.');}
 const refresh=()=>{const state=sky.settings;cycle.checked=state.cycle;speed.value=String(state.dayMinutes);clouds.value=state.clouds;label.value=clockLabel(sky.hour);if(document.activeElement!==hour)hour.value=String(sky.hour);if(document.activeElement!==date)date.value=sky.renderDate??state.date??'';if(visualStyle)visualStyle.value=normalizeArtStyle(sky.artStyle);if(document.body?.dataset)document.body.dataset.artStyle=normalizeArtStyle(sky.artStyle);};
 date.onchange=()=>{if(validStarDate(date.value))sky.configure({date:date.value});refresh();};
 if(!preset.querySelector('option[value="17.55"]')){const option=document.createElement('option');option.value='17.55';option.textContent='Photo-reference sunset · clear';preset.append(option);}
 const choose=(value:number)=>{sky.configure({hour:value,cycle:false});cycle.checked=false;hour.value=String(sky.hour);label.value=clockLabel(sky.hour);};
 hour.oninput=()=>{choose(Number(hour.value));preset.value='';};
 preset.onchange=()=>{if(preset.value){choose(Number(preset.value));if(preset.value==='17.55'){sky.configure({clouds:'clear'});clouds.value='clear';}}};
 if(visualStyle)visualStyle.onchange=()=>{sky.setArtStyle?.(normalizeArtStyle(visualStyle.value),!cycle.disabled);preset.value='';refresh();};cycle.onchange=()=>sky.configure({cycle:cycle.checked});speed.onchange=()=>sky.configure({dayMinutes:Number(speed.value)});clouds.onchange=()=>sky.configure({clouds:clouds.value as CloudType});refresh();installCinematicPresentation(sky);return refresh;
}
