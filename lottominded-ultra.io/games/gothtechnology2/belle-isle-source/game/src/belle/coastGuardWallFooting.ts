import type {ParkFacilities} from './facilityPlan.ts';
/** Only the mapped Coast Guard basin wall receives an embedded visual footing.
 * Original collision begins at 1.90 m; tested rendered bank support is higher.
 * Preserve all original collision source and wall positions/top elevations.
 */
export function coastGuardWallFooting(fence:ParkFacilities['fences'][number]){
 return fence.id==='1115181548'&&fence.style==='stone'?{bottom:1.8,top:2+fence.height}:undefined;
}
