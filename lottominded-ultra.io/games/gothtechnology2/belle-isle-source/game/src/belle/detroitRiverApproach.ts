import * as T from 'three';
import {hasDeckDepth} from './macArthurMasonry.ts';
import {sameStillAtmosphere} from './atmosphereProgramIdentity.ts';

type Axis={a:readonly number[];b:readonly number[]};
const waveProgram='river-reactive-water-multiscale-ring-v14-bridge/belle-optics-1/river/detroit-river-swell-v2'+
 '-beach-depth-v2-opaque-2-detroit-dry|local-weather-water-v1-river|belle-pbr-v1|belle-height-fog-clouds-v2'+
 '|belle-local-weather-v1-jefferson-local-shoal-holes-v1';

function basis(axis:Axis){
 const [x,z]=axis.a,dx=axis.b[0]-x,dz=axis.b[1]-z,length=Math.hypot(dx,dz);
 if(!(length>699&&length<701))return;
 return {x,z,u:dx/length,v:dz/length,length};
}
const grade=(s:number)=>{const t=(s+180)/180;return 2+4*t*t*(3-2*t);};

const descending=(d:number)=>{const t=d/110;return 6-4*t*t*(3-2*t);};

// Validate the continuous 26 m centre strip of the generated apron.
// Stop the island proof at row 26, before the clock hill changes its grade.
// The rest of the slope, including the exposed wings, is never assumed solid.
export function sealedApron(g:T.BufferGeometry,axis:Axis,island=false){
 const b=basis(axis),p=g.attributes.position,index=g.index;
 if(!b||!(p instanceof T.BufferAttribute)||!(p.array instanceof Float32Array)||p.count!==2333||
    !index||!(index.array instanceof Uint16Array)||index.count!==12714)return;
 const {x,z,u,v}=b,pos=p.array,order=index.array,pv=p.version,iv=index.version;
 for(let row=0;row<=(island?26:40);row++)for(let i=0;i<=12;i++){
  const k=row*53+i+20,s=island?b.length+row*2.75:-180+row*4.5,w=-13+i*26/12;
  if(!(Math.abs(p.getX(k)-(x+s*u+w*v))<.0001&&Math.abs(p.getZ(k)-(z+s*v-w*u))<.0001&&
       Math.abs(p.getY(k)-(island?descending(s-b.length):grade(s)))<.0001))return;
  if(!row||!i)continue;
  const j=((row-1)*52+i+19)*6;
  if(order[j]!==k||order[j+1]!==k-54||order[j+2]!==k-1||order[j+3]!==k||
     order[j+4]!==k-53||order[j+5]!==k-54)return;
 }
 return ()=>g.attributes.position===p&&p.array===pos&&p.version===pv&&p.itemSize===3&&!p.normalized&&
  g.index===index&&index.version===iv&&index.array===order&&!index.normalized&&index.itemSize===1&&
  g.drawRange.start===0&&g.drawRange.count===Infinity&&!g.groups.length&&!g.morphAttributes.position;
}

// Additional certificate for the two wings, used only after sealedApron
// succeeds and while its position/index receipt is still live. Every quad
// has the two upward-facing triangles. Ignore the independent end caps.
function wideApron(g:T.BufferGeometry,axis:Axis,island=false){
 const {x,z,u,v,length}=basis(axis)!,p=g.attributes.position,order=g.index!.array;
 const step=island?2.75:4.5;
 for(let row=0;row<=(island?26:40);row++)for(let i=0;i<=52;i++){
  const k=row*53+i,s=(island?length:-180)+row*step,y=p.getY(k);
  const w=i<=20?-38+i*1.25:i<=32?-13+(i-20)*26/12:13+(i-32)*1.25;
  if(!(Math.abs(p.getX(k)-(x+s*u+w*v))<.0001&&Math.abs(p.getZ(k)-(z+s*v-w*u))<.0001&&y>=2&&y<=6.5))return false;
  if(i&&Math.abs(y-p.getY(k-1))>.241*(i<=20||i>32?1.25:26/12))return false;
  if(row&&(Math.abs(y-p.getY(k-53))>.055*step||!island&&y<p.getY(k-53)))return false;
  if(!row||!i)continue;
  const j=((row-1)*52+i-1)*6;
  if(order[j]!==k||order[j+1]!==k-54||order[j+2]!==k-1||order[j+3]!==k||
     order[j+4]!==k-53||order[j+5]!==k-54)return false;
 }
 return true;
}

