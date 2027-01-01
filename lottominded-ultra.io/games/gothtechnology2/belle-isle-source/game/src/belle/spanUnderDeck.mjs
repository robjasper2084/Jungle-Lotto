import * as T from 'three';
import {sameStillAtmosphere} from './atmosphereProgramIdentity.ts';

const length=Math.hypot(338.97,612.26),u=338.97/length,v=612.26/length;
const along=(x,z)=>(x-94.62)*u+(z-161.41)*v;
const across=(x,z)=>(x-94.62)*v-(z-161.41)*u;
const grade=s=>6+4*Math.sin(s*Math.PI/length);
const identity=new T.Matrix4();

// Validate the actual mirror index, before considering any omissions. The
// underside consists of 234 abutting quads. Even a hairline gap disqualifies it.
function sealed(xyz,index){
 if(xyz.length!==85024*3||index.length!==47664*3)return false;
 for(let i=0;i<index.length;i++)if(index[i]>=85024)return false;
 const same=(a,b)=>xyz[a]===xyz[b]&&xyz[a+1]===xyz[b+1]&&xyz[a+2]===xyz[b+2];
 for(let j=0;j<234;j++){
  const start=(39242+12*j)*3;
  const at=k=>3*index[start+k];
  if(!same(at(0),at(3))||!same(at(2),at(4))||j&&(!same(at(1),at(-36))||!same(at(2),at(-31))))return false;
  for(let k=0;k<6;k++){
   const i=at(k),x=xyz[i],z=xyz[i+2],s=along(x,z);
   const expected=Math.min(length,3*(j+Number(k===0||k===3||k===5)));
   if(!(Math.abs(s-expected)<.0001&&Math.abs(across(x,z)-(k===0||k===1||k===3?-13:13))<.0001&&
        Math.abs(xyz[i+1]-grade(s)+.4)<.00001))return false;
  }
 }
 return true;
}
function above(xyz,index){
 // Bound each triangle, not just its vertices. Over a 3.021 m chord
 // max |grade''| * span² / 8 is less than 0.0001 m.
 if(!index.length||index.length%3||xyz.length%3||xyz.length>340000)return false;
 const at=new Float64Array(xyz.length/3);
 for(let j=0;j<at.length;j++){
  const x=xyz[3*j],y=xyz[3*j+1],z=xyz[3*j+2],s=at[j]=along(x,z),delta=y-grade(s);
  if(!(s>=-.891&&s<=length+.011&&Math.abs(across(x,z))<=12.461&&delta>=-.0055&&delta<=7.4515))return false;
 }
 for(let j=0;j<index.length;j+=3){
  const a=at[index[j]],b=at[index[j+1]],c=at[index[j+2]];
  if(!(Math.max(a,b,c)-Math.min(a,b,c)<=3.021))return false;
 }
 return true;
}
function rigid(mesh,base,scene){
 const {geometry:g,material:m,onBeforeRender:before,onAfterRender:after}=mesh;
 const pos=g.attributes.position,order=g.index;
 if(mesh.constructor!==T.Mesh||!order||!(pos?.array instanceof Float32Array)||
    !(order.array instanceof Uint16Array||order.array instanceof Uint32Array)||
    before===T.Object3D.prototype.onBeforeRender||after===T.Object3D.prototype.onAfterRender||
    m.constructor!==T.MeshStandardMaterial||!sameStillAtmosphere(m.onBeforeCompile,base.onBeforeCompile))return;
 const xyz=pos.array,indices=order.array,pv=pos.version,iv=order.version;
 const compile=m.onBeforeCompile,key=m.customProgramCacheKey,version=m.version;
 // A missing or truncated active vertex attribute can invalidate the
 // entire indexed limestone draw, including its otherwise valid underside.
 const attributes=[];
 if(m===base){
  for(const [name,size] of [['normal',3],['uv',2]]){
   const attr=g.attributes[name];
   if(!attr?.isBufferAttribute||attr.itemSize!==size||attr.count!==pos.count||!(attr.array instanceof Float32Array))return;
   const {array,version}=attr;
   attributes.push(()=>g.attributes[name]===attr&&attr.array===array&&attr.version===version&&
    attr.count===pos.count&&attr.itemSize===size&&array.length===pos.count*size);
  }
 }
 const verify=m===base?sealed:above;
 if(!verify(xyz,indices))return;
 if(!g.boundingSphere)g.computeBoundingSphere();
 const sphere=g.boundingSphere?.clone();
 if(!sphere||!(sphere.radius>0&&Number.isFinite(sphere.radius)))return;
 return ()=>mesh.parent===scene&&mesh.visible&&mesh.layers.mask===1&&!mesh.children.length&&
  mesh.matrix.equals(identity)&&mesh.matrixWorld.equals(identity)&&!mesh.matrixAutoUpdate&&
  mesh.boundingSphere===undefined&&g.boundingSphere?.equals(sphere)&&
  mesh.geometry===g&&mesh.material===m&&mesh.onBeforeRender===before&&mesh.onAfterRender===after&&
  attributes.every(check=>check())&&pos.count*3===xyz.length&&order.count===indices.length&&
  g.attributes.position===pos&&pos.itemSize===3&&!pos.normalized&&pos.array===xyz&&pos.version===pv&&
  g.index===order&&order.itemSize===1&&!order.normalized&&order.array===indices&&order.version===iv&&
  !g.groups.length&&!g.morphAttributes.position&&g.drawRange.start===0&&g.drawRange.count===Infinity&&
  m.version===version&&Object.keys(m.defines).length===1&&m.defines.STANDARD===''&&
  m.onBeforeCompile===compile&&m.customProgramCacheKey===key&&m.onBeforeRender===T.Material.prototype.onBeforeRender&&
  m.visible&&m.side===T.DoubleSide&&m.depthWrite&&m.depthTest&&m.depthFunc===T.LessEqualDepth&&m.colorWrite&&
  !m.polygonOffset&&!m.stencilWrite&&!m.transparent&&!m.wireframe&&!m.alphaTest&&!m.alphaHash&&!m.alphaToCoverage&&
  !m.displacementMap&&!m.clippingPlanes?.length&&m.blending===T.NormalBlending&&m.precision===null;
}
function matches(a,b){
 for(let i=0;i<16;i++)if(!(Math.abs(a.elements[i]-b.elements[i])<1e-7))return false;
 return true;
}
// Use the actual reflected projection. Require a conventional 60° landscape
// view with every ray heading up the span and r185's water clipping plane.
function crossing(camera,scratch,start){
 if(camera.constructor!==T.PerspectiveCamera||camera.parent||camera.layers.mask!==1||camera.reversedDepth||
    camera.scale.x!==1||camera.scale.y!==1||camera.scale.z!==1||!(Math.abs(camera.quaternion.lengthSq()-1)<1e-8))return false;
 const world=camera.matrixWorld,w=world.elements,h=-w[13],s=along(w[12],w[14]);
 if(!(s>=start&&s<=675&&Math.abs(across(w[12],w[14]))<=6&&h>=9&&h<=15))return false;
 if(!matches(world,scratch.compose(camera.position,camera.quaternion,camera.scale))||
    !matches(identity,scratch.multiplyMatrices(world,camera.matrixWorldInverse)))return false;
 const px=Math.sqrt(3)/1.6,py=Math.sqrt(3),b=-w[9]+Math.abs(w[1])/px+Math.abs(w[5])/py-h/22000;
 const axial=i=>w[i]*u+w[i+2]*v;
 if(!(b>=.84&&b<=.91&&-axial(8)-Math.abs(axial(0))/px-Math.abs(axial(4))/py>=.6))return false;
 return matches(camera.projectionMatrix,scratch.set(px,0,0,0,0,py,0,0,2*w[1]/b,2*w[5]/b,2*w[9]/b+.9999,-2*h/b,0,0,-1,0));
}

