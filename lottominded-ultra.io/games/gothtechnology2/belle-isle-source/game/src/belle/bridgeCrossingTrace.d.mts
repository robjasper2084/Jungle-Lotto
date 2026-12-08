import type {RenderSubmissionFrame} from './renderSubmissionDiagnostics.ts';
export interface BridgeTraceGeometry {a:readonly number[];b:readonly number[];width:number;}
export interface BridgeTraceFrame {sample:number;elapsedMs:number;frameMs:number;x:number;z:number;times:readonly number[];draws:number;triangles:number;textures:number;geometries:number;submission?:RenderSubmissionFrame;}
export class BridgeCrossingTrace {
 constructor(bridge:BridgeTraceGeometry,limit?:number);
 interrupt(reason?:string):void;
 record(frame:BridgeTraceFrame):void;
 report():unknown;
}
