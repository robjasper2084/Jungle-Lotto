// Local hull coordinates keep the draining rivulets attached during pitch.
export function waterSheet(materials){
 const wet={value:0},phase={value:0};
 for(const m of materials){
  const prior=m.onBeforeCompile.bind(m),key=m.customProgramCacheKey();
  m.customProgramCacheKey=()=>key+'-drainingHull';
  m.onBeforeCompile=(s,r)=>{
   prior(s,r);
   s.uniforms.hullWet=wet;s.uniforms.drainTime=phase;
   s.vertexShader='varying vec3 hullCoord;\n'+s.vertexShader.replace('#include <begin_vertex>',
    '#include <begin_vertex>\nhullCoord=position;');
   s.fragmentShader='uniform float hullWet,drainTime;varying vec3 hullCoord;\n'+s.fragmentShader
    .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
     float stream=hullCoord.z*105.+1.5*sin(hullCoord.y*9.+hullCoord.z*21.);
     float streak=pow(max(0.,sin(stream)),6.)*(1.-smoothstep(.9,3.,fwidth(stream)));
     float bead=smoothstep(-.3,.9,cos(hullCoord.y*19.+drainTime*15.+hullCoord.z*33.));
     roughnessFactor=mix(roughnessFactor,.09,hullWet*.68);
     diffuseColor.rgb+=hullWet*streak*bead*vec3(.22,.29,.3);
    `);
  };
 }
 return (s,t)=>{phase.value=t;wet.value=s.alt?Math.max(.16,.56+.05*s.up):0};
}
