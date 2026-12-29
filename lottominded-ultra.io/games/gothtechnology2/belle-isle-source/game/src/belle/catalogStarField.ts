import * as T from 'three';
import {writeEquatorialToWorld,yearsSinceJ2000} from './starAstronomy.ts';

/** HYG J2000: id, RA hours, declination degrees, V magnitude, B-V, mu_alpha*cos(delta),
 * mu_delta (both mas/year), then the offline-derived linear sRGB chromaticity. */
export type CatalogStarRow=readonly (number|null)[];
export type CatalogStarSkyUniforms={
 cloudNoise:T.IUniform<T.Texture|null>;
 liveCloudOffset?:T.IUniform<T.Vector2>;
 cloudTime:T.IUniform<number>;
 coverage:T.IUniform<number>;
 density:T.IUniform<number>;
 stretch:T.IUniform<number>;
 cloudScale:T.IUniform<number>;
 overcast:T.IUniform<number>;
 volumeRadiance:T.IUniform<T.Texture|null>;
 volumeReady:T.IUniform<number>;
 night:T.IUniform<number>;
 moonDirection:T.IUniform<T.Vector3>;
 islandPhoto:T.IUniform<number>;
};

const MAX_CATALOG_STARS=10000;
const MAS_TO_RADIANS=Math.PI/(180*3600*1000);
/** The sprite's largest footprint is bounded in physical pixels, including Retina/XR. */
export const MAX_STAR_POINT_SIZE=20;
/** Display calibration, not absolute photometry: the existing zero-magnitude
 * screen flux (60 pixel-radiance units) at the centre of a 1024px, 90° cube face.
 * A probe receives this fixed angular energy regardless of its 32/64px budget. */
export const STAR_PROBE_REFERENCE_FACE_SIZE=1024;
export const STAR_PROBE_ZERO_MAG_ENERGY=60*4/(STAR_PROBE_REFERENCE_FACE_SIZE**2);

/** Exact solid angle of a cubemap texel, integrating its projected area on the sphere.
 * The four-corner antiderivative accounts for the smaller texels at face edges. */
export function starProbeTexelSolidAngle(size:number,x:number,y:number):number{
 if(!Number.isInteger(size)||size<1||!Number.isInteger(x)||!Number.isInteger(y)||x<0||y<0||x>=size||y>=size)throw new RangeError('Invalid star-probe texel');
 const x0=2*x/size-1,x1=2*(x+1)/size-1,y0=2*y/size-1,y1=2*(y+1)/size-1;
 const area=(a:number,b:number)=>Math.atan(a*b/Math.sqrt(1+a*a+b*b));
 return area(x1,y1)-area(x0,y1)-area(x1,y0)+area(x0,y0);
}

const vertex=`
attribute vec3 properMotion,starColor;
attribute float starFlux,starSeed;
uniform mat3 equatorialToWorld;
uniform float elapsedYears,starEnabled,night,starPixelRatio,maxStarPointSize,starProbe;
varying vec3 starDirection,starTint;
varying float starEnergy,starPhase,spriteSize;
void main(){
 // Proper motion is a tangent vector; no division by cos(dec) near the poles.
 vec3 equatorial=normalize(position+properMotion*elapsedYears);
 vec3 d=normalize(equatorialToWorld*equatorial);
 starDirection=d;starTint=starColor;starEnergy=starFlux;starPhase=starSeed;
 // Camera rotation only. Neither the player's movement nor eye separation adds parallax.
 vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*d,0.);
 gl_Position=p.xyww;
 float bright=smoothstep(.10,1.,starFlux);
 spriteSize=clamp((3.+5.*bright)*starPixelRatio,1.,maxStarPointSize);
 // Stars are unresolved in the small environment probe: one flux-conserving
 // texel avoids screen-sized halos artificially lighting several square degrees.
 gl_PointSize=starProbe>.5?1.:spriteSize;
 // Keep one persistent visible object/material for the normal preparation pipeline.
 if(starEnabled<.5||night<.001||d.y<=0.)gl_Position=vec4(2.,2.,2.,1.);
}`;

/** These opacity expressions deliberately match livingSkyFragment, including its cirrus.
 * The traced path reuses the finished panorama's alpha; it does not trace clouds again. */
