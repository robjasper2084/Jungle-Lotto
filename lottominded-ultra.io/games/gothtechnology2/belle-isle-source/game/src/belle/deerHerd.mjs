import {meadow,advanceHerd,decideHerd} from './preserve.mjs';
export function makeHerd(w){
 const build=buildHerd(w);
 for(;;){const step=build.next();if(step.done)return step.value}
}
// Spread geometry and skin preparation over frames during the approach.
export async function prepareHerd(w){
 const build=buildHerd(w);
 for(;;){
  const step=build.next();if(step.done)return step.value;
  await new Promise(resolve=>requestAnimationFrame(resolve));
 }
}
function* buildHerd(w){
 const {scene,T,terrain}=w,X=3078,Z=13,Y=terrain.height(X,Z);
 const G=new T.Group();G.position.set(X,Y,Z);
 const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
 let seed=289;const rand=()=>((seed=seed*48271%2147483647)/2147483647);
 const mat=c=>new T.MeshStandardMaterial({color:c,roughness:.79});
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
 const loft=(p,m,points,vertical=false)=>{
  const vs=[],faces=[];
  for(let i=0;i<points.length;i++){
   const [x,y,a,b]=points[i];
   for(let j=0;j<36;j++){
    const phi=j*Math.PI/18,r=Math.cos(phi)*a;
    vs.push(x+(vertical?r:0),y+(vertical?0:r),Math.sin(phi)*b);
    if(i){let k=i*36+j,n=i*36+(j+1)%36;faces.push(k-36,n-36,k,k,n-36,n);}
   }
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(vs,3));g.setIndex(vertical?faces.reverse():faces);g.computeVertexNormals();
  const obj=mesh(p,g,m);m.side=T.DoubleSide;return obj;
 };
 const animals=[];
 const coat=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.72});
 // Rigid skin weights keep all articulated parts in one draw per deer.
 function mergeModel(root,skinned=false){
  const parts=[],bones=[],matrices=[];
  root.updateMatrix();
  function visit(node,parent,index=0){
   node.updateMatrix();
   const m=new T.Matrix4().multiplyMatrices(parent,node.matrix);
   if(node.isBone){index=bones.length;bones.push(node);matrices.push(m.clone().invert())}
   if(node.isMesh){
    const g=node.geometry.applyMatrix4(m),n=g.attributes.position.count;
    g.deleteAttribute('uv');
    const rgb=new Float32Array(n*3);
    for(let k=0;k<n;k++)node.material.color.toArray(rgb,k*3);
    g.setAttribute('color',new T.BufferAttribute(rgb,3));
    if(skinned){
     const weights=new Float32Array(n*4),ids=new Uint16Array(n*4);
     for(let k=0;k<n;k++){ids[k*4]=index;weights[k*4]=1}
     g.setAttribute('skinWeight',new T.BufferAttribute(weights,4));
     g.setAttribute('skinIndex',new T.BufferAttribute(ids,4));
    }
    node.removeFromParent();parts.push(g);
   }else for(const c of [...node.children])visit(c,m,index);
  }
  visit(root,new T.Matrix4());
  const geo=w.mergeGeometries(parts);parts.forEach(g=>g.dispose());
  if(!skinned)return mesh(G,geo,coat);
  const skin=new T.SkinnedMesh(geo,coat);
  skin.castShadow=skin.receiveShadow=true;
  skin.add(root);
  skin.bind(new T.Skeleton(bones,matrices),new T.Matrix4());
  skin.boundingSphere=new T.Sphere(V(0,.95,0),1.75);
  G.add(skin);
  return skin;
 }
 function deer(x,z,s,theta,buck=false,albino=false){
  const fur=mat(albino?0xebe8df:0x955b31),cream=mat(albino?0xf5f1df:0xe6c597);
  const black=mat(albino?0x9a7766:0x130e0b),ant=mat(albino?0xad9271:0x745439);
  const rose=mat(albino?0xd68b86:0x130e0b),pinnaColor=albino?mat(0xeebbbb):cream;
  const eye=mat(albino?0xb7787c:0x0e0803);eye.roughness=.06;
  const body=new T.Bone(),neck=new T.Bone(),head=new T.Bone(),legs=[];G.add(body);body.add(neck);neck.add(head);
  body.name=buck?"Albino buck":albino?"Albino fawn":s<.89?"Spotted fawn":"Doe";

  loft(body,fur,[[-.68,.88,.008,.01],[-.59,.86,.21,.16],[-.43,.85,.27,.235],[-.19,.866,.245,.21],[.04,.82,.275,.22],[.3,.83,.31,.23],[.44,.86,.28,.19],[.54,.91,.16,.13],[.57,.93,.02,.01]]);
  ell(body,cream,0,.616,0,.41,.071,.151);
  ell(body,cream,-.624,.853,0,.055,.123,.13);ell(body,fur,-.674,.86,0,.048,.153,.043,-.29);
  neck.position.set(.36,.91,0);loft(neck,fur,[[0,-.16,.21,.15],[0,0,.217,.198],[.06,.17,.16,.143],[.116,.35,.109,.1],[.134,.49,.089,.092],[.13,.55,.065,.08]],true);
  ell(neck,cream,.213,.35,0,.022,.133,.059,.024);
  head.position.set(.13,.51,0);
  loft(head,fur,[[-.091,0,.04,.038],[-.051,.015,.12,.09],[.039,.015,.118,.093],[.10,-.025,.09,.079],[.19,-.063,.061,.063],[.28,-.078,.047,.05],[.32,-.082,.012,.014]]);
  ell(head,cream,.22,-.112,0,.09,.025,.055,-.1);ell(head,rose,.296,-.073,0,.037,.032,.055);
  for(const d of [-1,1]){
   ell(head,cream,.077,.016,d*.084,.035,.021,.008);ell(head,eye,.08,.023,d*.09,.019,.014,.011);
   const ear=ell(head,fur,-.061,.112,d*.118,.036,.116,.05,.25);ear.rotation.x=d*.74;
   const pinna=ell(head,pinnaColor,-.034,.124,d*.129,.014,.083,.034,.25);pinna.rotation.x=d*.74;
   if(buck){
    const branch=(pts)=>tube(head,ant,pts.map(([xx,y,z,r])=>[xx,y,z*d,r]));
    branch([[.005,.096,.052,.024],[-.043,.205,.102,.021],[-.071,.291,.213,.02],[.012,.36,.29,.018],[.136,.393,.31,.014],[.248,.42,.28,.007],[.286,.46,.24,0]]);
    for(const [x,y,z,L] of [[-.043,.205,.102,.12],[-.071,.291,.213,.23],[.012,.36,.29,.175],[.136,.393,.31,.10]])
     branch([[x,y,z,.013],[x-.03,y+L*.62,z+.006,.008],[x-.009,y+L,z-.02,0]]);
   }
   const zz=.13*d;
   for(const f of [-1,1]){
    const hind=f<0,xx=.414*f,knee=hind?xx-.088:xx,heel=knee+d*(hind?.06:.051);
    const hip=new T.Bone(),lower=new T.Bone();
    body.add(hip);hip.add(lower);
    hip.position.set(xx,.75,zz);lower.position.set(knee-xx,-.431,0);
    ell(hip,fur,0,.007,0,hind?.147:.089,.221,hind?.105:.085,hind?.27:-.04);
    tube(hip,fur,[[0,0,0,.081],[hind?.096:-.013,-.192,0,.045],[knee-xx,-.431,0,.03]]);
    tube(lower,fur,[[0,0,0,.03],[heel-knee,-.235,0,.022],[heel-knee+.024,-.277,0,.025]]);
    ell(lower,black,heel-knee+.036,-.282,0,.043,.039,.03);
    legs.push({hip,lower,f,d});
   }
   if(s<.89)for(let j=0;j<13;j++){
    const u=rand()*.7-.44;
    ell(body,cream,u,.96+rand()*.03,d*(.186+.018*Math.cos(u*17)),.018,.009,.013);
   }
  }
  const root=mergeModel(body,true);
  root.scale.setScalar(s);root.rotation.y=theta;root.position.set(x,terrain.height(X+x,Z+z)-Y,z);
  const shadow=ell(G,mat(0x251c17),x,root.position.y+.013,z,.92*s,.009,.36*s);
  shadow.rotation.y=theta;shadow.material.transparent=true;shadow.material.opacity=.24;shadow.castShadow=false;
  // Beyond the clearing, render a low-detail silhouette without a skeleton.
  const far=new T.Group(),ball=(m,x,y,z,a,b,c)=>{
   const o=mesh(far,new T.SphereGeometry(1,6,4),m);
   o.position.set(x,y,z);o.scale.set(a,b,c);
  };
  ball(fur,0,.84,0,.67,.29,.23);ball(fur,.41,1.16,0,.14,.37,.13);
  ball(fur,.6,1.38,0,.24,.11,.09);
  for(const {f,d} of legs)ball(fur,.415*f,.45,.14*d,.058,.46,.052);
  const distant=mergeModel(far);distant.scale.setScalar(s);distant.visible=false;
  const target={id:'deer-'+animals.length,x:X+x,z:Z+z};
  animals.push({root,distant,neck,head,legs,shadow,s,target,x,z,theta,homeX:x,homeZ:z,
   goalX:x,goalZ:z,state:'graze',speed:0,stride:0,wait:0});
 }
 deer(-.98,.42,1.05,.39,true,true);yield;deer(1.42,2.14,.96,2.73);yield;deer(.49,.82,.57,2.56,false,true);
 yield;deer(-3.7,2.5,.99,.82);yield;deer(4,.1,.92,2.46);yield;deer(3.6,3.9,.63,2.9);
 yield;
 const fence=new T.Group(),wood=mat(0x806245),iron=mat(0x364547);
 // Shared fence dimensions place the rails on the actual collision boundary.
 const rail=(a,b,r,m)=>tube(fence,m,[[...a,r],[...b,r]]);
 const {minX,maxX,minZ,maxZ}=meadow;
 const lo=minX-X,hi=maxX-X,front=minZ-Z,back=maxZ-Z;
 function panel(x,z,u,v,gate=false){
  const length=Math.hypot(u-x,v-z),count=Math.ceil(length/2.5);
  const at=(t,h)=>[x+(u-x)*t,h,z+(v-z)*t];
  for(let i=0;i<count;i++)rail(at(i/count,0),at(i/count,1.4),.072,wood);
  for(const h of [.27,.64,1.12])rail(at(0,h),at(1,h),gate?.025:.044,gate?iron:wood);
  if(gate){
   rail(at(0,.27),at(1,1.12),.021,iron);
   for(const t of [.05,.95])rail(at(t,.27),at(t,1.12),.025,iron);
  }
  const n=Math.ceil(length/.32);
  for(let i=0;i<n;i++){
   const [cx,,cz]=at(i/n,0);
   terrain.flightSolids?.add({x:X+cx,z:Z+cz,top:Y+1.4,bottom:Y-.12,radius:.17,kind:'sign'});
  }
 }
 panel(lo,front,-1.2,front);panel(-1.2,front,1.2,front,true);panel(1.2,front,hi,front);
 panel(hi,front,hi,back);panel(hi,back,lo,back);panel(lo,back,lo,front);
 mergeModel(fence).name='Nature Center preserve · closed gate';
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
 scene.add(G);G.name='Nature Center deer';
 const targets=animals.map(a=>a.target);
 let last=-Infinity,decision=-Infinity;
 return {group:G,pose(t,distance=0){
  const dt=Math.min(.08,Math.max(0,t-last)),near=distance<48;
  if(t<last||t-decision>=1/15){
   decideHerd(animals,t,scene.userData.chasingDog);
   decision=t;
  }
  last=t;
  scene.userData.herdTargets=distance<60?targets:undefined;
  advanceHerd(animals,dt);
  for(const a of animals){
   const {root,distant,neck,head,legs,shadow,s,x,z,theta,speed,stride,state}=a;
   const y=terrain.height(X+x,Z+z)-Y;
   root.userData.state=state;
   root.visible=shadow.visible=near;distant.visible=!near;
   distant.position.set(x,y,z);distant.rotation.y=theta;
   if(!near)continue;
   const run=Math.min(1,speed/3),cycle=stride*4/s,phase=t*.56+a.homeX;
   root.position.set(x,y+s*.11*run*(.5+.5*Math.sin(cycle)),z);
   root.rotation.y=shadow.rotation.y=theta;
   shadow.position.set(x,y+.013,z);
   const graze=state==='graze'?T.MathUtils.smoothstep(Math.sin(phase),-.36,.2):0;
   const blend=1-Math.exp(-6*dt);
   neck.rotation.z+=(-.08-2.55*graze-.35*run+.045*Math.sin(phase*3)-neck.rotation.z)*blend;
   head.rotation.z+=(1.34*graze+.18*run+.06*Math.sin(phase*7)-head.rotation.z)*blend;
   head.rotation.y=.28*Math.sin(phase)*(1-graze);
   for(const {hip,lower,d,f} of legs){
    const step=cycle+(f>0?0:Math.PI)+d*(1.54-1.1*run);
    const pace=Math.min(1,speed*.58);
    hip.rotation.z=pace*(.31+.43*run)*Math.sin(step);
    lower.rotation.z=-f*pace*(.32+.85*run)*Math.max(0,Math.cos(step));
   }
  }
 }};
}
