import type * as T from 'three';
import type {WorldWeather} from './worldWeather.ts';
/** Tiny baseline bridge; optional render/audio modules are not imported at runtime. */
const scenes=new WeakMap<T.Scene,WorldWeather>();
export const getWorldWeather=(scene:T.Scene):WorldWeather|undefined=>scenes.get(scene);
export function registerWorldWeather(scene:T.Scene,controller:WorldWeather){scenes.set(scene,controller);}
export function unregisterWorldWeather(scene:T.Scene,controller:WorldWeather){if(scenes.get(scene)===controller)scenes.delete(scene);}
export function installWaterWeather(scene:T.Scene,material:T.Material,kind:'river'|'lagoon'|'calm'){getWorldWeather(scene)?.installWater(material,kind);}
