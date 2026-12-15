import * as T from 'three';
import type {ParkTerrain} from './terrain.ts';
import type {CarPose} from './carController.ts';

// Two bounded, world-space batches. Only new contacts need CPU writes.
// The shader expands smoke towards the camera and fades both effects.
function batch(smoke:boolean,capacity:number,lifetime:number){
 const geometry=new T.InstancedBufferGeometry();
 geometry.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3));
 geometry.setIndex([0,1,2,0,2,3]);
 const contact=new T.InstancedBufferAttribute(new Float32Array(capacity*4),4).setUsage(T.DynamicDrawUsage);
 const shape=new T.InstancedBufferAttribute(new Float32Array(capacity*4),4).setUsage(T.DynamicDrawUsage);
 geometry.setAttribute('contact',contact);geometry.setAttribute('shape',shape);
 const time={value:0};
 const material=new T.ShaderMaterial({
  transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
  polygonOffset:!smoke,polygonOffsetFactor:-2,polygonOffsetUnits:-2,
  uniforms:{time,lifetime:{value:lifetime}},defines:smoke?{SMOKE:1}:{},
  vertexShader:`
   attribute vec4 contact,shape;
   uniform float time,lifetime;
   varying vec2 uvT;
   varying float opacity;
   void main(){
    float age=clamp((time-contact.w)/lifetime,0.,1.);
    uvT=position.xy;
    vec3 p=contact.xyz;
    #ifdef SMOKE
     p+=vec3(shape.x,1.25+shape.z*.45,shape.y)*age;
     vec4 v=modelViewMatrix*vec4(p,1.);
     v.xy+=position.xy*(.24+age*(1.12+.43*shape.z));
     opacity=.37*shape.w*(1.-age)*(1.-age);
    #else
     vec3 along=shape.xyz;
     vec3 across=normalize(vec3(along.z,0.,-along.x));
     vec4 v=modelViewMatrix*vec4(p+along*position.y+across*.119*position.x,1.);
     opacity=.73*shape.w*(1.-smoothstep(.62,1.,age));
    #endif
    gl_Position=projectionMatrix*v;
   }`,
  fragmentShader:`
   varying vec2 uvT;
   varying float opacity;
   void main(){
    #ifdef SMOKE
     float radius=length(uvT)+.055*sin(10.*uvT.x+sin(7.*uvT.y))+.04*cos(13.*uvT.y);
     gl_FragColor=vec4(.71,.74,.77,opacity*(1.-smoothstep(.08,1.,radius)));
    #else
     float x=abs(uvT.x);
     float grooves=1.-.24*smoothstep(.90,1.,cos(14.*x));
     gl_FragColor=vec4(.011,.009,.008,opacity*(1.-smoothstep(.8,1.,x))*grooves);
    #endif
    #include <colorspace_fragment>
   }`
 });
 const mesh=new T.Mesh(geometry,material);
 mesh.name=smoke?'Rear tire smoke':'Rubber tracks';
 mesh.frustumCulled=false;mesh.visible=false;
 let cursor=0,last=-Infinity;
 geometry.instanceCount=0;
 return {
  mesh,
  emit(t:number,p:T.Vector3,dx:number,dy:number,dz:number,amount:number){
   contact.setXYZW(cursor,p.x,p.y,p.z,t);
   shape.setXYZW(cursor,dx,dy,dz,amount);
   cursor=(cursor+1)%capacity;last=t;
   geometry.instanceCount=Math.min(capacity,geometry.instanceCount+1);
   contact.needsUpdate=shape.needsUpdate=true;
  },
  tick(t:number){
   time.value=t;mesh.visible=t-last<lifetime;
   if(!mesh.visible){geometry.instanceCount=cursor=0;}
  },
  dispose(){mesh.removeFromParent();geometry.dispose();material.dispose();}
 };
}

export class TireTrails {
 private marks=batch(false,240,11);
 private smoke=batch(true,80,1.7);
 private clock=0;
 private nextPuff=0;
 private drawing=false;
 private previous=[new T.Vector3(),new T.Vector3()];
 private point=new T.Vector3();
 private delta=new T.Vector3();
 constructor(parent:T.Object3D){parent.add(this.marks.mesh,this.smoke.mesh);}
 update(dt:number,p:CarPose,ground:ParkTerrain,halfTrack:number,rearZ:number,amount:number,reduced:boolean){
  const t=this.clock+=dt;
  const drawing=amount>.09;
  if(drawing){
   const s=Math.sin(p.heading),c=Math.cos(p.heading),puff=!reduced&&t>=this.nextPuff;
   for(let i=0;i<2;i++){
    const side=i*2-1,x=p.x+side*halfTrack*c+rearZ*s,z=p.z-side*halfTrack*s+rearZ*c;
    const y=ground.height(x,z,p.y);
    const point=this.point.set(x,(ground.roadContact?.height(x,z,y)??y)+.026,z);
    const prev=this.previous[i],d=this.delta.subVectors(point,prev);
    const length=d.length();
    if(!this.drawing||length>3){
     this.marks.emit(t,point,s*.18,0,c*.18,amount);
     prev.copy(point);
    }else if(length>.14){
     prev.lerp(point,.5);
     d.multiplyScalar(.5+.018/length);
     this.marks.emit(t,prev,d.x,d.y,d.z,amount);
     prev.copy(point);
    }
    if(puff){
     const spread=side*(.65+.24*Math.sin(t*23)),back=1.1+.5*Math.cos(t*13+i);
     point.y+=.16;
     this.smoke.emit(t,point,spread*c-back*s,-spread*s-back*c,.5+.5*Math.sin(t*31+i),amount);
    }
   }
   if(puff)this.nextPuff=t+.045;
  }
  this.drawing=drawing;
  this.marks.tick(t);this.smoke.tick(t);if(reduced)this.smoke.mesh.visible=false;
 }
 dispose(){this.marks.dispose();this.smoke.dispose();}
}
