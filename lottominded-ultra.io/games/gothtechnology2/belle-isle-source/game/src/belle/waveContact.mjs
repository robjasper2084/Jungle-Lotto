// Vertical rays through an analytic or triangulated height field. Forces in
// newtons, impulse in N s. The small wetted band regularizes entry without
// pulling a dry hull back to the water. No capillary force at boat scale.
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
export function impact(depth,closing,along,across,stiffness,damping,mass,dt,prev){
 const inv=1/Math.hypot(1,along,across),dn=depth*inv,v=clamp(closing*inv,-7,7);
 const wet=clamp(dn/.04,0,1),patch=wet*wet*(3-2*wet);
 const damp=damping*(v>0?.81+.16*Math.min(v,3):.52);
 const base=patch*clamp(stiffness*dn+damp*v,0,38*mass);
 let cool=Math.max(0,(prev?.cool||0)-dt);
 // A threshold crossing or a rapidly loading patch can produce a slam.
 // Hysteresis avoids charging the slam on every tick of the same crest.
 const loadUp=prev&&((prev.depth<.018&&depth>=.018)||
  (v>1.1&&prev.v<=1.1)||(v-prev.v>24*dt&&dn>.08));
 const impulse=loadUp&&cool===0&&depth>=.018&&v>.7?
   mass*Math.min(.39,(v-.7)*.12):0;
 if(impulse)cool=.16;
 const load=inv*(base+impulse/dt);
 return {load,depth,v,impulse,cool,patch,forward:-along*load,side:-across*load};
}
export function friction(depth,wet){
 // Released patches shed wetted drag. Deep compression adds form resistance.
 return .39+.61*wet+.88*clamp((depth-.17)/.34,0,1);
}
export const waves=[
 [.184,.087,1.415,.60,0],[-.136,.303,1.81,.29,2.13],[.066,.035,.856,.40,.36]
];
export function swell(x,z,t,amp){
 let height=0,verticalVelocity=0,gx=0,gz=0;
 for(const [a,b,f,h,phase]of waves){
  const theta=x*a+z*b-f*t+phase,m=h*amp,c=m*Math.cos(theta);
  height+=m*Math.sin(theta);verticalVelocity-=c*f;gx+=a*c;gz+=b*c;
 }
 return {height,verticalVelocity,gx,gz};
}
export const swellGLSL='uniform float waveTime,waveSize; vec3 raceWaves(vec2 p){vec3 result=vec3(0.);'+
 waves.map(([a,b,f,h,phase])=>'{vec2 k=vec2('+a+','+b+');float theta=dot(p,k)-'+f+'*waveTime+'+phase.toFixed(2)+';result+='+h+'*vec3(sin(theta),k*cos(theta));}').join('')+
 'return result*waveSize;}\n';
