/** Overlap independent CPU-side asset loads only. Starting early must not
 * publish anything to the live scene, upload textures or bypass a failure.
 * Release our reference as soon as the scene builder claims its asset. */
export function stageRequiredScenery<T>(enabled:boolean,load:()=>Promise<T>){
 let pending=enabled?load().then(value=>({value}),error=>({error})):undefined;
 return async():Promise<T>=>{
  const request=pending;
  pending=undefined;
  if(!request)return load();
  const result=await request;
  if('error' in result)throw result.error;
  return result.value;
 };
}
