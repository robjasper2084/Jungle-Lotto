import type * as T from 'three';
import type {ParkMap} from './terrain.ts';
type Kind='river'|'calm'|'bed'|'lake'|'pool'|'shoal';
type Value<V>={value:V};
type Surface=T.Material|T.Material[];
export function prepareOptics(scene:T.Scene,renderer:T.WebGLRenderer,map:ParkMap,clock:Value<number>,light:Value<number>,sun:Value<T.Vector3>):{aniso:number;attach:(material:Surface,kind:Kind)=>void};
export function wetDetail(scene:T.Scene,material:Surface,kind:Kind):void;
