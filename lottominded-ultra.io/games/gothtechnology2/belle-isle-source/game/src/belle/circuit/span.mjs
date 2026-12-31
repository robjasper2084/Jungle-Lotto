import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
function commuters(scene,map){
 const B=map.bridge,n=21,parts=[];
 function box(w,h,l,x,y,z,col,bevel=.085,windshield=false){
  const g=new RoundedBoxGeometry(w,h,l,1,bevel),pos=g.attributes.position;
  const c=new T.Color(col),colors=[];
  for(let i=0;i<pos.count;i++){
   colors.push(c.r,c.g,c.b);
   if(windshield){
    const t=pos.getY(i)/h+.5;
    pos.setZ(i,pos.getZ(i)*(1-.30*t)-.13*t);pos.setX(i,pos.getX(i)*(1-.14*t));
   }
  }
  if(windshield)g.computeVertexNormals();
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));g.translate(x,y,z);parts.push(g);
 }
 box(1.88,.78,4.7,0,.66,0,0xeeeeee,.2);
 box(1.72,.52,3,0,1.23,-.16,0x344b59,.095,true);
 box(1.46,.112,2.06,0,1.478,-.30,0xeeeeee);
 for(const sign of [-1,1]){
  for(const z of [1.4,-1.42])box(.28,.63,.63,.833*sign,.305,z,0x14181b,.137);
  box(.56,.14,.10,sign*.58,.82,-2.34,0xe42209,.04);
  box(.51,.125,.10,sign*.58,.77,2.34,0xfff1cc,.05);
  box(.18,.112,.195,sign*.96,1.04,.75,0x445567,.045);
  box(.072,.34,.12,sign*.799,1.21,-.1,0x242833,.01);
  for(const z of [1.4,-1.42])box(.05,.38,.38,sign*.965,.305,z,0xcfdbe0,.10);
 }
 box(.97,.20,.04,0,.56,2.35,0x111820,.018);
 box(.52,.13,.04,0,.63,-2.35,0xe9e4c3,.016);
 box(1.46,.088,.08,0,.39,-2.315,0x292d31,.025);
 const mesh=new T.InstancedMesh(mergeGeometries(parts),new T.MeshStandardMaterial({vertexColors:true,metalness:.36,roughness:.26}),n);
 scene.add(mesh);mesh.castShadow=true;mesh.receiveShadow=true;mesh.frustumCulled=false;parts.forEach(g=>g.dispose());
 const d=new T.Object3D(),yaw=Math.atan2(B.b[0]-B.a[0],B.b[1]-B.a[1]);
 for(let i=0;i<n;i++)mesh.setColorAt(i,new T.Color([0xdfdee4,0x232f39,0xada7a4,0x294769,0x9b3028,0xd6cabb,0x607781][i%7]));
 return (time,show)=>{
  mesh.visible=show;if(!show)return;
  for(let i=0;i<n;i++){
   const dir=i%2?1:-1,s=(i/n+.022*Math.sin(13*i)+time*(dir>0?10:9)/B.length)%1;
   const t=dir>0?s:1-s,side=-dir*(i%5===0?5.2:2);
   d.position.set(B.a[0]+(B.b[0]-B.a[0])*t+side*Math.cos(yaw),6.02+4*Math.sin(Math.PI*t),B.a[1]+(B.b[1]-B.a[1])*t-side*Math.sin(yaw));
   d.rotation.set(-dir*.018*Math.cos(Math.PI*t),yaw+(dir>0?0:Math.PI),0,'YXZ');
   d.scale.set(1,i%3===0?1.23:1,1);d.updateMatrix();mesh.setMatrixAt(i,d.matrix);
  }
  mesh.instanceMatrix.needsUpdate=true;
 };
}