/** Every ray in the selected rectangle starts above the grade and crosses a
 * reference plane 12 cm below its local height. The grade rises in this
 * direction. The two metres below its minimum are never reached before
 * crossing the top. The near-water vertex waves reach at most 20 cm.
 * On the bridge a tilted plane bounds the descending deck too. Its
 * slope 0.019 exceeds 4π/699. On the island the slope 0.055 exceeds
 * 6/110. The 2.75 m chords deviate by at most 0.002 m. Even at the end
 * of the 71.5 m validated section the lower plane is over 1.9 m high.
 * The four corners suffice since each half-space test is linear in screen
 * coordinates after multiplying through by the positive downward slope. */
export function approachScissor(axis:Axis,halfWidth:9.5|12.5=12.5){
 const b=basis(axis);
 if(!b)return;
 const {x,z,u,v,length}=b,projection=new T.Matrix4(),inverse=new T.Matrix4();
 return (camera:T.PerspectiveCamera,width:number,height:number,bridge=false,lawn?: (x:number,z:number)=>boolean,island=false,wide=false)=>{
  if(camera.constructor!==T.PerspectiveCamera||camera.view?.enabled||camera.near!==.08||camera.far!==22000||
     camera.fov!==60||camera.zoom!==1||camera.filmOffset!==0||camera.reversedDepth||
     !(width>=900&&height>=900&&camera.aspect>=.8&&camera.aspect<=2&&Math.abs(width-height*camera.aspect)<=2))return 0;
  const m=camera.matrixWorld.elements,p=camera.projectionMatrix.elements;
  const s=(m[12]-x)*u+(m[14]-z)*v,w=(m[12]-x)*v-(m[14]-z)*u,h=m[13];
  const rise=h-(island?descending(s-length):bridge?6+4*Math.sin(Math.PI*s/length):grade(s));
  if(lawn?!(s>811&&s<866&&Math.abs(w)<8&&h>3.5&&h<6):
     island?!(s>length+1&&s<length+69&&Math.abs(w)<10&&rise>1.5&&rise<4):
     bridge?!(s>1&&s<b.length-1&&Math.abs(w)<6&&rise>1.5&&rise<3.5):
     !(s> -177&&s< -3&&Math.abs(w)<10&&rise>1.5&&rise<4))return 0;
  const y=.08*Math.tan(Math.PI/6),r=y*camera.aspect;
  projection.makePerspective(-r,r,y,-y,.08,22000);
  inverse.copy(camera.matrixWorld).invert();
  if(m[3]!==0||m[7]!==0||m[11]!==0||m[15]!==1||!(Math.abs(camera.matrixWorld.determinant()-1)<1e-8))return 0;
  for(let i=0;i<16;i++){
   if(!(Math.abs(p[i]-projection.elements[i])<1e-10&&Math.abs(inverse.elements[i]-camera.matrixWorldInverse.elements[i])<1e-7))return 0;
  }
  for(let i=0;i<12;i+=4)for(let j=0;j<=i;j+=4){
   const dot=m[i]*m[j]+m[i+1]*m[j+1]+m[i+2]*m[j+2];
   if(!(Math.abs(dot-(i===j?1:0))<1e-8))return 0;
  }
  function hit(nx:number,ny:number){
   const a=nx/p[0],b=ny/p[5];
   const rx=m[0]*a+m[4]*b-m[8],ry=m[1]*a+m[5]*b-m[9],rz=m[2]*a+m[6]*b-m[10];
   if(!(ry<-.18))return false;
   const forward=rx*u+rz*v,side=rx*v-rz*u;
   if(lawn){
    const t=(h-2)/-ry;
    return forward>.02&&t<24&&lawn(m[12]+rx*t,m[14]+rz*t);
   }
   if(wide&&!bridge){
    // Intersect a lower plane below the entire continuous top. The two
    // axis-aligned edges of each triangle bound its downhill slope. Allow
    // .001 for the grid tolerance, plus .015 for front-facing clearance.
    const t=(h-1.88)/-ry;
    return forward>.02&&-ry>.242*Math.abs(side)+(island ? .056 : .001)*forward+.015&&
     t<40&&s+forward*t<(island?length+71.5:0)-.5&&Math.abs(w+side*t)<37.5;
   }
   const slope=-ry-(island ? .055 : bridge ? .019 : 0)*forward;
   if(!(forward>.02&&slope>.1))return false;
   const t=(rise+.12)/slope;
   return t<24&&s+forward*t<(island?length+71.5:bridge?length:0)-.5&&Math.abs(w+side*t)<halfWidth;
  }
  const inside=(ny:number)=>hit(-1,ny)&&hit(1,ny);
  if(!inside(-1))return 0;
  let lo=0,hi=Math.floor(height/8);
  while(hi>lo){const mid=(hi+lo+1)>>1;if(inside(16*mid/height-1))lo=mid;else hi=mid-1;}
  // Retain a full strip of extra rows at the scissor boundary.
  return lo>=16?8*(lo-1):0;
 };
}

