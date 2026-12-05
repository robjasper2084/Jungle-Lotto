/** Low-order lunar ephemeris: elliptical elements with dominant lunar perturbations.
 * Orbital elements and perturbations: Paul Schlyter, https://www.stjarnhimlen.se/comp/ppcomp.html
 * Geometric topocentric position at Belle Isle; not a precision almanac or navigation tool.
 * No network or dependency. Axes east +X, up +Y, south +Z.
 */
import {DETROIT_SKY_LOCATION} from './detroitLiveSky.ts';
const rad=Math.PI/180;
const sin=(x:number)=>Math.sin(x*rad),cos=(x:number)=>Math.cos(x*rad);
const wrap=(x:number)=>((x%360)+360)%360;
export type DetroitMoonSample=Readonly<{direction:[number,number,number];illumination:number;elevationDegrees:number}>;
export function detroitMoonAt(epochMs:number):DetroitMoonSample{
 if(!Number.isFinite(epochMs)||!Number.isFinite(new Date(epochMs).getTime()))throw new RangeError('Invalid lunar timestamp');
 const jd=epochMs/86400000+2440587.5,d=jd-2451543.5;
 const N=wrap(125.1228-.0529538083*d),i=5.1454,w=wrap(318.0634+.1643573223*d),M=wrap(115.3654+13.0649929509*d),e=.0549;
 const E=M+e/rad*sin(M)*(1+e*cos(M));
 const x=cos(E)-e,y=Math.sqrt(1-e*e)*sin(E),v=Math.atan2(y,x)/rad;
 let r=60.2666*Math.hypot(x,y);
 const X=r*(cos(N)*cos(v+w)-sin(N)*sin(v+w)*cos(i));
 const Y=r*(sin(N)*cos(v+w)+cos(N)*sin(v+w)*cos(i)),Z=r*sin(v+w)*sin(i);
 let lon=Math.atan2(Y,X)/rad,lat=Math.atan2(Z,Math.hypot(X,Y))/rad;
 const Ms=wrap(356.0470+.9856002585*d),ws=wrap(282.9404+.0000470935*d),Ls=wrap(Ms+ws),Lm=wrap(N+w+M),D=wrap(Lm-Ls),F=wrap(Lm-N);
 lon+=-1.274*sin(M-2*D)+.658*sin(2*D)-.186*sin(Ms)-.059*sin(2*M-2*D)-.057*sin(M-2*D+Ms)+.053*sin(M+2*D)+.046*sin(2*D-Ms)+.041*sin(M-Ms)-.035*sin(D)-.031*sin(M+Ms)-.015*sin(2*F-2*D)+.011*sin(M-4*D);
 lat+=-.173*sin(F-2*D)-.055*sin(M-F-2*D)-.046*sin(M+F-2*D)+.033*sin(F+2*D)+.017*sin(2*M+F);
 r+=-.58*cos(M-2*D)-.46*cos(2*D);
 const ob=23.4393-.0000003563*d;
 const a=r*cos(lon)*cos(lat),b=r*sin(lon)*cos(lat),c=r*sin(lat);
 const equatorial=[a,b*cos(ob)-c*sin(ob),b*sin(ob)+c*cos(ob)];
 const latitude=DETROIT_SKY_LOCATION.latitude,lst=wrap(280.46061837+360.98564736629*(jd-2451545)+DETROIT_SKY_LOCATION.longitude);
 // Subtract the observer position (Earth-radius units), including oblateness.
 const phi=latitude*rad,u=Math.atan(.99664719*Math.tan(phi));
 const qx=equatorial[0]-Math.cos(u)*cos(lst),qy=equatorial[1]-Math.cos(u)*sin(lst),qz=equatorial[2]-.99664719*Math.sin(u);
 const east=-sin(lst)*qx+cos(lst)*qy,north=-sin(latitude)*cos(lst)*qx-sin(latitude)*sin(lst)*qy+cos(latitude)*qz,up=cos(latitude)*cos(lst)*qx+cos(latitude)*sin(lst)*qy+sin(latitude)*qz;
 const norm=Math.hypot(east,north,up),direction:[number,number,number]=[east/norm,up/norm,-north/norm];
 const solarLongitude=Ls+1.915*sin(Ms)+.020*sin(2*Ms),elongation=cos(lat)*cos(lon-solarLongitude);
 return {direction,illumination:Math.max(0,Math.min(1,(1-elongation)/2)),elevationDegrees:Math.asin(direction[1])/rad};
}
/** Cache one sample per UTC second, shared by every camera. */
export class DetroitMoonClock{
 private second=NaN;private value:DetroitMoonSample|undefined;
 sample(epochMs=Date.now()):DetroitMoonSample{const second=Math.floor(epochMs/1000);if(!this.value||second!==this.second){this.value=detroitMoonAt(second*1000);this.second=second;}return this.value;}
}
