import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from 'three';
import {batchStaticGround} from './staticGroundBatch.ts';
import {registerAtmosphereProgram} from './atmosphereProgramIdentity.ts';
import {approachScissor,installApproachScissor,sealedApron} from './detroitRiverApproach.ts';
const axis=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8')).bridge;
const [x,z]=axis.a,u=(axis.b[0]-x)/axis.length,v=(axis.b[1]-z)/axis.length;
const grade=(s:number)=>{const t=(s+180)/180;return 2+4*t*t*(3-2*t);};
function eye(s=-115.38,w=-4.6,h=2.8,yaw=0,pitch=.34,aspect=1.6,roll=0){
 const camera=new T.PerspectiveCamera(60,aspect,.08,22000);
 camera.position.set(x+s*u+w*v,grade(s)+h,z+s*v-w*u);
 const a=Math.cos(yaw),b=Math.sin(yaw);
 camera.lookAt(camera.position.clone().add(new T.Vector3(a*u+b*v,-Math.tan(pitch),a*v-b*u)));
 camera.rotateZ(roll);camera.updateMatrixWorld(true);return camera;
}
function surface(){
 const xyz=new Float32Array(2333*3),indices=new Uint16Array(12714);
 const rows=40,cols=52;
 for(let row=0;row<=rows;row++)for(let i=0;i<=cols;i++){
  const k=row*(cols+1)+i,s=-180+row*4.5,w=i<=20?-38+i*1.25:i<=32?-13+(i-20)*26/12:13+(i-32)*1.25;
  xyz.set([x+s*u+w*v,grade(s),z+s*v-w*u],k*3);
  if(row&&i)indices.set([k,k-cols-2,k-1,k,k-cols-1,k-cols-2],((row-1)*cols+i-1)*6);
 }
 return new T.BufferGeometry().setAttribute('position',new T.BufferAttribute(xyz,3)).setIndex(new T.BufferAttribute(indices,1));
}

test('only the continuous original 26 m strip is eligible',()=>{
 const g=surface(),stable=sealedApron(g,axis)!;
 assert.ok(stable());
 g.setDrawRange(1,12000);assert.ok(!stable());
 g.setDrawRange(0,Infinity);assert.ok(stable());
 g.attributes.position.needsUpdate=true;assert.ok(!stable());
 g.attributes.position.setY(978,0);assert.ok(!sealedApron(g,axis));
 const broken=surface();broken.index!.setX(20*6,0);assert.ok(!sealedApron(broken,axis));
 assert.ok(!sealedApron(surface(),{a:axis.b,b:axis.a}));
 assert.ok(!approachScissor({a:axis.a,b:axis.a}));
});

test('all excluded rays stay over the monotone grade with room for rasterization',()=>{
 const probe=approachScissor(axis)!;
 let checked=0,skipped=0;
 // The smoothstep second derivative is bounded by 24 / 180². The
 // chord errors, including coordinate validation, total under 2.1 mm.
 assert.ok(24/(180**2)*4.5**2/8+.0001+.034*.0002<.0021);
 const ray=new T.Vector3();
 for(const w of [-9.4,-4.6,0,7.7])for(const s of [-176,-147,-115,-67,-10,-5])
 for(const yaw of [-1,-.3,0,.1,1,Math.PI])for(const pitch of [.05,.35,.6])
 for(const roll of [0,.07])for(const aspect of [1,1.6,2]){
  const camera=eye(s,w,2.72,yaw,pitch,aspect,roll);
  for(const h of [900,1125]){
   const width=Math.round(h*aspect),cut=probe(camera,width,h);
   if(!cut){skipped++;continue;}
   assert.ok(cut%8===0&&cut<h);
   for(const nx of [-1,-.5,0,.5,1])for(const y of [0,cut/2,cut+4]){
    ray.set(nx,y/h*2-1,0).unproject(camera).sub(camera.position).normalize();
    const travel=(grade(s)-.12-camera.position.y)/ray.y;
    const nextS=s+(ray.x*u+ray.z*v)*travel;
    const nextW=w+(ray.x*v-ray.z*u)*travel;
    assert.ok(travel>.3&&travel<40&&ray.y<-.10);
    assert.ok(nextS>s&&nextS<-.49&&Math.abs(nextW)<12.51);
    assert.ok(grade(nextS)-.0021>grade(s)-.12+.11);
    checked++;
   }
  }
 }
 assert.ok(checked>3000&&skipped>500);
 assert.ok(probe(eye(),1440,900)>300);
 for(const c of [eye(-181),eye(2),eye(-100,10.2),eye(-100,0,.7),eye(-100,0,4.1),eye(-100,0,2,Math.PI)])assert.equal(probe(c,1440,900),0);
 const f=eye();f.projectionMatrix.elements[8]=.01;assert.equal(probe(f,1440,900),0);
 const j=eye();j.scale.set(2,.5,1);j.updateMatrixWorld(true);assert.equal(probe(j,1440,900),0);
});

