/** Geometric, mean-place star coordinates for 2000–2100.
 * J2000 catalog -> proper motion -> IAU 1976 precession -> GMST -> local E/U/S.
 * UTC approximates UT1 and TT here. Nutation, aberration, parallax and atmospheric
 * refraction are not part of this transform; see docs/astronomical-night-sky.md.
 * USNO reference checks bound the intended naked-eye rendering accuracy.
 */
const DEG=Math.PI/180,ARCSEC=DEG/3600,DAY=86400000,J2000=2451545;
export const STAR_EPOCH_MS=Date.UTC(2000,0,1,12);
export const julianDate=(utcMs:number)=>utcMs/DAY+2440587.5;
export const yearsSinceJ2000=(utcMs:number)=>(utcMs-STAR_EPOCH_MS)/(365.25*DAY);
const wrap=(angle:number)=>((angle%360)+360)%360;

/** East-positive longitude. The result is radians in [0, 2π). */
export function localSiderealRadians(utcMs:number,longitudeDeg:number):number{
 const days=julianDate(utcMs)-J2000,t=days/36525;
 return wrap(280.46061837+360.98564736629*days+.000387933*t*t-t*t*t/38710000+longitudeDeg)*DEG;
}

/** Column-major matrix, directly compatible with THREE.Matrix3.fromArray.
 * No per-star CPU transformation and no allocations when an output is supplied.
 */
export function writeEquatorialToWorld(utcMs:number,latitudeDeg:number,longitudeDeg:number,out:number[]|Float32Array|Float64Array):typeof out{
 if(!Number.isFinite(utcMs)||!Number.isFinite(latitudeDeg)||!Number.isFinite(longitudeDeg)||Math.abs(latitudeDeg)>90||Math.abs(longitudeDeg)>180||out.length<9)throw new RangeError('Invalid star observer or matrix.');
 const t=(julianDate(utcMs)-J2000)/36525,t2=t*t,t3=t2*t;
 const zeta=(2306.2181*t+.30188*t2+.017998*t3)*ARCSEC;
 const z=(2306.2181*t+1.09468*t2+.018203*t3)*ARCSEC;
 const theta=(2004.3109*t-.42665*t2-.041833*t3)*ARCSEC;
 const ca=Math.cos(zeta),sa=Math.sin(zeta),cz=Math.cos(z),sz=Math.sin(z),ct=Math.cos(theta),st=Math.sin(theta);
 const lst=localSiderealRadians(utcMs,longitudeDeg),cl=Math.cos(lst),sl=Math.sin(lst),cp=Math.cos(latitudeDeg*DEG),sp=Math.sin(latitudeDeg*DEG);
 // The three columns of Rz(z) Ry(-theta) Rz(zeta), with active vector rotations.
 for(let column=0;column<3;column++){
  const a=column===0?ca:column===1?-sa:0,b=column===0?sa:column===1?ca:0,c=column===2?1:0;
  const u=ct*a-st*c,x=cz*u-sz*b,y=sz*u+cz*b,n=st*a+ct*c;
  out[column*3]=-sl*x+cl*y;
  out[column*3+1]=cp*(cl*x+sl*y)+sp*n;
  out[column*3+2]=sp*(cl*x+sl*y)-cp*n;
 }
 return out;
}

/** HYG pmRA is μ_α cos(δ), in mas/year; do not divide by cos(δ) near a pole. */
export function starJ2000Vector(raHours:number,decDegrees:number,pmRaMas=0,pmDecMas=0,years=0):[number,number,number]{
 const a=raHours*15*DEG,d=decDegrees*DEG,ca=Math.cos(a),sa=Math.sin(a),cd=Math.cos(d),sd=Math.sin(d),factor=ARCSEC/1000*years;
 const x=cd*ca+factor*(-pmRaMas*sa-pmDecMas*sd*ca);
 const y=cd*sa+factor*(pmRaMas*ca-pmDecMas*sd*sa);
 const z=sd+factor*pmDecMas*cd,length=Math.hypot(x,y,z);
 return[x/length,y/length,z/length];
}

/** Reference/diagnostic path; the renderer performs this same transform on GPU. */
export function starHorizontal(raHours:number,decDegrees:number,utcMs:number,latitudeDeg:number,longitudeDeg:number,pmRaMas=0,pmDecMas=0){
 const matrix=writeEquatorialToWorld(utcMs,latitudeDeg,longitudeDeg,new Float64Array(9));
 const [a,b,c]=starJ2000Vector(raHours,decDegrees,pmRaMas,pmDecMas,yearsSinceJ2000(utcMs));
 const east=matrix[0]*a+matrix[3]*b+matrix[6]*c,up=matrix[1]*a+matrix[4]*b+matrix[7]*c,south=matrix[2]*a+matrix[5]*b+matrix[8]*c;
 return{east,up,south,altitudeDeg:Math.asin(Math.max(-1,Math.min(1,up)))/DEG,azimuthDeg:wrap(Math.atan2(east,-south)/DEG)};
}
