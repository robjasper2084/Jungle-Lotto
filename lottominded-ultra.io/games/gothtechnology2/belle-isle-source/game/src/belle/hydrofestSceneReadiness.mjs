// Starting a timed run while textures/programs are still being prepared would
// count startup work as gameplay. Every asset stage must settle first.
export function hydroSceneReady({initializing=false,preparing=false,waterfrontPending=false,sceneryPending=false}={}){
 return !initializing&&!preparing&&!waterfrontPending&&!sceneryPending;
}

export const HYDRO_CAMERA_LABELS=Object.freeze(['Chase view','Driver-eye view','Aerial view','Riverfront spectator','Skyline view']);

export function nextHydroCamera(current,hasFestival,synthetic){
 const available=synthetic?[0,1,2]:hasFestival?[0,1,2,3,4]:[0,1,2,4];
 const index=available.indexOf(current);
 return available[(index+1)%available.length];
}
