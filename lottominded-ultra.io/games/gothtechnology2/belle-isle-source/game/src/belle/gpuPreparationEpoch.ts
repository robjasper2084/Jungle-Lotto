/** Readiness belongs to a renderer's current GPU lifetime, not just its JS identity. */
export type PreparationRenderer={domElement?:Pick<EventTarget,'addEventListener'>;getContext?:()=>{isContextLost?:()=>boolean}};
const lifetimes=new WeakMap<object,{current:AbortController}>();
export function preparationEpoch(renderer:PreparationRenderer):AbortSignal{
 let state=lifetimes.get(renderer);
 if(!state){
  const lifetime={current:new AbortController()};state=lifetime;lifetimes.set(renderer,lifetime);
  const lose=()=>lifetime.current.abort(Error('WebGL context lost during GPU preparation'));
  renderer.domElement?.addEventListener('webglcontextlost',lose);
  renderer.domElement?.addEventListener('webglcontextcreationerror',lose);
  renderer.domElement?.addEventListener('webglcontextrestored',()=>{
   lose();lifetime.current=new AbortController();
  });
 }
 if(renderer.getContext?.()?.isContextLost?.())state.current.abort(Error('WebGL context lost during GPU preparation'));
 return state.current.signal;
}
export function assertPreparationEpoch(renderer:PreparationRenderer,epoch:AbortSignal){
 const current=preparationEpoch(renderer);
 if(epoch.aborted)throw epoch.reason;
 if(current!==epoch||current.aborted)throw current.reason??Error('GPU preparation lifetime changed');
}
