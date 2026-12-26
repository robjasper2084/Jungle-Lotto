import type {BufferGeometry,Material,Object3D,Scene,Texture,WebGLRenderTarget} from 'three';

type Resource={dispose:()=>void};
type Drawable=Object3D&{
 geometry?:BufferGeometry;material?:Material|Material[];
 isInstancedMesh?:boolean;isBatchedMesh?:boolean;dispose?:()=>void;
 skeleton?:{boneTexture?:Texture|null};
 shadow?:{map?:WebGLRenderTarget|null;mapPass?:WebGLRenderTarget|null};
};

// Three's renderer.dispose() drops renderer caches. Scene-owned resources
// have separate dispose events. Issue those deletes while WebKit still owns
// the context, once per shared resource and only on permanent retirement.
export function retireIsland(scene:Scene){
 const resources=new Set<Resource>();
 const add=(r?:Resource|null)=>{if(r)resources.add(r);};
 function texture(x:unknown){
  if((x as Texture|undefined)?.isTexture)add(x as Texture);
 }
 function material(m:Material){
  if(resources.has(m))return;
  add(m);
  for(const value of Object.values(m))texture(value);
  const uniforms=(m as Material&{uniforms?:Record<string,{value:unknown}>}).uniforms;
  if(uniforms)for(const u of Object.values(uniforms)){
   const value=u?.value;
   if(Array.isArray(value))value.forEach(texture);
   else texture(value);
  }
 }
 texture(scene.background);texture(scene.environment);
 scene.traverse((o:Drawable)=>{
  if((o.isInstancedMesh||o.isBatchedMesh)&&o.dispose)add(o as Drawable&Resource);
  add(o.geometry);add(o.skeleton?.boneTexture);
  add(o.shadow?.map);add(o.shadow?.mapPass);
  if(Array.isArray(o.material))o.material.forEach(material);
  else if(o.material)material(o.material);
 });
 // A third-party listener on one model must not strand the other models.
 for(const resource of resources)try{resource.dispose();}catch{/* Leaving the document. */}
}