const cloudTransmission=`
float starCloudTransmission(vec3 d){
 if(volumeReady>.5){
  vec2 panorama=vec2(atan(d.z,d.x)*.15915494+.5,asin(clamp(d.y,-1.,1.))*.318309886+.5);
  return 1.-clamp(texture2D(volumeRadiance,panorama).a,0.,1.);
 }
 float cover=0.;
 if(d.y>-.02&&coverage>.001){
  vec2 uv=d.xz/(max(.045,d.y)+.105)*.22*cloudScale;
  uv=mat2(.94,-.342,.342,.94)*uv;uv.x/=sqrt(max(stretch,.1));
  vec2 drift=vec2(cloudTime*.00028,cloudTime*.00011)+liveCloudOffset;
  vec4 broad=texture2D(cloudNoise,uv*.34+drift*.55);
  vec4 n=texture2D(cloudNoise,uv+drift+vec2(broad.g,broad.b)*.065);
  vec4 detail=texture2D(cloudNoise,uv*3.17-drift*.4+vec2(.31,.62));
  float field=n.r*.69+broad.r*.23+detail.r*.08;
  float threshold=mix(.78,.34,coverage);
  float thickness=smoothstep(threshold-.035,threshold+.12,field);
  float banks=mix(smoothstep(.25,.56,broad.g),1.,clamp(overcast,0.,1.));
  float horizonFade=smoothstep(.035,.16,d.y);
  cover=clamp(thickness*density*banks*horizonFade,0.,1.);
  vec2 highUV=mat2(.86,-.50,.50,.86)*(d.xz/(max(.07,d.y)+.16));
  vec4 wisps=texture2D(cloudNoise,highUV*vec2(.075,.64)+drift*.24);
  float ripple=texture2D(cloudNoise,highUV*vec2(.32,1.7)+wisps.gb*.12).g;
  float veil=smoothstep(.48,.72,wisps.r+(.5-ripple)*.12)*(.08+.13*coverage)*density*horizonFade;
  cover=clamp(cover+veil*(1.-cover),0.,1.);
 }
 return 1.-cover;
}`;

const fragment=`
uniform sampler2D cloudNoise,volumeRadiance;
uniform vec3 moonDirection;
uniform vec2 liveCloudOffset;
uniform float cloudTime,coverage,density,stretch,cloudScale,overcast,volumeReady,night,islandPhoto;
uniform float elapsedSeconds,twinkleEnabled,starPixelRatio,starProbe,starProbeEnergy;
uniform vec4 starProbeViewport;
varying vec3 starDirection,starTint;
varying float starEnergy,starPhase,spriteSize;
${cloudTransmission}
// The denominator is strictly positive. Scalar atan is exactly equivalent and
// avoids software-driver atan(y,x) discontinuities on the face's zero axes.
float starProbeArea(vec2 p){return atan(p.x*p.y/sqrt(1.+dot(p,p)));}
float starProbeSolidAngle(){
 vec2 texel=floor(gl_FragCoord.xy-starProbeViewport.xy);
 vec2 lo=2.*texel/starProbeViewport.zw-1.,hi=2.*(texel+1.)/starProbeViewport.zw-1.;
 return starProbeArea(hi)-starProbeArea(vec2(lo.x,hi.y))-starProbeArea(vec2(hi.x,lo.y))+starProbeArea(lo);
}
void main(){
 vec2 q=gl_PointCoord*2.-1.;float radius2=dot(q,q);
 if(starProbe<.5&&radius2>=1.)discard;
 vec3 d=normalize(starDirection);
 // The existing lunar disc has angular radius .009 radians, including its dark side.
 if(d.y<=0.||dot(d,moonDirection)>cos(.009))discard;
 float transmission=starCloudTransmission(d);
 float horizon=smoothstep(0.,.035,d.y);
 // Bounded plane-parallel extinction approximation, independent of geometric star positions.
 float airMass=1./max(.08,d.y);
 float extinction=exp(-.16*(airMass-1.));
 float amplitude=(.012+.085*pow(1.-d.y,2.))*twinkleEnabled;
 float scintillation=1.+amplitude*(.65*sin(elapsedSeconds*(7.+starPhase*.37)+starPhase)
                                   +.35*sin(elapsedSeconds*(13.+starPhase*.21)+starPhase*1.7));
 float visibility=clamp(night,0.,1.)*transmission*horizon*extinction*scintillation*(1.-clamp(islandPhoto,0.,1.));
 if(visibility<=.00001)discard;
 vec3 radiance;
 if(starProbe>.5){
  // PMREM integrates radiance over solid angle. Dividing fixed star energy by
  // this exact texel area preserves its contribution across resolutions/faces.
  radiance=starTint*(starEnergy*starProbeEnergy/max(starProbeSolidAngle(),1.e-10));
 }else{
 // V magnitude supplies physical flux (10^-0.4m). A normalized Gaussian core
 // and brighter-star halo spread that flux; the existing tone mapper compresses it.
 // The halo is entirely inside this point, with no fullscreen bloom target/pass.
 vec2 pixel=(gl_PointCoord-.5)*spriteSize;
 float coreSigma=max(.5,.64*starPixelRatio);
 float haloSigma=max(.75,1.45*starPixelRatio);
 float haloWeight=.16*smoothstep(.10,1.,starEnergy);
 float core=exp(-dot(pixel,pixel)/(2.*coreSigma*coreSigma))/(6.28318530718*coreSigma*coreSigma);
 float halo=exp(-dot(pixel,pixel)/(2.*haloSigma*haloSigma))/(6.28318530718*haloSigma*haloSigma);
 float profile=mix(core,halo,haloWeight)*(1.-smoothstep(.72,1.,radius2));
 radiance=starTint*(60.*starEnergy*starPixelRatio*starPixelRatio*profile);
 }
 gl_FragColor=vec4(radiance,visibility);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`;

