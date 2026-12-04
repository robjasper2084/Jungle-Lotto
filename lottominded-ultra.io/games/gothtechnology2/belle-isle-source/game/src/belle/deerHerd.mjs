export function makeHerd(w,film=false){
 const {scene,T,terrain}=w,X=3078,Z=13,Y=terrain.height(X,Z);
 const G=new T.Group();scene.add(G);G.position.set(X,Y,Z);
 const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
 let seed=289;const rand=()=>((seed=seed*48271%2147483647)/2147483647);
 const mat=c=>new T.MeshStandardMaterial({color:c,roughness:.79});
 const post=mat(0x514235);
 const mesh=(p,g,m)=>{let a=new T.Mesh(g,m);p.add(a);a.castShadow=a.receiveShadow=true;return a};
 const sphere=new T.SphereGeometry(1,film?22:14,film?14:9);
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
 const anim=[];
 function deer(x,z,s,theta,buck=false,albino=false){
  const fur=mat(albino?0xebe8df:0x955b31),cream=mat(albino?0xf5f1df:0xe6c597);
  const black=mat(albino?0x9a7766:0x130e0b),ant=mat(albino?0xad9271:0x745439);
  const rose=mat(albino?0xd68b86:0x130e0b),pinnaColor=albino?mat(0xeebbbb):cream;
  const eye=mat(albino?0xb7787c:0x0e0803);eye.roughness=.06;
  const body=new T.Group(),neck=new T.Group(),head=new T.Group();G.add(body);body.add(neck);neck.add(head);
  body.name=buck?"Albino buck":albino?"Albino fawn":"Doe";
  body.scale.setScalar(s);body.rotation.y=theta;body.position.set(x,terrain.height(X+x,Z+z)-Y,z);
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
    ell(body,fur,xx,.757,zz,hind?.147:.089,.221,hind?.105:.085,hind?.27:-.04);
    tube(body,fur,[[xx,.75,zz,.081],[xx+(hind?.096:-.013),.558,zz,.045],[knee,.319,zz,.03],[heel,.084,zz,.022],[heel+.024,.042,zz,.025]]);
    ell(body,black,heel+.036,.037,zz,.043,.039,.03);
   }
   if(s<.89)for(let j=0;j<13;j++){
    const u=rand()*.7-.44;
    ell(body,cream,u,.96+rand()*.03,d*(.186+.018*Math.cos(u*17)),.018,.009,.013);
   }
  }
  anim.push((a,t)=>{
   neck.rotation.z=buck?-.36+.32*T.MathUtils.smoothstep(a,.19,.67):-.22+.15*Math.sin(a*3+z);
   head.rotation.y=.24*Math.sin(a*3+z)+(buck?.58:0);
   head.rotation.z=-.03+.038*Math.sin(t*2.1+x);
  });
  const shadow=ell(G,mat(0x251c17),x,body.position.y+.013,z,.92*s,.009,.36*s);
  shadow.rotation.y=theta;shadow.material.transparent=true;shadow.material.opacity=.24;shadow.castShadow=false;
 }
 deer(-.98,.42,1.05,.39,true,true);deer(1.42,2.14,.96,2.73);deer(.49,.82,.57,2.56,false,true);
 if(film){
 const rail=(a,b,r)=>tube(G,post,[[...a,r],[...b,r]]);
 for(const d of [-1,1]){
  for(const z of [-4.3,5.6]){
   for(let k=0;k<5;k++){
    const x=d*((z<0?1.05:0)+2*k);
    rail([x,0,z],[x,1.35,z],.063);
    for(const h of [.37,.76,1.16])rail([x,h,z],[x+2*d,h,z],.037);
   }
  }
  for(const h of [.32,.71,1.12])rail([d*1.05,h,-4.3],[d*.99,h,-3.13],.031);
  rail([d*1.05,.32,-4.3],[d*.99,1.12,-3.13],.034);
  rail([d*.99,.2,-3.13],[d*.99,1.22,-3.13],.048);
 }
 }
 const budget=film?48000:16000;
 const blades=new Float32Array(budget*9),colors=new Float32Array(budget*9);
 let used=0;
 for(let i=0;i<budget;i++){
  const x=rand()*16-8,z=rand()*14-7,h=.05+rand()*.16,a=rand()*.4;
  if(!film && (x*x/56+z*z/46+rand()*.45>1))continue;
  blades.set([x-.015,0,z,x+.015,0,z,x+a*.24-.051,h,z+.05],used);
  colors.set([.046,.06,.018,.048,.075,.027,.188+a,.27+a,.076+a*.34],used);used+=9;
 }
 const grass=new T.BufferGeometry();grass.setAttribute('position',new T.BufferAttribute(film?blades:blades.slice(0,used),3));grass.setAttribute('color',new T.BufferAttribute(film?colors:colors.slice(0,used),3));grass.computeVertexNormals();
 mesh(G,grass,new T.MeshLambertMaterial({side:T.DoubleSide,vertexColors:true})).castShadow=false;
 if(!film){
  // Batch the opaque parts by animated joint. Keep the small contact shadows separate.
  const coat=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.72});
  function batch(joint){
   const parts=[];
   for(const child of [...joint.children]){
    if(child.isGroup){batch(child);continue}
    child.updateMatrix();
    const g=child.geometry.applyMatrix4(child.matrix);
    g.deleteAttribute('uv');
    const rgb=new Float32Array(g.attributes.position.count*3);
    for(let k=0;k<rgb.length;k+=3)child.material.color.toArray(rgb,k);
    g.setAttribute('color',new T.BufferAttribute(rgb,3));
    joint.remove(child);parts.push(g);
   }
   mesh(joint,w.mergeGeometries(parts),coat);
   parts.forEach(g=>g.dispose());
  }
  G.children.filter(child=>child.isGroup).forEach(batch);
  G.name='Nature Center deer';
  return {group:G,pose(t){for(const update of anim)update(.5-.48*Math.cos(t*.57),t)}};
 }
 const light=new T.DirectionalLight(0xffce83,2.25);light.position.set(3,3,1);scene.add(light);
 window.mist=()=>{scene.fog=new T.FogExp2(0xb6ad99,.016)};
 window.grove=(pos,aim,cam,a,t)=>{
  cam.fov=38;pos.set(X+.05-.34*a,Y+.83+.08*a,Z-7.21+3.52*a);aim.set(X-.18,Y+1.02,Z+.4);
  for(const pose of anim)pose(a,t)
 };
}
