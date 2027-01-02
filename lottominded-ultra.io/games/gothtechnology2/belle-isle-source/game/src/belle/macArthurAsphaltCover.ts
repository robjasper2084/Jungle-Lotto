import * as T from 'three';
import {approachScissor} from './detroitRiverApproach.ts';

type Axis={a:readonly number[];b:readonly number[]};

export const bridgeRoadKey='world-asphalt-weather-v6-art-mood|belle-pbr-v1|belle-height-fog-clouds-v2|belle-local-weather-v1-higgsfield-surface-v5';

/** The bridge's indexed 20 m asphalt ribbon is 45 mm above the parallel
 * concrete strip. The latter has already passed masonryIndex validation.
 * Check every road triangle and record immutable inputs just once. */
export function roadCover(owner:T.WebGLRenderer,scene:T.Scene,road:T.Mesh,axis:Axis,plain:(m:T.MeshStandardMaterial)=>boolean){
 const g=road.geometry,p=g.attributes.position,index=g.index,m=road.material;
 if(road.constructor!==T.Mesh||!(m instanceof T.MeshStandardMaterial)||m.constructor!==T.MeshStandardMaterial||
    !owner.properties?.get||!owner.getScissor||!owner.setScissor||!owner.setScissorTest||!owner.getPixelRatio||
    !(p instanceof T.BufferAttribute)||p.count!==302||!(p.array instanceof Float32Array)||
    !index||index.count!==900||!(index.array instanceof Uint16Array))return;
 const rows=approachScissor(axis,9.5);
 if(!rows)return;
 const [x,z]=axis.a,dx=axis.b[0]-x,dz=axis.b[1]-z,length=Math.hypot(dx,dz);
 const vertices=p.array,order=index.array,pv=p.version,iv=index.version;
 const quad=[0,2,1,2,3,1];
 for(let i=0;i<order.length;i++)if(order[i]!==2*Math.floor(i/6)+quad[i%6])return;
 for(let i=0;i<302;i++){
  const t=(i>>1)/150,k=(i%2?10:-10)/length;
  if(!(Math.abs(p.getX(i)-(x+t*dx+k*dz))<.0002&&Math.abs(p.getZ(i)-(z+t*dz-k*dx))<.0002&&
       Math.abs(p.getY(i)-(6.06+4*Math.sin(Math.PI*t)))<.0002))return;
 }
 const version=m.version;
 const compile=m.onBeforeCompile,key=m.customProgramCacheKey,identity=new T.Matrix4(),saved=new T.Vector4();
 if(key.call(m)!==bridgeRoadKey+'-macarthur-deck-depth-v1')return;
 let live=true;
 function stop(){live=false;}
 g.addEventListener('dispose',stop);
 m.addEventListener('dispose',stop);
 // Caller checks plain opaque raster state, original callbacks, current
 // viewport, transform, 24-bit depth and the complete replay receipt.
 return (camera:T.PerspectiveCamera,width:number,height:number,submit:()=>void)=>{
  const props=owner.properties.get(m) as {__version?:number;currentProgram?:{program?:WebGLProgram;diagnostics?:{runnable:boolean}}};
  if(live&&m.version===version&&props.__version===version&&props.currentProgram?.program&&
     props.currentProgram.diagnostics?.runnable!==false&&plain(m)&&m.defines?.STANDARD===''&&Object.keys(m.defines).length===1&&
     m.onBeforeRender===T.Material.prototype.onBeforeRender&&road.onBeforeRender===T.Object3D.prototype.onBeforeRender&&
     road.parent===scene&&road.visible&&road.layers.test(camera.layers)&&road.geometry===g&&road.material===m&&
     road.matrixWorld.equals(identity)&&!road.morphTargetInfluences&&m.onBeforeCompile===compile&&m.customProgramCacheKey===key&&
     (!m.precision||m.precision==='highp')&&g.attributes.position===p&&g.index===index&&
     p.array===vertices&&p.version===pv&&p.itemSize===3&&!p.normalized&&index.array===order&&
     index.version===iv&&index.itemSize===1&&!index.normalized&&!g.morphAttributes.position&&!g.groups.length&&
     g.drawRange.start===0&&g.drawRange.count===Infinity){
   const cut=rows(camera,width,height,true),ratio=owner.getPixelRatio();
   if(cut&&ratio>=1&&ratio<=2){
    owner.getScissor(saved);
    try{
     owner.setScissor(0,cut/ratio,width/ratio,(height-cut)/ratio);
     owner.setScissorTest(true);
     return submit();
    }finally{owner.setScissorTest(false);owner.setScissor(saved);}
   }
  }
  return submit();
 };
}
