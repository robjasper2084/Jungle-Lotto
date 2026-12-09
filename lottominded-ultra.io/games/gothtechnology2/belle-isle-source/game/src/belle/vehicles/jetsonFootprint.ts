// Local metres from jetson-one.glb. Front faces +Z.
export const JETSON_SCALE=1.4;
export const JETSON_PAD_POSITIONS=[[-.32,.54],[.32,.54],[-.32,-.43],[.32,-.43]] as const;
// Rounded up from the furthest guard corners (±1.3321 X, ±1.4071 Z).
// A heading-independent sweep protects the rotors during yaw and strafe.
export const JETSON_RADIUS=2*JETSON_SCALE;
export const JETSON_EXIT_DISTANCE=JETSON_RADIUS+.6;
export const JETSON_TOP=2.35;
export const isJetson=(id:string)=>id==='jetson'||id==='jetson:maverick';