function fixture(install=true){
 const scene=new T.Scene(),camera=eye();
 const wave=new T.MeshPhysicalMaterial();
 const grass=new T.MeshStandardMaterial({name:'Park lawn'}),deckMat=new T.MeshStandardMaterial({name:'MacArthur aged concrete'});
 for(const m of [grass,deckMat]){
  m.onBeforeCompile=()=>{};
  registerAtmosphereProgram(m,scene,false,T.Material.prototype.onBeforeCompile);
 }
 wave.customProgramCacheKey=()=>'river-reactive-water-multiscale-ring-v14-bridge/belle-optics-1/river/detroit-river-swell-v2'+
  '-beach-depth-v2-opaque-2-detroit-dry|local-weather-water-v1-river|belle-pbr-v1|belle-height-fog-clouds-v2'+
  '|belle-local-weather-v1-jefferson-local-shoal-holes-v1';
 const near=new T.Mesh(new T.PlaneGeometry(400,400,128,128).rotateX(-Math.PI/2),wave);
 const floor=new T.Mesh(surface(),grass),deck=new T.Mesh(new T.BufferGeometry(),deckMat);
 near.name='Detroit River rolling waves';floor.name='Graded bridge approach';
 scene.add(floor,deck,near);
 const opaque=[deck,near,floor].map(object=>({object,material:object.material,geometry:object.geometry,group:null}));
 const orig=new T.Vector4(3,8,1200,700),box=orig.clone(),viewport=new T.Vector4(0,0,1800,1125);
 const state={fail:false,enabled:true,scissor:false,target:false,inside:-1,calls:0};
 const gl={drawingBufferWidth:1800,drawingBufferHeight:1125,getParameter:()=>24};
 const mock={
  capabilities:{precision:'highp'},getContext:()=>gl,domElement:new EventTarget(),xr:{isPresenting:false},
  clippingPlanes:[],renderLists:{get:()=>({opaque})},getRenderTarget:()=>state.target,
  getCurrentViewport:(v:T.Vector4)=>v.copy(viewport),getPixelRatio:()=>1.25,getScissorTest:()=>state.scissor,
  setScissorTest:(enabled:boolean)=>{state.scissor=enabled;},
  getScissor:(v:T.Vector4)=>v.copy(box),
  setScissor:(x:number|T.Vector4,y:number,z:number,w:number)=>typeof x==='number'?box.set(x,y,z,w):box.copy(x),
  renderBufferDirect(){state.calls++;state.inside=state.scissor?box.y:0;if(state.fail)throw Error('interrupted');}
 };
 const rr=mock as unknown as T.WebGLRenderer;
 if(install)installApproachScissor(rr,scene,camera,axis,()=>state.enabled);
 function draw(){rr.renderBufferDirect(camera,scene,near.geometry,wave,near,null!);}
 return {draw,camera,rr,mock,floor,near,wave,grass,scene,opaque,state,box,orig,viewport};
}
test('only the eligible near-water draw receives a temporary scissor including at 1.25x',()=>{
 const f=fixture();f.draw();
 assert.equal(f.state.inside*1.25,approachScissor(axis)!(eye(),1800,1125));
 assert.deepEqual(f.box,f.orig);assert.equal(f.state.scissor,false);assert.equal(f.state.calls,1);
 f.state.fail=true;assert.throws(f.draw,/interrupted/);
 assert.deepEqual(f.box,f.orig);assert.equal(f.state.scissor,false);assert.equal(f.state.calls,2);
});
test('unproven state keeps the original full draw',()=>{
 type F=ReturnType<typeof fixture>;
 for(const change of [
  (f:F)=>{f.floor.position.x=1;f.floor.updateMatrixWorld();},(f:F)=>{f.floor.visible=false;},
  (f:F)=>{f.floor.geometry.index!.needsUpdate=true;},(f:F)=>{f.grass.transparent=true;},
  (f:F)=>{f.floor.onBeforeRender=()=>{};},(f:F)=>{f.grass.onBeforeCompile=()=>{};},
  (f:F)=>{f.opaque.pop();},(f:F)=>{f.opaque.reverse();},(f:F)=>{f.mock.xr.isPresenting=true;},
  (f:F)=>{f.state.target=true;},(f:F)=>{f.state.enabled=false;},(f:F)=>{f.viewport.x=10;},
  (f:F)=>{f.wave.wireframe=true;},(f:F)=>{f.wave.alphaTest=.5;},(f:F)=>{f.wave.transmission=.3;},
  (f:F)=>{f.near.position.y=1;f.near.updateMatrixWorld();},(f:F)=>{f.near.geometry.attributes.position.needsUpdate=true;},
  (f:F)=>{f.wave.customProgramCacheKey=()=>'other';},(f:F)=>{f.near.geometry.dispose();},
  (f:F)=>{f.mock.domElement.dispatchEvent(new Event('webglcontextlost'));}
 ]){
  const f=fixture();change(f);f.draw();assert.equal(f.state.inside,0,String(change));assert.equal(f.state.calls,1);
  assert.deepEqual(f.box,f.orig);
 }
});

