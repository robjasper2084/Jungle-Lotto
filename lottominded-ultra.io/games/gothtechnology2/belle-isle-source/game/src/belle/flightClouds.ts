import * as T from 'three';
import {flightCloudLayout,flightCloudOpacity,flightCloudHeightOffset,flightCloudDistanceLimit,cloudDistanceFade,wrapFlightCloud,cloudEnvelope,type FlightCloud} from './flightCloudModel.ts';
type Frame={clock:number;coverage:number;density:number;humidity:number;rain:number;windX:number;windZ:number;day:number;sun:T.Vector3;color:T.Color;quality:string;reduced:boolean;active:boolean};
type Entry={cloud:FlightCloud;world:FlightCloud;distance:number;opacity:number};
const vertex=`
attribute float cloudOpacity,cloudSeed;
varying vec3 vWorld,vCenter,vRadii;
varying float vOpacity,vSeed;
void main(){
 vec4 world=modelMatrix*instanceMatrix*vec4(position,1.);
 vWorld=world.xyz;
 vCenter=(modelMatrix*instanceMatrix*vec4(0.,0.,0.,1.)).xyz;
 vRadii=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
 vOpacity=cloudOpacity;vSeed=cloudSeed;
 gl_Position=projectionMatrix*viewMatrix*world;
}`;
const fragment=`
uniform sampler2D cloudNoise;
uniform vec3 cloudSun,cloudColor;
uniform float cloudDay,cloudSteps;
uniform mat4 cloudProjection;
varying vec3 vWorld,vCenter,vRadii;
varying float vOpacity,vSeed;
void main(){
 if(vOpacity<.002)discard;
 vec3 ray=normalize(vWorld-cameraPosition);
 vec3 origin=(cameraPosition-vCenter)/vRadii,dir=ray/vRadii;
 float a=dot(dir,dir),b=dot(origin,dir),c=dot(origin,origin)-1.;
 float discriminant=b*b-a*c;
 if(discriminant<=0.)discard;
 float delta=sqrt(discriminant),entry=max(0.,(-b-delta)/a),exit=(-b+delta)/a;
 if(exit<=entry)discard;
 float stepLength=(exit-entry)/cloudSteps,trans=1.;
 vec3 radiance=vec3(0.);
 for(int i=0;i<5;i++){
  if(float(i)>=cloudSteps)break;
  vec3 p=origin+dir*(entry+(float(i)+.5)*stepLength);
  float envelope=1.-smoothstep(.28,1.,length(p));
  vec2 uv=p.xz*.31+p.y*vec2(.21,-.17)+vec2(vSeed*.61,vSeed*.39);
  vec4 broad=texture2D(cloudNoise,uv);
  float detail=texture2D(cloudNoise,uv*2.7+p.y*.21).g;
  float density=envelope*smoothstep(.25,.62,broad.r*.77+detail*.23)*vOpacity;
  float opacity=1.-exp(-density*stepLength*.015);
  float upper=smoothstep(-.65,.85,p.y);
  float sunlight=.5+.5*dot(normalize(p+vec3(.001)),cloudSun);
  vec3 shaded=cloudColor*mix(.52,1.35,clamp(.52*upper+.48*sunlight,0.,1.));
  shaded*=mix(.57,1.,cloudDay);
  radiance+=trans*shaded*opacity;trans*=1.-opacity;
  if(trans<.015)break;
 }
 float alpha=1.-trans;
 if(alpha<.003)discard;
 // Use the first volume intersection, rather than the proxy's back face, for opaque-scene depth.
 // The proxy is transparent and does not alter the depth buffer or shadow maps.
 vec4 clip=cloudProjection*viewMatrix*vec4(cameraPosition+ray*max(entry,.12),1.);
 gl_FragDepth=clamp(clip.z/max(clip.w,.00001)*.5+.5,0.,1.);
 gl_FragColor=vec4(radiance/max(alpha,.0001),alpha);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`;
/** One instanced transparent draw, up to 28 fixed world-space ellipsoid volumes.
 * Short bounded optical integration, with a cheaper Smooth-only sampling budget.
 * Not a full-screen pass, not hardware ray tracing, and no aircraft/terrain mutation.
 */
