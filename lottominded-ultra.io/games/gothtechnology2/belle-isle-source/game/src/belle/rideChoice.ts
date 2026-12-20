import {authoredChoice,authoredName,isAuthoredVehicle,type PilotChoice,type LiveryChoice} from './vehicles/choices.ts';
import {SPEED_22} from './wheelProfile.ts';
import {roadId,carNames,type RoadId} from './carNames.mjs';
import {bikeRider,type BikeRider} from './bikeRiderChoice.ts';
export type RideChoice={vehicle:RoadId|'onewheel'|'hoverbike'|'patrol-hover'|'jetson'|'corleo'|'cadillac'|'hydraulic-cadillac';camera:'fpp'|'tpp';pilot?:PilotChoice;livery?:LiveryChoice;wheelModel?:typeof SPEED_22;bikeRider?:BikeRider};
export const DEFAULT_RIDE:RideChoice={vehicle:'hoverbike',camera:'tpp'};
export function normalizeRideChoice(value:unknown):RideChoice{
 const v=value&&typeof value==='object'?value as Partial<RideChoice>:{};
 if(v.vehicle==='onewheel'&&v.wheelModel===SPEED_22)return {vehicle:'onewheel',wheelModel:SPEED_22,camera:v.camera==='fpp'?'fpp':'tpp'};
 if(v.vehicle==='patrol-hover'||(value as {vehicle?:string}|null)?.vehicle==='patrol-mustang')return {vehicle:'patrol-hover',camera:v.camera==='fpp'?'fpp':'tpp',bikeRider:bikeRider('patrol-hover',v.bikeRider)};
 if(v.vehicle==='hoverbike'&&v.bikeRider!==undefined)return {vehicle:'hoverbike',camera:v.camera==='fpp'?'fpp':'tpp',bikeRider:bikeRider('hoverbike',v.bikeRider)};
 const authored=authoredChoice(v);
 return {...(authored??{vehicle:isCadillacVariant(v.vehicle)?v.vehicle:v.vehicle==='onewheel'?'onewheel':'hoverbike'}),camera:v.camera==='fpp'?'fpp':'tpp'} as RideChoice;
}
export const isCadillacVariant=(vehicle:unknown):vehicle is RoadId|'cadillac'|'hydraulic-cadillac'=>roadId(vehicle)||vehicle==='cadillac'||vehicle==='hydraulic-cadillac';
export const rideName=(choice:RideChoice)=>roadId(choice.vehicle)?carNames[choice.vehicle]:isAuthoredVehicle(choice.vehicle)?authoredName(choice.vehicle):choice.vehicle==='cadillac'?'Silver Cadillac':choice.vehicle==='hydraulic-cadillac'?'Hydraulic Cadillac':choice.vehicle==='patrol-hover'?'Detroit Police Hoverbike':choice.vehicle==='hoverbike'?'Hoverbike':choice.wheelModel===SPEED_22?'Speed 22':'One wheel';

/** Each new visit starts with the primary ride; camera preference remains personal. */
export function startupRideChoice(saved:unknown):RideChoice{
 const choice=normalizeRideChoice(saved);
 delete choice.wheelModel;
 if(choice.vehicle!=='hoverbike')delete choice.bikeRider;
 return {...choice,vehicle:'hoverbike'};
}
