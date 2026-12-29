/** Render-only live sky profile. Reuse the caller-owned sample; no assets or passes.
 * Solar and lunar inputs are normalized geographic directions (Y = up).
 * The existing clock supplies topocentric moon direction and illumination.
 */
export type LiveAtmosphereProfile={daylight:number;night:number;solarIntensity:number;lunarIntensity:number;hazeDensity:number};
const clamp=(n:number,a:number,b:number)=>Math.max(a,Math.min(b,Number.isFinite(n)?n:a));
const smooth=(a:number,b:number,n:number)=>{const t=clamp((n-a)/(b-a),0,1);return t*t*(3-2*t);};
export function sampleLiveAtmosphere(solarY:number,lunarY:number,overcast:number,out:LiveAtmosphereProfile,illumination=1):LiveAtmosphereProfile{
 const sun=clamp(solarY,-1,1),moon=clamp(lunarY,-1,1),cloud=clamp(overcast,0,1);
 const day=smooth(-.08,.20,sun),night=1-smooth(-.22,.04,sun);
 out.daylight=day;out.night=night;
 // A single directional light can change direction at the horizon only when
 // its intensity is zero. Keep ambient fill during the handoff, not two shadows.
 out.solarIntensity=(.10+2.3*day*(1-cloud*.58)*smooth(-.01,.20,sun))*smooth(0,.045,sun);
 out.lunarIntensity=.72*night*(1-cloud*.45)*smooth(0,.12,-sun)*smooth(0,.14,moon)*clamp(illumination,0,1);
 // Small twilight-only haze boost: keep the original road/skyline visibility
 // envelope. Explicit weather fog can still exceed this artistic baseline.
 const twilight=1-smooth(.035,.23,Math.abs(sun));
 out.hazeDensity=.00020+cloud*.000045-night*.00002+twilight*.000008*(1-cloud);
 return out;
}