function solid(m:T.MeshStandardMaterial){
 return m.visible&&m.colorWrite&&m.depthWrite&&m.depthTest&&m.depthFunc===T.LessEqualDepth&&
  (!m.precision||m.precision==='highp')&&m.side===T.FrontSide&&!m.transparent&&!m.wireframe&&!m.polygonOffset&&!m.stencilWrite&&
  !m.alphaTest&&!m.alphaHash&&!m.alphaToCoverage&&!m.displacementMap&&!m.clippingPlanes?.length&&
  m.onBeforeRender===T.Material.prototype.onBeforeRender&&(m.blending===T.NormalBlending||m.blending===T.NoBlending);
}

// Only the audited upward-facing triangle of the merged beach-land mesh.
// Its 2 m plane is above every wave. Signed edge distances are affine after
// multiplying by -ry, so all four ray hits bound the entire scissor strip.
function lawnDepth(owner:T.WebGLRenderer,scene:T.Scene,view:T.PerspectiveCamera,grass:T.MeshStandardMaterial,
 rows:NonNullable<ReturnType<typeof approachScissor>>,active:()=>boolean){
 const mesh=scene.getObjectByName('Joined ground · Park lawn');
 if(!(mesh instanceof T.Mesh)||mesh.constructor!==T.Mesh||mesh.parent!==scene||!owner.properties||!owner.info?.render)return;
 const g:T.BufferGeometry=mesh.geometry,m=mesh.material,p=g.attributes.position,i=g.index;
 if(g.constructor!==T.BufferGeometry||!(p instanceof T.BufferAttribute)||!(p.array instanceof Float32Array)||p.count!==2464||
    !i||!(i.array instanceof Uint16Array)||i.count!==7380||!(m instanceof T.MeshStandardMaterial)||m.constructor!==T.MeshStandardMaterial||
    m.name!=='Park lawn'||!sameStillAtmosphere(m.onBeforeCompile,grass.onBeforeCompile))return;
 const points=[[250,1550.63,510.32],[2203,453.6246032714844,888.3112182617188],[130,353.85,946.9]];
 const xyz=p.array,order=i.array,pv=p.version,iv=i.version;
 const vertices=()=>points.every(([n,x,z],j)=>order[5820+j]===n&&xyz[3*n]===Math.fround(x)&&xyz[3*n+1]===2&&xyz[3*n+2]===Math.fround(z));
 if(!vertices())return;
 const edges=points.map(([n],j)=>{
  const k=points[(j+1)%3][0],x=xyz[3*n],z=xyz[3*n+2],dx=xyz[3*k]-x,dz=xyz[3*k+2]-z;
  const margin=.65*Math.hypot(dx,dz);
  return (a:number,b:number)=>(a-x)*dz-(b-z)*dx>margin;
 });
 const inside=(x:number,z:number)=>edges.every(edge=>edge(x,z));
 const compile=m.onBeforeCompile,key=m.customProgramCacheKey,shader=m.customProgramCacheKey(),version=m.version;
 const gl=owner.getContext(),info=owner.info.render,identity=new T.Matrix4(),inverse=new T.Matrix4(),projection=new T.Matrix4();
 const viewport=new T.Vector4(),current=new T.Vector4(),render=owner.render,clear=owner.clear;
 let level=0,top=false,live=true,epoch=0,frame=0,ready=0;
 function reset(){ready=0;epoch++;}
 function stop(){live=false;reset();}
 g.addEventListener('dispose',stop);m.addEventListener('dispose',stop);
 owner.domElement.addEventListener('webglcontextlost',stop,{once:true});
 owner.render=function(root,camera){
  reset();top=++level===1&&root===scene&&camera===view;
  try{return render.call(this,root,camera);}finally{level--;top=false;reset();}
 };
 owner.clear=function(color,depth,stencil){
  if(depth!==false)reset();
  return clear.call(this,color,depth,stencil);
 };
 const stable=()=>live&&top&&active()&&mesh.parent===scene&&mesh.visible&&mesh.layers.test(view.layers)&&
  mesh.onBeforeRender===T.Object3D.prototype.onBeforeRender&&mesh.onAfterRender===T.Object3D.prototype.onAfterRender&&
  mesh.matrixWorld.equals(identity)&&mesh.modelViewMatrix.equals(view.matrixWorldInverse)&&mesh.material===m&&mesh.geometry===g&&
  solid(m)&&m.version===version&&m.onBeforeCompile===compile&&m.customProgramCacheKey===key&&m.customProgramCacheKey()===shader&&
  g.attributes.position===p&&p.array===xyz&&p.version===pv&&p.itemSize===3&&!p.normalized&&g.index===i&&i.version===iv&&
  i.array===order&&!i.normalized&&i.itemSize===1&&vertices()&&!g.groups.length&&!g.morphAttributes.position&&
  g.drawRange.start===0&&g.drawRange.count===Infinity&&!owner.xr.isPresenting&&!owner.getRenderTarget()&&!owner.getScissorTest()&&
  !owner.clippingPlanes.length&&!scene.overrideMaterial&&owner.getCurrentViewport(current).equals(viewport);
 return {mesh,reset,get ready(){return ready;},
  draw(submit:()=>void){
   reset();
   const width=gl.drawingBufferWidth,height=gl.drawingBufferHeight;
   const cut=top&&live&&rows(view,width,height,false,inside);
   if(!cut)return submit();
   viewport.set(0,0,width,height);
   const first=owner.renderLists.get(scene,0).opaque[0];
   if(first?.object!==mesh||first.geometry!==g||first.material!==m||first.group||!stable())return submit();
   inverse.copy(view.matrixWorldInverse);projection.copy(view.projectionMatrix);
   frame=info.frame;
   const span=epoch,calls=info.calls,triangles=info.triangles;
   const result=submit();
   const props=owner.properties.get(m) as {__version?:number;currentProgram?:{program?:WebGLProgram;diagnostics?:{runnable:boolean}}};
   if(epoch===span&&info.calls===calls+1&&info.triangles===triangles+2460&&props.__version===version&&
      props.currentProgram?.program&&props.currentProgram.diagnostics?.runnable!==false)ready=cut;
   return result;
  },
  take(){
   const cut=ready;reset();
   return cut&&frame===info.frame&&gl.drawingBufferWidth===viewport.z&&gl.drawingBufferHeight===viewport.w&&
    inverse.equals(view.matrixWorldInverse)&&projection.equals(view.projectionMatrix)&&stable()?cut:0;
  }
 };
}

