import {skin} from './zSkins.mjs';
import * as T from 'three';
// Single draw call. Local +X is the swimming direction; only the rear body flexes.
export function addShoal(scene){
 let anatomy=1;
 const verts=[],faces=[],colors=[],areas=[],color=new T.Color();
 const v=(x,y,z,rgb)=>{verts.push(x,y,z);areas.push(anatomy);color.set(rgb);colors.push(color.r,color.g,color.b);return verts.length/3-1};
 const n=16;
 for(let i=0;i<=34;i++){
  const u=i/34,x=u*.80-.34,shape=Math.pow(Math.max(.001,Math.sin(u*Math.PI)),.7);
  for(let j=0;j<n;j++){
   const theta=j*Math.PI*2/n,h=Math.sin(theta);
   const bars=(i+Math.round(.7*h))%4===1&&u<.78&&h>-.18;
   const c=h>.66?0x334737:h<-.47?0xe0e3c6:bars?0x4f5930:h<.1?0xd7b742:0x9eab4c;
   v(x,h*(.14*shape*(.6+.63*u)+.026*(1-u)),.086*Math.cos(theta)*shape,c);
   if(i){
    const a=i*n+j,b=i*n+(j+1)%n;
    faces.push(a-n,b,a,b-n,b,a-n);
   }
  }
 }
 const fin=(points,col)=>{
  const base=verts.length/3;
  anatomy=2;
  points.forEach((p,i)=>v(...p,i%2?col:0x6c7140));
  for(let k=2;k<points.length;k++)faces.push(base,base+k-1,base+k);
 };
 for(const s of [-1,1]){
  fin([[-.29,0,0],[-.315,.043*s,0],[-.518,.146*s,0],[-.47,.025*s,0],[-.44,0,0]],0xeaa34d);
  fin([[.18,-.038,.078*s],[.015,-.086,.135*s],[.044,-.125,.114*s],[.165,-.056,.073*s]],0xf28a27);
  fin([[.11,-.122,.04*s],[-.004,-.192,.049*s],[.054,-.111,.046*s]],0xfc7335);
  anatomy=0;
  for(const [size,depth,col] of [[.026,.061,0xefcd6c],[.017,.063,0x071526],[.006,.065,0xffffff]]){
   const start=verts.length/3;
   for(let j=0;j<12;j++){
    const a=j*Math.PI/6,dx=Math.cos(a)*size;
    v(.324+dx,.034+Math.sin(a)*size+(size<.01?.006:0),s*(depth-dx*.26),col);
    if(j>1)faces.push(start,start+j-1,start+j);
   }
  }
 }
 fin([[-.22,.051,0],[-.211,.138,0],[-.114,.152,0],[-.064,.105,0]],0xabb264);
 fin([[-.09,.101,0],[-.079,.18,0],[.088,.234,0],[.15,.116,0]],0xb9b16b);
 fin([[-.20,-.062,0],[-.211,-.158,0],[-.09,-.10,0]],0xef8246);
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(verts,3));g.setAttribute('color',new T.Float32BufferAttribute(colors,3));g.setAttribute('anatomy',new T.Float32BufferAttribute(areas,1));g.setIndex(faces);g.computeVertexNormals();
 const m=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,metalness:.16,roughness:.37}),time={value:0};
 m.onBeforeCompile=s=>{
  s.uniforms.swim=time;
  s.vertexShader='attribute float anatomy;varying float part;varying vec3 fishP; uniform float swim;\n'+s.vertexShader.replace('#include <begin_vertex>',`
   #include <begin_vertex>
   part=anatomy;fishP=position;
   float phase=swim*9.1+float(gl_InstanceID)*1.3;
   transformed.z+=.116*smoothstep(.0,.66,.13-position.x)*sin(6.*position.x+phase);
  `);
  s.fragmentShader='varying float part; varying vec3 fishP;\n'+s.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
   if(part>1.5){
    float ray=fishP.x<-.28?atan(fishP.y,-.26-fishP.x)*72.:
       (fishP.x+fishP.y*.36)*470.;
    diffuseColor.rgb*=.9+.15*cos(ray)*(1.-smoothstep(.28,1.8,fwidth(ray)));
   }else if(part>.5){
    float gill=fishP.x-.213-6.*pow(abs(fishP.y-.024),2.);
    float gap=1.-smoothstep(.001,.005+fwidth(gill),abs(gill));
    float mouth=fishP.y-.17*(fishP.x-.454);
    float seam=(1.-smoothstep(.001,.004+fwidth(mouth),abs(mouth)))*smoothstep(.37,.401,fishP.x);
    diffuseColor.rgb*=1.-.61*gap*(1.-smoothstep(.057,.092,abs(fishP.y+.012)))-.82*seam;
   }
  `);
 };
 skin(m,'Perch','x',true);
 const group=new T.InstancedMesh(g,m,24),dummy=new T.Object3D();
 group.frustumCulled=false;scene.add(group);
 function update(t){
  time.value=t;
  for(let i=0;i<group.count;i++){
   const a=i*.91+t*.18,r=2.3+(i%5)*.65;
   dummy.position.set(-9+Math.cos(a)*r,-5-(i%4)*.6+Math.sin(t*.6+i)*.14,4+Math.sin(a)*r);
   dummy.rotation.set(0,-a-Math.PI/2,.07*Math.cos(t*.6+i));dummy.scale.setScalar(.34+.055*(i%4));
   dummy.updateMatrix();group.setMatrixAt(i,dummy.matrix);
  }group.instanceMatrix.needsUpdate=true;
 }
 const track=new T.Matrix4();
 update.closeup=(point,focus)=>{
  group.getMatrixAt(3,track);
  point.set(.29,.11,2.10).applyMatrix4(track);
  focus.set(-.05,.02,0).applyMatrix4(track);
 };
 update(0);return update;
}
