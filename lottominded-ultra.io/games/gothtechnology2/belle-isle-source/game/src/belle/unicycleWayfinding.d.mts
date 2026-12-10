export type UnicycleNavEdge={to:number;length:number;mode:'road'|'trail'|'connector';width:number};
export type UnicycleNavNode={id:number;x:number;z:number;edges:UnicycleNavEdge[]};
export type UnicycleNavGraph={nodes:UnicycleNavNode[];roadVertices:number;trailVertices:number;hybridVertices:number;connectors:number;sectors:number[]};
export type UnicyclePose={x:number;y:number;z:number;heading:number;speed:number;lean:number;shoulder:number;mode:'road'|'trail';state:string;blend:'Cycling_Balance';yielding:boolean;vehicleWithin5m:boolean;layer:'micro-mobility'};
export type UnicycleVehicle={pose?:{x:number;z:number};x?:number;z?:number;kind?:string};
export const UNICYCLE_YIELD_RADIUS:number;
export const UNICYCLE_SPAWN_CLEARANCE:number;
export const UNICYCLE_COLLISION_LAYER:'micro-mobility';
export function buildUnicycleGraph(map:{roads?:readonly any[];island?:readonly number[][]}):UnicycleNavGraph;
type UnicycleTerrain={land(x:number,z:number):boolean;obstructed(x:number,z:number,margin?:number):unknown;height(x:number,z:number):number};
export function createUnicycleExplorer(graph:UnicycleNavGraph,options?:{seed?:number}):{
 pose:UnicyclePose;
 start(x:number,z:number,options?:{minimumClearance?:number;terrain?:UnicycleTerrain|null}):boolean;
 step(dt:number,vehicles?:UnicycleVehicle[],terrain?:{
  land(x:number,z:number):boolean;obstructed(x:number,z:number,margin?:number):unknown;height(x:number,z:number):number;
 }|null):UnicyclePose;
 readonly diagnostics:{started:boolean;state:string;mode:'road'|'trail';blend:string;speed:number;
 vehicleWithin5m:boolean;shoulder:number;transitions:number;sectorVisits:number;distanceMetres:number;roadVertices:number;trailVertices:number;hybridVertices:number;connectors:number};
};
