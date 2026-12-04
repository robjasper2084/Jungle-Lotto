import * as T from 'three';
const geo=new T.PlaneGeometry(11,14).rotateX(-Math.PI/2);
const mat=new T.ShaderMaterial({
 transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,
 uniforms:{sunShift:{value:new T.Vector3()},frame:{value:new T.Vector3()}},
 vertexShader:`varying vec2 ground;
 void main(){ground=position.xz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
 fragmentShader:`uniform vec3 sunShift,frame;
 varying vec2 ground;
 float hull(vec2 p,vec2 h,float r){
  vec2 a=abs(p)-h+r;
  return length(max(a,0.))+min(max(a.x,a.y),0.)-r;
 }
 void main(){
  vec2 p=ground,h=vec2(.908,frame.z);
  // Skip transparent margins. Include the largest sampled silhouette
  // and its antialiasing width, even at very shallow view angles.
  vec2 padding=abs(sunShift.xy)*1.47+vec2(.60)+fwidth(p)*2.;
  if(any(greaterThan(abs(p),h+padding)))discard;
  float d=hull(p,h-vec2(.13,.28),.44);
  float contact=.48*(1.-smoothstep(-.28,.38,d));
  float axle=min(abs(p.y-frame.x),abs(p.y-frame.y));
  vec2 radial=vec2(abs(p.x)-.788,axle)/vec2(.216,.296);
  float tires=.84*exp(-1.54*dot(radial,radial));
  // Sweep rounded sill, beltline and roof sections in the projected sun direction.
  float edge=9.;
  for(int i=0;i<7;i++){
    float y=.22+.207*float(i),upper=smoothstep(.83,1.47,y);
    vec2 shape=mix(h,vec2(.691,frame.z*.40),upper);
    edge=min(edge,hull(p-sunShift.xy*y+vec2(0.,.22*upper),shape,.30));
  }
  float blur=max(.056,fwidth(edge))+.023*length(sunShift.xy);
  float sun=sunShift.z*(1.-smoothstep(-blur,blur,edge));
  float shade=1.-(1.-sun)*(1.-max(contact,tires));
  gl_FragColor=vec4(.027,.047,.070,shade);
 }`
});
const fallback=new T.Vector3(-.57,.85,.22).normalize(),local=new T.Vector3(),q=new T.Quaternion(),base=new T.Quaternion(),e=new T.Euler();
export function shadowFor(axle){
 const mesh=new T.Mesh(geo,mat);
 mesh.name='Road contact';mesh.renderOrder=3;
 mesh.position.y=.034;
 mesh.onBeforeRender=(_r,scene)=>{
  const u=mat.uniforms;
  const sun=scene.userData.roadSun;
  local.copy(sun?.isVector3?sun:fallback);
  const strength=T.MathUtils.smoothstep(local.y,0,.19)*(.39-.31*(mesh.userData.night||0));
  local.applyQuaternion(mesh.getWorldQuaternion(q).invert());
  const y=Math.max(.39,local.y);
  u.sunShift.value.set(-local.x/y,-local.z/y,strength);
  u.frame.value.set(axle.y,axle.z,axle.w?2.43:2.20);
  mat.uniformsNeedUpdate=true
 };
 return mesh
}
// Remove body dive and cornering lean. The decal lies on the road tangent.
export function anchor(mesh,root,pitch,roll){
 base.setFromEuler(e.set(pitch,root.rotation.y,roll,'YXZ'));
 mesh.quaternion.copy(root.quaternion).invert().multiply(base)
}
