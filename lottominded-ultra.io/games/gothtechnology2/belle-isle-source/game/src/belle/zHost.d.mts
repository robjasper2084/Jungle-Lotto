import type {SeabreacherReview} from './seabreacherZReview.mjs';
import type {ParkMap} from './terrain.ts';
export function boardExplorerSub(map:ParkMap,host:unknown,kind:'silver'|'red',exit:()=>void):SeabreacherReview;
export function ready():Promise<void>;
