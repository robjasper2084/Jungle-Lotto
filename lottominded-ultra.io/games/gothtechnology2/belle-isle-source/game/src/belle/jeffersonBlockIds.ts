import index from './jeffersonDistrict.json' with {type:'json'};
export const APPROACH_IDS:ReadonlySet<string>=new Set(index.records.map(row=>row.id));
// This OSM footprint describes the open canopy over the four fuel islands.
export const JEFFERSON_CANOPY_ID='631683676';
export const DISTRICT_EXTERIORS:ReadonlySet<string>=new Set([...APPROACH_IDS,JEFFERSON_CANOPY_ID]);
