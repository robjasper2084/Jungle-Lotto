import * as T from 'three';
import type {CadillacRide} from './cadillacRide.ts';

type V=[number,number,number];
type Pane=[x:number,y:number,z:number,width:number,height:number,anchor?:V];
export type MirrorMode='cadillac'|'chrysler'|'mach-e'|'hoverbike'|'jetson'|'offshore'|'race'|'jetski'|'red'|'silver';
type Fit={eye:V;side:Pane;center:Pane;rear:number;height:number;cant?:number};

// Coordinates are in the parent cockpit, in metres. The positive X flank
// is the driver's left, except for the camera-mounted silver sub console.
export const mounts:Record<MirrorMode,Fit>={
 cadillac:{eye:[.43,1.23,.19],side:[.928,1.029,.642,.126,.073],cant:.15,
  center:[.16,1.316,.517,.232,.067,[.16,1.414,.512]],rear:3.35,height:1.22},
 chrysler:{eye:[.39,1.23,-.34],side:[.892,1.145,.624,.176,.100],cant:.27,
  center:[0,1.306,.379,.234,.064],rear:3.2,height:1.24},
 'mach-e':{eye:[.43,1.389,.016],side:[.974,1.137,.748,.205,.106],cant:0,
  center:[.065,1.47,.403,.205,.05],rear:2.64,height:1.35},
 hoverbike:{eye:[0,1.48,-.355],side:[.31,1.34,.548,.177,.098,[.133,.939,.353]],
  center:[0,1.373,.484,.236,.068,[0,.938,.441]],rear:1.72,height:1.17},
 jetson:{eye:[0,1.323,-.187],side:[.288,1.085,.84,.184,.10,[.409,.977,1.049]],
  center:[0,1.022,.835,.275,.08,[0,.883,.751]],rear:2.2,height:1.17},
 offshore:{eye:[-.4,1.5,-1.46],side:[.86,1.24,.278,.309,.164,[.74,1.23,.42]],
  center:[-.4,1.18,.367,.445,.144,[-.4,1.065,.39]],rear:4.55,height:1.52},
 race:{eye:[0,1.19,1.16],side:[.35,.982,2.033,.181,.094,[.507,.982,2.033]],
  center:[0,1.321,1.735,.208,.068,[0,1.40,1.735]],rear:5.35,height:1.67},
 jetski:{eye:[0,1.245,-.26],side:[.265,1.008,.48,.162,.089,[.153,.905,.48]],
  center:[0,1.025,.485,.186,.065,[0,.952,.485]],rear:1.97,height:1.04},
 red:{eye:[0,.30,.03],side:[.224,.414,.738,.126,.061,[.32,.414,.738]],
  center:[0,.50,.805,.212,.068,[0,.57,.805]],rear:3.7,height:.52},
 silver:{eye:[0,0,0],side:[-.415,.155,-.848,.156,.078,[-.535,.155,-.9]],
  center:[0,.30,-.86,.225,.074,[0,.345,-.86]],rear:3.7,height:.52},
};

export function carMirrorMode(id:CadillacRide['variant']):MirrorMode{
 return id==='patrol'?'mach-e':id.startsWith('chrysler')?'chrysler':'cadillac';
}

