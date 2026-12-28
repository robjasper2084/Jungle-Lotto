import * as T from 'three';
import {DETROIT_RIVER_CURRENT} from './detroitRiverEnvironment.ts';
import {newWaterSample,type DisplayedWaterSurface} from './displayedWater.ts';
import type {PaddlePhysics} from './paddlePhysics.ts';

// The three strips share a centreline history. Each row remembers the heading,
// relative speed and drive state at emission, even after a turn or throttle cut.
const rows=56,cols=9,lanes=3,life=3.45,edgeRows=25,edgeCols=7;
const edges=edgeRows*edgeCols*2,edgeIndices=(edgeRows-1)*(edgeCols-1)*12;
const capacity=edges+rows*cols*lanes;
const smooth=T.MathUtils.smoothstep;
const noise=`
float hash21(vec2 p){
 vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.103,.0973));
 p3+=dot(p3,p3.yzx+33.33);
 return fract((p3.x+p3.y)*p3.z);
}
float field(vec2 p){
 vec2 i=floor(p),f=fract(p);
 f=f*f*(3.-2.*f);
 return mix(mix(hash21(i),hash21(i+vec2(1,0)),f.x),
            mix(hash21(i+vec2(0,1)),hash21(i+1.),f.x),f.y);
}`;
const output=`
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
`;
const ribbonVertex=`
attribute vec4 flow;
varying vec4 v;
varying vec2 waterXZ;
void main(){
 v=flow;waterXZ=position.xz;
 gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
}`;
const ribbonFragment=`
uniform float clock,light;
varying vec4 v;
varying vec2 waterXZ;
`+noise+`
void main(){
 float x=v.x,age=v.y,weight=v.z,wash=max(0.,v.w);
 vec2 q=waterXZ*2.6;
 float swell=field(q+vec2(age*.33,-age*.48));
 float flecks=field(q*4.8+swell*2.-age*.5);
 float mist=field(q*14.+vec2(.31,-.16)*clock);
 float grit=.44*swell+.37*flecks+.19*mist;
 float u=x+(swell-.5)*.51+(flecks-.5)*.19;
 float edge=1.-smoothstep(.59,1.,abs(x));
 float crest=exp(-u*u*18.);
 float echo=exp(-pow(abs(u+.53)*6.,2.))*.46;
 float fold=.5+.5*sin(u*19.-age*4.+swell*3.);
 float foam=smoothstep(.42,.82,grit+.22*(crest+echo)+wash*.06-.05*age);
 float glint=pow(max(0.,fold*flecks),4.);
 float cap=mix((crest+echo)*(.22+.78*foam),foam*.91,wash);
 vec3 trough=vec3(.014,.081,.094);
 vec3 water=mix(trough,vec3(.12,.39,.38),fold*.65+.2*swell);
 vec3 color=mix(water,vec3(.84,.98,.97),min(1.,cap+glint));
 float alpha=weight*edge*min(.94,.12+.56*cap+.17*foam+.27*glint);
 if(v.w<0.){
  // Fine bubbles against the sides with a darker strip of displaced water.
  float broken=field(q*9.+vec2(flecks,.69*clock));
  float ripple=pow(.5+.5*sin(24.*u-5.*clock+6.*swell),6.);
  float froth=smoothstep(.43,.82,grit*.7+.42*broken+.09*ripple);
  float bubbles=1.-smoothstep(.075,.5,abs(u+.35));
  color=mix(trough,vec3(.7,.92,.91),min(1.,.12*ripple+bubbles*(.16+.89*froth)));
  alpha=weight*edge*(.27+.33*bubbles+.12*ripple);
 }
 gl_FragColor=vec4(color*light,alpha);
`+output+`}`;
const wakeRow=()=>({x:0,z:0,s:0,c:1,age:life,speed:0,drive:0,dx:0,dz:0});
const attribute=(n:number,size:number)=>new T.BufferAttribute(new Float32Array(n*size),size).setUsage(T.DynamicDrawUsage);
export class PaddleWake{
 readonly mesh=new T.Group();
 private trail=Array.from({length:rows},wakeRow);
 private head=0;
 private travel=0;
 private gap=0;
 private wet=false;
 private clock={value:0};
 private light={value:1};
 private xyz=attribute(capacity,3);
 private flow=attribute(capacity,4);
 private geometry=new T.BufferGeometry();
 private surface=newWaterSample();
 private eddies=Array.from({length:14},()=>({x:0,z:0,age:2,power:0}));
 private drops=Array.from({length:96},()=>({x:0,y:0,z:0,vx:0,vy:0,vz:0,age:2}));
 private nextEddy=0;private nextDrop=0;
 private positions=attribute(this.drops.length,3);
 private transform=new T.Object3D();
 private splash:T.InstancedMesh;
 private spray:T.Points;
 private sprayClock=0;
 private engaged=false;
 constructor(){
  this.mesh.name='Paddle · bow waves, stern wash and blade spray';
  const indices:number[]=[];
  for(let side=0;side<2;side++)for(let row=0;row<edgeRows-1;row++)for(let col=0;col<edgeCols-1;col++){
   const i=(side*edgeRows+row)*edgeCols+col,k=i+edgeCols;
   indices.push(i,k,i+1,k,k+1,i+1);
  }
  for(let r=0;r<rows-1;r++)for(let lane=0;lane<lanes;lane++)for(let j=0;j<cols-1;j++){
   const i=edges+(r*lanes+lane)*cols+j,k=i+cols*lanes;
   indices.push(i,k,i+1,k,k+1,i+1);
  }
  this.geometry.setIndex(indices);
  this.geometry.setAttribute('position',this.xyz);this.geometry.setAttribute('flow',this.flow);
  const params={transparent:true,side:T.DoubleSide,depthWrite:false,forceSinglePass:true,uniforms:{clock:this.clock,light:this.light}};
  const wake=new T.Mesh(this.geometry,new T.ShaderMaterial({...params,vertexShader:ribbonVertex,fragmentShader:ribbonFragment}));
  this.splash=new T.InstancedMesh(new T.PlaneGeometry(2,2).rotateX(-Math.PI/2),new T.ShaderMaterial({...params,
   vertexShader:`varying vec2 coord;varying float fade;
    void main(){coord=uv*2.-1.;fade=instanceColor.r;
    gl_Position=projectionMatrix*viewMatrix*instanceMatrix*vec4(position,1.);}`,
   fragmentShader:`uniform float light,clock;varying vec2 coord;varying float fade;`+noise+`
    void main(){
     float f=field(coord*6.+clock*.7);
     float radius=length(coord)+.09*(f-.5);
     float rings=.5+.5*cos(radius*30.+f*2.);
     float alpha=(1.-smoothstep(.65,1.,radius))*(.15+pow(rings,5.)*.65)*(.2+f)*fade;
     gl_FragColor=vec4(vec3(.72,.93,.96)*light,alpha);
    `+output+`}`}),this.eddies.length);
  this.splash.instanceMatrix.setUsage(T.DynamicDrawUsage);
  this.splash.setColorAt(0,this.tint);
  this.spray=new T.Points(new T.BufferGeometry().setAttribute('position',this.positions),new T.ShaderMaterial({
   transparent:true,depthWrite:false,uniforms:{light:this.light},
   vertexShader:`void main(){vec4 p=viewMatrix*vec4(position,1.);
    gl_PointSize=clamp(17./max(.1,-p.z),1.,8.);gl_Position=projectionMatrix*p;}`,
   fragmentShader:`uniform float light;void main(){
    float a=1.-smoothstep(.12,.5,length(gl_PointCoord-.5));
    gl_FragColor=vec4(vec3(.81,.96,1.)*light,a*.76);`+output+`}`}));
  for(const item of [wake,this.splash,this.spray]){item.renderOrder=6;item.frustumCulled=false;this.mesh.add(item);}
  this.clear();
 }
 private tint=new T.Color();
 clear(){
  for(const r of this.trail)r.age=life;
  for(const r of this.eddies)r.age=2;
  for(const r of this.drops)r.age=2;
  this.head=this.gap=this.travel=this.sprayClock=0;this.wet=this.engaged=false;
  this.mesh.visible=false;this.geometry.setDrawRange(0,0);this.splash.count=0;this.spray.geometry.setDrawRange(0,0);
 }
 private scatter(x:number,y:number,z:number,strength:number,count:number){
  for(let i=0;i<count;i++){
   const d=this.drops[this.nextDrop++%this.drops.length],a=Math.random()*Math.PI*2,v=strength*(.25+Math.random());
   d.x=x;d.z=z;d.y=y;d.age=0;d.vx=Math.sin(a)*v;d.vz=Math.cos(a)*v;d.vy=(.48+1.87*Math.random())*strength;
  }
 }
 splashAt(x:number,z:number,water:DisplayedWaterSurface,power:number){
  const e=this.eddies[this.nextEddy++%this.eddies.length];
  e.x=x;e.z=z;e.age=0;e.power=power;
  this.scatter(x,water.height(x,z),z,power,17);
 }
 private record(sim:PaddlePhysics,water:DisplayedWaterSurface){
  const r=this.trail[this.head],p=sim.pose;
  const f=p.speed<-.18?-1:1;
  r.s=Math.sin(p.heading)*f;r.c=Math.cos(p.heading)*f;
  r.x=p.x;r.z=p.z;r.speed=sim.waterSpeed;r.drive=Math.abs(sim.motorEffort);r.age=0;
  const river=!water.datum(r.x,r.z);
  r.dx=river?DETROIT_RIVER_CURRENT[0]:0;r.dz=river?DETROIT_RIVER_CURRENT[1]:0;
 }
 private waterline(sim:PaddlePhysics,water:DisplayedWaterSurface,speed:number){
  const p=sim.pose,s=Math.sin(p.heading),c=Math.cos(p.heading);
  const power=smooth(speed,.1,4.5),half=sim.profile.length*.5,beam=sim.profile.beam*.5;
  for(let side=0;side<2;side++)for(let i=0;i<edgeRows;i++){
   const t=i*2/(edgeRows-1)-1,a=Math.abs(t),forward=t*Math.sign(p.speed);
   // Cross sections measured at the waterline of the two lofted hulls.
   const width=sim.kind==='canoe'?Math.max(0,1-(a*1.09)**2.22):(1-a**(t>0?2.8:4))**(t>0?.83:.39);
   const sign=side?1:-1,lateral=sign*(beam*.913*width+.092),along=t*half;
   const x=p.x+along*s+lateral*c,z=p.z+along*c-lateral*s;
   const w=water.sample(x,z,this.surface);
   const strength=(.13+.72*power+.13*forward)*(1-smooth(a,.74,1));
   for(let j=0;j<edgeCols;j++){
    const u=j*2/(edgeCols-1)-1,offset=sign*u*(.19+.11*power);
    const dx=c*offset,dz=-s*offset,k=(side*edgeRows+i)*edgeCols+j;
    this.xyz.setXYZ(k,x+dx,w.height+.011+w.dx*dx+w.dz*dz+.024*strength*(1-u*u),z+dz);
    this.flow.setXYZW(k,u,t,strength,-1);
   }
  }
 }
 tick(dt:number,sim:PaddlePhysics,tip:T.Vector3,water:DisplayedWaterSurface,rod:boolean,hour:number,reduced=false){
  const p=sim.pose,speed=sim.waterSpeed;
  if(!reduced)this.clock.value=(this.clock.value+dt)%1024;
  this.light.value=(.13+.87*smooth(Math.sin((hour-6)*Math.PI/12),-.15,.5))*(1-.53*sim.overhead);
  const dipped=!rod&&!sim.motor&&sim.effort>.1&&sim.overhead<.3&&tip.y<water.height(tip.x,tip.z);
  const entry=dipped&&!this.wet;this.wet=dipped;
  if(entry&&!reduced)this.splashAt(tip.x,tip.z,water,.69+sim.effort*.22);
  for(const r of this.trail)if(r.age<life){r.age+=dt;r.x+=dt*r.dx;r.z+=dt*r.dz;}
  this.travel+=speed*dt;this.gap+=dt;
  if(speed>.27){
   if(this.travel>.34||this.gap>.093||!this.engaged){
    this.head=(this.head+1)%rows;this.gap=this.travel=0;
   }
   this.record(sim,water);this.engaged=true;
  }else this.engaged=false;
  const a=sim.profile;
  this.waterline(sim,water,speed);
  let used=edges;
  for(let i=0;i<rows;i++){
   const r=this.trail[(rows+this.head-i)%rows];
   if(r.age>=life)break;
   const power=smooth(r.speed,.24,4.8),age=r.age;
   const lifeFade=(1-smooth(age,.34,life))*smooth(r.speed,.25,1.9);
   const spread=a.beam*.33+Math.min(.28,age*1.55)+age*(.42+power*.83);
   for(let lane=0;lane<3;lane++){
    const side=lane-1,wash=side===0;
    const offset=a.length*(wash?-.39:.36);
    const x=r.x+r.s*offset+r.c*side*spread,z=r.z+r.c*offset-r.s*side*spread;
    const surface=water.sample(x,z,this.surface);
    const half=wash?.23+.27*age+.13*r.drive:.18+.25*power+.26*age;
    const strength=lifeFade*(wash?.23+.12*power+.61*r.drive:.65+.35*power)*(i===0||i===rows-1?0:1);
    for(let j=0;j<cols;j++){
     const u=2*j/(cols-1)-1,lateral=half*u*(side||1),dx=lateral*r.c,dz=-lateral*r.s;
     const crest=wash?.16:Math.exp(-19*u*u);
     const y=surface.height+surface.dx*dx+surface.dz*dz+.009+crest*strength*(.018+.061*power);
     this.xyz.setXYZ(used,x+dx,y,z+dz);
     this.flow.setXYZW(used++,u,age,strength,wash?1:0);
    }
   }
  }
  this.geometry.setDrawRange(0,edgeIndices+Math.max(0,(used-edges)/(cols*lanes)-1)*lanes*(cols-1)*6);
  this.xyz.needsUpdate=this.flow.needsUpdate=true;
  this.sprayClock+=dt;
  if(!reduced&&speed>2.45&&this.sprayClock>.048){
   this.sprayClock=0;
   const r=this.trail[this.head];
   for(let side=-1;side<=1;side+=2){
    const x=p.x+r.s*a.length*.31+r.c*side*.345,z=p.z+r.c*a.length*.31-r.s*side*.345;
    this.scatter(x,water.height(x,z),z,.125*speed,3);
   }
  }
  let count=0;
  for(const r of this.eddies){
   if(reduced){r.age=2;continue;}
   if(r.age>=1.46)continue;
   r.age+=dt;
   const w=water.sample(r.x,r.z,this.surface),t=this.transform;
   t.position.set(r.x,w.height+.017,r.z);
   t.rotation.set(-Math.atan(w.dz),0,Math.atan(w.dx),'ZXY');
   const radius=(.12+.75*r.age)*r.power;
   t.scale.set(radius,1,radius);t.updateMatrix();
   this.splash.setMatrixAt(count,t.matrix);
   this.splash.setColorAt(count++,this.tint.setScalar((1-smooth(r.age,0,1.46))*r.power));
  }
  this.splash.count=count;
  if(count)this.splash.instanceMatrix.needsUpdate=this.splash.instanceColor!.needsUpdate=true;
  let n=0;
  for(const d of this.drops){
   if(reduced){d.age=2;continue;}
   if(d.age>=.7)continue;
   const t=d.age+=dt,h=t*(d.vy-4.905*t);
   if(h<=0){d.age=2;continue;}
   this.positions.setXYZ(n++,d.x+d.vx*t,d.y+h,d.z+d.vz*t);
  }
  this.spray.geometry.setDrawRange(0,n);this.positions.needsUpdate=!!n;
  this.mesh.visible=true;
  return entry;
 }
}