export class FlightClouds{
 private entries:Entry[]=flightCloudLayout().map(cloud=>({cloud,world:{...cloud},distance:0,opacity:0}));
 private geometry=new T.SphereGeometry(1,16,12);
 private opacity=new T.InstancedBufferAttribute(new Float32Array(this.entries.length),1).setUsage(T.DynamicDrawUsage);
 private seeds=new T.InstancedBufferAttribute(new Float32Array(this.entries.length),1).setUsage(T.DynamicDrawUsage);
 private uniforms:{cloudNoise:T.IUniform<T.Texture>;cloudSun:T.IUniform<T.Vector3>;cloudColor:T.IUniform<T.Color>;cloudDay:T.IUniform<number>;cloudSteps:T.IUniform<number>;cloudProjection:T.IUniform<T.Matrix4>};
 private material:T.ShaderMaterial;
 private mesh:T.InstancedMesh;
 private position=new T.Vector3();private scale=new T.Vector3();private rotation=new T.Quaternion();private matrix=new T.Matrix4();
 private lastClock:number|undefined;private driftX=0;private driftZ=0;
 private active=0;private inside=0;private bandCounts={low:0,middle:0,upper:0};
 constructor(scene:T.Scene,noise:T.Texture){
  this.uniforms={cloudNoise:{value:noise},cloudSun:{value:new T.Vector3(0,1,0)},cloudColor:{value:new T.Color()},cloudDay:{value:1},cloudSteps:{value:5},cloudProjection:{value:new T.Matrix4()}};
  this.geometry.setAttribute('cloudOpacity',this.opacity);this.geometry.setAttribute('cloudSeed',this.seeds);
  this.material=new T.ShaderMaterial({uniforms:this.uniforms,vertexShader:vertex,fragmentShader:fragment,transparent:true,depthTest:true,depthWrite:false,side:T.BackSide});
  this.mesh=new T.InstancedMesh(this.geometry,this.material,this.entries.length);
  this.mesh.name='Flight V2 world-space cloud volumes';this.mesh.frustumCulled=false;this.mesh.castShadow=false;this.mesh.receiveShadow=false;
  this.mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);this.mesh.count=0;this.mesh.visible=false;scene.add(this.mesh);
 }
 async prepare(renderer:T.WebGLRenderer){
  // Precompile only this material before flight; never render or warm the entire game again.
  const staging=new T.Scene(),camera=new T.PerspectiveCamera(60,1,.08,22000);
  const preview=new T.InstancedMesh(this.geometry,this.material,1);
  preview.frustumCulled=false;staging.add(preview);
  try{await renderer.compileAsync(staging,camera);}finally{staging.remove(preview);preview.dispose();}
 }
 update(camera:T.Camera,eye:T.Vector3,frame:Frame){
  const dt=this.lastClock===undefined?0:Math.max(0,Math.min(.1,frame.clock-this.lastClock));
  this.lastClock=frame.clock;
  if(!frame.reduced){this.driftX=wrapFlightCloud(this.driftX+frame.windX*dt);this.driftZ=wrapFlightCloud(this.driftZ+frame.windZ*dt);}
  this.active=0;this.inside=0;this.bandCounts.low=this.bandCounts.middle=this.bandCounts.upper=0;
  if(!frame.active||eye.y<=65){this.mesh.visible=false;this.mesh.count=0;return;}
  const limit=flightCloudDistanceLimit(frame.quality);
  this.uniforms.cloudProjection.value.copy(camera.projectionMatrix);this.uniforms.cloudSun.value.copy(frame.sun);
  this.uniforms.cloudColor.value.copy(frame.color);this.uniforms.cloudDay.value=frame.day;this.uniforms.cloudSteps.value=frame.quality==='smooth'?3:5;
  for(const item of this.entries){
   const c=item.cloud,w=item.world;
   w.x=wrapFlightCloud(c.x+this.driftX);w.z=wrapFlightCloud(c.z+this.driftZ);
   w.y=c.y+flightCloudHeightOffset(c.band,frame.rain,frame.humidity);
   item.distance=Math.hypot(w.x-eye.x,w.y-eye.y,w.z-eye.z);
   item.opacity=flightCloudOpacity(c.band,frame.coverage,frame.density,frame.humidity,frame.rain,eye.y)*cloudDistanceFade(item.distance,limit);
   if(item.opacity>.002)this.inside=Math.max(this.inside,cloudEnvelope(w,eye.x,eye.y,eye.z)*item.opacity);
  }
  // Stable far-to-near order within the one transparent instance batch.
  this.entries.sort((a,b)=>b.distance-a.distance||a.cloud.seed-b.cloud.seed);
  for(const item of this.entries){
   if(item.opacity<=.002)continue;
   const c=item.world,index=this.active++;
   this.position.set(c.x,c.y,c.z);this.scale.set(c.rx,c.ry,c.rz);
   this.matrix.compose(this.position,this.rotation,this.scale);this.mesh.setMatrixAt(index,this.matrix);
   this.opacity.setX(index,item.opacity);this.seeds.setX(index,c.seed);this.bandCounts[c.band]++;
  }
  this.mesh.count=this.active;this.mesh.visible=this.active>0;
  if(this.active){this.mesh.instanceMatrix.needsUpdate=true;this.opacity.needsUpdate=true;this.seeds.needsUpdate=true;}
 }
 get diagnostics(){return{activeVolumes:this.active,maximumVolumes:this.entries.length,bands:{...this.bandCounts},insideEnvelope:this.inside,draws:this.active?1:0,samples:this.uniforms.cloudSteps.value};}
 dispose(){this.mesh.removeFromParent();this.mesh.dispose();this.geometry.dispose();this.material.dispose();}
}
