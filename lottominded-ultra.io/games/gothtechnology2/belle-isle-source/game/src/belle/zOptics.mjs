// All lengths in metres. R/G slopes, B caustic irradiance and A silt.
export const waves = `
uniform float clockZ,velocity;
uniform vec3 craftZ,lightZ;
uniform vec2 headingZ;
uniform sampler2D noiseZ;
float heightZ(vec2 p) {
 vec2 off=p-craftZ.xz;float aft=-dot(headingZ,off)*sign(velocity);
 float k=abs(dot(off,headingZ.yx*vec2(-1.,1.)))-.36*aft;
 float wake=sin(k*6.)*exp(-.9*k*k-max(aft,0.)*.11+min(craftZ.y,0.)*.63)*smoothstep(0.,2.,aft);
 return .075*sin(dot(p,vec2(.8,.32))-clockZ*1.21)+.042*sin(dot(p,vec2(-.56,1.25))-clockZ*1.6)+wake*.12*min(1.,abs(velocity)*.45);
}
vec2 slopeZ(vec2 p){
 vec2 a=texture2D(noiseZ,p*.058+clockZ*vec2(-.012,.003)).rg-.5;
 vec2 b=texture2D(noiseZ,p.yx*.37+clockZ*vec2(.014,.021)).gr-.5;
 return a*.38+b*.18+(vec2(heightZ(p+vec2(.035,0.)),heightZ(p+vec2(0.,.035)))-heightZ(p))/.035;
}
`;
export const terrain=`
 vec2 floorZ=bedWorld.xz;
 float deepZ=heightZ(floorZ)-bedWorld.y;
 vec2 rayZ=floorZ+lightZ.xz*deepZ/max(.35,lightZ.y)*.75;
 vec2 warpedZ=rayZ+.48*slopeZ(rayZ)+.08*sin(rayZ.yx*3.+clockZ);
 float webZ=texture2D(noiseZ,warpedZ*.16+clockZ*.014).b;
 float webB=texture2D(noiseZ,warpedZ.yx*.21-clockZ*.011).b;
 float grain=texture2D(noiseZ,floorZ*.52+bedWorld.y*.2).a;
 float coarse=texture2D(noiseZ,floorZ*.047).a;
 float illum=(min(webZ,webB)*2.+webZ*.72+.32*webB)*exp(-max(0.,deepZ)*.064)*lightZ.y;
 diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.19,.205,.153),.83)*(.36+grain*.85+coarse*.58);
 diffuseColor.rgb+=vec3(.23,.46,.39)*illum*(.6+.4*abs(normalize(cross(dFdx(bedWorld),dFdy(bedWorld))).y));
`;
export const composite=waves+`
varying vec2 coord;
uniform sampler2D sourceZ,depthZ;
uniform mat4 invP,worldCam;
uniform vec3 eye;
uniform float glass,ar;
vec3 local(vec2 uv){
 vec4 c=invP*vec4(uv*2.-1.,texture2D(depthZ,uv).x*2.-1.,1.);
 return c.xyz/c.w;
}
float randZ(float x){return fract(sin(x*12.73)*13643.42);}
vec3 sky(vec3 dir){
 float az=atan(dir.x,dir.z)*99.;
 float tile=fract(az),building=randZ(floor(az));
 float windows=step(.16,fract(tile*8.))*step(.31,fract(dir.y*720.));
 float h=.004+.028*pow(building,3.)+.002*step(abs(tile-.55),.19);
 float cluster=min(abs(az+17.),abs(az+198.));
 if(cluster<3.3)h=max(h,cluster<.61?.103:cluster<2.8?.072:.025);
 if(dir.y<h && dir.y>-.015)return mix(vec3(.06,.16,.22),vec3(.35,.48,.56),building*.48+.17*windows+.21*step(tile,.26));
 return mix(vec3(.98,1.45,1.52),vec3(.14,.47,.95),sqrt(max(0.,dir.y)))+
 vec3(2.8,2.2,1.4)*pow(max(0.,dot(dir,lightZ)),80.);
}
vec2 safeUv(vec2 uv){return clamp(uv,.0003,.9997);}
void main(){
 vec2 uv=coord,lens=2.*uv-1.;float facingGlass=glass*step(.5,texture2D(sourceZ,uv).a);
 vec2 refracted=safeUv(uv+lens*(.012*dot(lens,lens)-.017)*facingGlass);
 if(texture2D(sourceZ,refracted).a>.5)uv=refracted;
 vec3 v=local(uv),rd=normalize(mat3(worldCam)*v);
 float dist=length(v),lev=heightZ(eye.xz)-eye.y;
 bool wet=lev>0.;
 float dy=sign(rd.y)*max(.003,abs(rd.y));
 float hit=lev/dy;
 for(int i=0;i<4;i++) {
  float wave=heightZ(eye.xz+rd.xz*max(0.,hit));
  hit=mix(hit,(wave-eye.y)/dy,.65);
 }
 vec3 col=texture2D(sourceZ,uv).rgb;
 bool skyPixel=texture2D(depthZ,uv).x>=1.;
 if(!wet && skyPixel) col=sky(rd);
 float path=wet?dist:0.;
 vec3 sigma=vec3(.193,.078,.058);
 vec3 haze=mix(vec3(.008,.214,.227),vec3(.004,.014,.078),smoothstep(1.,13.,max(lev,0.)-rd.y*6.));
 float rim=0.;
 bool cabin=glass>.5 && facingGlass<.5;
 if(!cabin && hit>0. && hit<dist && (wet?rd.y>0.:rd.y<0.)){
  vec2 pt=eye.xz+rd.xz*hit;
  vec2 s=slopeZ(pt);
  vec3 n=normalize(vec3(-s.x,1.,-s.y))*(wet?-1.:1.);
  float nv=clamp(-dot(n,rd),.002,1.);
  vec3 through=refract(rd,n,wet?1.333:.7502);
  float f=.0204+.9796*pow(1.-nv,5.);
  vec2 bend=safeUv(uv+(transpose(mat3(worldCam))*vec3(s.x,0.,s.y)).xy*vec2(.055/ar,.055));
  if(length(local(bend))<hit)bend=uv;
  vec3 see=texture2D(sourceZ,bend).rgb;
  if(wet){
   path=hit;float windowZ=smoothstep(.653,.675,nv);
   vec3 back=vec3(.038,.217,.255)*(.7+2.*nv*nv+.5*s.x);
   vec3 transmitted=texture2D(depthZ,bend).x>=1.?sky(normalize(through+vec3(.00001))):see;
   col=mix(back,transmitted,windowZ*(1.-f));
  }else{
   vec3 tr=exp(-sigma*max(0.,length(local(bend))-hit));
   vec3 refl=sky(reflect(rd,n));
   vec3 halfV=normalize(lightZ-rd);float nh=max(0.,dot(n,halfV)),nl=max(0.,dot(n,lightZ));
   float ggx=.004/(3.14159*pow(1.-.996*nh*nh,2.));
   float vis=1./(4.*mix(nv,1.,.04)*mix(nl,1.,.04));
   col=mix(see*tr+haze*(1.-tr),refl,f)+vec3(1.,.91,.75)*ggx*vis*f*nl;
  }
  rim=exp(-abs(dist-hit)*18.)*.18;
 }
 if(wet&&!cabin){
  float d=min(path,52.);
  vec3 tr=exp(-sigma*d);
  vec3 colorDepth=exp(-vec3(.055,.021,.008)*max(0.,lev-rd.y*d));
  col=col*tr*colorDepth+haze*(1.-tr);
  // Short stratified integration of surface-modulated sun shafts.
  float beam=0.;
  for(int i=0;i<8;i++){
   float z=min(d,20.)*(float(i)+.5)/8.;
   vec3 samplePos=eye+rd*z;
   vec2 beamUV=samplePos.xz-lightZ.xz*samplePos.y/max(.28,lightZ.y);
   float value=texture2D(noiseZ,beamUV*.023+clockZ*.002).r;
   beam+=smoothstep(.54,.80,value)*exp(.097*min(0.,samplePos.y)-.105*z);
  }
  col+=vec3(.12,.44,.51)*beam*.115*(1.-exp(-.16*d));
 }
 if(cabin)col*=vec3(.74,.88,.96);
 col+=rim*vec3(.33,.76,.72);
 col=mix(col,col*vec3(.93,1.,1.03)+vec3(.01,.025,.03)*pow(min(length(lens),1.),4.),facingGlass);
 // Restrained shoulder preserves hot lamp cores. No full-frame blur.
 col*=1.-.13*dot(lens,lens);
 gl_FragColor=vec4(1.-exp(-1.38*pow(max(col,vec3(0.)),vec3(1.115))),1.);
 #include <colorspace_fragment>
}
`;
