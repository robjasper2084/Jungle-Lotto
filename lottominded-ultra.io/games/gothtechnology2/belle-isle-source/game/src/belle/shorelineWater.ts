import * as T from 'three';
import {BEACH_SHELF_EXTENT,beachShelfDepth,segmentDistance,type BeachShelf} from './shorelineDepth.ts';
import {getDisplayedWater,displayedRiverVertex,type DisplayedWaterFrame,type WaterSample} from './displayedWater.ts';
import {DETROIT_RIVER_REALISM_ENABLED} from './detroitRiverEnvironment.ts';
import {applyDetroitRiverBeachOptics,attachDetroitRiverBed} from './detroitRiverBedFoam.ts';

/** Same diagonal, vertex coordinates and wave fade as the rendered shelf. */
export function sampleBeachWaterGrid(x:number,z:number,grid:{minX:number;minZ:number;width:number;height:number;columns:number;rows:number},frame:DisplayedWaterFrame,out:WaterSample){
 const {minX,minZ,width,height,columns,rows}=grid,stepX=width/columns,stepZ=height/rows;
 const gx=(x-minX)/stepX,gz=(z-minZ)/stepZ,ix=Math.floor(gx),iz=Math.floor(gz),u=gx-ix,v=gz-iz;
 const bx=Math.fround(minX+ix*stepX),bz=Math.fround(minZ+iz*stepZ),ex=Math.fround(minX+(ix+1)*stepX),ez=Math.fround(minZ+(iz+1)*stepZ);
 const h00=displayedRiverVertex(bx,bz,frame),h10=displayedRiverVertex(ex,bz,frame),h01=displayedRiverVertex(bx,ez,frame);
 if(u+v<=1){out.height=h00+(h10-h00)*u+(h01-h00)*v;out.dx=(h10-h00)/(ex-bx);out.dz=(h01-h00)/(ez-bz);}
 else{const h11=displayedRiverVertex(ex,ez,frame);out.height=h11+(h01-h11)*(1-u)+(h10-h11)*(1-v);out.dx=(h11-h01)/(ex-bx);out.dz=(h11-h10)/(ez-bz);}
 const length=Math.hypot(out.dx,1,out.dz);out.normalX=-out.dx/length;out.normalY=1/length;out.normalZ=-out.dz/length;out.datum=0;out.inland=false;return out;
}

/** Small mapped beach patches replace only their opaque river fragments. The
 * offshore river keeps its existing early-depth opaque pass. No depth prepass,
 * full-screen transparency or extra renderer is needed. */
