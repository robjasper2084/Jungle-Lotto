import {skin} from './zSkins.mjs';
import * as T from 'three';
function random(seed){
 return ()=>{seed=Math.imul(1664525,seed)+1013904223|0;return (seed>>>0)/4294967296};
}
export function flowTexture(anisotropy){
 const rng=random(347),n=256,k=9,a=new Uint8Array(n*n*4);
 const points=Array.from({length:k*k},()=>[rng(),rng()]);
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){
  const u=x/n*Math.PI*2,v=y/n*Math.PI*2;
  const s=k*x/n+.19*Math.sin(v*3+Math.sin(u)),t=k*y/n+.2*Math.sin(u*3);
  let f=100,g=100;
  for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++){
   const X=Math.floor(s)+i,Y=Math.floor(t)+j,p=points[(X+k)%k+k*((Y+k)%k)];
   const d=(X+p[0]-s)**2+(Y+p[1]-t)**2;
   if(d<f){g=f;f=d}else if(d<g)g=d;
  }
  const o=(x+y*n)*4;
  a[o]=128+52*Math.cos(5*u+v)+33*Math.cos(11*u-7*v)+27*Math.sin(19*u+14*v);
  a[o+1]=128+51*Math.sin(7*v-3*u)-21*Math.cos(11*u-7*v)+33*Math.sin(19*u+14*v);
  a[o+2]=255*Math.exp(-150*(Math.sqrt(g)-Math.sqrt(f))**2);
  a[o+3]=Math.min(255,68+120*rng()+34*Math.cos(v*8+Math.cos(u*2))+22*Math.sin(u+3*v));
 }
 const tex=new T.DataTexture(a,n,n);tex.anisotropy=anisotropy;
 tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.generateMipmaps=true;tex.magFilter=T.LinearFilter;tex.minFilter=T.LinearMipmapLinearFilter;tex.needsUpdate=true;
 return tex;
}
export function addSilt(scene,time){
 const rng=random(18),a=new Float32Array(11200*3);
 for(let i=0;i<a.length;i++)a[i]=rng()*28;
 const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(a,3));
 const m=new T.ShaderMaterial({uniforms:{clockZ:time},transparent:true,depthWrite:false,blending:T.AdditiveBlending,
 vertexShader:`uniform float clockZ;varying float alpha;
 void main(){
 vec3 p=position+vec3(.045,-.032,.016)*clockZ;
 p.x+=sin(clockZ*.34+position.y)*.08;
 vec3 delta=mod(p-cameraPosition+14.,28.)-14.;
 p=cameraPosition+delta;
 float r=length(delta),amp=fract(position.y*7.15);
 alpha=(.13+.82*amp)*(1.-smoothstep(7.,13.8,r))*smoothstep(.42,1.2,r)*(1.-step(-.14,p.y));
 gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
 gl_PointSize=clamp((17.+36.*amp)/max(.3,r),2.,21.);
 }`,fragmentShader:`varying float alpha;void main(){
 vec2 p=gl_PointCoord-.5;gl_FragColor=vec4(1.,2.3,2.7,alpha*exp(-19.*dot(p,p)));}`});
 const o=new T.Points(g,m);o.frustumCulled=false;scene.add(o);
 return ()=>{o.removeFromParent();g.dispose();m.dispose()};
}
// Cosmetic vegetation is limited to the fictional basin, below the hull clearance.
export function plantBasin(scene){
 const r=random(82),dummy=new T.Object3D(),g=new T.BufferGeometry();
 const verts=[],ix=[];
 for(let j=0;j<7;j++){
  const t=j/6,w=.034*(1-t)+.002;
  for(const i of [-1,1])verts.push(t*t*.36+i*w,t,.08*Math.sin(6*t));
  if(j){const b=2*j;ix.push(b-2,b,b-1,b-1,b,b+1)}
 }
 g.setAttribute('position',new T.Float32BufferAttribute(verts,3));g.setIndex(ix);g.computeVertexNormals();
 for(const rock of [true,false]){
  const obj=new T.InstancedMesh(rock?new T.IcosahedronGeometry(1,0):g,
   new T.MeshStandardMaterial({color:0xffffff,side:T.DoubleSide,roughness:.92}),rock?4400:12800);
  let x,z;const tint=new T.Color();
  for(let i=0;i<obj.count;i++){
   if(i%16===0){x=r()*57-28.5;z=r()*77-38.5}
   const h=.08+.46*r()**2,offset=rock?2:.38;
   dummy.position.set(x+offset*(r()-.5),-14,z+offset*(r()-.5));
   dummy.rotation.set(0,r()*6.28,0);dummy.scale.set(h,rock?h*.48:h*1.5,h*.7);dummy.updateMatrix();
   obj.setMatrixAt(i,dummy.matrix);
   tint.set(rock?0x82826b:0x7fa752).multiplyScalar(.36+.65*r());obj.setColorAt(i,tint);
  }
  obj.receiveShadow=true;scene.add(obj);
 }
}
export function detailCraft(root){
 const body=root.children[0],hull=body.getObjectByName('Streamlined outer hull');
 // Lathe UVs: longitudinal profile on V, circumference on U. Paint both sides.
 const c=document.createElement('canvas');c.width=2048;c.height=2048;
 const q=c.getContext('2d');q.fillStyle='#d1dce3';q.fillRect(0,0,2048,2048);
 for(const side of [-1,1]){
  q.save();q.translate(1024-side*512,1024);q.rotate(side*Math.PI/2);
  q.fillStyle='#172e43';q.beginPath();q.moveTo(-920,52);q.lineTo(930,56);q.lineTo(660,184);q.lineTo(-700,176);q.fill();
  q.fillStyle='#39e3db';q.fillRect(-880,46,1750,8);
  q.fillStyle='#102434';q.font='bold 41px Arial';q.textAlign='center';q.fillText('S E A B R E A C H E R',0,19);
  q.font='italic bold 75px Arial';q.fillText('Z',249,25);
  q.fillStyle='#ffa12e';for(let j=0;j<4;j++)q.fillRect(-292+j*13,-18,8,40);
  q.restore();
 }
 q.lineWidth=2;q.strokeStyle='#33495886';for(const y of [315,615,1410,1710])q.strokeRect(-2,y,2052,8);
 const paint=new T.CanvasTexture(c);paint.colorSpace=T.SRGBColorSpace;paint.anisotropy=8;
 const original=hull.material;
 hull.material=hull.material.clone();hull.material.map=paint;hull.material.color.set(0xffffff);hull.material.roughness=.24;
 skin(hull.material,'Silver');skin(original,'Silver');
 const canopy=body.getObjectByName('Panoramic cockpit canopy');
 canopy.material.color.set(0x133348);canopy.material.opacity=.88;canopy.material.metalness=.46;
 const mounts=[];body.traverse(o=>{
  if(o.isMesh&&o!==canopy){o.castShadow=true;o.receiveShadow=false}
  if(o.name.startsWith('Observation lamp'))mounts.push(o);
 });
 const halo=document.createElement('canvas');halo.width=halo.height=128;const h=halo.getContext('2d');
 const grad=h.createRadialGradient(64,64,0,64,64,64);
 for(const [p,a] of [[0,1],[.11,.62],[.3,.18],[1,0]])grad.addColorStop(p,'rgba(162,248,255,'+a+')');
 h.fillStyle=grad;h.fillRect(0,0,128,128);
 const tex=new T.CanvasTexture(halo);
 for(const mount of mounts){
  const sprite=new T.Sprite(new T.SpriteMaterial({map:tex,blending:T.AdditiveBlending,depthWrite:false}));
  mount.add(sprite);sprite.position.x=Math.sign(mount.position.x)*.075;sprite.position.z=.04;sprite.scale.setScalar(.82);
  const spot=new T.SpotLight(0xacfaff,95,14,.37,.72);mount.add(spot,spot.target);spot.target.position.set(0,-2,7);
  mount.userData.updateLight=()=>{const power=mount.material.emissiveIntensity;spot.intensity=210*power;sprite.material.opacity=1.7*power;};
 }
 return {update(){mounts.forEach(o=>o.userData.updateLight())},dispose(){
  paint.dispose();tex.dispose();hull.material.dispose();hull.material=original;
  for(const mount of mounts){
   const [sprite,spot,target]=mount.children.slice(-3);
   sprite.material.dispose();mount.remove(sprite,spot,target);spot.dispose();delete mount.userData.updateLight;
  }
 }};
}
