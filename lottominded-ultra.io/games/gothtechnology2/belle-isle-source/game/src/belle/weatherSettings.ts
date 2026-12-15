import type {WeatherMode,WeatherSettings} from './weatherState.ts';
import './weatherSettings.css';

type WeatherControls={configure(next:Partial<WeatherSettings>):void;getSettings():WeatherSettings};
const modes:readonly WeatherMode[]=['clear','rain','storm','fog'];
const defaults:Record<WeatherMode,{rain:number;humidity:number;fog:number;windSpeed:number}>={
 clear:{rain:0,humidity:.38,fog:0,windSpeed:2},
 rain:{rain:.6,humidity:.88,fog:.18,windSpeed:6},
 storm:{rain:.9,humidity:.98,fog:.42,windSpeed:15},
 fog:{rain:0,humidity:.96,fog:.8,windSpeed:1.5},
};

/** Ordinary settings controls. Weather changes flow through the same controller
 * as vessels and surfaces; the UI does not advance clocks or modify a camera. */
export function connectWeatherSettings(weather:WeatherControls,onAudioGesture:()=>void){
 const settings=document.getElementById('settings');
 if(!settings)throw Error('Weather controls require the existing settings dialog');
 const panel=document.createElement('fieldset');panel.className='weather-settings';panel.id='weather-settings';
 panel.innerHTML=`<legend>Weather &amp; air</legend>
  <p>Change the weather across the island, canals, and river.</p>
  <label for="weather-mode">Weather<select id="weather-mode"><option value="clear">Clear</option><option value="rain">Rain</option><option value="storm">Thunderstorm</option><option value="fog">Fog &amp; mist</option></select></label>
  <label for="weather-intensity"><span>Weather strength <output id="weather-intensity-value" for="weather-intensity">60%</output></span><input id="weather-intensity" type="range" min="0" max="100" step="5" value="60"></label>
  <label for="weather-wind"><span>Wind speed <output id="weather-wind-value" for="weather-wind">2 m/s</output></span><input id="weather-wind" type="range" min="0" max="20" step=".5" value="2"></label>
  <label for="weather-direction">Wind blows toward<select id="weather-direction"><option value="3.141592653589793">North</option><option value="1.5707963267948966">East</option><option value="0">South</option><option value="4.71238898038469">West</option></select></label>
  <label class="weather-check"><input id="weather-particles" type="checkbox" checked>Mist particles in wind or rough weather</label>
  <label class="weather-check"><input id="weather-thunder" type="checkbox">Thunder sounds</label>
  <p id="weather-audio-note">Thunder uses your Nature sounds setting.</p>
  <p id="weather-motion-note">Reduced motion stops decorative drift and keeps lightning flashes off.</p>
  <p id="weather-summary" role="status" aria-live="polite"></p>`;
 const sky=settings.querySelector('.sky-settings');
 if(sky)sky.insertAdjacentElement('afterend',panel);else settings.append(panel);
 const input=<T extends HTMLElement>(id:string)=>panel.querySelector<T>('#'+id)!;
 const mode=input<HTMLSelectElement>('weather-mode'),intensity=input<HTMLInputElement>('weather-intensity'),wind=input<HTMLInputElement>('weather-wind'),direction=input<HTMLSelectElement>('weather-direction');
 const particles=input<HTMLInputElement>('weather-particles'),thunder=input<HTMLInputElement>('weather-thunder');
 const intensityValue=input<HTMLOutputElement>('weather-intensity-value'),windValue=input<HTMLOutputElement>('weather-wind-value');
 const summary=input<HTMLParagraphElement>('weather-summary'),audioNote=input<HTMLParagraphElement>('weather-audio-note');
 const nature=document.getElementById('nature-sound') as HTMLInputElement|null;
 const refresh=()=>{
  const state=weather.getSettings();mode.value=state.mode;
  intensity.value=String(Math.round((state.mode==='fog'?state.fog:state.rain)*100));
  intensity.disabled=state.mode==='clear';intensityValue.value=intensity.disabled?'Off':intensity.value+'%';
  wind.value=String(state.windSpeed);windValue.value=Number(state.windSpeed.toFixed(1))+' m/s';
  const angle=((state.windDirection%(Math.PI*2))+Math.PI*2)%(Math.PI*2);
  const nearest=Math.round(angle/(Math.PI/2))%4,cardinal=nearest*Math.PI/2;
  direction.querySelector('[data-custom-direction]')?.remove();
  if(Math.min(Math.abs(angle-cardinal),Math.PI*2-Math.abs(angle-cardinal))<.000001)direction.value=String(cardinal);
  else{const bearing=(180-angle*180/Math.PI+360)%360,option=new Option(Math.round(bearing)+'° compass bearing',String(angle));option.dataset.customDirection='true';direction.add(option);direction.value=option.value;}
  particles.checked=state.particles;thunder.checked=state.thunder;
  audioNote.textContent=state.thunder&&!nature?.checked?'Turn on Nature sounds to hear thunder.':'Thunder uses your Nature sounds setting and pauses with the game.';
  summary.textContent=state.mode==='clear'?'Clear air. Wet surfaces dry gradually after rain.':state.mode==='rain'?'Rain wets exposed surfaces and ripples the water.':state.mode==='storm'?'Storm clouds, rain, and wind. Lightning flashes stay off with reduced motion.':'Low mist gathers around the water and softens distant views.';
 };
 mode.addEventListener('change',()=>{const next=mode.value as WeatherMode;if(!modes.includes(next))return;weather.configure({mode:next,...defaults[next]});refresh();});
 intensity.addEventListener('input',()=>{const amount=Number(intensity.value)/100;const state=weather.getSettings();weather.configure(state.mode==='fog'?{fog:amount}:{rain:amount});refresh();});
 wind.addEventListener('input',()=>{weather.configure({windSpeed:Number(wind.value)});refresh();});
 direction.addEventListener('change',()=>{weather.configure({windDirection:Number(direction.value)});refresh();});
 particles.addEventListener('change',()=>{weather.configure({particles:particles.checked});refresh();});
 thunder.addEventListener('change',()=>{weather.configure({thunder:thunder.checked});if(thunder.checked)onAudioGesture();refresh();});
 nature?.addEventListener('change',refresh);refresh();
 return {refresh,dispose(){nature?.removeEventListener('change',refresh);panel.remove();}};
}
