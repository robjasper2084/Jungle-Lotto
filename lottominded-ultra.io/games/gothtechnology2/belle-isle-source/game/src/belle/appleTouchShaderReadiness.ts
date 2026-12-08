/** The iPad Apple GPU must expose the WebGL2 program and fence operations
 * used by the existing readiness path. No user-agent-only eligibility or
 * dependence on the optional parallel-compile extension. This predicate
 * is not physical-device certification. */
export function supportsAppleTouchShaderReadiness(ipad:boolean,coarsePointer:boolean,rendererName:string,gl:unknown){
 if(!ipad||!coarsePointer||rendererName!=='Apple GPU'||!gl||typeof gl!=='object')return false;
 const context=gl as Record<string,unknown>;
 return ['isContextLost','getExtension','getProgramParameter','flush','fenceSync','clientWaitSync','deleteSync']
  .every(name=>typeof context[name]==='function')
  &&['LINK_STATUS','SYNC_GPU_COMMANDS_COMPLETE','TIMEOUT_EXPIRED','ALREADY_SIGNALED','CONDITION_SATISFIED']
  .every(name=>typeof context[name]==='number');
}