export const span=2.16,aspect=3.5;
// Reproject a wide rear camera into three narrower rectilinear views. A
// camera pointed down -Z has +X on its right, so reflect exactly once.
export function mirrorMaterial(side:number,ratio:number,hud=false){
 return new T.ShaderMaterial({
  uniforms:{feed:{value:null as T.Texture|null},ready:{value:false},yaw:{value:side*.668},
   cone:{value:side?.386:.43},ratio:{value:ratio}},
  depthTest:!hud,depthWrite:!hud,toneMapped:true,
  vertexShader:`varying vec2 at;
   void main(){at=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`varying vec2 at;
   uniform sampler2D feed;
   uniform float yaw,cone,ratio;
   uniform bool ready;
   void main(){
    vec2 p=abs(at)*vec2(ratio,1.)-vec2(ratio,1.)+.31;
    float edge=length(max(p,0.))+min(max(p.x,p.y),0.)-.31;
    if(edge>0.)discard;
    float x=-at.x*cone;
    float z=cos(yaw)-x*sin(yaw);
    vec2 st=.5+.5*vec2((sin(yaw)+x*cos(yaw))/${span},at.y*cone/ratio/${span/aspect})/z;
    vec3 c=ready?texture2D(feed,clamp(st,.002,.998)).rgb:vec3(.086,.13,.17)+at.y*.046;
    c=c*vec3(.915,.97,1.)+.008;
    gl_FragColor=vec4(mix(c,vec3(.009,.015,.023),smoothstep(-.104,-.062,edge)),1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
   }`
 });
}

export function mountGlass(root:T.Object3D,mode:MirrorMode,driverDoor?:T.Object3D){
 const fit=mounts[mode],eye=new T.Vector3(...fit.eye);
 const trim=new T.MeshStandardMaterial({color:0x182531,metalness:.48,roughness:.34});
 const parts:T.Mesh[]=[],glass:T.Mesh<T.PlaneGeometry,T.ShaderMaterial>[]=[];
 for(const side of [1,0,-1]){
  const [x,y,z,width,height,base]=side?fit.side:fit.center;
  const pane=new T.Mesh(new T.PlaneGeometry(width,height),mirrorMaterial(side,width/height));
  pane.name=side===0?'Rearview mirror glass':side===1?'Left mirror glass':'Right mirror glass';
  pane.position.set(side?side*x:x,y,z);
  if(side===-1&&mode==='cadillac')pane.position.set(-.932,1.029,.649);
  if(side===-1&&mode==='chrysler')pane.position.set(-.894,1.138,.622);
  if(base){
   // Free-standing mirrors have a rounded back and a fixed support. The
   // existing car housings only need a glass insert.
   pane.lookAt(eye);
   const w=width/2+.006,h=height/2+.006,r=h*.4,s=new T.Shape();
   s.moveTo(-w+r,-h);s.lineTo(w-r,-h);s.quadraticCurveTo(w,-h,w,-h+r);
   s.lineTo(w,h-r);s.quadraticCurveTo(w,h,w-r,h);s.lineTo(-w+r,h);
   s.quadraticCurveTo(-w,h,-w,h-r);s.lineTo(-w,-h+r);s.quadraticCurveTo(-w,-h,-w+r,-h);
   const bezel=new T.Mesh(new T.ExtrudeGeometry(s,{depth:.018,bevelEnabled:false,curveSegments:4}),trim);
   bezel.name='Mirror housing';bezel.position.z=-.020;pane.add(bezel);parts.push(bezel);
   const anchor=new T.Vector3((side||1)*base[0],base[1],base[2]);
   const end=new T.Vector3(0,mode==='cadillac'?h-.009:-h+.009,-.013).applyQuaternion(pane.quaternion).add(pane.position);
   const stem=new T.Mesh(new T.CylinderGeometry(.008,.012,end.distanceTo(anchor),8),trim);
   stem.name='Mirror support';stem.position.lerpVectors(end,anchor,.5);
   stem.quaternion.setFromUnitVectors(T.Object3D.DEFAULT_UP,end.sub(anchor).normalize());
   parts.push(stem);root.add(stem);
  }else pane.rotation.y=Math.PI+side*(fit.cant??0);
  const parent=side===1&&driverDoor?driverDoor:root;
  if(parent!==root)pane.position.sub(parent.position);
  parent.add(pane);glass.push(pane);parts.push(pane);
 }
 return {root,mode,glass,dispose(){
  for(const p of parts){p.removeFromParent();p.geometry.dispose();}
  for(const p of glass)p.material.dispose();
  trim.dispose();
 }};
}