test('only water behind the rising and falling deck is excluded, even beyond the last removed row',()=>{
 const probe=approachScissor(axis)!,L=Math.hypot(axis.b[0]-x,axis.b[1]-z);
 const height=(s:number)=>6+4*Math.sin(Math.PI*s/L);
 // Intersect the actual longitudinal chords, independently of the
 // tilted lower bound. Solve for the first intersection by bisection.
 const chord=(s:number)=>{
  const k=Math.floor(s*150/L),a=k*L/150;
  return .015+T.MathUtils.lerp(height(a),height(a+L/150),(s-a)*150/L);
 };
 const ray=new T.Vector3();
 let rays=0,rejected=0;
 for(const s of [2,50,220,376,490,633,686,696])
 for(const w of [-5.8,-4.6,0,5.5])for(const yaw of [-.22,0,.25,Math.PI])
 for(const rise of [1.53,3.1,3.49])for(const roll of [0,.08]){
  const c=eye(s,w,rise,yaw,.34,1.6,roll);
  c.position.y=height(s)+rise;c.updateMatrixWorld(true);
  for(const h of [900,1125]){
   const width=h*1.6,cut=probe(c,width,h,true);
   assert.equal(probe(c,width,h),0);
   if(!cut){rejected++;continue;}
   for(const nx of [-1-1/width,0,1+1/width])for(const py of [0,cut/2,cut+4]){
    ray.set(nx,2*py/h-1,0).unproject(c).sub(c.position).normalize();
    const forward=ray.x*u+ray.z*v,side=ray.x*v-ray.z*u;
    assert.ok(forward>0&&ray.y<0);
    let left=0,right=Math.min((L-s)/forward,(c.position.y-.21)/-ray.y);
    for(let j=0;j<30;j++){
     const t=(left+right)/2;
     if(c.position.y+t*ray.y>chord(s+t*forward))left=t;else right=t;
    }
    const hit=s+right*forward;
    assert.ok(hit<L-.4&&Math.abs(w+side*right)<12.6);
    assert.ok(right>.5&&c.position.y+right*ray.y>5.99);
    assert.ok(Math.abs(c.position.y+right*ray.y-chord(hit))<.00001);
    rays++;
   }
  }
 }
 assert.ok(rays>4000&&rejected>200);
});

