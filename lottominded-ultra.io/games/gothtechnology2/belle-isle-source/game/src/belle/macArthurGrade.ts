/** Metres from each MacArthur abutment. Negative distance points toward
 * the span. Keep the underpass level between the two rounded shoulders. */
export const PIER_HALF_WIDTH=12.2;
export const WING_INNER=13.75;
export const WING_END=26;
export const WING_DEPTH=.2;
export const BANK_RUN=10;
export const BANK_STEPS=16;
export const RETURN_LENGTH=20;
const smooth=(t:number)=>t<=0?0:t>=1?1:t*t*(3-2*t);

export function approachRise(distance:number,side:number,island:boolean){
 const w=Math.abs(side);
 if(w>=38)return 0;
 const ramp=island?1-smooth(distance/110):smooth(1-distance/180);
 const cross=1-smooth((w-13)/25);
 if(distance>=RETURN_LENGTH)return 4*ramp*cross;
 // Quarter-ellipses roll into the existing riverwalk with zero slope.
 // Inside the cheeks the lower walk continues under the first arch.
 const lateral=Math.max(0,w-WING_INNER)/(WING_END-WING_INNER);
 if(distance<0){
  if(w<WING_INNER||w>=WING_END||distance<=-BANK_RUN)return 0;
  return 4*(1-smooth(Math.hypot(distance/BANK_RUN,lateral)));
 }
 const crest=1-smooth(lateral);
 return 4*ramp*(crest+(cross-crest)*smooth(distance/RETURN_LENGTH));
}
