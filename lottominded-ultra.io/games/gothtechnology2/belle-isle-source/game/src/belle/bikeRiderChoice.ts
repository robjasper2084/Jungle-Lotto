export type BikeRider='officer'|'hi-vis'|'hero';

/** A missing selection keeps the vehicle's own rider, including older patrol saves. */
export function bikeRider(vehicle:unknown,value?:unknown):BikeRider{
 if(value==='officer'||value==='hi-vis'||value==='hero')return value;
 return vehicle==='patrol-hover'||vehicle==='patrol-mustang'?'officer':'hero';
}
