import {decideWoodland} from './woodlandBehaviour.mjs';
import {meadow,advanceHerd,decideHerd} from './preserve.mjs';
import {applyRealisticMaterials} from './realisticMaterials.ts';
import {deerEar,deerAntler,deerNose} from './deerHead.mjs';
import {loadDeerSkin,createDeerCoat} from './deerAppearance.mjs';
import {legProfile,poseLegs,prepareHooves,soleRadius} from './deerLegs.mjs';
import {makeDeerBody} from './deerBodyGeometry.mjs';
export function makeHerd(w){
 const build=buildHerd(w);
 for(;;){const step=build.next();if(step.done)return step.value}
}
// Spread geometry and skin preparation over frames during the approach.
export async function prepareHerd(w){
 const build=buildHerd(w,await loadDeerSkin(w.T));
 for(;;){
  const step=build.next();if(step.done)return step.value;
  await new Promise(resolve=>requestAnimationFrame(resolve));
 }
}
function* buildHerd(w,atlas){
 const {scene,T,terrain,clearing}=w,X=clearing?.x??3078,Z=clearing?.z??13,Y=terrain.height(X,Z);
 const G=new T.Group();G.position.set(X,Y,Z);
 const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
 let seed=289;const rand=()=>((seed=seed*48271%2147483647)/2147483647);
 const temporaryMaterials=new Set();
 const mat=(c,roughness=.79,fur=0)=>{const m=new T.MeshStandardMaterial({color:c,roughness});m.userData.deerSurface=[fur,roughness,0];temporaryMaterials.add(m);return m;};
 const mesh=(p,g,m)=>{let a=new T.Mesh(g,m);p.add(a);a.castShadow=a.receiveShadow=true;return a};
 const sphere=new T.SphereGeometry(1,14,9);
 const ell=(p,m,x,y,z,a,b,c,rot=0)=>{
  const o=mesh(p,new T.BufferGeometry().copy(sphere),m);o.position.set(x,y,z);o.scale.set(a,b,c);o.rotation.z=rot;return o
 };
 const tube=(p,m,q)=>{
  for(let i=1;i<q.length;i++){
   const a=V(...q[i-1]),b=V(...q[i]),o=mesh(p,new T.CylinderGeometry(q[i][3],q[i-1][3],a.distanceTo(b)+.003,9),m);
   o.position.lerpVectors(a,b,.5);o.quaternion.setFromUnitVectors(V(0,1,0),b.sub(a).normalize());
  }
 };
 const animals=[];
 const coat=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.72});
 const deerCoat=createDeerCoat(T,applyRealisticMaterials,atlas);
 const smooth=(a,b,v)=>{const t=Math.max(0,Math.min(1,(v-a)/(b-a)));return t*t*(3-2*t);};
 const pigment=new T.Color(),creamPigment=new T.Color();
 // The blended body and rigid attachments share one draw per deer.
 function mergeModel(root,skinned=false,material=coat){
  const parts=[],bones=[],matrices=[],pinnae=[];
  root.updateMatrix();
  function visit(node,parent,index=0){
   node.updateMatrix();
   const m=new T.Matrix4().multiplyMatrices(parent,node.matrix);
   if(node.isBone){index=bones.length;bones.push(node);matrices.push(m.clone().invert())}
   if(node.isMesh){
    const g=node.geometry.applyMatrix4(m),n=g.attributes.position.count;
    g.deleteAttribute('uv');
    const rgb=new Float32Array(n*3),surface=material===deerCoat?new Float32Array(n*3):null;
    const region=node.userData.deerRegion,profile=node.material.userData.deerSurface??[0,.72,0];
    // Unsigned bytes keep ear coordinates, anatomical region and coat
    // variant together without new materials or additional draws.
    if(surface&&!g.hasAttribute('deerPatch')){
     const patch=new Uint8Array(n*4),role=region==='surface'?64:region==='nose'?128:region==='eye'?192:0;
     if(role)for(let k=0;k<n;k++){patch[4*k+2]=role;patch[4*k+3]=node.userData.albino?255:0;}
     g.setAttribute('deerPatch',new T.Uint8BufferAttribute(patch,4,true));
    }
    creamPigment.set(node.userData.albino?0xeee9df:0xd9d3bf);
    for(let k=0;k<n;k++){
     pigment.copy(node.material.color);
     if(surface){
      const x=g.attributes.position.getX(k),y=g.attributes.position.getY(k),z=g.attributes.position.getZ(k),nx=g.attributes.normal.getX(k),ny=g.attributes.normal.getY(k);
      if(profile[0]>0){
       const dorsal=region==='surface'?smooth(.87,1.11,y)*(1-smooth(.28,.48,x)):0;
       const variation=.98+.025*Math.sin(x*14.1+y*9.7+z*17.3)+.018*Math.sin(y*28.3-z*21.7);
       pigment.multiplyScalar(variation*(1-.18*dorsal));
       let light=0;
       if(region==='surface'){
        const belly=smooth(-.25,-.9,ny)*smooth(.75,.63,y)*(1-smooth(.30,.45,Math.abs(x)))*.9;
        const throat=smooth(.48,.88,nx)*smooth(1.04,1.15,y)*(1-smooth(1.31,1.39,y))*(1-smooth(.035,.09,Math.abs(z)))*.84;
        const chin=smooth(.57,.69,x)*smooth(-.05,-.6,ny)*smooth(1.41,1.34,y)*.86;
        light=Math.max(belly,throat,chin);
       }
       pigment.lerp(creamPigment,light);
      }
      if(node.material.userData.antler){
       const ridge=.93+.07*Math.sin(x*383+z*259+y*29);
       pigment.multiplyScalar(ridge*(.52+.66*smooth(1.5,1.70,y)));
       pigment.lerp(creamPigment,.48*smooth(1.73,1.89,y));
      }
      surface.set([profile[0],profile[1],node.userData.deerSpots?1:0],k*3);
     }
     pigment.toArray(rgb,k*3);
    }
    g.setAttribute('color',new T.BufferAttribute(rgb,3));
    if(surface)g.setAttribute('deerSurface',new T.BufferAttribute(surface,3));
    if(skinned&&!node.userData.deerBlendedSkin){
     const weights=new Float32Array(n*4),ids=new Uint16Array(n*4);
     for(let k=0;k<n;k++){
      ids[k*4]=index;weights[k*4]=1;
     }
     g.setAttribute('skinWeight',new T.BufferAttribute(weights,4));
     g.setAttribute('skinIndex',new T.BufferAttribute(ids,4));
    }
    node.removeFromParent();parts.push(g);
   }else for(const c of [...node.children]){
    // Keep the body and leg palette stable for the hoof solver (0..10).
    if(c.userData.pinna)pinnae.push({node:c,parent:m});
    else visit(c,m,index);
   }
  }
  visit(root,new T.Matrix4());
  for(const ear of pinnae)visit(ear.node,ear.parent);
  const geo=w.mergeGeometries(parts);parts.forEach(g=>g.dispose());
  if(!skinned)return mesh(G,geo,material);
  const skin=new T.SkinnedMesh(geo,material);
  skin.castShadow=skin.receiveShadow=true;
  skin.add(root);
  skin.bind(new T.Skeleton(bones,matrices),new T.Matrix4());
  skin.boundingSphere=new T.Sphere(V(0,.95,0),1.75);
  G.add(skin);
  return skin;
 }
 // Two tapered claws per hoof with a rounded heel, sloping toe and a
 // narrow cleft. All three rings are relative to the same contact point.
 function hoofClaw(profile,side){
  const {joint,sole}=profile,positions=[],indices=[];
  for(const [height,radius,halfWidth,shift] of [[0,soleRadius,.014,0],[.016,.044,.015,-.003],[.055,.029,.011,-.016]]){
   for(let i=0;i<6;i++){
    const angle=i*Math.PI/3,forward=Math.cos(angle);
    positions.push(sole[0]-joint[0]+shift+radius*forward,height-joint[1],
     sole[2]-joint[2]+side*(.014+forward*.002)+halfWidth*Math.sin(angle));
   }
  }
  for(let i=0;i<6;i++){
   for(const start of [0,6]){
    const a=start+i,b=start+(i+1)%6;
    indices.push(a,a+6,b,b,a+6,b+6);
   }
  }
  for(let i=1;i<5;i++)indices.push(0,i,i+1,12,13+i,12+i);
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  g.setIndex(indices);g.computeVertexNormals();return g;
 }
 function distantLeg({hip,elbow,joint,sole}){
  // Four triangular sections retain the hock silhouette at the 48 m switch.
  const g=new T.CylinderGeometry(0,1,1,3,3,true),p=g.attributes.position;
  const rings=[hip,elbow,joint,sole],radii=[0,.068,.031,.025];
  for(let i=0;i<p.count;i++){
   const ring=Math.floor(i/4),[x,y,z]=rings[ring],r=radii[ring];
   p.setXYZ(i,x+p.getX(i)*r,y,z+p.getZ(i)*r);
  }
  g.computeVertexNormals();return g;
 }
 function deer(x,z,s,theta,buck=false,albino=false){
  const fur=mat(albino?0xdedbd2:(buck?0x78523b:s<.89?0xa86c42:0x906043),.89,1),cream=mat(albino?0xeee9df:0xd9d3bf,.93,1);
  const black=mat(albino?0x9b8d7e:0x302b25,.47),ant=mat(0x795e45,.64);ant.userData.antler=true;
  const rose=mat(albino?0x9b7471:0x232022,.32);
  const eye=mat(albino?0x4d2e2a:0x170f0d,.075);
  const lid=mat(albino?0xbb938a:0x38241c,.65);
  const region=(o,name)=>{o.userData.deerRegion=name;o.userData.albino=albino;return o;};
  const body=new T.Bone(),neck=new T.Bone(),head=new T.Bone(),legs=[];G.add(body);body.add(neck);neck.add(head);
  body.name=buck?(albino?"Albino buck":"Buck"):albino?"Albino fawn":s<.89?"Spotted fawn":"Doe";

  const ears=[];
  const torso=region(mesh(body,makeDeerBody(T),fur),'surface');torso.userData.deerBlendedSkin=true;
  torso.userData.deerSpots=s<.89&&!albino;
  ell(body,cream,-.624,.853,0,.055,.123,.13);ell(body,fur,-.674,.86,0,.048,.153,.043,-.29);
  // A hinge within the chest keeps the same neutral skull position while
  // avoiding an extreme single-joint fold when the muzzle reaches the grass.
  neck.position.set(.36,.79,0);
  head.position.set(.13,.63,0);
  region(mesh(head,deerNose(T),rose),'nose');
  for(const d of [-1,1]){
   // The eye faces out and forward. Both the lid and the cornea intersect
   // the cheek, even at the inner corner when the head turns to graze.
   const rim=ell(head,lid,.109,.018,d*.066,.028,.017,.0055,-.16);
   rim.rotation.y=d*.535;
   const cornea=region(ell(head,eye,.110,.018,d*.066,.024,.014,.0065,-.16),'eye');
   cornea.rotation.y=d*.535;
   // Pin the ear at the skull. Append these bones below the head so
   // that the blended torso's body, neck and skull indices stay intact.
   const ear=new T.Bone();ear.position.set(-.006,.052,.052*d);ear.name=d>0?'earR':'earL';
   ear.userData.pinna=true;head.add(ear);ears.push(ear);
   mesh(ear,deerEar(T,d,albino).translate(.006,-.052,-.052*d),fur);
   if(buck){
    const branch=pts=>mesh(head,deerAntler(T,d,pts),ant);
    branch([[.018,.065,.045,.019],[.003,.147,.075,.017],[-.022,.205,.142,.014],[.004,.258,.229,.012],[.101,.271,.263,.009],[.201,.282,.245,.006],[.277,.323,.193,0]]);
    for(const [x,y,z,L] of [[.003,.147,.075,.105],[-.022,.205,.142,.23],[.004,.258,.229,.188],[.101,.271,.263,.126]])
     branch([[x,y,z,.011],[x-.017,y+L*.48,z+.018,.007],[x+.024+x*.12,y+L,z-.022,0]]);
   }
   for(const front of [false,true]){
    const profile=legProfile(front,d),[x,y,z]=profile.hip,[jx,jy,jz]=profile.joint;
    const hip=new T.Bone(),lower=new T.Bone();
    body.add(hip);hip.add(lower);
    hip.position.set(x,y,z);lower.position.set(jx-x,jy-y,jz-z);
    for(const toe of [-1,1])mesh(lower,hoofClaw(profile,toe),black);
    legs.push({hip,lower,profile});
   }
   // Markings are part of the coat, not 26 raised spheres. Retain the exact
   // original RNG consumption so the separate meadow grass is unchanged.
   if(s<.89)for(let j=0;j<13;j++){rand();rand();}
  }
  const root=mergeModel(body,true,deerCoat);
  root.scale.setScalar(s);root.rotation.y=theta;root.position.set(x,terrain.height(X+x,Z+z)-Y,z);
  const shadow=ell(G,mat(0x251c17),x,root.position.y+.013,z,.92*s,.009,.36*s);
  shadow.rotation.y=theta;shadow.material.transparent=true;shadow.material.opacity=.24;shadow.castShadow=false;
  // Beyond the clearing, render a low-detail silhouette without a skeleton.
  const far=new T.Group(),ball=(m,x,y,z,a,b,c)=>{
   const o=mesh(far,new T.SphereGeometry(1,6,4),m);
   o.position.set(x,y,z);o.scale.set(a,b,c);return o;
  };
  ball(fur,0,.85,0,.66,.28,.22);ball(fur,.41,1.16,0,.135,.35,.12);
  ball(fur,.587,1.402,0,.206,.105,.085).rotation.z=-.50;
  for(const {profile} of legs)mesh(far,distantLeg(profile),fur);
  const small=(m,x,y,z,a,b,c)=>{const g=new T.SphereGeometry(1,4,3);g.scale(a,b,c);g.translate(x,y,z);return mesh(far,g,m);};
  for(const d of [-1,1]){
   const ear=small(fur,0,0,0,.03,.11,.05);ear.position.set(.45,1.55,d*.13);ear.rotation.x=d*.84;
  }
  small(cream,-.67,.92,0,.04,.11,.04);small(rose,.765,1.306,0,.031,.030,.044);
  if(buck){for(const side of [-1,1]){
   const points=[[.49,1.52,side*.06],[.43,1.64,side*.15],[.56,1.76,side*.28],[.73,1.82,side*.23]];
   for(let i=1;i<points.length;i++){const a=V(...points[i-1]),b=V(...points[i]),g=new T.CylinderGeometry(.009,.015,a.distanceTo(b),3,1);g.applyQuaternion(new T.Quaternion().setFromUnitVectors(V(0,1,0),b.clone().sub(a).normalize()));g.translate(...a.add(b).multiplyScalar(.5).toArray());mesh(far,g,ant);}
   for(const a of [points[1],points[2]]){const g=new T.ConeGeometry(.012,.17,3,1);g.translate(a[0],a[1]+.075,a[2]);mesh(far,g,ant);}
  }}
  const distant=mergeModel(far,false,deerCoat);distant.scale.setScalar(s);distant.visible=false;
  const target={id:(clearing?.id??'deer')+'-'+animals.length,x:X+x,z:Z+z};
  animals.push({root,poseHooves:prepareHooves(root,legs),distant,neck,head,ears,legs,shadow,s,target,x,z,theta,homeX:x,homeZ:z,
   goalX:x,goalZ:z,state:'graze',speed:0,stride:0,lastStride:0,gait:0,wait:0});
 }
 const range=clearing&&{x:X,z:Z,left:-6,right:6,front:-6,back:6};
 let slideGate;
 if(clearing){
  for(const {x,z,scale,yaw,buck} of clearing.deer){
   deer(x,z,scale,yaw,buck);
   yield;
  }
 }else{
  deer(-.98,.42,1.05,.39,true,true);yield;deer(1.42,2.14,.96,2.73);yield;deer(.49,.82,.57,2.56,false,true);
  yield;deer(-3.7,2.5,.99,.82);yield;deer(4,.1,.92,2.46);yield;deer(3.6,3.9,.63,2.9);
  yield;
  const fence=new T.Group(),wood=mat(0x806245),iron=mat(0x364547);
  // Shared fence dimensions place the rails on the actual collision boundary.
  const rail=(a,b,r,m)=>tube(fence,m,[[...a,r],[...b,r]]);
  const {minX,maxX,minZ,maxZ}=meadow;
  const lo=minX-X,hi=maxX-X,front=minZ-Z,back=maxZ-Z;
  const passage={x:X,z:minZ,requested:false,open:0};
  let firstBar=0,afterBars=0;
  const vertexCount=()=>fence.children.reduce((n,o)=>n+o.geometry.attributes.position.count,0);
  function panel(x,z,u,v,gate=false){
   const length=Math.hypot(u-x,v-z),count=Math.ceil(length/2.5);
   const at=(t,h)=>[x+(u-x)*t,h,z+(v-z)*t];
   for(let i=0;i<count;i++)rail(at(i/count,0),at(i/count,1.4),.072,wood);
   if(gate)firstBar=vertexCount();
   for(const h of [.27,.64,1.12])rail(at(0,h),at(1,h),gate?.025:.044,gate?iron:wood);
   if(gate){
    rail(at(0,.27),at(1,1.12),.021,iron);
    for(const t of [.05,.95])rail(at(t,.27),at(t,1.12),.025,iron);
    afterBars=vertexCount();
   }
   const n=Math.ceil(length/.32);
   for(let i=0;i<n;i++){
    const [cx,,cz]=at(i/n,0);
    terrain.flightSolids?.add({x:X+cx,z:Z+cz,top:Y+1.4,bottom:Y-.12,radius:.17,kind:'sign'},gate&&i>0?passage:undefined);
   }
  }
  panel(lo,front,-1.2,front);panel(-1.2,front,1.2,front,true);panel(1.2,front,hi,front);
  panel(hi,front,hi,back);panel(hi,back,lo,back);panel(lo,back,lo,front);
  const enclosure=mergeModel(fence);
  enclosure.name='Nature Center preserve · closed gate';
  // Slide only the metal panel, leaving both posts and the wood rails
  // fixed. Use the original vertices for every cycle to avoid drift.
  const bars=enclosure.geometry.attributes.position;
  const closed=bars.array.slice(3*firstBar,3*afterBars);
  slideGate=function(dt){
   const next=Math.max(0,Math.min(1,passage.open+(passage.requested?1:-1)*dt*2));
   if(next===passage.open)return;
   passage.open=next;
   const shift=2.45*next*next*(3-2*next);
   for(let i=firstBar;i<afterBars;i++)bars.setX(i,closed[3*(i-firstBar)]+shift);
   bars.clearUpdateRanges();bars.addUpdateRange(3*firstBar,closed.length);bars.needsUpdate=true;
  };
  scene.userData.meadowGate=passage;
  scene.userData.preserveBounds=meadow;
  const budget=16000;
  const blades=new Float32Array(budget*9),colors=new Float32Array(budget*9);
  let used=0;
  for(let i=0;i<budget;i++){
   const x=rand()*16-8,z=rand()*14-7,h=.05+rand()*.16,a=rand()*.4;
   if(x*x/56+z*z/46+rand()*.45>1)continue;
   blades.set([x-.015,0,z,x+.015,0,z,x+a*.24-.051,h,z+.05],used);
   colors.set([.046,.06,.018,.048,.075,.027,.188+a,.27+a,.076+a*.34],used);used+=9;
  }
  const grass=new T.BufferGeometry();grass.setAttribute('position',new T.BufferAttribute(blades.subarray(0,used),3));grass.setAttribute('color',new T.BufferAttribute(colors.subarray(0,used),3));grass.computeVertexNormals();
  mesh(G,grass,new T.MeshLambertMaterial({side:T.DoubleSide,vertexColors:true})).castShadow=false;
 }
 sphere.dispose();
 const retained=new Set();G.traverse(o=>{if(o.isMesh)retained.add(o.material);});for(const m of temporaryMaterials)if(!retained.has(m))m.dispose();
 scene.add(G);G.name=clearing?clearing.name+' deer':'Nature Center deer';
 const targets=animals.map(a=>a.target);
 let last=-Infinity,decision=-Infinity;
 return {group:G,targets,pose(t,distance=0,visitor){
  const dt=Math.min(.08,Math.max(0,t-last)),near=distance<48;
  slideGate?.(dt);
  if(t<last||t-decision>=1/15){
   if(clearing)decideWoodland(animals,t,visitor,scene.userData.chasingDog);
   else decideHerd(animals,t,scene.userData.chasingDog);
   decision=t;
  }
  last=t;
  if(!clearing)scene.userData.herdTargets=distance<60?targets:undefined;
  advanceHerd(animals,dt,scene.userData.chasingDog,range);
  for(const a of animals){
   const {root,distant,neck,head,shadow,s,x,z,theta,speed,state}=a;
   const y=terrain.height(X+x,Z+z)-Y;
   root.userData.state=state;
   root.visible=shadow.visible=near;distant.visible=!near;
   distant.position.set(x,y,z);distant.rotation.y=theta;
   if(!near)continue;
   const run=Math.min(1,speed/3),phase=t*.56+a.homeX;
   root.position.set(x,y+s*poseLegs(a),z);
   a.poseHooves();
   root.rotation.y=shadow.rotation.y=theta;
   shadow.position.set(x,y+.013,z);
   const graze=state==='graze'?T.MathUtils.smoothstep(Math.sin(phase),-.36,.2):0;
   const blend=1-Math.exp(-6*dt);
   neck.rotation.z+=(-.08-2.0*graze-.35*run+.045*Math.sin(phase*3)-neck.rotation.z)*blend;
   head.rotation.z+=(.8*graze+.18*run+.06*Math.sin(phase*7)-head.rotation.z)*blend;
   // The closest disturbance gets a short look before the animal flees.
   // A grazing deer works its muzzle and flicks one ear at a time.
   const dog=scene.userData.chasingDog;
   const nearDog=dog&&Math.hypot(a.target.x-dog.x,a.target.z-dog.z)<(clearing?9:11);
   const threat=nearDog?dog:clearing&&visitor&&Math.hypot(a.target.x-visitor.x,a.target.z-visitor.z)<4.8?visitor:null;
   const alert=state==='alert',chew=graze*Math.sin(phase*19);
   let glance=.28*Math.sin(phase)*(1-graze)+.034*chew;
   if(alert&&threat){
    const bearing=Math.atan2(a.target.z-threat.z,threat.x-a.target.x)-theta;
    glance=T.MathUtils.clamp(Math.atan2(Math.sin(bearing),Math.cos(bearing)),-.56,.56);
   }
   head.rotation.y+=(glance-head.rotation.y)*(1-Math.exp(-(alert?12:5)*dt));
   for(let i=0;i<2;i++){
    const ear=a.ears[i],side=i===0?-1:1;
    const flick=Math.max(0,Math.sin(phase*(i?3.42:2.84)+i*1.4))**38;
    ear.rotation.x+=(side*((alert?-.22:.04)+.36*flick+.15*run)-ear.rotation.x)*(1-Math.exp(-17*dt));
    ear.rotation.y+=((alert?.35*glance:side*.29*flick)-ear.rotation.y)*blend;
   }
  }
 }};
}
