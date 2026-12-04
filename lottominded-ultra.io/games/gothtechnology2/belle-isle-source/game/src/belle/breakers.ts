import * as T from 'three';
import type {ShoreInstance} from './shoreDetail.ts';
import type {DisplayedWaterFrame} from './displayedWater.ts';
import {waveReadGL} from './waveField.ts';
import {riverWaveGLSL} from './riverWaves.ts';

export type BreakRock={stone:ShoreInstance;nx:number;nz:number;contact?:number[]|null};
const grid=new WeakMap<T.Scene,{cells:Map<number,BreakRock[]>;geometry:T.BufferGeometry}>();
const key=(x:number,z:number)=>Math.floor(x/64)*4096+Math.floor(z/64);
export function indexBreakers(scene:T.Scene,rocks:BreakRock[],geometry:T.BufferGeometry){
 const cells=new Map<number,BreakRock[]>();
 for(const rock of rocks){
  const s=rock.stone;
  if(s.sy<.27||Math.abs(s.y)>s.sy*.87)continue;
  const k=key(s.x,s.z);
  if(!cells.has(k))cells.set(k,[]);
  cells.get(k)!.push(rock);
 }
 grid.set(scene,{cells,geometry});
}

// Intersect the transformed, fractured triangle edges with the waterline.
// Cache the most exposed point. No tests against interior fieldstones or sand.
export function strikePoint(rock:BreakRock,geometry:T.BufferGeometry){
 const {stone:s,nx,nz}=rock,m=new T.Object3D();
 m.rotation.set(.25*Math.sin(s.x*.78+s.z),s.yaw,.31*Math.sin(s.z*.83-s.x), 'YXZ');
 m.scale.set(s.sx,s.sy,s.sz);m.position.y=s.y;m.updateMatrix();
 const p=geometry.attributes.position,idx=geometry.index;
 const a=new T.Vector3(),b=new T.Vector3(),hit=new T.Vector3();
 let best=-Infinity,top=-Infinity;
 for(let i=0;i<(idx?.count??p.count);i++){
  const j=i%3===2?i-2:i+1;
  a.fromBufferAttribute(p,idx?idx.getX(i):i).applyMatrix4(m.matrix);
  b.fromBufferAttribute(p,idx?idx.getX(j):j).applyMatrix4(m.matrix);
  top=Math.max(top,a.y);
  if((a.y>0)===(b.y>0))continue;
  a.lerp(b,a.y/(a.y-b.y));
  const d=a.x*nx+a.z*nz-.19*Math.abs(a.x*nz-a.z*nx);
  if(d>best){best=d;hit.copy(a);}
 }
 return best>0&&top>.13?[s.x+hit.x,s.z+hit.z,nx,nz]:null;
}

const vertex=`
uniform float clockBI;
uniform vec2 riverCentre;
attribute vec4 contact;
attribute float radius;
varying vec2 sheet;
varying float strength,seed,drop;
${waveReadGL}
float crest(vec2 wp,float riverTime){return ${riverWaveGLSL};}
float hash(float n){return fract(sin(n)*3453.18);}
void main(){
 vec2 outflow=normalize(contact.zw),along=vec2(-outflow.y,outflow.x);
 vec2 p=contact.xy;
 seed=hash(dot(p,vec2(1.14,3.72)));
 drop=position.z;
 sheet=position.xy;
 float level=surfaceBI(p);
 float fade=1.-smoothstep(46.,59.,distance(cameraPosition,vec3(p.x,0.,p.y)));
 if(drop<.5){
  vec2 point=p+outflow*(sheet.y*.99+.24)+along*sheet.x*radius*1.52;
  strength=fade*(.22+.78*smoothstep(-.058,.087,level));
  gl_Position=projectionMatrix*viewMatrix*vec4(point.x,surfaceBI(point)+.019,point.y,1.);
 }else{
  float id=drop+seed*37.;
  float age=mod(clockBI+hash(id)*.85,.85);
  float start=clockBI-age;
  float h=crest(p,start),rise=h-crest(p,start-.33);
  float impact=smoothstep(.008,.038,rise)*smoothstep(-.055,.05,h);
  strength=fade*impact*smoothstep(-.075,.016,level);
  vec2 point=p+outflow*(age*(.32+hash(id+8.)*.92)-.08)+along*((hash(id+7.)-.5)*(.61*radius+age*.93));
  float height=h+age*(1.48+hash(id+5.)*1.91-4.905*age);
  strength*=smoothstep(0.,.045,height-level);
  vec4 eye=viewMatrix*vec4(point.x,height,point.y,1.);
  eye.xy+=sheet*(.005+.013*hash(id+4.))*vec2(1.,1.45);
  gl_Position=projectionMatrix*eye;
 }
}`;
const fragment=`
uniform float clockBI,day;
varying vec2 sheet;
varying float strength,seed,drop;
float rnd(vec2 p){return fract(1538.3*sin(dot(p,vec2(71.7,13.9))));}
float noiseBI(vec2 p){
 vec2 i=floor(p),u=fract(p);u=u*u*(3.-2.*u);
 return mix(mix(rnd(i),rnd(i+vec2(1,0)),u.x),mix(rnd(i+vec2(0,1)),rnd(i+1.),u.x),u.y);
}
void main(){
 if(strength<.01)discard;
 float alpha=(1.-smoothstep(.12,1.,length(sheet)))*strength;
 if(drop<.5){
  vec2 p=sheet+vec2(seed*14.,-.21*clockBI);
  float lace=noiseBI(p*4.7)+.49*noiseBI(p*15.3)+.21*noiseBI(p*42.);
  float edge=1.-smoothstep(.38,.99,length(sheet));
  float tongue=sheet.y+sheet.x*sheet.x*.64;
  float line=1.-smoothstep(.05,.34,abs(tongue+.33-strength*.38+.22*(lace-.78)));
  alpha=edge*smoothstep(.60,1.15,lace+.34*line)*(.32+.48*line)*strength;
 }
 gl_FragColor=vec4(vec3(.80,.97,1.04)*(.09+.91*day),alpha);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`;