test('water and apron precision and all intervening blends must preserve the occlusion proof',()=>{
 for(const material of ['grass','wave'] as const)for(const precision of ['highp','mediump','lowp'] as const){
  const f=fixture();
  f[material].precision=precision;f.draw();
  assert.equal(f.state.inside>0,precision==='highp');
 }
 for(const blending of [T.NormalBlending,T.NoBlending,T.AdditiveBlending,T.MultiplyBlending,T.CustomBlending] as const){
  const f=fixture(),material=new T.MeshStandardMaterial({blending});
  const object=new T.Mesh(new T.BufferGeometry(),material);
  assert.equal(material.transparent,false);
  f.opaque.splice(2,0,{object,material,geometry:object.geometry,group:null});
  f.draw();
  assert.equal(f.state.inside>0,blending===T.NormalBlending||blending===T.NoBlending);
 }
});

// Rebuild the production merged lawn with the same input, ordering and float32 transforms.
function joinedLawn(){
 const scene=new T.Scene(),m=new T.MeshStandardMaterial({name:'Park lawn'});
 const data=JSON.parse(readFileSync(new URL('../../public/belle/beach-land.json',import.meta.url),'utf8')) as number[][][][];
 const path=(q:number[][])=>q.map(([x,z])=>new T.Vector2(x,-z));
 batchStaticGround(data.map(([rim,...holes])=>{
  const shape=new T.Shape(path(rim));shape.holes=holes.map(h=>new T.Path(path(h)));
  const mesh=new T.Mesh(new T.ShapeGeometry(shape).rotateX(-Math.PI/2).translate(0,2,0),m);
  mesh.renderOrder=-102;scene.add(mesh);return mesh;
 }));
 return (scene.getObjectByName('Joined ground · Park lawn') as T.Mesh).geometry;
}
const joined=joinedLawn();
const exitViews=[[493.8039343245505,891.926709825499,368,464],[494.2670199563731,892.7631520148954,328,416]];
function exit([px,pz]=exitViews[0],ratio=1,wind=false){
 const f=fixture(false),{rr,scene,camera,mock}=f,g=joined.clone(),m=new T.MeshStandardMaterial({name:'Park lawn'});
 m.onBeforeCompile=()=>{};registerAtmosphereProgram(m,scene,wind,T.Material.prototype.onBeforeCompile);
 const mesh=new T.Mesh(g,m);mesh.name='Joined ground · Park lawn';scene.add(mesh);
 f.opaque.unshift({object:mesh,geometry:g,material:m,group:null});
 camera.position.set(px-u*4.8,5.1,pz-v*4.8);camera.lookAt(px,3.4,pz);camera.updateMatrixWorld(true);
 mesh.modelViewMatrix.copy(camera.matrixWorldInverse);
 const gl=mock.getContext();gl.drawingBufferWidth=1440*ratio;gl.drawingBufferHeight=900*ratio;
 f.viewport.set(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight);mock.getPixelRatio=()=>ratio;
 const info={frame:0,calls:0,triangles:0},props={__version:m.version,currentProgram:{program:{},diagnostics:{runnable:true}}};
 const control={count:2460,calls:1,skip:false,fail:false,between:()=>{},during:()=>{}};
 const submit=mock.renderBufferDirect;
 Object.assign(mock,{info:{render:info},properties:{get:()=>props},clear(){},
  render(){
   info.frame++;
   if(!control.skip)rr.renderBufferDirect(camera,scene,g,m,mesh,null!);
   control.between();f.draw();
  },
  renderBufferDirect(_c:T.Camera,_s:T.Scene,_g:T.BufferGeometry,_m:T.Material,o:T.Object3D){
   if(o!==mesh)return submit();
   if(control.fail)throw Error('no lawn');
   info.calls+=control.calls;info.triangles+=control.count;control.during();
  }
 });
 installApproachScissor(rr,scene,camera,axis,()=>f.state.enabled);
 return {...f,mesh,g,m,control,info,props,paint:()=>{rr.render(scene,camera);return f.state.inside*ratio;}};
}
test('two fixed exit controls are occluded by one actual flat lawn triangle before near water',()=>{
 const ray=new T.Ray(),hit=new T.Vector3();
 for(const pose of exitViews)for(const ratio of [1,1.25]){
  const f=exit(pose,ratio),{camera,g}=f,cut=f.paint(),height=900*ratio;
  assert.equal(cut,pose[ratio===1?2:3]);assert.deepEqual(f.box,f.orig);assert.equal(f.state.scissor,false);
  const [a,b,c]=[0,1,2].map(j=>new T.Vector3().fromBufferAttribute(g.attributes.position,g.index!.getX(5820+j)));
  for(const nx of [-1.001,-.5,0,.5,1.001])for(const row of [-.5,cut/2,cut+4]){
   ray.origin.copy(camera.position);
   ray.direction.set(nx,2*row/height-1,0).unproject(camera).sub(ray.origin).normalize();
   assert.ok(ray.intersectTriangle(a,b,c,true,hit));
   assert.ok(hit.distanceTo(ray.origin)<(.21-ray.origin.y)/ray.direction.y&&Math.abs(hit.y-2)<1e-6);
  }
  f.control.skip=true;assert.equal(f.paint(),0);
 }
});
test('unconfirmed lawn, camera, depth, program or lifecycle falls back to uncut water',()=>{
 type F=ReturnType<typeof exit>;
 assert.equal(exit(exitViews[0],1,true).paint(),0);
 for(const change of [
  (f:F)=>{f.control.calls=0;},(f:F)=>{f.control.count--;},(f:F)=>{f.control.skip=true;},
  (f:F)=>{f.opaque.shift();},(f:F)=>{f.state.enabled=false;},(f:F)=>{f.state.target=true;},
  (f:F)=>{f.props.currentProgram.diagnostics.runnable=false;},(f:F)=>{f.props.__version++;},
  (f:F)=>{f.camera.zoom=2;},(f:F)=>{f.camera.projectionMatrix.elements[8]=.01;},(f:F)=>{f.viewport.x=7;},
  (f:F)=>{f.m.displacementMap=new T.Texture();},(f:F)=>{f.m.depthWrite=false;},(f:F)=>{f.m.precision='mediump';},
  (f:F)=>{f.m.onBeforeCompile=()=>{};},(f:F)=>{f.m.customProgramCacheKey=()=>'new';},
  (f:F)=>{f.g.setDrawRange(0,7377);},(f:F)=>{f.g.index!.setX(5821,1);},(f:F)=>{f.g.attributes.position.setY(250,0);},
  (f:F)=>{f.mesh.onBeforeRender=()=>{};},(f:F)=>{f.mesh.matrixWorld.elements[13]=-.1;},
  (f:F)=>{f.control.during=()=>f.rr.clear(false,true,false);},
  (f:F)=>{f.control.between=()=>f.rr.clear(false,true,false);},
  (f:F)=>{f.control.between=()=>{f.info.frame++;};},(f:F)=>{f.control.between=()=>{f.camera.projectionMatrix.elements[8]=.1;};},
  (f:F)=>{f.control.between=()=>{f.g.attributes.position.needsUpdate=true;};},
  (f:F)=>{f.control.between=()=>f.g.dispose();},(f:F)=>{f.control.between=()=>f.m.dispose();},
  (f:F)=>{f.control.between=()=>f.mock.domElement.dispatchEvent(new Event('webglcontextlost'));},
  (f:F)=>{f.control.between=()=>{f.control.between=()=>{};f.rr.render(f.scene,f.camera);};},
  (f:F)=>{f.control.between=()=>{f.grass.depthFunc=T.AlwaysDepth;f.rr.renderBufferDirect(f.camera,f.scene,f.floor.geometry,f.grass,f.floor,null!);f.grass.depthFunc=T.LessEqualDepth;};}
 ]){
  const f=exit();change(f);assert.equal(f.paint(),0,String(change));assert.deepEqual(f.box,f.orig);
 }
 const f=exit();f.control.fail=true;assert.throws(f.paint,/no lawn/);f.control.skip=true;assert.equal(f.paint(),0);
 f.control.fail=false;f.control.skip=false;f.state.fail=true;assert.throws(f.paint,/interrupted/);
 assert.equal(f.state.scissor,false);assert.deepEqual(f.box,f.orig);
});

