import type {PerspectiveCamera,Scene,WebGLRenderer} from 'three';

// r185 sets up a single set of view-space light records in renderScene.
// Switching material programs marks these records dirty again. Remember a
// successful walk on each *program's own* structured uniform for this view.
// Samplers, textures, matrices and custom shader uniforms never qualify.
const blocks=['directionalLights','directionalLightShadows','pointLights','pointLightShadows',
 'spotLights','spotLightShadows','hemisphereLights','rectAreaLights'];
type Setter=(this:object,gl:unknown,value:unknown,textures:unknown)=>unknown;
type Block={id:string;seq:{seq:{type:number}[]}[];setValue:Setter};
export class TabletViewLights {
 private frame=-1;
 private view=0;
 private slots=new Map<WeakRef<Block>,WeakRef<Setter>>();
 private renderer:WebGLRenderer;
 private scene:Scene;
 private camera:PerspectiveCamera;
 constructor(renderer:WebGLRenderer,scene:Scene,camera:PerspectiveCamera){
  this.renderer=renderer;this.scene=scene;this.camera=camera;
 }
 render(){
  const {renderer,scene,camera}=this;
  this.view++;
  this.frame=!renderer.xr.isPresenting&&!renderer.getRenderTarget()&&!scene.overrideMaterial
   ?renderer.info.render.frame+1:-1;
  try{renderer.render(scene,camera);}
  finally{this.frame=-1;}
 }
 observe(map:Record<string,unknown>){
  for(const ref of this.slots.keys())if(!ref.deref())this.slots.delete(ref);
  for(const id of blocks){
   const node=map[id] as Block|undefined;
   if(!node||node.id!==id||!Array.isArray(node.seq)||!node.seq.length||
    Object.hasOwn(node,'setValue')||typeof node.setValue!=='function'||!Object.isExtensible(node))continue;
   // Accept only r185's built-in structured lists of scalar/vector leaves.
   if(!node.seq.every(item=>Array.isArray(item.seq)&&item.seq.every((leaf:{type:number})=>
    leaf.type===0x1406||leaf.type===0x8b50||leaf.type===0x8b51||leaf.type===0x8b52)))continue;
   const original=node.setValue,pass=this;
   let lastView=-1,lastValue:unknown,lastContext:unknown;
   const setter:Setter=function(gl,value,textures){
    const eligible=this===node&&pass.frame===pass.renderer.info.render.frame&&
     pass.frame>=0&&Array.isArray(value)&&pass.renderer.getRenderTarget()===null;
    const view=pass.view;
    if(eligible&&lastView===view&&value===lastValue&&gl===lastContext)return;
    lastView=-1;
    const result=original.call(this,gl,value,textures);
    if(eligible&&pass.view===view){lastView=view;lastValue=value;lastContext=gl;}
    return result;
   };
   Object.defineProperty(node,'setValue',{configurable:true,writable:true,value:setter});
   this.slots.set(new WeakRef(node),new WeakRef(setter));
  }
 }
 reset(){
  this.frame=-1;this.view++;
  for(const [ref,setter] of this.slots){
   const node=ref.deref();
   if(node&&node.setValue===setter.deref())Reflect.deleteProperty(node,'setValue');
  }
  this.slots.clear();
 }
}
