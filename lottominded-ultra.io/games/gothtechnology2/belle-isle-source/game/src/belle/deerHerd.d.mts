import type * as Three from 'three';
export declare function makeHerd(w:{T:typeof Three;scene:Three.Scene;terrain:{flightSolids?:import("./flightCollision.ts").FlightSolids;height(x:number,z:number):number};mergeGeometries:typeof import('three/addons/utils/BufferGeometryUtils.js').mergeGeometries}):{group:Three.Group;pose(t:number,distance?:number):void};
export declare function prepareHerd(w:Parameters<typeof makeHerd>[0]):Promise<ReturnType<typeof makeHerd>>;
