import * as T from 'three';

// A material can already have a cached program and uniform table. Reusing its
// key is safe only for the same atmosphere owner, whose bindings are unchanged.
// Key strings and unknown callbacks are never inspected.
type Identity={owner:object;wind:boolean};
const composed = new WeakMap<T.Material['onBeforeCompile'],Identity>();

export function hasAtmosphereProgram(compile:T.Material['onBeforeCompile'],owner:object):boolean {
 const identity=composed.get(compile);
 return identity?.owner===owner&&!identity.wind;
}

// Both callbacks must still belong to the same audited non-wind chain.
export function sameStillAtmosphere(a:T.Material['onBeforeCompile'],b:T.Material['onBeforeCompile']){
 const first=composed.get(a),second=composed.get(b);
 return !!first&&!!second&&!first.wind&&!second.wind&&first.owner===second.owner;
}

// The asphalt finish owns its source projection. Only the atmosphere
// and realistic surface decorators may carry it to a new callback.
const asphalt=new WeakSet<T.Material['onBeforeCompile']>();
export function registerAsphaltFinish(material:T.Material){asphalt.add(material.onBeforeCompile);}
export function inheritAsphaltFinish(material:T.Material,previous:T.Material['onBeforeCompile']){
 if(asphalt.has(previous))registerAsphaltFinish(material);
}
export function hasAsphaltFinish(compile:T.Material['onBeforeCompile']){return asphalt.has(compile);}

// A single non-wind atmosphere wrapper over Three's native shader does
// not move vertices. Do not infer this from a cache key or pass it to
// inherited wrappers, which may add their own position changes.
const staticAtmosphere=new WeakSet<T.Material['onBeforeCompile']>();
export function isStaticAtmosphereProgram(compile:T.Material['onBeforeCompile']){
 return staticAtmosphere.has(compile);
}

export function registerAtmosphereProgram(material:T.Material,owner:object,wind:boolean,previous:T.Material['onBeforeCompile']):void {
 if(!wind)inheritAsphaltFinish(material,previous);
 if(!wind&&previous===T.Material.prototype.onBeforeCompile)staticAtmosphere.add(material.onBeforeCompile);
 composed.set(material.onBeforeCompile,{owner,wind:wind||composed.get(previous)?.wind===true});
}

/** Call only after a known additive wrapper preserves its predecessor's shader. */
export function inheritAtmosphereProgram(material:T.Material,previous:T.Material['onBeforeCompile']):void {
 const identity=composed.get(previous);
 if(identity)composed.set(material.onBeforeCompile,identity);
}
