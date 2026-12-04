// Review-only visual enhancement. All survey positions, indices and physics remain unchanged.
// Physically based transmission is screen-space, not ray-traced; optical values are artistic.
import * as T from 'three';
import {Z_WAVE_GLSL as WAVE,zSurfaceGrid} from './seabreacherZSurface.mjs';
import {Z_OPTICS,waterOptics,cinematic4K,filterLimit,wakeStrength,particleVolume} from './seabreacherZOptics.mjs';
const TAU=Math.PI*2;
const mix=(a,b,t)=>a+(b-a)*t;
function tile(kind,size=128){
 const bytes=new Uint8Array(size*size*4);
 const height=(u,v)=>.38*Math.sin(TAU*(3*u+2*v))+.24*Math.sin(TAU*(7*u-5*v))+.14*Math.cos(TAU*(13*u+11*v))+.07*Math.sin(TAU*(29*u-17*v));
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const u=x/size,v=y/size,i=(y*size+x)*4;
  if(kind==='sediment'){
   const k=Math.round(199+35*height(u,v));bytes[i]=k;bytes[i+1]=Math.max(0,k-4);bytes[i+2]=Math.max(0,k-12);
  }else{
   const h=1/size,dx=(height(u+h,v)-height(u-h,v))*.95,dz=(height(u,v+h)-height(u,v-h))*.95,l=Math.hypot(dx,dz,1);
   bytes[i]=Math.round(127.5*(1-dx/l));bytes[i+1]=Math.round(127.5*(1-dz/l));bytes[i+2]=Math.round(127.5*(1+1/l));
  }
  bytes[i+3]=255;
 }
 const t=new T.DataTexture(bytes,size,size,T.RGBAFormat);
 t.colorSpace=kind==='sediment'?T.SRGBColorSpace:T.NoColorSpace;
 t.wrapS=t.wrapT=T.RepeatWrapping;t.generateMipmaps=true;t.minFilter=T.LinearMipmapLinearFilter;t.magFilter=T.LinearFilter;t.needsUpdate=true;
 return t;
}
function glowTile(){
 const n=64,data=new Uint8Array(n*n*4);
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){
  const d=Math.hypot((x+.5-n/2)/(n/2),(y+.5-n/2)/(n/2)),a=Math.exp(-d*d*8)*Math.max(0,1-d),i=(y*n+x)*4;
  data[i]=data[i+1]=data[i+2]=255;data[i+3]=Math.round(a*180);
 }
 const t=new T.DataTexture(data,n,n,T.RGBAFormat);t.needsUpdate=true;return t;
}
function replaceChunk(source,chunk,code){
 const key='#include <'+chunk+'>';
 if(source.split(key).length!==2)throw Error('Unexpected Three.js shader chunk: '+chunk);
 return source.replace(key,code);
}
function bedUV(mesh){
 const g=mesh.geometry,p=g.attributes.position,n=g.attributes.normal,uv=new Float32Array(p.count*2);
 for(let i=0;i<p.count;i++){
  const x=p.getX(i)+mesh.position.x,y=p.getY(i)+mesh.position.y,z=p.getZ(i)+mesh.position.z;
  const ny=Math.abs(n?.getY(i)??1),nx=Math.abs(n?.getX(i)??0);
  uv[2*i]=(ny>.5?x:nx>.5?z:x)*.42;uv[2*i+1]=(ny>.5?z:y)*.42;
 }
 const old=g.getAttribute('uv');g.setAttribute('uv',new T.BufferAttribute(uv,2));
 return ()=>{if(old)g.setAttribute('uv',old);else g.deleteAttribute('uv');};
}
function bedMaterial(base,uniforms,sediment,normals){
 const material=base.clone();material.map=sediment;material.normalMap=normals;material.normalScale.set(.30,.30);
 material.roughness=.92;
 material.onBeforeCompile=shader=>{
  Object.assign(shader.uniforms,uniforms);
  shader.vertexShader='varying vec3 vZWorld;\n'+shader.vertexShader;
  shader.vertexShader=replaceChunk(shader.vertexShader,'begin_vertex','#include <begin_vertex>\nvZWorld=(modelMatrix*vec4(transformed,1.0)).xyz;');
  shader.fragmentShader=WAVE+'\nuniform vec3 zSun;uniform vec3 zAbsorption;varying vec3 vZWorld;\n'+shader.fragmentShader;
  shader.fragmentShader=replaceChunk(shader.fragmentShader,'color_fragment','#include <color_fragment>\nfloat zDepth=max(0.,-vZWorld.y);vec3 zTransmission=exp(-zAbsorption*zDepth);diffuseColor.rgb*=mix(vec3(.18,.30,.38),vec3(1.),zTransmission);');
  shader.fragmentShader=replaceChunk(shader.fragmentShader,'emissivemap_fragment',String.raw`#include <emissivemap_fragment>
   vec2 p=vZWorld.xz+zSun.xz*zDepth/max(.22,zSun.y);
   float w=zHeight(p);
   float a=pow(1.-abs(sin(p.x*2.4+p.y*.7+w*13.+zTime*.58)),7.);
   float b=pow(1.-abs(sin(p.y*2.0-p.x*.83+zHeight(p+vec2(1.3,2.1))*14.-zTime*.46)),7.);
   float c=clamp(a+b+a*b*.8,0.,1.8)*exp(-zDepth*.18)*max(.15,zSun.y);
   totalEmissiveRadiance+=vec3(.16,.27,.20)*c;
  `);
 };
 material.customProgramCacheKey=()=> 'z-survey-optics-bed-v1';
 return material;
}
function waterMaterial(uniforms,ripples,swells){
 const m=new T.MeshPhysicalMaterial({color:0x9cc6c2,metalness:0,roughness:.13,transmission:.92,thickness:.12,ior:Z_OPTICS.surfaceIOR,normalMap:ripples,normalScale:new T.Vector2(.48,.48),clearcoat:1,clearcoatRoughness:.15,clearcoatNormalMap:swells,clearcoatNormalScale:new T.Vector2(.35,.35),side:T.DoubleSide});
 m.onBeforeCompile=shader=>{
  Object.assign(shader.uniforms,uniforms);
  shader.vertexShader=WAVE+'\n'+shader.vertexShader;
  shader.vertexShader=replaceChunk(shader.vertexShader,'beginnormal_vertex',String.raw`#include <beginnormal_vertex>
   vec2 zP=(modelMatrix*vec4(position,1.)).xz;float zH=zHeight(zP);
   objectNormal=normalize(vec3(-(zHeight(zP+vec2(.05,0.))-zHeight(zP-vec2(.05,0.)))/.1,1.,-(zHeight(zP+vec2(0.,.05))-zHeight(zP-vec2(0.,.05)))/.1));`);
  shader.vertexShader=replaceChunk(shader.vertexShader,'begin_vertex','#include <begin_vertex>\ntransformed.y+=zH;');
 };
 m.customProgramCacheKey=()=> 'z-wave-transmission-v1';
 return m;
}
function particleCloud(bounds,count,uniforms){
 const region=particleVolume(bounds);
 if(!region)return null;
 let seed=2084;
 const rng=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
 const p=[],size=[],alpha=[];
 for(let i=0;i<count;i++){
  p.push(mix(region.minX,region.maxX,rng()),mix(region.minY,region.maxY,rng()),mix(region.minZ,region.maxZ,rng()));
  size.push(mix(.9,3.8,rng()));alpha.push(mix(.10,.48,rng()));
 }
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setAttribute('zSize',new T.Float32BufferAttribute(size,1));g.setAttribute('zAlpha',new T.Float32BufferAttribute(alpha,1));g.computeBoundingSphere();g.boundingSphere.radius+=.25;
 const m=new T.ShaderMaterial({uniforms:{zTime:uniforms.zTime,zPixelScale:{value:1}},transparent:true,depthWrite:false,
 vertexShader:String.raw`uniform float zTime,zPixelScale;attribute float zSize,zAlpha;varying float vAlpha;
 void main(){vec3 p=position;float k=position.x*.37+position.z*.21;
 p+=vec3(sin(zTime*.22+k)*.16,sin(zTime*.31+k*2.)*.12,cos(zTime*.18+k)*.16);
 vec4 mv=modelViewMatrix*vec4(p,1.);float dist=max(0.,-mv.z);
 vAlpha=zAlpha*exp(-dist*.09)*smoothstep(.15,.6,dist);
 gl_PointSize=clamp(zSize*zPixelScale*3./max(.9,dist),1.,9.*zPixelScale);gl_Position=projectionMatrix*mv;}`,
 fragmentShader:String.raw`varying float vAlpha;void main(){float r=length(gl_PointCoord-.5)*2.;float a=(1.-smoothstep(.15,1.,r))*vAlpha;if(a<.01)discard;gl_FragColor=vec4(.48,.70,.63,a);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`});
 const cloud=new T.Points(g,m);cloud.name='Suspended freshwater particles (artistic)';return cloud;
}
function cockpitGlass(cockpit,normal){
 if(!cockpit)return null;
 const g=new T.PlaneGeometry(1.24,.88,24,16),p=g.attributes.position;
 for(let i=0;i<p.count;i++)p.setZ(i,.12*(Math.pow(p.getX(i)/.62,2)+Math.pow(p.getY(i)/.44,2)));
 g.computeVertexNormals();
 const m=new T.MeshPhysicalMaterial({color:0xc6dbdb,metalness:0,roughness:.075,transmission:.96,thickness:.045,ior:Z_OPTICS.glassIOR,normalMap:normal,normalScale:new T.Vector2(.025,.025),side:T.DoubleSide});
 const pane=new T.Mesh(g,m);pane.position.set(0,.04,-1.08);pane.name='Z cockpit screen-space refractive glazing';cockpit.root.add(pane);return pane;
}
export function createSeabreacherCinematic({scene,camera,sun,beds,bounds,originalSurface=null,vessel=null,cockpit=null}){
 const uniforms={zTime:{value:0},zVessel:{value:new T.Vector2()},zForward:{value:new T.Vector2(0,1)},zWake:{value:0},zSun:{value:sun.position.clone().sub(sun.target.position).normalize()},zAbsorption:{value:new T.Vector3(...Z_OPTICS.absorption)}};
 const sediment=tile('sediment'),normals=tile('normal'),ripples=tile('normal'),swells=tile('normal'),glassNormal=tile('normal'),glow=glowTile();
 const textures=[sediment,normals,ripples,swells,glassNormal,glow];
 const restores=[],materials=new Set(),bedMaterials=new Map();
 for(const mesh of beds){
  if(!mesh?.isMesh||mesh.material.isMaterial!==true)throw Error('Expected a single review terrain material');
  const old=mesh.material,receive=mesh.receiveShadow;
  if(!bedMaterials.has(old))bedMaterials.set(old,bedMaterial(old,uniforms,sediment,normals));
  const m=bedMaterials.get(old);materials.add(m);mesh.material=m;mesh.receiveShadow=true;
  const restoreUV=bedUV(mesh);restores.push(()=>{mesh.material=old;mesh.receiveShadow=receive;restoreUV();});
 }
 const width=bounds.maxX-bounds.minX,length=bounds.maxZ-bounds.minZ;
 ripples.repeat.set(width/1.8,length/1.8);swells.repeat.set(width/7,length/7);
 const grid=zSurfaceGrid(bounds);
 const surface=new T.Mesh(new T.PlaneGeometry(width,length,grid.segmentsX,grid.segmentsZ).rotateX(-Math.PI/2),waterMaterial(uniforms,ripples,swells));
 surface.name='Z cinematic PBR wave surface';surface.position.set((bounds.minX+bounds.maxX)/2,0,(bounds.minZ+bounds.maxZ)/2);scene.add(surface);
 if(originalSurface){const visible=originalSurface.visible;originalSurface.visible=false;restores.push(()=>originalSurface.visible=visible);}
 const particles=particleCloud(bounds,Math.min(1800,Math.max(240,Math.round(width*length*.5))),uniforms);if(particles)scene.add(particles);
 const pane=cockpitGlass(cockpit,glassNormal),lamps=[];
 if(vessel){
  vessel.root.traverse(o=>{
   if(!o.isMesh)return;
   const cast=o.castShadow;
   if(o.name!=='Panoramic cockpit canopy'&&!o.name.startsWith('Observation lamp'))o.castShadow=true;
   restores.push(()=>o.castShadow=cast);
   if(o.name==='Panoramic cockpit canopy'){
    const old=o.material,m=new T.MeshPhysicalMaterial({color:0xa2c1c7,roughness:.09,metalness:0,transmission:.93,thickness:.09,ior:Z_OPTICS.glassIOR,normalMap:glassNormal,normalScale:new T.Vector2(.035,.035),side:T.DoubleSide});
    o.material=m;materials.add(m);restores.push(()=>o.material=old);
   }
   if(o.name.startsWith('Observation lamp'))lamps.push({mesh:o});
  });
  for(const l of lamps){
   const sprite=new T.Sprite(new T.SpriteMaterial({map:glow,color:0x94dce7,transparent:true,blending:T.AdditiveBlending,depthWrite:false,opacity:.65,toneMapped:false}));
   sprite.scale.set(.85,.85,1);const light=new T.PointLight(0x9fe2ec,0,10,2);l.mesh.add(sprite,light);l.sprite=sprite;l.light=light;
  }
 }
 const oldSun={castShadow:sun.castShadow,position:sun.position.clone(),target:sun.target.position.clone(),targetParent:sun.target.parent,mapSize:sun.shadow.mapSize.clone(),autoUpdate:sun.shadow.autoUpdate,bias:sun.shadow.bias,normalBias:sun.shadow.normalBias,cam:{left:sun.shadow.camera.left,right:sun.shadow.camera.right,top:sun.shadow.camera.top,bottom:sun.shadow.camera.bottom,near:sun.shadow.camera.near,far:sun.shadow.camera.far},map:sun.shadow.map};
 sun.castShadow=true;sun.shadow.autoUpdate=true;sun.shadow.bias=-.00012;sun.shadow.normalBias=.035;sun.shadow.mapSize.set(Z_OPTICS.shadowSize,Z_OPTICS.shadowSize);
 Object.assign(sun.shadow.camera,{left:-25,right:25,top:25,bottom:-25,near:.2,far:140});sun.shadow.camera.updateProjectionMatrix();
 if(!sun.target.parent)scene.add(sun.target);
 const deep=new T.Color(0x18263f),shallow=new T.Color(0x376e6a),sky=new T.Color(0x91bcc7),fog=new T.FogExp2(shallow,.05);
 const oldFog=scene.fog,oldBackground=scene.background.clone();const colorScratch=new T.Color(),shadowCenter=new T.Vector3();let time=0,aniso=0,shadowSize=0,target4k=null,blitScene=null,blitCamera=null,blit=null,disposed=false;
 let capabilityRenderer=null,capabilityContext=null,capabilityCanvas=null,capabilityParameterReader=null,capabilityExtensionReader=null,capabilityLimits=null;
 const invalidateCapabilities=()=>{capabilityLimits=null;};
 function releaseCapabilities(){
  capabilityCanvas?.removeEventListener('webglcontextlost',invalidateCapabilities);
  capabilityCanvas?.removeEventListener('webglcontextrestored',invalidateCapabilities);
  capabilityRenderer=capabilityContext=capabilityCanvas=capabilityParameterReader=capabilityExtensionReader=null;invalidateCapabilities();
 }
 function observeCapabilities(renderer,gl){
  if(capabilityRenderer===renderer&&capabilityContext===gl&&capabilityCanvas===renderer.domElement&&capabilityParameterReader===gl.getParameter&&capabilityExtensionReader===gl.getExtension)return;
  releaseCapabilities();capabilityRenderer=renderer;capabilityContext=gl;capabilityCanvas=renderer.domElement;
  capabilityParameterReader=gl.getParameter;capabilityExtensionReader=gl.getExtension;
  capabilityCanvas.addEventListener('webglcontextlost',invalidateCapabilities);
  capabilityCanvas.addEventListener('webglcontextrestored',invalidateCapabilities);
 }
 function capabilities4K(gl){
  if(gl.isContextLost()){invalidateCapabilities();throw Error('4K HDR review unavailable while the WebGL context is lost');}
  if(!capabilityLimits){
   // These limits are immutable until context restoration. Keep actual target
   // completeness and viewport validation in the render path below.
   const limits={maxRenderbufferSize:gl.getParameter(gl.MAX_RENDERBUFFER_SIZE),halfFloatColor:!!gl.getExtension('EXT_color_buffer_float')};
   if(gl.isContextLost()){invalidateCapabilities();throw Error('4K HDR review unavailable while the WebGL context is lost');}
   capabilityLimits=limits;
  }
  return capabilityLimits;
 }
 function render(renderer,{dt=0,reduced=false,snapshot=null,force4k=false,surfaceState=null}={}){
  if(disposed)throw Error('Disposed cinematic review');
  if(surfaceState&&Number.isFinite(surfaceState.time))time=surfaceState.time;else if(!reduced&&Number.isFinite(dt))time+=Math.max(0,Math.min(.1,dt));
  uniforms.zTime.value=time;
  const p=snapshot?.pose;
  if(surfaceState){uniforms.zVessel.value.set(surfaceState.vessel.x,surfaceState.vessel.z);uniforms.zForward.value.set(surfaceState.forward.x,surfaceState.forward.z);uniforms.zWake.value=surfaceState.wake;}else if(p){uniforms.zVessel.value.set(p.x,p.z);uniforms.zForward.value.set(Math.sin(p.heading),Math.cos(p.heading));uniforms.zWake.value=wakeStrength(snapshot.speed,p.depth);}else uniforms.zWake.value=0;
  ripples.offset.set((time*.014)%1,(time*.019)%1);swells.offset.set((-time*.004)%1,(time*.007)%1);
  const optics=waterOptics(-camera.position.y),under=Math.max(0,Math.min(1,(.22-camera.position.y)/.44));
  scene.background.copy(sky).lerp(colorScratch.copy(shallow).lerp(deep,optics.blend),under);fog.color.copy(scene.background);fog.density=mix(.009,optics.fogDensity,under);scene.fog=fog;
  if(particles)particles.visible=under>.5;
  for(const l of lamps){const strength=snapshot?.light==='survey'?1:snapshot?.light==='dim'?.22:0;l.sprite.visible=under>.5&&strength>0;l.sprite.material.opacity=.65*strength;l.light.intensity=under>.5?6*strength:0;}
  const center=p?shadowCenter.set(p.x,-Math.min(8,p.depth+3),p.z):shadowCenter.set((bounds.minX+bounds.maxX)/2,-Math.min(6,bounds.minimumDepth),(bounds.minZ+bounds.maxZ)/2);
  sun.target.position.copy(center);sun.position.copy(center).addScaledVector(uniforms.zSun.value,55);sun.target.updateMatrixWorld();
  if(!aniso){aniso=filterLimit(renderer.capabilities.getMaxAnisotropy());for(const tex of textures.slice(0,5)){tex.anisotropy=aniso;tex.needsUpdate=true;}shadowSize=Math.min(Z_OPTICS.shadowSize,renderer.capabilities.maxTextureSize);sun.shadow.mapSize.set(shadowSize,shadowSize);}
  const gl=renderer.getContext(),native=renderer.getDrawingBufferSize(new T.Vector2()),previousTarget=renderer.getRenderTarget(),previousViewport=renderer.getViewport(new T.Vector4()),previousScissor=renderer.getScissor(new T.Vector4()),previousScissorTest=renderer.getScissorTest();
  observeCapabilities(renderer,gl);
  const oldAspect=camera.aspect,oldEnabled=renderer.shadowMap.enabled,oldAuto=renderer.shadowMap.autoUpdate,oldNeeds=renderer.shadowMap.needsUpdate,oldClear=renderer.autoClear;
  let plan=null,drawCalls=0,triangles=0;
  try{
   renderer.shadowMap.enabled=true;renderer.shadowMap.autoUpdate=true;renderer.autoClear=true;
   if(force4k){
    if(previousTarget!==null)throw Error('4K review requires the canvas target');
    plan=cinematic4K(native.x,native.y,{maxTextureSize:renderer.capabilities.maxTextureSize,...capabilities4K(gl)});
    if(!target4k||target4k.width!==plan.width||target4k.height!==plan.height){
     target4k?.dispose();target4k=new T.WebGLRenderTarget(plan.width,plan.height,{type:T.HalfFloatType,depthBuffer:true,stencilBuffer:false,generateMipmaps:false});
     // Retain the normal canvas AA setting on the explicit stress target where supported.
     target4k.samples=gl.getContextAttributes()?.antialias?Math.min(4,gl.getParameter(gl.MAX_SAMPLES)):0;
     if(!blit){blitScene=new T.Scene();blitScene.background=new T.Color(0);blitCamera=new T.OrthographicCamera(-1,1,1,-1,.01,2);blitCamera.position.z=1;blit=new T.Mesh(new T.PlaneGeometry(2,2),new T.MeshBasicMaterial({depthTest:false,depthWrite:false,toneMapped:true}));blitScene.add(blit);}
     blit.material.map=target4k.texture;blit.material.needsUpdate=true;
    }
    camera.aspect=plan.width/plan.height;camera.updateProjectionMatrix();
    if(particles)particles.material.uniforms.zPixelScale.value=plan.height/1080;
    renderer.setRenderTarget(target4k);renderer.setScissorTest(false);renderer.render(scene,camera);
    drawCalls=renderer.info.render.calls;triangles=renderer.info.render.triangles;
    const viewport=gl.getParameter(gl.VIEWPORT);
    if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE||viewport[2]!==plan.width||viewport[3]!==plan.height)throw Error('4K render target not complete at requested resolution');
    renderer.setRenderTarget(null);renderer.setViewport(previousViewport);renderer.setScissor(previousScissor);renderer.setScissorTest(previousScissorTest);
    blit.scale.set(plan.fitX,plan.fitY,1);renderer.render(blitScene,blitCamera);
   }else{
    if(target4k){target4k.dispose();target4k=null;if(blit){blit.material.map=null;blit.material.needsUpdate=true;}}
    if(particles)particles.material.uniforms.zPixelScale.value=native.y/1080;
    renderer.render(scene,camera);drawCalls=renderer.info.render.calls;triangles=renderer.info.render.triangles;
   }
   return {mode:force4k?'cinematic-4k':'cinematic-native',width:plan?.width??native.x,height:plan?.height??native.y,displayWidth:native.x,displayHeight:native.y,anisotropy:aniso,shadowSize:sun.shadow.map?.width??0,requestedShadowSize:shadowSize,drawCalls,triangles,depth:optics.depth,transmittance:optics.transmittance,wake:uniforms.zWake.value,particles:particles?.geometry.attributes.position.count??0,waterIOR:Z_OPTICS.surfaceIOR,glassIOR:Z_OPTICS.glassIOR,screenSpaceTransmission:true,cockpitGlassVisible:!!(pane&&cockpit.root.visible),activeLampGlows:lamps.filter(l=>l.sprite.visible).length,causticTime:time};
  }finally{
   if(renderer.getRenderTarget()!==previousTarget)renderer.setRenderTarget(previousTarget);
   renderer.setViewport(previousViewport);renderer.setScissor(previousScissor);renderer.setScissorTest(previousScissorTest);
   renderer.shadowMap.enabled=oldEnabled;renderer.shadowMap.autoUpdate=oldAuto;renderer.shadowMap.needsUpdate=oldNeeds;renderer.autoClear=oldClear;
   if(camera.aspect!==oldAspect){camera.aspect=oldAspect;camera.updateProjectionMatrix();}
  }
 }
 return {render,dispose(){
  if(disposed)return;disposed=true;
  releaseCapabilities();
  for(const f of restores.reverse())f();
  for(const m of materials)m.dispose();
  for(const o of [surface,particles,pane])if(o){o.removeFromParent();o.geometry.dispose();o.material.dispose();}
  for(const l of lamps){l.sprite.removeFromParent();l.sprite.material.dispose();l.light.removeFromParent();}
  for(const t of textures)t.dispose();
  target4k?.dispose();if(blit){blit.geometry.dispose();blit.material.dispose();}
  if(sun.shadow.map!==oldSun.map){sun.shadow.map?.dispose();sun.shadow.map=oldSun.map;}
  sun.castShadow=oldSun.castShadow;sun.position.copy(oldSun.position);sun.target.position.copy(oldSun.target);if(!oldSun.targetParent)sun.target.removeFromParent();sun.shadow.mapSize.copy(oldSun.mapSize);sun.shadow.autoUpdate=oldSun.autoUpdate;sun.shadow.bias=oldSun.bias;sun.shadow.normalBias=oldSun.normalBias;Object.assign(sun.shadow.camera,oldSun.cam);sun.shadow.camera.updateProjectionMatrix();scene.fog=oldFog;scene.background.copy(oldBackground);
 }};
}