function landingView(distance=37){
 const f=fixture(false),g=surface();
 for(let row=0;row<=40;row++){
  const t=row/40,s=axis.length+110*t;
  for(let i=0;i<=12;i++){
   const w=-13+i*26/12;
   g.attributes.position.setXYZ(row*53+20+i,x+s*u+w*v,6-4*t*t*(3-2*t),z+s*v-w*u);
  }
 }
 const apron=new T.Mesh(g,f.grass);
 apron.name=f.floor.name;f.scene.add(apron);
 f.opaque.push({object:apron,material:f.grass,geometry:g,group:null});
 const t=distance/110,s=axis.length+distance;
 f.camera.copy(eye(s));f.camera.position.y=6-4*t*t*(3-2*t)+3;
 f.camera.updateMatrixWorld(true);
 installApproachScissor(f.rr,f.scene,f.camera,axis,()=>f.state.enabled);
 return {...f,apron};
}

test('descending island approach covers the lower water rows only before the hill',()=>{
 const f=landingView();
 assert.ok(sealedApron(f.apron.geometry,axis,true)?.());
 assert.ok(!sealedApron(f.apron.geometry,axis));
 f.draw();assert.ok(f.state.inside*1.25>=320);
 assert.deepEqual(f.box,f.orig);assert.equal(f.state.scissor,false);
 f.state.fail=true;assert.throws(f.draw,/interrupted/);
 assert.deepEqual(f.box,f.orig);assert.equal(f.state.scissor,false);
 for(const distance of [0,70,74,100]){
  const v=landingView(distance);v.draw();assert.equal(v.state.inside,0);
 }
});

