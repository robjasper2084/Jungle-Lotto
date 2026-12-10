export const warmupBindingMethods: readonly string[];
export function createWarmupBindingEvidence(gl:WebGL2RenderingContext):{
 observe(name:string,args:unknown[],phase:string,draw:unknown):void;
 report(resolveTexture?:(handle:object)=>unknown):unknown;
};
export function findWarmupTextureOwners(scene:unknown,properties:unknown,handle:object):unknown[];
