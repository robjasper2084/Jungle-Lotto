/** Per-renderer shared material-quality uniform. Changing quality does not
 * walk the world, clone materials, upload textures, or invalidate programs.
 * The same object is bound by deferred assets and recompiled shader variants. */
const states=new WeakMap<object,{value:number}>();
const disabled=Object.freeze({value:0});
export function ultraSurfaceUniform(renderer:object|null|undefined):{value:number}{
 if(!renderer)return disabled;
 let state=states.get(renderer);
 if(!state){state={value:0};states.set(renderer,state);}
 return state;
}
export function setUltraSurfaceQuality(renderer:object,enabled:boolean){
 const state=ultraSurfaceUniform(renderer),value=enabled?1:0;
 if(state.value!==value)state.value=value;
}