/** Register after ecology has installed the production water shader. */
export function installApproachScissor(owner:T.WebGLRenderer,scene:T.Scene,view:T.Camera,axis:Axis,active:()=>boolean){
 if(T.REVISION!=='185'||!(view instanceof T.PerspectiveCamera)||scene.constructor!==T.Scene||
    owner.capabilities.precision!=='highp'||owner.capabilities.reversedDepthBuffer||owner.capabilities.logarithmicDepthBuffer)return;
 const floor=scene.getObjectByName('Graded bridge approach'),water=scene.getObjectByName('Detroit River rolling waves');
 const deck=scene.children.find(o=>o instanceof T.Mesh&&o.material.name==='MacArthur aged concrete');
 if(!(floor instanceof T.Mesh)||!(water instanceof T.Mesh)||!(deck instanceof T.Mesh)||
    floor.constructor!==T.Mesh||water.constructor!==T.Mesh||floor.parent!==scene||water.parent!==scene||
    floor.material.name!=='Park lawn'||floor.onBeforeRender!==T.Object3D.prototype.onBeforeRender||
    floor.onAfterRender!==T.Object3D.prototype.onAfterRender)return;
 const grass=floor.material,wave=water.material,g=water.geometry,fg=floor.geometry;
 if(!(grass instanceof T.MeshStandardMaterial)||grass.constructor!==T.MeshStandardMaterial||
    !(wave instanceof T.MeshPhysicalMaterial)||wave.constructor!==T.MeshPhysicalMaterial||
    !sameStillAtmosphere(grass.onBeforeCompile,deck.material.onBeforeCompile)||
    wave.customProgramCacheKey()!==waveProgram||g.constructor!==T.PlaneGeometry||g.index?.count!==98304)return;
 const p=g.attributes.position,idx=g.index;
 if(!(p instanceof T.BufferAttribute)||p.itemSize!==3||p.normalized||p.count!==16641)return;
 for(let i=0;i<p.count;i++)if(!(Math.abs(p.getY(i))<.00001))return;
 const sealed=sealedApron(fg,axis),rows=approachScissor(axis);
 if(!sealed||!sealed()||!rows)return;
 const second=scene.children.find(o=>o!==floor&&o.name==='Graded bridge approach');
 const landing=second instanceof T.Mesh&&second.constructor===T.Mesh&&second.material===grass?second:undefined;
 const lg=landing?.geometry;
 const sealedLanding=lg&&sealedApron(lg,axis,true);
 const wideFloor=wideApron(fg,axis),wideLanding=!!sealedLanding&&wideApron(lg,axis,true);
 const key=grass.customProgramCacheKey,shader=grass.customProgramCacheKey(),version=grass.version;
 let islandLive=!!sealedLanding;
 if(islandLive)lg.addEventListener('dispose',()=>{islandLive=false;});
 const gl=owner.getContext();
 if(!(gl.getParameter(gl.DEPTH_BITS)>=24&&gl.getParameter(gl.SUBPIXEL_BITS)>=4))return;
 const gc=grass.onBeforeCompile,wc=wave.onBeforeCompile,before=water.onBeforeRender,after=water.onAfterRender;
 const pv=p.version,xyz=p.array,iv=idx.version,order=idx.array,identity=new T.Matrix4();
 const viewport=new T.Vector4(),saved=new T.Vector4();
 let live=true;
 function stop(){live=false;}
 for(const item of [fg,g,grass,wave])item.addEventListener('dispose',stop);
 owner.domElement.addEventListener('webglcontextlost',stop,{once:true});
 const direct=owner.renderBufferDirect,lawn=lawnDepth(owner,scene,view,grass,rows,active);
 owner.renderBufferDirect=function(camera,world,geometry,material,object,group){
  if(lawn?.ready&&(this!==owner||camera!==view||world!==scene||material.depthWrite&&(!material.depthTest||
     material.depthFunc!==T.LessEqualDepth&&material.depthFunc!==T.LessDepth)))lawn.reset();
  if(lawn&&object===lawn.mesh&&this===owner&&camera===view&&world===scene&&!group&&geometry===lawn.mesh.geometry&&material===lawn.mesh.material)
   return lawn.draw(()=>direct.call(this,camera,world,geometry,material,object,group));
  if(object===water&&this===owner&&live&&camera===view&&world===scene&&geometry===g&&material===wave&&!group&&active()&&
     !owner.xr.isPresenting&&!owner.getRenderTarget()&&!owner.getScissorTest()&&!owner.clippingPlanes.length&&!scene.overrideMaterial){
   const bridge=hasDeckDepth(owner,view,deck,axis),flat=lawn?.take()??0;
   const width=gl.drawingBufferWidth,height=gl.drawingBufferHeight;
   const cutPrimary=flat||rows(view,width,height,bridge);
   const island=!cutPrimary&&!bridge&&islandLive&&landing&&rows(view,width,height,false,undefined,true);
   const cut=cutPrimary||island,apron=island?landing:floor,ag=island?lg:fg;
   const m=water.matrixWorld.elements;
   if(cut&&apron&&m[1]===0&&m[5]===1&&m[9]===0&&m[13]===0&&m[3]===0&&m[7]===0&&m[11]===0&&m[15]===1&&
      apron.parent===scene&&water.parent===scene&&apron.visible&&apron.layers.test(view.layers)&&apron.matrixWorld.equals(identity)&&
      apron.material===grass&&apron.geometry===ag&&(island?sealedLanding?.():sealed())&&apron.onBeforeRender===T.Object3D.prototype.onBeforeRender&&
      apron.onAfterRender===T.Object3D.prototype.onAfterRender&&grass.onBeforeCompile===gc&&solid(grass)&&
      water.material===wave&&water.geometry===g&&water.onBeforeRender===before&&water.onAfterRender===after&&
      wave.onBeforeCompile===wc&&wave.customProgramCacheKey()===waveProgram&&solid(wave)&&!wave.transmission&&
      g.attributes.position===p&&p.array===xyz&&p.version===pv&&p.itemSize===3&&!p.normalized&&
      g.index===idx&&idx.version===iv&&idx.array===order&&!g.groups.length&&!g.morphAttributes.position){
    owner.getCurrentViewport(viewport);
    const list=owner.renderLists.get(scene,0).opaque;
    // A completed deck or lawn draw already blocks every excluded water sample.
    // On either approach the opaque grade is later in this same render list.
    let found=false,covered=bridge||flat>0;
    if(!covered)for(const entry of list){
     if(entry.object===water&&entry.geometry===g&&entry.material===wave&&!entry.group){found=true;continue;}
     if(!found)continue;
     if(entry.object===apron){covered=entry.geometry===ag&&entry.material===grass&&!entry.group;break;}
     const other=entry.material;
     // Three can blend an opaque-queue draw against the water and write
     // a closer depth that blocks the later apron from replacing its color.
     if(!other.colorWrite||other.stencilWrite||other.transparent||
        other.blending!==T.NormalBlending&&other.blending!==T.NoBlending)break;
    }
    if(covered&&viewport.x===0&&viewport.y===0&&viewport.z===width&&viewport.w===height){
     const ratio=owner.getPixelRatio();owner.getScissor(saved);
     try{
      const wide=!flat&&!bridge&&(ratio===1||ratio===1.25)&&(island?wideLanding:wideFloor)&&
       grass.name==='Park lawn'&&grass.userData.realisticProfile==='grass|triplanar'&&grass.version===version&&grass.customProgramCacheKey===key&&grass.customProgramCacheKey()===shader&&
       grass.defines?.STANDARD===''&&Object.keys(grass.defines).length===1;
      const bottom=wide?Math.max(cut,rows(view,width,height,false,undefined,!!island,true)):cut;
      owner.setScissor(0,bottom/ratio,width/ratio,(height-bottom)/ratio);owner.setScissorTest(true);
      return direct.call(this,camera,world,geometry,material,object,group);
     }finally{owner.setScissorTest(false);owner.setScissor(saved);}
    }
   }
  }
  return direct.call(this,camera,world,geometry,material,object,group);
 };
}