export {commuters};
// Analytic reflection and shadow for the mapped 19 openings. Evaluated
// against both sides and the underside, without a second island draw.
export const spanGL=`
 uniform sampler2D biMirror; uniform mat4 biUV; uniform float biReflect;
 float covered(vec3 p,vec3 v){
  vec2 rel=p.xz-vec2(94.62,161.41),axis=vec2(.48436,.87486),side=axis.yx*vec2(1.,-1.);
  float y=dot(rel,side),x=dot(rel,axis),dx=dot(v.xz,axis),dy=dot(v.xz,side);
  if(abs(y)>650.||x< -650.||x>1350.||v.y<=.0001)return 0.;
  // Below the underside, an outward ray beyond both rails cannot hit either face.
  if(p.y<=1.&&((y>13.&&dy>=0.)||(y< -13.&&dy<=0.)))return 0.;
  // Faces end at height 10.58 and the underside iteration never exceeds
  // 9.66. Below the deck, reject only rays that cannot enter its padded
  // footprint by height 11. Cross multiplication also covers parallel rays.
  if(p.y>=-2.&&p.y<=1.){
   vec2 gap=vec2(abs(x-350.)-351.,abs(y)-14.);
   if(any(greaterThan(gap*v.y,abs(vec2(dx,dy))*(11.-p.y))))return 0.;
  }
  float best=0.;
  if(abs(dy)>.0001)for(int i=0;i<2;i++){
   float d=((float(i)*2.-1.)*12.2-y)/dy;
   float at=x+d*dx,h=p.y+d*v.y;
   if(d<=0.||at<0.||at>699.831)continue;
   float top=6.+4.*sin(at*.0044891);
   float bay=fract(at/36.8332),edge=min(bay,1.-bay);
   float bottom=(.77+(top-1.76)*4.*bay*(1.-bay))*smoothstep(.019,.043,edge);
   if(h>bottom&&h<top+.58)best=max(best,.76);
  }
  float d=(7.9-p.y)/v.y,at=x+d*dx;
  for(int i=0;i<2;i++){d=(5.66+4.*sin(at*.0044891)-p.y)/v.y;at=x+d*dx;}
  return at>0.&&at<699.831&&abs(y+d*dy)<12.7?1.:best;
 }
`;
export const spanLight=`
 if(distance(biP.xz,vec2(264.1,467.54))<750.){
  vec3 toPixel=normalize(biP-cameraPosition);
  vec3 nBridge=normalize(vec3(wave.x*.47,1.,wave.y*.47));
  float reflection=covered(biP,reflect(toPixel,nBridge));
  float shadow=covered(biP,biSun);
  float angleWeight=pow(1.-clamp(dot(-toPixel,nBridge),0.,1.),2.);
  vec3 imageD=mix(vec3(.142,.146,.127),vec3(.018,.033,.044),step(.91,reflection))*biLight;
  vec3 spanColor=mix(outgoingLight,imageD,angleWeight*min(1.,1.27*reflection));
  if(biReflect>.01){
   vec4 u=biUV*vec4(biP.x,-biP.z,0.,1.);
   vec3 slope=mat3(viewMatrix)*vec3(wave.x,0.,wave.y);
   vec2 st=u.xy/max(.001,u.w)+vec2(slope.x*.052,slope.z*.27);
   float edge=1.-smoothstep(.46,.50,max(abs(st.x-.5),abs(st.y-.5)));
   vec4 arch=texture2D(biMirror,clamp(st,.001,.999));
   vec3 body=vec3(.008,.063,.068);
   vec3 reflected=mix(body,arch.rgb*.57, .04+.74*angleWeight*angleWeight);
   spanColor=mix(spanColor,mix(outgoingLight,reflected,arch.a*.97),biReflect*edge);
  }
  // Dissolve the analytic arch reflection before the edge of its local
  // influence, especially at grazing angles from the far shore.
  float spanFade=1.-smoothstep(440.,750.,distance(biP.xz,vec2(264.1,467.54)));
  spanFade*=1.-.81*smoothstep(380.,970.,rangeBI);
  outgoingLight=mix(outgoingLight,spanColor*(1.-.59*shadow),spanFade);
 }
`;
