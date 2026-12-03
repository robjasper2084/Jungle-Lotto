import * as T from 'three';

/** Small shared appearance choices; no URLs, textures or geometry cross the room. */
export const MARITIME_LIVERIES=['lottomind-2084','crimson','charcoal'] as const;
export type MaritimeLivery=typeof MARITIME_LIVERIES[number];
export type MaritimeAppearance={seed:number;wear:number;salt:number;livery:MaritimeLivery};
const unit=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=1;
export const maritimeSeed=(v:unknown):v is number=>typeof v==='number'&&Number.isInteger(v)&&v>=0&&v<=0xffffffff;

export function parseMaritimeAppearance(value:unknown):MaritimeAppearance|null{
 if(!value||typeof value!=='object'||Array.isArray(value))return null;
 const v=value as Record<string,unknown>;
 if(!maritimeSeed(v.seed)||!unit(v.wear)||!unit(v.salt)||!MARITIME_LIVERIES.includes(v.livery as MaritimeLivery))return null;
 return{seed:v.seed,wear:v.wear,salt:v.salt,livery:v.livery as MaritimeLivery};
}

/** Stable integer mixing avoids per-client random streams or texture downloads. */
export function maritimeUnit(seed:number,salt=0):number{
 let n=(seed^salt)>>>0;n=Math.imul(n^(n>>>16),0x7feb352d);n=Math.imul(n^(n>>>15),0x846ca68b);
 return((n^(n>>>16))>>>0)/0xffffffff;
}
const tint:Record<MaritimeLivery,[number,number,number]>={
 'lottomind-2084':[1,1,1],crimson:[1.025,.94,.96],charcoal:[.91,.94,.97],
};
const clamp=(v:number)=>Math.max(0,Math.min(1,v));
const hullMaterial=(name:string)=>/^(?:2084 (?:crimson marine paint|matte carbon fiber|red accent paint)|Hydro (?:graphite composite|racing red)|Graphite clearcoat|Vermilion marine paint)$/i.test(name);
const excludedPart=(name:string)=>/decal|sponsor|marking|letter|nav_|screen|display|rider|pilot|upholstery|helm/i.test(name);
type Surface={original:T.MeshStandardMaterial;owned:T.MeshStandardMaterial;grain:number};
type Binding={mesh:T.Mesh;original:T.Material|T.Material[];owned:T.Material|T.Material[]};

/** Changes only owned hull material parameters, then restores the exact originals. */
export class MaritimeHullAppearance{
 private surfaces:Surface[]=[];
 private bindings:Binding[]=[];
 private signature='';
 private root:T.Object3D;
 constructor(root:T.Object3D){this.root=root;}
 get materialCount(){return this.surfaces.length;}

 set(value:MaritimeAppearance|null):void{this.apply(value,false);}
 /** Local cosmetics only. Shared-room packets keep their existing color math. */
 setLocal(value:MaritimeAppearance|null):void{this.apply(value,true);}
 private apply(value:MaritimeAppearance|null,local:boolean):void{
  const appearance=parseMaritimeAppearance(value);
  if(!appearance){this.restore();return;}
  const signature=(local?'local:':'shared:')+JSON.stringify(appearance);if(signature===this.signature)return;
  if(!this.bindings.length)this.capture();
  for(const surface of this.surfaces){
   const {original,owned}=surface,grain=.85+.15*maritimeUnit(appearance.seed,surface.grain);
   const wear=appearance.wear*grain,salt=appearance.salt*grain,rgb=tint[appearance.livery];
   owned.color.copy(original.color);
   // Make local presets visually distinct without recoloring sponsor decals, glass,
   // cockpit, or authored red accent trim. All existing texture maps stay attached.
   if(local&&!/accent/i.test(original.name)){
    const carbon=/carbon|graphite/i.test(original.name);
    if(appearance.livery==='crimson')owned.color.lerp(new T.Color(carbon?0x18232c:0xb80b1c),carbon?.28:.50);
    else if(appearance.livery==='charcoal')owned.color.lerp(new T.Color(carbon?0x111a23:0x303b46),carbon?.45:.78);
   }
   owned.color.r*=rgb[0]*(1-.055*wear);owned.color.g*=rgb[1]*(1-.055*wear);owned.color.b*=rgb[2]*(1-.055*wear);
   // A subtle desaturated deposit retains the authored red/black palette and maps.
   const deposit=salt*.045;
   owned.color.r+=(.64-owned.color.r)*deposit;owned.color.g+=(.66-owned.color.g)*deposit;owned.color.b+=(.63-owned.color.b)*deposit;
   owned.roughness=clamp(original.roughness+.23*wear+.12*salt);
   owned.metalness=clamp(original.metalness*(1-.18*wear-.12*salt));
  }
  this.signature=signature;
 }

 private capture(){
  const copies=new Map<T.MeshStandardMaterial,Surface>();
  this.root.traverse(object=>{
   if(!(object instanceof T.Mesh)||excludedPart(object.name))return;
   const original=object.material as T.Material|T.Material[],materials=Array.isArray(original)?original:[original];
   let changed=false;
   const updated=materials.map(material=>{
    if(!(material instanceof T.MeshStandardMaterial)||!hullMaterial(material.name))return material;
    let surface=copies.get(material);
    if(!surface){
     const owned=material.clone();
     // Three's clone copies parameters/maps, but custom shader callbacks need explicit ownership.
     owned.onBeforeCompile=material.onBeforeCompile;owned.customProgramCacheKey=material.customProgramCacheKey;
     let grain=2166136261;for(const character of material.name)grain=Math.imul(grain^character.charCodeAt(0),16777619);
     surface={original:material,owned,grain:grain>>>0};copies.set(material,surface);this.surfaces.push(surface);
    }
    changed=true;return surface.owned;
   });
   if(changed){const owned=Array.isArray(original)?updated:updated[0];object.material=owned;this.bindings.push({mesh:object,original,owned});}
  });
 }

 private restore(){
  for(const binding of this.bindings)if(binding.mesh.material===binding.owned)binding.mesh.material=binding.original;
  for(const surface of this.surfaces)surface.owned.dispose();
  this.bindings=[];this.surfaces=[];this.signature='';
 }
 dispose(){this.restore();}
}
