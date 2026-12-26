// One shared radiance field for the island sky and river. The HDR source
// is already loaded for the sky probe. No second world draw is required.
export const riverSkyGL=`
uniform sampler2D islandDayHDR;
uniform bool islandDayUpperHalf;
uniform float islandPhoto;
vec2 lakeSkyUV(vec3 d){
 return vec2(atan(d.z,d.x)*.15915494+.5,asin(clamp(.048+abs(d.y)*.94,0.,1.))*.31831+.5);
}
vec3 lakeRadiance(vec2 uv){
 // Keep lakeSkyUV in full panorama coordinates for cloud detail. Only the
 // retained daylight texture uses the upper half's local row coordinates.
 vec2 sampleUV=islandDayUpperHalf?vec2(uv.x,2.*uv.y-1.):uv;
 vec3 c=clamp(texture2D(islandDayHDR,sampleUV).rgb*.49,0.,2.);
 return pow(c,vec3(1.16))*vec3(.87,.97,1.10);
}
`;
export const dayClouds=`
if(islandPhoto>.001){
 vec2 uv=lakeSkyUV(d);
 vec3 pano=lakeRadiance(uv);
 if(cloudDetailReady>.5){
  vec2 st=vec2(uv.x,2.*uv.y-1.);
  vec3 relief=textureLod(cloudDetail,st,0.).rgb-textureLod(cloudDetail,st,1.75).rgb;
  pano*=exp(clamp(4.*relief,vec3(-.6),vec3(.6)));
 }
 float blend=islandPhoto*smoothstep(-.03,.014,d.y);
 float solar=dot(d,sunDirection);
 color=mix(color,pano,blend*(1.-smoothstep(.991,.9999,solar)));
}
`;
export const dayRiver=`
 if(islandPhoto>.001){
  vec3 incident=normalize(biP-cameraPosition);
  vec3 N=normalize(vec3(wave.x,1.,wave.y));
  vec3 ray=reflect(incident,N);
  vec3 env=mix(lakeRadiance(lakeSkyUV(ray)),lakeRadiance(lakeSkyUV(normalize(ray+vec3(.015,.24,0.)))),.28);
  vec3 body=mix(vec3(.010,.079,.083),vec3(.035,.111,.072),bankBI(biP.xz));
  float f=pow(1.-clamp(dot(-incident,N),0.,1.),4.);
  vec3 c=mix(body*(.94+.4*N.x),env*.56,.045+.76*f);
  float glint=pow(max(0.,dot(N,normalize(biSun-incident))),460.);
  c+=vec3(3.8,3.1,2.2)*glint;
  c=mix(c,vec3(.15,.23,.30),smoothstep(1200.,5200.,distance(biP,cameraPosition))*.66);
  outgoingLight=mix(outgoingLight,c,islandPhoto*.91);
 }
`;
