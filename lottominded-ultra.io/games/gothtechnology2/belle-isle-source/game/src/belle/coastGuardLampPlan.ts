import layout from './coastGuardLayout.json' with {type:'json'};
/** Authored station furniture, not surveyed lamp locations.
 * The eastern lamp formerly at [32,14] fell 3.21 m outside dry land.
 * Move only that lamp inside the mapped perimeter, keeping the other three.
 */
const locals=[[-35,-36],[18,-24],[-22,15],[30,9.5]] as const;
const c=Math.cos(layout.yaw),s=Math.sin(layout.yaw);
export const coastGuardLampPlan=locals.map((local,i)=>({
 local,x:layout.center[0]+local[0]*c+local[1]*s,
 z:layout.center[1]-local[0]*s+local[1]*c,
 bottom:2,top:8,radius:Math.SQRT2*.06,kind:'lamp' as const,repaired:i===3
}));
