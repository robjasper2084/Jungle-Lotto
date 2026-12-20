import {riderMotion as baseRiderMotion} from '../../../../ride-core/src/riderMotion.ts';
import {presentRider} from './riderPresentation.ts';
import type {RidePose} from '@digital-static/ridecore';

// Replays and live frames share the same calibrated joint targets.
export {stanceTargets} from '../../../../ride-core/src/riderMotion.ts';
export type RiderMotionTarget=ReturnType<typeof baseRiderMotion>;
export function riderMotion(p:RidePose){return presentRider(baseRiderMotion(p),p);}
