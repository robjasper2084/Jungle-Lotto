/** Shared near-river displacement: rendering, boat suspension and persistent foam. */
// Integrated variation of the shared wind (.18 sin(.047t), .12 cos(.063t)).
 // Projecting the drift on each wave vector avoids phase resets in a gust.
export const windDriftGL='vec2(3.829787*(cos(.047*riverTime)-1.),-1.904762*sin(.063*riverTime))';
export const riverWaveGLSL=`sin(dot(wp+${windDriftGL},vec2(.48,.34))-riverTime*1.3)*.092+sin(dot(wp+${windDriftGL},vec2(-.31,.63))-riverTime*1.06)*.052+sin(dot(wp+${windDriftGL},vec2(.14,-.19))-riverTime*.66)*.056`;
let last=NaN,u=0,v=0;
export function riverWaveHeight(x:number,z:number,time:number){
 if(time!==last){last=time;u=3.829787*(Math.cos(.047*time)-1);v=-1.904762*Math.sin(.063*time);}
 x+=u;z+=v;
 return Math.sin(x*.48+z*.34-time*1.3)*.092+Math.sin(x*-.31+z*.63-time*1.06)*.052+Math.sin(x*.14-z*.19-time*.66)*.056;
}
