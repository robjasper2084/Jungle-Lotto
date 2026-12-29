import * as T from 'three';

// Draw only for a submerged eye. Restore all scene state after the pass so
// the island camera, the cockpit and the reflection probes retain their fog.
export function swimOptics(scene:T.Scene){
 const tint=new T.Color(0x246e78),mist=new T.FogExp2(tint,.095);
 const time={value:0};
 const top=new T.Mesh(new T.PlaneGeometry(60,60).rotateX(Math.PI/2),
  new T.ShaderMaterial({uniforms:{clock:time,tint:{value:tint}},
   vertexShader:`varying vec3 p;void main(){
    p=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
   }`,
   fragmentShader:`varying vec3 p;
    uniform vec3 tint;uniform float clock;
    void main(){
     vec2 q=p.xz;
     float a=sin(q.x*6.+sin(q.y*3.+clock)*2.+clock);
     float b=cos(q.y*8.+sin(q.x*2.-clock));
     vec3 n=normalize(vec3(.10*a,1.,.07*b));
     vec3 ray=normalize(p-cameraPosition);
     float incidence=dot(n,ray);
     // Air beyond the critical angle is obscured by internal reflection.
     float windowLight=smoothstep(.61,.71,incidence);
     vec3 sky=mix(vec3(.34,.78,.82),vec3(.85,.94,.91),.55+.25*a+.2*b);
     vec3 reflection=vec3(.075,.36,.33)*(.87+.18*a+.15*b);
     vec3 light=mix(reflection,sky,windowLight);
     float dist=length(p-cameraPosition);
     gl_FragColor=vec4(mix(tint,light,exp(-.013*dist*dist)),1.);
     #include <tonemapping_fragment>
     #include <colorspace_fragment>
    }`}));
 const haze=new T.Mesh(new T.SphereGeometry(23,24,16),new T.MeshBasicMaterial({color:tint,side:T.BackSide,fog:false}));
 const volume=new T.Group();volume.add(haze,top);volume.visible=false;scene.add(volume);
 let previous=scene.fog;
 return {
  begin(eye:T.Vector3,phase:number,surfaceHeight=0){
   previous=scene.fog;scene.fog=mist;time.value=phase*.16;
   volume.position.set(eye.x,surfaceHeight,eye.z);volume.visible=true;
  },
  end(){if(volume.visible){scene.fog=previous;volume.visible=false}},
  dispose(){if(volume.visible)scene.fog=previous;scene.remove(volume);top.geometry.dispose();top.material.dispose();haze.geometry.dispose();haze.material.dispose();}
 };
}
