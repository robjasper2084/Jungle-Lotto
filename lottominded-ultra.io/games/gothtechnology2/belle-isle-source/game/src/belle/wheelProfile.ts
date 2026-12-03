import {eucHandling,eucProfile} from '../../../../swoop-source/src/detroit/electricVehicles.ts';
import {RIDE_TUNING} from '../../runtime/ride-core/src/rideDynamics.ts';
import type {RideCore} from '../../runtime/ride-core/src/ridecore.ts';
import {speedMph} from './speedUnits.ts';

export const SPEED_22='euc:speed';
export const SPEED_22_LABEL='Speed 22 · '+speedMph(eucProfile(SPEED_22)!.topKph/3.6)+' mph';

/** Solo reuses the same controller when changing rides or entering a timed trial. */
export function setWheelProfile(core:RideCore,id?:string){
 const profile=eucProfile(id??'euc');
 core.controller.setHandling(profile?eucHandling(profile):RIDE_TUNING);
 core.controller.regulatedSpeed=id===SPEED_22;
}
