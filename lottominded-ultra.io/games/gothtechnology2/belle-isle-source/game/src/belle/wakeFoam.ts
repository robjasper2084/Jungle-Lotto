// Distances follow the deposited strip through turns. Two scales of eddies
// break up the edges, while unresolved bubbles fade to their mean coverage.
export const aerationGLSL=`
float wakeHash(vec2 c){
 vec3 a=fract(c.xyx*vec3(.1031,.11369,.13787));
 a+=dot(a,a.yzx+19.19);
 return fract((a.x+a.y)*a.z);
}
float wakeNoise(vec2 p){
 vec2 c=floor(p),u=fract(p);u=u*u*(3.-2.*u);
 return mix(mix(wakeHash(c),wakeHash(c+vec2(1.,0.)),u.x),
            mix(wakeHash(c+vec2(0.,1.)),wakeHash(c+1.),u.x),u.y);
}

// Shared by the persistent trail and the shipping lanes. The inner jet
// boils up at the stern, then separates into two breaking shoulders.
vec4 wakeFoam(float across,float along,float clock,float energy){
 vec2 sheet=vec2(across*4.,along);
 mat2 spin=mat2(.8,.6,-.6,.8);
 float swell=wakeNoise(sheet+vec2(0.,clock*.42));
 float lace=wakeNoise(spin*sheet*3.3+vec2(swell*2.,-clock*.65));
 vec2 grain=spin*spin*sheet*13.+vec2(lace*3.,clock+swell*3.);
 float bubbles=mix(wakeNoise(grain),.5,smoothstep(.36,1.1,length(fwidth(grain))));
 float x=abs(across),edge=x+.34*(swell-.5)+.18*(lace-.5);
 float coverage=(1.-smoothstep(.71,.99,edge))*(1.-smoothstep(.88,1.,x));
 float crest=1.-smoothstep(.035,.23,abs(edge-.68));
 float churn=(1.-smoothstep(.08,.42,edge))*smoothstep(.05,.84,energy);
 float ripple=smoothstep(.29,.70,.35*lace+.43*bubbles+.22*swell);
 float flecks=wakeHash(floor(grain*7.));
 float fizz=mix(.51+.97*flecks,1.,smoothstep(.42,1.4,length(fwidth(grain))));
 float foam=coverage*(.11+.89*ripple)*(.54+.95*crest+.88*churn)*fizz;
 return vec4(foam,crest,churn,ripple);
}
`;