function buildGeometry(rows:readonly CatalogStarRow[]){
 if(rows.length===0||rows.length>MAX_CATALOG_STARS)throw new RangeError('Invalid naked-eye star catalog size');
 const position=new Float32Array(rows.length*3),motion=new Float32Array(rows.length*3),color=new Float32Array(rows.length*3);
 const flux=new Float32Array(rows.length),seed=new Float32Array(rows.length),ids=new Set<number>();
 for(let i=0;i<rows.length;i++){
  const row=rows[i];
  if(row.length!==10||row.some((v,j)=>j===4?v!==null&&!Number.isFinite(v):typeof v!=='number'||!Number.isFinite(v)))throw new TypeError('Malformed naked-eye star');
  const [id,ra,dec,mag,,pmRa,pmDec,r,g,b]=row as readonly number[];
  // Unit-luminance linear RGB legitimately contains values above one (HDR chromaticity).
  if(!Number.isInteger(id)||id<=0||ids.has(id)||ra<0||ra>=24||dec< -90||dec>90||mag< -2||mag>6.5||Math.min(r,g,b)<0||Math.max(r,g,b)>16)throw new RangeError('Invalid naked-eye star');
  ids.add(id);
  const a=ra*Math.PI/12,d=dec*Math.PI/180,sa=Math.sin(a),ca=Math.cos(a),sd=Math.sin(d),cd=Math.cos(d),at=i*3;
  position[at]=cd*ca;position[at+1]=cd*sa;position[at+2]=sd;
  motion[at]=(-pmRa*sa-pmDec*sd*ca)*MAS_TO_RADIANS;
  motion[at+1]=(pmRa*ca-pmDec*sd*sa)*MAS_TO_RADIANS;
  motion[at+2]=pmDec*cd*MAS_TO_RADIANS;
  color[at]=r;color[at+1]=g;color[at+2]=b;
  flux[i]=10**(-.4*mag);seed[i]=(id*.6180339887498949%1)*Math.PI*2;
 }
 const geometry=new T.BufferGeometry();
 geometry.setAttribute('position',new T.BufferAttribute(position,3));
 geometry.setAttribute('properMotion',new T.BufferAttribute(motion,3));
 geometry.setAttribute('starColor',new T.BufferAttribute(color,3));
 geometry.setAttribute('starFlux',new T.BufferAttribute(flux,1));
 geometry.setAttribute('starSeed',new T.BufferAttribute(seed,1));
 geometry.setDrawRange(0,rows.length);
 return geometry;
}

/** One sky-only draw per view; 44 bytes per catalog star and no per-frame buffer uploads.
 * Shared cloud textures belong to the sky. This controller owns only its geometry/material.
 */
export class CatalogStarField{
 readonly points:T.Points<T.BufferGeometry,T.ShaderMaterial>;
 readonly uniforms;
 readonly count:number;
 private readonly renderer:T.WebGLRenderer;
 private disposed=false;
 private lastUtc=NaN;private lastLatitude=NaN;private lastLongitude=NaN;
 private readonly restore=()=>this.readPointSizeLimit();