export function attachBreakers(scene:T.Scene,height:T.Texture,gridScale:{value:number},time:{value:number},centre:{value:T.Vector2},day:{value:number}){
 const index=grid.get(scene);if(!index)return;
 const capacity=216,geometry=new T.InstancedBufferGeometry(),v:number[]=[],tri:number[]=[];
 // A small tessellated foam sheet plus 48 ballistic droplets in one instanced draw.
 for(let k=0;k<=48;k++){
  const n=k?1:6;
  for(let i=0;i<=n;i++)for(let j=0;j<=n;j++){
   const t=v.length/3;v.push(2*j/n-1,2*i/n-1,k);
   if(i*j)tri.push(t-n-2,t-n-1,t,t,t-1,t-n-2);
  }
 }
 geometry.setAttribute('position',new T.Float32BufferAttribute(v,3));geometry.setIndex(tri);
 const contacts=new T.InstancedBufferAttribute(new Float32Array(capacity*4),4);
 const radii=new T.InstancedBufferAttribute(new Float32Array(capacity),1);
 geometry.setAttribute('contact',contacts);geometry.setAttribute('radius',radii);
 const material=new T.ShaderMaterial({vertexShader:vertex,fragmentShader:fragment,transparent:true,
  uniforms:{gridScale,heightBI:{value:height},clockBI:time,riverCentre:centre,day},depthWrite:false,side:T.DoubleSide,forceSinglePass:true});
 const mesh=new T.Mesh(geometry,material);mesh.name='Riprap wave impacts';mesh.frustumCulled=false;mesh.visible=false;
 scene.add(mesh);
 const nearby:BreakRock[]=[];
 let px=Infinity,pz=Infinity,pending=false;
 const debug={counts:0,spots:()=>Array.from(index.cells.values()).flat().map(({stone:s,nx,nz})=>[s.x,s.z,nx,nz,s.sy,s.y])};
 if(typeof location!=='undefined'&&new URLSearchParams(location.search).has('water-check'))scene.userData.breakers=debug;
 return (f:DisplayedWaterFrame,eye:T.Vector3)=>{
  mesh.visible=false;
  if(f.flat||f.reducedMotion||eye.y>59||eye.y<-.22)return;
  const {x,z}=eye;
  if(pending||Math.hypot(x-px,z-pz)>4){
   pending=false;let budget=16;
   if(Math.hypot(x-px,z-pz)>4){
    px=x;pz=z;nearby.length=0;
    const distance=(r:BreakRock)=>(x-r.stone.x)**2+(z-r.stone.z)**2;
    for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){
     const list=index.cells.get(key(x+64*i,z+64*j));if(!list)continue;
     for(const r of list)if(distance(r)<=64**2)nearby.push(r);
    }
    nearby.sort((a,b)=>distance(a)-distance(b));
   }
   let count=0;
   for(const rock of nearby){
     const s=rock.stone;
     if(count===capacity)break;
     if(rock.contact===undefined){
      if(!budget){pending=true;continue;}
      budget--;rock.contact=strikePoint(rock,index.geometry);
     }
     if(!rock.contact)continue;
     contacts.array.set(rock.contact,4*count);radii.setX(count++,s.sx);
   }
   contacts.needsUpdate=radii.needsUpdate=true;
   geometry.instanceCount=debug.counts=count;
  }
  mesh.visible=geometry.instanceCount>0;
 };
}
