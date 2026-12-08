type Bridge={a:readonly [number,number];b:readonly [number,number]};
export type FlightPreparationStation={x:number;z:number;heading:number;clearance:number;reason:string};

/** Target only the measured Jefferson-to-island corridor. Coordinates come
 * from the native flight reports and Dec 8 production ride profile; these
 * are loading-screen views, never navigation, collision or LOD changes. */
export function flightRoutePreparationPlan(bridge:Bridge,start:{x:number;z:number}):FlightPreparationStation[]{
 const dx=bridge.b[0]-bridge.a[0],dz=bridge.b[1]-bridge.a[1],lengthSquared=dx*dx+dz*dz;
 if(!Number.isFinite(lengthSquared)||lengthSquared<=0||!Number.isFinite(start.x)||!Number.isFinite(start.z))return [];
 const along=Math.max(0,Math.min(1,((start.x-bridge.a[0])*dx+(start.z-bridge.a[1])*dz)/lengthSquared));
 const distance=Math.hypot(start.x-bridge.a[0]-dx*along,start.z-bridge.a[1]-dz*along);
 if(distance>320&&Math.hypot(start.x-485.22,start.z-872.39)>200)return [];
 const heading=Math.atan2(dx,dz);
 const floralHeading=Math.atan2(485.22451520209955-438.0032641166871,872.3949372291809-884.9422550392809);
 return [
  {x:421,z:628,heading,clearance:1.4,reason:'native flight approach'},
  {x:398.2663703470715,z:715.0722811412377,heading,clearance:1.4,reason:'Dec 8 bridge render submission'},
  {x:440.4800711500331,z:791.256959171575,heading,clearance:1.4,reason:'bridge landing'},
  {x:438.0032641166871,z:884.9422550392809,heading:floralHeading,clearance:1.4,reason:'Floral Clock west stall cluster'},
  {x:485.22451520209955,z:872.3949372291809,heading:floralHeading,clearance:1.4,reason:'Floral Clock east stall cluster'},
 ];
}