test('an incomplete, reordered or changed island approach keeps the full water draw',()=>{
 type Landing=ReturnType<typeof landingView>;
 const cases:((v:Landing)=>void)[]=[
  v=>{v.opaque.pop();},v=>{v.opaque.unshift(v.opaque.pop()!);},
  v=>{v.apron.geometry.attributes.position.needsUpdate=true;},
  v=>{v.apron.geometry.index!.needsUpdate=true;},
  v=>v.apron.geometry.setDrawRange(0,300),v=>v.apron.geometry.dispose(),
  v=>{v.apron.visible=false;},v=>{v.apron.matrixWorld.makeTranslation(1,0,0);},
  v=>{v.grass.transparent=true;},v=>{v.grass.depthWrite=false;},v=>{v.grass.alphaTest=.5;},
  v=>{v.state.enabled=false;},v=>{v.state.target=true;}
 ];
 for(const change of cases){
  const v=landingView();change(v);v.draw();
  assert.equal(v.state.inside,0,String(change));assert.equal(v.state.calls,1);
 }
 const malformed=landingView().apron.geometry;
 malformed.attributes.position.setY(26*53+24,0);
 assert.equal(sealedApron(malformed,axis,true),undefined);
});

function wings(island=false,ratio=1,mutate?:(g:T.BufferGeometry)=>void){
 const f=fixture(false),{scene,camera,grass,rr,mock,viewport}=f,g=island?surface():f.floor.geometry;
 const width=1440*ratio,height=900*ratio,station=island?axis.length+27.2:-114.8;
 const ground=(s:number)=>island?6-4*T.MathUtils.smoothstep(s-axis.length,0,110):grade(s);
 for(let row=0;row<=40;row++)for(let i=0;i<=52;i++){
  const s=island?axis.length+2.75*row:row*4.5-180;
  const w=i<=20?-38+i*1.25:i<=32?-13+(i-20)*26/12:13+(i-32)*1.25;
  const y=2+(ground(s)-2)*(1-T.MathUtils.smoothstep(Math.abs(w),13,38));
  g.attributes.position.setXYZ(row*53+i,x+s*u+w*v,y,z+s*v-w*u);
 }
 mutate?.(g);
 const apron=island?new T.Mesh(g,grass):f.floor;
 if(island){
  apron.name=f.floor.name;scene.add(apron);
  f.opaque.push({object:apron,material:grass,geometry:g,group:null});
 }
 grass.userData.realisticProfile='grass|triplanar';
 camera.copy(eye(station,-4.6,3.1,0,Math.atan(1.7/4.8)));
 camera.position.y=ground(station+4.8)+3.1;camera.updateMatrixWorld(true);
 const gl=mock.getContext();gl.drawingBufferWidth=width;gl.drawingBufferHeight=height;
 viewport.set(0,0,width,height);mock.getPixelRatio=()=>ratio;
 const old=approachScissor(axis)!(camera,width,height,false,undefined,island);
 installApproachScissor(rr,scene,camera,axis,()=>f.state.enabled);
 return {...f,apron,g,old,paint:()=>{f.draw();return Math.round(f.state.inside*ratio);}};
}
test('one wide apron scissor strictly increases coverage on either approach using both native ratios',()=>{
 for(const island of [false,true])for(const ratio of [1,1.25]){
  const f=wings(island,ratio),cut=f.paint();
  assert.equal(cut,island?(ratio===1?472:592):(ratio===1?512:648));
  assert.ok(cut>f.old&&f.old>0);assert.equal(f.state.calls,1);
  assert.deepEqual(f.box,f.orig);assert.equal(f.state.scissor,false);
  f.state.fail=true;assert.throws(f.paint,/interrupted/);
  assert.deepEqual(f.box,f.orig);assert.equal(f.state.scissor,false);
 }
});
test('missing triangles, deformed wings, changed shader or unconfirmed scale retain original center proof',()=>{
 for(const island of [false,true]){
  const index=53*12+8;
  for(const mutate of [
   (g:T.BufferGeometry)=>g.attributes.position.setX(index,999),
   (g:T.BufferGeometry)=>g.attributes.position.setY(index,1.999),
   (g:T.BufferGeometry)=>g.attributes.position.setY(index,6.2),
   (g:T.BufferGeometry)=>g.index!.setX(12*52*6+6*3,4)
  ]){
   const f=wings(island,1,mutate);assert.equal(f.paint(),f.old);assert.equal(f.state.calls,1);
  }
  type F=ReturnType<typeof wings>;
  for(const mutate of [
   (f:F)=>{f.grass.needsUpdate=true;},(f:F)=>{f.grass.customProgramCacheKey=()=>'';},
   (f:F)=>{f.grass.userData.realisticProfile='some-other-material';},
   (f:F)=>{f.grass.defines!.CUSTOM=1;}
  ]){
   const f=wings(island,1);mutate(f);assert.equal(f.paint(),f.old);assert.equal(f.state.calls,1);
  }
  const f=wings(island,1.5);assert.equal(f.paint(),f.old);
 }
});
test('ineligible pass, layer, order, geometry or opacity rejects the entire removable region',()=>{
 type F=ReturnType<typeof wings>;
 for(const island of [false,true])for(const mutate of [
  (f:F)=>{f.grass.alphaTest=.2;},(f:F)=>{f.grass.transparent=true;},(f:F)=>{f.grass.side=T.BackSide;},
  (f:F)=>{f.apron.visible=false;},(f:F)=>{f.apron.layers.set(2);},(f:F)=>{f.apron.onBeforeRender=()=>{};},
  (f:F)=>{f.apron.material=f.grass.clone();},(f:F)=>{f.apron.geometry.dispose();},(f:F)=>{f.grass.onBeforeCompile=()=>{};},
  (f:F)=>{f.g.attributes.position.needsUpdate=true;},(f:F)=>{f.g.index!.needsUpdate=true;},
  (f:F)=>{f.opaque.unshift(f.opaque.pop()!);},(f:F)=>{f.mock.domElement.dispatchEvent(new Event('webglcontextlost'));},
  (f:F)=>{f.camera.zoom=1.3;},(f:F)=>{f.rr.xr.isPresenting=true;},(f:F)=>{f.viewport.y=1;},
  (f:F)=>{f.state.enabled=false;},(f:F)=>{f.state.target=true;}
 ]){
  const f=wings(island);mutate(f);assert.equal(f.paint(),0,String(mutate));
  assert.equal(f.state.calls,1);assert.deepEqual(f.box,f.orig);assert.equal(f.state.scissor,false);
 }
});
test('wide approach resource disposal and version guards between frames',()=>{
 type F=ReturnType<typeof wings>;
 for(const island of [false,true]) for(const invalidate of [
  (f:F)=>f.grass.dispose(),(f:F)=>f.wave.dispose(),(f:F)=>f.near.geometry.dispose(),
  (f:F)=>f.apron.geometry.dispose(),(f:F)=>f.floor.geometry.dispose(),(f:F)=>{f.scene.remove(f.apron);},
  (f:F)=>{f.g.index=f.g.index!.clone();},(f:F)=>{f.g.attributes.position=f.g.attributes.position.clone();},
  (f:F)=>{f.g.attributes.position.needsUpdate=true;},(f:F)=>{f.g.index!.needsUpdate=true;},
  (f:F)=>{f.g.setDrawRange(1,Infinity);},(f:F)=>{f.g.addGroup(0,12);},
  (f:F)=>{f.g.morphAttributes.position=[f.g.attributes.position];},(f:F)=>{f.apron.material=f.grass.clone();},
  (f:F)=>{f.apron.geometry=f.g.clone();},(f:F)=>{f.rr.domElement.dispatchEvent(new Event('webglcontextlost'));}
 ]){
   const f=wings(island,1.25);
   assert.ok(f.paint()>f.old);invalidate(f);
   assert.equal(f.paint(),0,String(invalidate));assert.equal(f.state.calls,2);assert.deepEqual(f.box,f.orig);assert.equal(f.state.scissor,false);
 }
});
test('wide approach camera or pass mutation between draws',()=>{
 type F=ReturnType<typeof wings>;
 for(const island of [false,true])for(const invalidate of [
  (f:F)=>{f.camera.near=.1;},(f:F)=>{f.camera.fov=40;},(f:F)=>{f.camera.filmOffset=.1;},
  (f:F)=>{f.camera.setViewOffset(1440,900,0,0,1400,860);},(f:F)=>{f.camera.matrixWorldInverse.elements[0]+=.001;},
  (f:F)=>{f.camera.matrixWorld.elements[3]=.01;},(f:F)=>{f.camera.projectionMatrix.elements[8]=.01;},
  (f:F)=>{f.camera.scale.x=1.001;f.camera.scale.y=1/1.001;f.camera.updateMatrixWorld();},
  (f:F)=>{f.scene.overrideMaterial=f.grass;},(f:F)=>{f.rr.clippingPlanes.push(new T.Plane());},
  (f:F)=>{f.state.target=true;},(f:F)=>{f.rr.xr.isPresenting=true;},
  (f:F)=>{f.grass.displacementMap=new T.Texture();},(f:F)=>{f.grass.onBeforeRender=()=>{};},
  (f:F)=>{f.g.setDrawRange(1,Infinity);},(f:F)=>{f.grass.alphaHash=true;},
  (f:F)=>{f.grass.stencilWrite=true;},(f:F)=>{f.grass.transparent=true;},
  (f:F)=>{f.apron.matrixWorld.elements[12]=.01;},(f:F)=>{f.grass.clippingPlanes=[new T.Plane()];}
 ]){
   const f=wings(island,1);
   assert.ok(f.paint()>f.old);invalidate(f);
   assert.equal(f.paint(),0,String(invalidate));assert.equal(f.state.calls,2);assert.deepEqual(f.box,f.orig);assert.equal(f.state.scissor,false);
 }
});
test('wide approach scales, precision and program replacement restore center or disable',()=>{
 for(const island of [false,true]){
  const f=wings(island,1);
  assert.ok(f.paint()>f.old);let scale=1;
  f.mock.getPixelRatio=()=>scale;
  for(const ratio of [1.5,1.2,1.75,2,1.25,1]){
    scale=ratio;const gl=f.mock.getContext();const w=gl.drawingBufferWidth=1440*ratio,h=gl.drawingBufferHeight=900*ratio;
    f.viewport.set(0,0,w,h);
    f.draw();
    const actual=Math.round(f.state.inside*ratio),old=approachScissor(axis)!(f.camera,w,h,false,undefined,island);
    if(ratio===1||ratio===1.25)assert.ok(actual>old);else assert.equal(actual,old);
  }
  const key=f.grass.customProgramCacheKey,now=key.call(f.grass);
  f.grass.customProgramCacheKey=()=>now;assert.equal(f.paint(),f.old);
  f.grass.customProgramCacheKey=key;assert.ok(f.paint()>f.old);f.grass.needsUpdate=true;assert.equal(f.paint(),f.old);
  f.grass.precision='mediump';assert.equal(f.paint(),0);
 }
});
