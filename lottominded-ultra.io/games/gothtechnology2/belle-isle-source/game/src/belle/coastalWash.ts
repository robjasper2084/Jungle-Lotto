import * as T from 'three';
import {riverBankFrames,shoreTextureNoise} from './riverBank.ts';
import {waveReadGL} from './waveField.ts';
import {attachDetroitRiverFoam} from './detroitRiverBedFoam.ts';
import {DETROIT_RIVER_REALISM_ENABLED} from './detroitRiverEnvironment.ts';
import type {ParkMap} from './terrain.ts';
import type {DisplayedWaterFrame} from './displayedWater.ts';

// Each mitered join is shared with the actual sloped bank. Include the closing
// edge even when the input ring does not repeat its first point.
type End=[number,number,number,number];
type Strip={a:End;b:End;x:number;z:number};
const cell=(x:number,z:number)=>Math.floor(x/128)*65536+Math.floor(z/128);
export function coastPlan(map:Pick<ParkMap,'island'|'outerIslets'>){
 const cells=new Map<number,Strip[]>();
 const rings=[map.island,...(map.outerIslets??[]).map(r=>r.points)].map(points=>{
  const edges=riverBankFrames(points),strips:Strip[]=[];
  let metres=0;
  for(let i=0;i<edges.length;i++){
   const l=edges[i],r=edges[(i+1)%edges.length],dx=r.point[0]-l.point[0],dz=r.point[1]-l.point[1];
   const length=Math.hypot(dx,dz),n=Math.ceil(length/7);
   const at=(t:number):End=>[l.point[0]+dx*t,l.point[1]+dz*t,T.MathUtils.lerp(l.normal[0],r.normal[0],t),T.MathUtils.lerp(l.normal[1],r.normal[1],t)];
   metres+=length;let a=at(0);
   for(let j=1;j<=n;j++){
    const b=at(j/n),x=(a[0]+b[0])/2,z=(a[1]+b[1])/2,k=cell(x,z);
    const strip={a,b,x,z};strips.push(strip);
    if(!cells.has(k))cells.set(k,[]);
    cells.get(k)!.push(strip);a=b;
   }
  }
  return {metres,strips};
 });
 // Guaranteed capacity even at coves and converging banks. No first-N truncation.
 let max=0;
 for(const k of cells.keys()){
  let count=0;
  for(let i=-2;i<=2;i++)for(let j=-2;j<=2;j++)count+=cells.get(k+i*65536+j)?.length??0;
  max=Math.max(max,count);
 }
 const near=(x:number,z:number,out:Strip[])=>{
  out.length=0;const k=cell(x,z);
  for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){
   const list=cells.get(k+i*65536+j);if(!list)continue;
   for(const s of list)if((s.x-x)**2+(s.z-z)**2<=120**2)out.push(s);
  }
 };
 return {rings,near,max};
}

export function coastalWash(scene:T.Scene,map:ParkMap,field:{texture:T.Texture;gridScale:{value:number}},time:{value:number},centre:{value:T.Vector2},day:{value:number},realism=DETROIT_RIVER_REALISM_ENABLED){
 const plan=coastPlan(map);
 const patch=new T.PlaneGeometry(1,1,10,5);
 const geometry=new T.InstancedBufferGeometry();
 geometry.setIndex(patch.index);geometry.setAttribute('position',patch.attributes.position);
 const attr=()=>new T.InstancedBufferAttribute(new Float32Array(plan.max*4),4).setUsage(T.DynamicDrawUsage);
 const starts=attr(),ends=attr();
 geometry.setAttribute('startBI',starts);geometry.setAttribute('endBI',ends);
 const calm={value:0};
 const material=new T.ShaderMaterial({
  transparent:true,side:T.DoubleSide,forceSinglePass:true,depthWrite:false,
  uniforms:{riverCentre:centre,gridScale:field.gridScale,heightBI:{value:field.texture},clockBI:time,day,calm},
  vertexShader:`
  uniform vec2 riverCentre;
  uniform float calm;
  attribute vec4 startBI,endBI;
  varying vec4 surf;
  ${waveReadGL}
  void main(){
   vec4 edge=mix(startBI,endBI,position.x+.5);
   float d=4.45+3.1*position.y;
   vec2 p=edge.xy+d*edge.zw;
   float h=calm>.5?0.:surfaceBI(p);
   surf=vec4(p,h,d);
   gl_Position=projectionMatrix*viewMatrix*vec4(p.x,h+.013,p.y,1.);
  }`,
  fragmentShader:`
  varying vec4 surf;
  uniform float clockBI,day;
  ${shoreTextureNoise}
  void main(){
   float rangeBI=length(cameraPosition-vec3(surf.x,0.,surf.y));
   vec2 drift=surf.xy+vec2(-.16,.06)*clockBI;
   float froth=shoreNoise(drift*2.8)+.54*shoreNoise(drift*8.5)+.27*shoreNoise(drift*25.);
   float d=surf.w-3.94+1.84*surf.z+.25*(froth-.88);
   float edge=1.-smoothstep(.02,.24,abs(d));
   float lace=1.-smoothstep(.18,1.46,abs(d-.25));
   float energy=smoothstep(-.09,.11,surf.z);
   float a=(.49*edge+.34*lace)*smoothstep(.73,1.39,froth+.12*edge)*(.15+.85*energy);
   a*=1.-smoothstep(67.,99.,rangeBI);
   gl_FragColor=vec4(vec3(.65,.86,.92)*(.08+.92*day),a);
   #include <tonemapping_fragment>
   #include <colorspace_fragment>
  }`
 });
 attachDetroitRiverFoam(scene,material,'vec3(.65,.86,.92)*(.08+.92*day)',
  'energy*(.22*lace+.78*edge)*smoothstep(.74,1.39,froth)', '.08+.92*day',realism);
 const mesh=new T.Mesh(geometry,material);mesh.name='Island shoreline wash';mesh.visible=false;mesh.frustumCulled=false;scene.add(mesh);
 let x=Infinity,z=Infinity;
 const list:Strip[]=[];
 return (f:DisplayedWaterFrame,eye:T.Vector3)=>{
  mesh.visible=false;if(eye.y<-.23||eye.y>99)return;
  calm.value=Number(f.flat);
  if((eye.x-x)**2+(eye.z-z)**2>=64){
   x=eye.x;z=eye.z;plan.near(x,z,list);
   list.forEach((s,i)=>{starts.array.set(s.a,i*4);ends.array.set(s.b,i*4)});
   geometry.instanceCount=list.length;starts.needsUpdate=ends.needsUpdate=true;
  }
  mesh.visible=list.length>0;
 };
}
