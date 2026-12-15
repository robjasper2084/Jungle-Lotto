import type {BoatKind} from './boatProfiles.ts';
import type {BoatSkinPreferences} from './boatSkinPreferences.ts';
/** One ordinary Settings panel; no extra touch steering targets or render loop. */
export function installBoatSkinSettings(preferences:BoatSkinPreferences,changed:(kind:BoatKind,livery:string,finish:string)=>void,kinds:readonly BoatKind[]){
 const host=document.querySelector('#settings .settings-body')??document.getElementById('settings');
 if(!host)return {refresh(_locked:boolean){},dispose(){}};
 const panel=document.createElement('fieldset');panel.id='boat-skin-settings';panel.className='belle-audio';
 panel.innerHTML='<legend>Boat skins &amp; finishes</legend>'+kinds.map(kind=>'<div data-skin-boat="'+kind+'"><strong>'+(kind==='hydroplane'?'Unlimited hydroplane':'Offshore speedboat')+'</strong><label>Livery <select aria-label="'+kind+' livery">'+(kind==='offshore'?'<option value="ghoulies">GOTHTECH GHOULIES</option>':'')+'<option value="lottomind-2084">LottoMind 2084 · original</option><option value="crimson">Crimson racing</option><option value="charcoal">Charcoal composite</option></select></label><label>Finish <select aria-label="'+kind+' finish"><option value="factory">Factory</option><option value="maintained">Maintained</option><option value="river-worn">River-worn</option><option value="weathered">Weathered</option></select></label></div>').join('')+'<output role="status" aria-live="polite"></output><p>Speedboat engine covers open at rest with J or the Hatch button. Shared racing uses its synchronized appearance.</p>';
 const output=panel.querySelector('output');
 const controls=kinds.map(kind=>{
  const livery=panel.querySelector<HTMLSelectElement>('select[aria-label="'+kind+' livery"]'),finish=panel.querySelector<HTMLSelectElement>('select[aria-label="'+kind+' finish"]');
  if(!livery||!finish)return null;
  const change=()=>changed(kind,livery.value,finish.value);
  livery.onchange=finish.onchange=change;
  return {kind,livery,finish};
 });
 host.append(panel);
 const refresh=(locked:boolean)=>{
  for(const item of controls){if(!item)continue;const selected=preferences.get(item.kind);item.livery.value=selected.livery;item.finish.value=selected.finish;item.livery.disabled=item.finish.disabled=locked;}
  if(output)output.textContent=locked?'Shared race appearance is active. Local skins will return when you leave.':'Your boat finishes are saved locally.';
 };
 refresh(false);return {refresh,dispose(){panel.remove();}};
}
