export const LENSES=[
 {mm:18,name:'18 mm · Ultra wide'},
 {mm:35,name:'35 mm · Street'},
 {mm:50,name:'50 mm · Standard'},
 {mm:85,name:'85 mm · Portrait'},
 {mm:135,name:'135 mm · Telephoto'},
 {mm:300,name:'300 mm · Wildlife'},
 {mm:600,name:'600 mm · Birding'}
] as const;
/** Preserve the existing lens dimensions through 135 mm, then use a compact
 * telephoto barrel so the longest lens fits the handheld rig. Units in metres. */
export function lensBarrelLength(mm:number){
 const focal=Math.min(600,Math.max(18,Number.isFinite(mm)?mm:35));
 return .035+Math.min(135,focal)/135*.14+Math.max(0,focal-135)/465*.24;
}
/** A drag moves roughly the same fraction of the sensor on longer lenses.
 * Never accelerate past the normal 35 mm speed on a wider lens. */
export function lensLookScale(mm:number,zoom:number){
 const focal=Number.isFinite(mm)&&mm>0?mm:35;
 return Math.min(1,35/(focal*boundedZoom(zoom)));
}
/** 3:2 viewfinder fits above a compact mobile control tray. */
export function captureRect(width:number,height:number){const top=62,bottom=width<700?220:140,available=Math.max(80,height-top-bottom);const w=Math.max(2,Math.min(width-32,available*1.5)),h=w/1.5;return{x:(width-w)/2,y:top+(available-h)/2,w,h};}
/** Full-frame 24 mm sensor height, correcting for the viewfinder crop. */
export function lensFov(mm:number,zoom=1,screenHeight=1,frameHeight=1){return 2*Math.atan(24/(2*Math.max(1,mm)*zoom)*screenHeight/Math.max(1,frameHeight))*180/Math.PI;}

export function boundedZoom(value:number){return Math.min(4,Math.max(1,Number.isFinite(value)?value:1));}
export function exposureScale(ev:number){return 2**Math.min(2,Math.max(-2,Number.isFinite(ev)?ev:0));}
export function shutterDelay(value:number){return [3,10].includes(value)?value*1000:0;}