export function addBeachWater(scene:T.Scene,shelf:BeachShelf,makeWater:()=>T.MeshPhysicalMaterial,realism=DETROIT_RIVER_REALISM_ENABLED){
 const bedClock={value:0};
 const patches=shelf.profiles.map(profile=>{
  const pts=profile.waterside.flatMap(e=>[e.a,e.b]);
  const minX=Math.min(...pts.map(p=>p[0]))-BEACH_SHELF_EXTENT-4;
  const minZ=Math.min(...pts.map(p=>p[1]))-BEACH_SHELF_EXTENT-4;
  const width=Math.max(...pts.map(p=>p[0]))-minX+BEACH_SHELF_EXTENT+4;
  const height=Math.max(...pts.map(p=>p[1]))-minZ+BEACH_SHELF_EXTENT+4;
  const nx=Math.min(384,Math.ceil(width/1.5)),nz=Math.min(384,Math.ceil(height/1.5));
  const filterRadius=Math.hypot(width/nx,height/nz);
  const data=new Uint8Array(nx*nz*4);
  for(let iz=0;iz<nz;iz++)for(let ix=0;ix<nx;ix++){
   const x=minX+(ix+.5)*width/nx,z=minZ+(iz+.5)*height/nz,sample=shelf.sample(x,z),k=(iz*nx+ix)*4;
   // Extrapolate depth across dry neighbors. Linear filtering of the separate
   // coverage channel must not turn a .12m shore texel into a 6m dark rim.
   const distance=Math.min(...profile.waterside.map(e=>segmentDistance(x,z,e.a,e.b)));
   data[k]=Math.round(beachShelfDepth(distance)/6*255);
   data[k+1]=sample?.beachId===profile.id?255:0;
   data[k+2]=Math.round(Math.min(BEACH_SHELF_EXTENT,distance)/BEACH_SHELF_EXTENT*255);
   // Alpha was unused. Mask confirmed dry sand without changing RGB depth,
   // shelf coverage, geometry, waves or contact sampling. The retained coast
   // band covers the full diagonal reach of a linear-filter footprint.
   data[k+3]=shelf.drySand(x,z,filterRadius)?0:255;
  }
  const texture=new T.DataTexture(data,nx,nz,T.RGBAFormat,T.UnsignedByteType);
  texture.minFilter=texture.magFilter=T.LinearFilter;texture.generateMipmaps=false;texture.needsUpdate=true;
  const columns=Math.ceil(width/4),rows=Math.ceil(height/4),position:number[]=[],beds:number[]=[],uv:number[]=[],indices:number[]=[];
  for(let iz=0;iz<=rows;iz++)for(let ix=0;ix<=columns;ix++){
   const x=minX+ix*width/columns,z=minZ+iz*height/rows;
   const distance=Math.min(...profile.waterside.map(e=>segmentDistance(x,z,e.a,e.b)));
   position.push(x,0,z);beds.push(x,-beachShelfDepth(distance),z);uv.push(x/5,z/5);
  }
  // Include one cell beyond the mask boundary; both passes use the identical
  // sampled mask, so edge cells cannot leave missing fragments or overlap.
  for(let iz=0;iz<rows;iz++)for(let ix=0;ix<columns;ix++){
   const x=minX+(ix+.5)*width/columns,z=minZ+(iz+.5)*height/rows;
   if(profile.waterside.every(e=>segmentDistance(x,z,e.a,e.b)>BEACH_SHELF_EXTENT+6))continue;
   const a=iz*(columns+1)+ix,b=a+1,c=a+columns+1,d=c+1;indices.push(a,c,b,b,c,d);
  }
  function geometry(vertices:number[]){const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(indices);g.computeVertexNormals();g.computeBoundingSphere();if(g.boundingSphere)g.boundingSphere.radius+=.5;return g;}
  const material=makeWater();material.name='Depth blended beach water';material.transparent=true;material.opacity=1;material.depthWrite=false;material.side=T.DoubleSide;
  const water=new T.Mesh(geometry(position),material);water.name='Translucent beach shelf · '+profile.id;water.receiveShadow=true;water.renderOrder=2;
  const sediment=new T.MeshStandardMaterial({name:'Authored graded beach sediment',color:0xa59d7e,roughness:.96});
  if(realism)attachDetroitRiverBed(scene,sediment,bedClock,'beachBedWorld');
  const bed=new T.Mesh(geometry(beds),sediment);bed.name='Authored submerged beach continuation · '+profile.id;bed.receiveShadow=true;
  scene.add(bed,water);
  return {id:profile.id,texture,bounds:new T.Vector4(minX,minZ,width,height),grid:{minX,minZ,width,height,columns,rows},active:{value:1},water,bed,material,sediment};
 });
 const declarations=patches.map((_,i)=>`uniform sampler2D beachMap${i};uniform vec4 beachBounds${i};uniform float beachActive${i};`).join('\n');
 const query=`vec4 beachDepthAt(vec2 p){vec4 result=vec4(6.,0.,36.,1.);${patches.map((_,i)=>`
  vec2 uv${i}=(p-beachBounds${i}.xy)/beachBounds${i}.zw;
  if(beachActive${i}>.5&&all(greaterThanEqual(uv${i},vec2(0.)))&&all(lessThanEqual(uv${i},vec2(1.)))){
   vec4 s=texture2D(beachMap${i},uv${i});result.a=min(result.a,s.a);if(s.g>.5)result.xyz=vec3(s.r*6.,1.,s.b*36.);
  }`).join('')}return result;}`;
 function uniforms(shader:Parameters<T.Material['onBeforeCompile']>[0]){
  patches.forEach((p,i)=>{shader.uniforms['beachMap'+i]={value:p.texture};shader.uniforms['beachBounds'+i]={value:p.bounds};shader.uniforms['beachActive'+i]=p.active;});
 }
 function patchMaterial(material:T.Material,kind:'opaque'|'water'|'bed'){
  if(!patches.length)return;
  const original=material.onBeforeCompile,key=material.customProgramCacheKey();
  material.onBeforeCompile=(shader,renderer)=>{
   original.call(material,shader,renderer);uniforms(shader);
   const world=kind==='bed'?'beachBedWorld':'riverWorld';
   if(kind==='bed'){
    shader.vertexShader='varying vec3 beachBedWorld;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nbeachBedWorld=(modelMatrix*vec4(transformed,1.)).xyz;');
    shader.fragmentShader='varying vec3 beachBedWorld;\n'+shader.fragmentShader;
   }
   shader.fragmentShader=declarations+'\n'+query+'\n'+shader.fragmentShader;
   shader.fragmentShader=shader.fragmentShader.replace('#include <clipping_planes_fragment>',`#include <clipping_planes_fragment>\nvec4 beachDepth=beachDepthAt(${world}.xz);\nif(beachDepth.y${kind==='opaque'?'>':'<'} .5${kind==='opaque'?'||beachDepth.a<.5':''})discard;`);
   if(realism&&kind==='water')applyDetroitRiverBeachOptics(scene,shader);
   if(!realism&&kind==='water')shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
    float shoreBlend=1.-smoothstep(26.,36.,beachDepth.z);
    float viewCos=clamp(abs(normalize(cameraPosition-riverWorld).y),.15,1.);
    float shoreFresnel=.02+.98*pow(1.-viewCos,5.);
    float depthAlpha=1.-exp(-.55*beachDepth.x/viewCos)*(1.-shoreFresnel);
    diffuseColor.a=mix(1.,depthAlpha,shoreBlend);
    outgoingLight=mix(outgoingLight,mix(vec3(.12,.36,.29),vec3(.025,.065,.15),1.-exp(-beachDepth.x*.28))*.65+outgoingLight*.45,shoreBlend*.6);
    #include <opaque_fragment>`);
   if(!realism&&kind==='bed')shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
    float grain=.91+.055*sin(beachBedWorld.x*6.3+sin(beachBedWorld.z*3.1))+.035*sin(beachBedWorld.z*13.1);
    diffuseColor.rgb*=grain*exp(-vec3(.19,.085,.035)*beachDepth.x);`);
  };
  material.customProgramCacheKey=()=>key+(realism&&kind==='water'?'-detroit-beach-depth-v1-':'-beach-depth-v2-')+kind+'-'+patches.length;material.needsUpdate=true;
 }
 for(const p of patches){patchMaterial(p.material,'water');patchMaterial(p.sediment,'bed');}
 const stats={patches:patches.length,visible:0,triangles:patches.reduce((n,p)=>n+p.water.geometry.index!.count/3*2,0),textureBytes:patches.reduce((n,p)=>n+(p.texture.image.data as Uint8Array).byteLength,0),mode:'authored beach shelf; not surveyed bathymetry'};
 let enabled=true;const eye=new T.Vector3();
 const displayed=getDisplayedWater(scene);
 const removeContact=displayed?.registerRiverPatch((x,z,frame,out)=>{
  if(frame.flat)return false;
  const sample=shelf.sample(x,z);if(!sample)return false;
  const patch=patches.find(p=>p.id===sample.beachId);if(!patch)return false;
  sampleBeachWaterGrid(x,z,patch.grid,frame,out);return true;
 });
 return {stats,patchMaterial:(m:T.Material)=>patchMaterial(m,'opaque'),setQuality(q:string){enabled=q!=='smooth';},
  update(camera:T.Camera){if(realism)bedClock.value=displayed?.snapshot().time??0;camera.getWorldPosition(eye);stats.visible=0;for(const p of patches){const b=p.bounds;
   const dx=Math.max(b.x-eye.x,0,eye.x-b.x-b.z),dz=Math.max(b.y-eye.z,0,eye.z-b.y-b.w);
   const active=enabled&&Math.hypot(dx,dz)<750;p.active.value=active?1:0;p.water.visible=p.bed.visible=active;if(active)stats.visible++;
  }},
  dispose(){removeContact?.();for(const p of patches){p.water.removeFromParent();p.bed.removeFromParent();p.water.geometry.dispose();p.bed.geometry.dispose();p.material.dispose();p.sediment.dispose();p.texture.dispose();}}
 };
}
