/** MacArthur local sections in metres. Distance runs inland from either end.
 * The span's 26 m deck stays level across its width. Outside the last path
 * edge, round the bank into a shorter masonry wing instead of exposing a
 * vertical sheet of sod at the riverwalk. Keep the old grade inland.
 * The wing length and transition are model fits, not survey dimensions. */
export const PIER_HALF_WIDTH=12.2;
export const WING_END=26;
export const WING_DEPTH=.24;
export const RETURN_LENGTH=20;
const smooth=(t:number)=>t<=0?0:t>=1?1:t*t*(3-2*t);
export function approachRise(distance:number,side:number,island:boolean){
 const w=Math.abs(side);
 if(w>=38)return 0;
 const ramp=island?1-smooth(distance/110):smooth(1-distance/180);
 const cross=1-smooth((w-13)/25);
 const taper=w<=14||distance>=RETURN_LENGTH?1:
  1-smooth((w-14)/(WING_END-14))*(1-smooth(distance/RETURN_LENGTH));
 return 4*ramp*cross*taper;
}

/** Shared one-metre stations keep the end wall and collision face coincident.
 * Only the existing pier occupies the middle 24.4 m. */
export function wingRise(side:number){
 const w=Math.abs(side);
 if(w<=13)return 4;
 if(w>=WING_END)return 0;
 const left=Math.floor(w),t=w-left;
 return approachRise(0,left,false)*(1-t)+approachRise(0,left+1,false)*t;
}
