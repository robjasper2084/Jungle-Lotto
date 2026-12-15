// Match the release commit of the vehicle models and the local preview reel.
export const hullArt=file=>(import.meta.env?.VITE_REEL_BASE??'./src/belle/loadingShots/')+'hulls/'+file;