// Only the desktop prelink owner calls this. Everything here belongs to the
// private reflector scene, never to the visible bridge or a shadow pass.
export function prepareUnderDeck(scene,owner,finishes,getTarget){
 const deck=finishes.get('MacArthur_Higgsfield_•_warm_limestone')?.mesh;
 const upper=['MacArthur_MacArthur_galvanized_crash_barrier','MacArthur_MacArthur_sidewalk_expansion_joints',
  'MacArthur_Painted_steel_glazing_bars','MacArthur_Patinated_bronze'].map(name=>finishes.get(name)?.mesh);
 if(!deck||upper.some(o=>!o)||T.REVISION!=='185'||
    scene.onBeforeRender!==T.Object3D.prototype.onBeforeRender||scene.onAfterRender!==T.Object3D.prototype.onAfterRender||
    typeof owner.getCurrentViewport!=='function'||typeof owner.getContext!=='function')return;
 // Opposite full subpixel steps must move a ray by <.143 m in total.
 // Four bits at 1536 gives the same bound as five at 768. At four
 // bits and 768 restrict the farthest possible point to <273 m.
 let bits;
 try{const gl=owner.getContext();bits=gl.getParameter(gl.SUBPIXEL_BITS);}catch{return;}
 if(!Number.isInteger(bits)||bits<4)return;
 const checks=[deck,...upper].map(o=>rigid(o,deck.material,scene));
 if(checks.some(check=>!check))return;
 const scratch=new T.Matrix4(),viewport=new T.Vector4(),frustum=new T.Frustum();
 let hidden=false,valid=true;
 const disable=()=>{valid=false;};
 owner.domElement.addEventListener('webglcontextlost',disable,{once:true});
 for(const o of [deck,...upper]){
  o.geometry.addEventListener('dispose',disable);
  o.material.addEventListener('dispose',disable);
 }
 scene.onBeforeRender=function(renderer,root,camera,target){
  if(!valid||hidden||root!==scene||renderer!==owner||!target||target!==getTarget()||target!==renderer.getRenderTarget()||
     scene.overrideMaterial||scene.children.length!==8||renderer.xr.isPresenting||renderer.localClippingEnabled||
     renderer.clippingPlanes.length||!renderer.autoClear||renderer.autoClearDepth===false||renderer.autoClearColor===false||
     renderer.capabilities.precision!=='highp'||renderer.capabilities.logarithmicDepthBuffer||renderer.capabilities.reversedDepthBuffer||
     target.samples!==0||!target.depthBuffer||target.depthTexture||target.stencilBuffer||target.scissorTest||
     (target.width!==768&&target.width!==1536)||target.height!==target.width/2||
     target.viewport.x!==0||target.viewport.y!==0||target.viewport.z!==target.width||target.viewport.w!==target.height||
     !renderer.getCurrentViewport(viewport).equals(target.viewport)||
     !crossing(camera,scratch,bits<5&&target.width===768?430:110)||!checks.every(check=>check())||
     !frustum.setFromProjectionMatrix(scratch.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)).intersectsObject(deck))return;
  // The reflected eye is below the sealed deck. At 99.5% of the way to
  // any upper triangle, the ray is already above it. Even with 0.16 m
  // raster allowance the margin is .393-.005*(16.63+15)-1.018*.16 > .071 m.
  // The sheet lies inside both edges and wins depth before the upper finish.
  hidden=true;
  for(const o of upper)o.visible=false;
 };
 // Also called in the capture's finally when a draw fails before onAfterRender.
 const restore=()=>{
  if(!hidden)return;
  for(const o of upper)o.visible=true;
  hidden=false;
 };
 scene.onAfterRender=restore;
 return restore;
}
