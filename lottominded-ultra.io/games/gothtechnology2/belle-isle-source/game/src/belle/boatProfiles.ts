export type BoatKind='offshore'|'hydroplane';
// Model origins in metres relative to sampled water. The simulation already
// adds pitch and planing lift. Keep each stern immersed at cruising speed.
export const hullWaterline:Record<BoatKind|'jetski',number>={hydroplane:-.19,offshore:-.079,jetski:-.048};
/** Research-informed game profiles, not a certified marine engineering model.
 * Reverse/brake are exploration assists. Engine output/turning/drag are modeled.
 * Physical reference sources are recorded in boat-provenance.json. */
export const BOAT_PROFILES={
 offshore:{name:'Offshore speedboat',asset:'speedboat.glb',length:8.2,beam:2.5,height:1.7,mass:2100,powerWatts:448000,maxThrust:10000,maxSpeed:44,idleRpm:600,maxRpm:6400,drag:6,turnRate:.50,planeStart:5,planeEnd:14},
 hydroplane:{name:'Unlimited hydroplane',asset:'hydroplane.glb',length:9.2,beam:4.2,height:2.4,mass:3062,powerWatts:2237100,maxThrust:31000,maxSpeed:90,idleRpm:0,maxRpm:16000,drag:4,turnRate:.34,planeStart:10,planeEnd:30}
} as const;
export const boatClamp=(n:number,a:number,b:number)=>Math.max(a,Math.min(b,Number.isFinite(n)?n:0));
// Original sport ski for the river preview. Dimensions match the Blender
// mesh. Thrust and drag are game tuning, with a 32.5 m/s speed ceiling.
export const JET_SKI_PROFILE={name:'Belle Isle 325 jet ski',asset:'jet-ski.glb',length:3.34,beam:1.24,height:1.22,mass:465,powerWatts:242000,maxThrust:4750,maxSpeed:32.5,idleRpm:1400,maxRpm:8250,drag:6,turnRate:1.02,planeStart:3,planeEnd:10} as const;
