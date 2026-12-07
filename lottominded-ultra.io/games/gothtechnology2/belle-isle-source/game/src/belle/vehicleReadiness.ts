/** Explicit startup/mount failure codes; no rendering or scheduling policy. */
export type VehicleReadinessCode='RESOURCE_NOT_READY'|'RESOURCE_TIMEOUT'|'SHADER_COMPILATION_FAILED'|'SHADER_PREPARATION_TIMEOUT'|'SHADER_PROGRAM_NOT_READY'|'GPU_CONTEXT_LOST'|'GPU_FENCE_TIMEOUT'|'GPU_FENCE_FAILED'|'MOUNT_BLOCKED'|'MOUNT_FAILED';
export class VehicleReadinessError extends Error {
 readonly code:VehicleReadinessCode;
 readonly cause?:unknown;
 constructor(code:VehicleReadinessCode,message:string,cause?:unknown){
  super(message);this.code=code;this.cause=cause;
  this.name=code.startsWith('SHADER_')?'ShaderCompilationException':code==='GPU_FENCE_TIMEOUT'?'GpuDriverTimeoutException':code.startsWith('GPU_')?'GpuReadinessException':code.startsWith('RESOURCE_')?'ResourceNotReadyException':'VehicleMountException';
 }
}
export function vehicleReadinessError(error:unknown,code:VehicleReadinessCode):Error{
 if(error instanceof VehicleReadinessError||(error instanceof Error&&error.name==='AbortError'))return error;
 return new VehicleReadinessError(code,error instanceof Error?error.message:String(error),error);
}
export function vehicleFailure(error:unknown){
 return {code:error instanceof VehicleReadinessError?error.code:error instanceof Error&&error.name==='AbortError'?'MOUNT_CANCELLED':'MOUNT_FAILED',
  name:error instanceof Error?error.name:'Error',message:(error instanceof Error?error.message:String(error)).slice(0,512)};
}