 constructor(scene:T.Scene,renderer:T.WebGLRenderer,shared:CatalogStarSkyUniforms,rows:readonly CatalogStarRow[]){
  this.renderer=renderer;this.count=rows.length;
  this.uniforms={...shared,liveCloudOffset:shared.liveCloudOffset??{value:new T.Vector2()},equatorialToWorld:{value:new T.Matrix3()},elapsedYears:{value:0},elapsedSeconds:{value:0},
   twinkleEnabled:{value:0},starEnabled:{value:0},starPixelRatio:{value:1},maxStarPointSize:{value:1},
   starProbe:{value:0},starProbeEnergy:{value:STAR_PROBE_ZERO_MAG_ENERGY},starProbeViewport:{value:new T.Vector4(0,0,1,1)}};
  const geometry=buildGeometry(rows);
  const material=new T.ShaderMaterial({uniforms:this.uniforms,vertexShader:vertex,fragmentShader:fragment,
   transparent:true,blending:T.AdditiveBlending,depthTest:true,depthFunc:T.LessEqualDepth,depthWrite:false,
   toneMapped:true,lights:false,fog:false});
  material.name='Catalog star points';
  this.points=new T.Points(geometry,material);this.points.name='Astronomical catalog stars';
  this.points.frustumCulled=false;this.points.renderOrder=-99;
  this.points.castShadow=this.points.receiveShadow=false;
  this.points.matrixAutoUpdate=false;
  this.points.onBeforeRender=()=>{
   // Render targets and XR viewports already use physical pixels. Canvas views use DPR.
   const ratio=this.renderer.getRenderTarget()?1:this.renderer.getPixelRatio();
   const next=Number.isFinite(ratio)&&ratio>0?ratio:1;
   if(this.uniforms.starPixelRatio.value!==next){this.uniforms.starPixelRatio.value=next;material.uniformsNeedUpdate=true;}
  };
  this.readPointSizeLimit();
  renderer.domElement.addEventListener('webglcontextrestored',this.restore);
  scene.add(this.points);
 }

 private readPointSizeLimit(){
  if(this.disposed)return;
  // Query only during construction or context restoration, never during frame updates.
  let max=1;
  try{const gl=this.renderer.getContext(),range=gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE) as ArrayLike<number>|null;
   if(range&&Number.isFinite(range[1])&&range[1]>=1)max=Math.min(MAX_STAR_POINT_SIZE,range[1]);
  }catch{/* A lost/unavailable context keeps the valid one-pixel fallback until restoration. */}
  this.uniforms.maxStarPointSize.value=max;
  this.points.material.uniformsNeedUpdate=true;
 }

 update(utcMs:number,latitudeDeg:number,longitudeDeg:number,elapsedSeconds:number,reducedMotion:boolean,enabled=true){
  if(this.disposed)return;
  const valid=Number.isFinite(utcMs)&&Number.isFinite(latitudeDeg)&&latitudeDeg>=-90&&latitudeDeg<=90
   &&Number.isFinite(longitudeDeg)&&longitudeDeg>=-180&&longitudeDeg<=180;
  this.uniforms.starEnabled.value=enabled&&valid?1:0;
  this.uniforms.twinkleEnabled.value=reducedMotion?0:1;
  this.uniforms.elapsedSeconds.value=Number.isFinite(elapsedSeconds)?elapsedSeconds:0;
  if(!valid)return;
  if(utcMs!==this.lastUtc||latitudeDeg!==this.lastLatitude||longitudeDeg!==this.lastLongitude){
   writeEquatorialToWorld(utcMs,latitudeDeg,longitudeDeg,this.uniforms.equatorialToWorld.value.elements);
   this.uniforms.elapsedYears.value=yearsSinceJ2000(utcMs);
   this.lastUtc=utcMs;this.lastLatitude=latitudeDeg;this.lastLongitude=longitudeDeg;
  }
  this.points.material.uniformsNeedUpdate=true;
 }

 dispose(){
  if(this.disposed)return;this.disposed=true;
  this.renderer.domElement.removeEventListener('webglcontextrestored',this.restore);
  this.points.removeFromParent();this.points.geometry.dispose();this.points.material.dispose();
 }
}
