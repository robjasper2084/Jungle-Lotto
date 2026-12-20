import * as T from 'three';

// Both cars share the same non-textured door-gap draw. Append the wells to
// its private geometry so a car still submits one draw for these dark parts.
// All authored panel vertices and material instances survive disposal.
type Hub={hub:T.Object3D;spin:T.Object3D;front:boolean};
type Corner={name:string;frame:number;coil:number;upright:number};
const labels=['FL','FR','RL','RR'];
const pi=Math.PI,tau=2*pi;
const v=(x:number,y:number,z:number)=>new T.Vector3(x,y,z);
const ink=0x10151c,liner=0x1e252c,edge=0x39434d,iron=0x3a4149,alloy=0x818e9b,
  chrome=0xd6e1ee,rubber=0x161719,brass=0xcd934c;
const FRAME=0,CARRIER=1,STEER=2,ROTOR=3;
type Ring=[T.Vector3,number,number,number?];

/** The template is shared by clones. Only moving positions
 * and normals are animated on each active car. */
// Lengths are in chassis metres.
class Builder {
  xyz:number[]=[];
  rgb:number[]=[];
  indices:number[]=[];
  follow:number[]=[];
  influence:number[]=[];
  corner=0;
  joint=FRAME;
  private tint=new T.Color();
  get count(){return this.xyz.length/3;}
  add(p:T.Vector3,color:number,weight=1){
    this.xyz.push(p.x,p.y,p.z);
    const c=this.tint.setHex(color);
    this.rgb.push(c.r,c.g,c.b);
    this.follow.push(this.joint===FRAME?0:this.corner*3+this.joint);
    this.influence.push(weight);
  }
  quad(a:number,b:number,c:number,d:number){this.indices.push(a,b,c,a,c,d);}
  // Sweep a ring perpendicular to the path. Transport its radial axis
  // along bends so the facets stay continuous on hoses and helical wire.
  tube(path:Ring[],sides=8){
    const base=this.count,axis=new T.Vector3(),u=new T.Vector3(),w=new T.Vector3(),p=new T.Vector3();
    for(let i=0;i<path.length;i++){
      const [point,r,tint,weight]=path[i];
      // Concentric brake bands can share an axial position. Reuse
      // the last tangent on those rings to keep their section round.
      const next=path[Math.min(i+1,path.length-1)][0],prev=path[Math.max(i-1,0)][0];
      if(!next.equals(prev))axis.subVectors(next,prev).normalize();
      if(!i)u.set(0,Math.abs(axis.y)<.9?1:0,Math.abs(axis.y)<.9?0:1);
      u.addScaledVector(axis,-axis.dot(u)).normalize();
      w.crossVectors(axis,u);
      for(let j=0;j<sides;j++){
        const a=tau*j/sides;
        this.add(p.copy(point).addScaledVector(u,r*Math.cos(a)).addScaledVector(w,r*Math.sin(a)),tint,weight);
        if(!i)continue;
        const k=base+i*sides,l=(j+1)%sides;
        this.quad(k+j-sides,k+l-sides,k+l,k+j);
      }
    }
  }
  bar(from:T.Vector3,to:T.Vector3,r:number,c:number,sides=7,wa=1,wb=1){
    this.tube([[from,r,c,wa],[to,r,c,wb]],sides);
  }
  cap(at:T.Vector3,axis:T.Vector3,r:number,c:number,sides=6){
    const end=at.clone().addScaledVector(axis,r*.63);
    this.tube([[at,r,ink],[end,r,c]],sides);
    const start=this.count-sides;
    this.add(end,c);
    for(let i=0;i<sides;i++)this.indices.push(start+i,start+(i+1)%sides,start+sides);
  }
}

// Radial sections measured from the axle, in 15 degree steps from aft
// to forward. The rear skirts are shallower than the front fender lips.
const frontLiner=[410,394,405,417,395,369,357,370,397,443,451,414,390];
const rearLiner=[416,411,354,336,363,349,341,349,365,359,357,400,419];
const redLiner=[409,397,387,396,409,411,412,411,409,396,389,404,400];

function arch(b:Builder,center:T.Vector3,front:boolean,red:boolean){
  const side=Math.sign(center.x),inner=front?.519:.668,outer=front?.932:.910;
  const radii=red?redLiner:front?frontLiner:rearLiner;
  const section=(i:number,x:number,inset:number)=>{
    const angle=(i-6)*pi/12;
    const radius=radii[i]*.001-inset;
    return v(side*x,center.y+radius*Math.cos(angle),center.z+radius*Math.sin(angle));
  };
  // Folded return, two pressed strengthening beads and rolled fender lip.
  const width=outer-inner;
  const rows=[
    [inner,0,ink],[inner+.025,.005,liner],[inner+width*.44,.003,liner],
    [inner+width*.47,.007,edge],[inner+width*.51,.002,ink],
    [outer-.050,.002,liner],[outer-.037,.006,edge],[outer-.029,0,ink],
    [outer-.014,.004,edge],[outer,.002,liner],
  ];
  for(let i=0;i<13;i++)for(let j=0;j<rows.length;j++){
    const [x,depth,col]=rows[j],k=b.count;
    b.add(section(i,x,depth),col);
    if(i&&j)b.quad(k-rows.length-1,k-rows.length,k,k-1);
  }
  for(const i of [1,3,5,7,9,11]){
    const axis=v(side,0,0);
    b.cap(section(i,outer-.014,.004),axis,.008,alloy);
  }
  // Reinforced rear edge and flexible splash flap below the arch.
  for(const i of [0,12]){
    const a=section(i,inner,0),d=section(i,outer,0);
    const drop=red?(i===0?.105:.075):(i===0?.135:.09);
    const k=b.count;
    for(const p of [a,d])b.add(p,liner);
    for(const p of [d,a])b.add(p.clone().add(v(0,-drop,i===0?-.018:.015)),rubber);
    b.quad(k,k+1,k+2,k+3);
  }
}

function hardware(b:Builder,center:T.Vector3,front:boolean,red:boolean,mount?:T.Vector3,eye?:T.Vector3){
  const side=Math.sign(center.x);
  const at=(x:number,y:number,z:number)=>v(side*x,center.y+y,center.z+z);
  const out=v(side,0,0),axis=Math.abs(center.x);
  const metal=red?brass:alloy;
  const stop=front?.537:.684;
  const frame=b.count;
  b.joint=FRAME;
  // Stamped reinforcement at the two inner pivots and the upper perch.
  for(const dir of [-1,1]){
    const pivot=at(stop,-.081,dir*.164);
    b.bar(pivot.clone().addScaledVector(out,-.037),pivot,.043,iron,10);
    b.cap(pivot,out,.017,metal);
    if(front){
      b.bar(at(stop-.014,.132,dir*.177),at(stop+.033,.132,dir*.177),.033,iron,8);
      b.cap(at(stop+.033,.132,dir*.177),out,.016,metal);
    }
  }
  // Return flanges where the hard lines enter the inner splash shield.
  b.cap(at(stop,.128,-.183),out,.012,alloy);
  if(red)b.cap(at(stop,.245,.20),out,.012,brass);
  const head=mount?.clone()??at(front?.554:.683,.267,front?0:-.103);
  const foot=eye?center.clone().add(eye):at(front?.582:.691,-.075,front?0:-.091);
  const line=(f:number)=>head.clone().lerp(foot,f);
  const upper=front?.053:.035;
  const plate=head.clone().addScaledVector(out,-.012);
  b.bar(at(stop,.16,head.z-center.z),plate,upper*.75,edge,8);
  if(red){
    b.bar(at(stop-.045,.245,.2),at(stop,.245,.2),.02,iron,7);
    b.bar(at(stop-.06,.16,0),at(stop+.005,.16,0),.037,iron,8);
  }
  b.tube([[line(-.07),upper*.81,iron],[head,upper,edge],[line(.055),upper,alloy],[line(.062),upper*.77,rubber]],12);
  b.joint=red?STEER:CARRIER;
  let coil=b.count;
  if(red){
    // The original 28 mm ram and 13 mm piston already follow these
    // mounts. The seal, lock ring and ferrules dress the existing stroke.
    for(const [f,r,c] of [[.065,.033,brass],[.53,.031,alloy],[.61,.035,brass],[.648,.022,rubber]]){
      b.tube([[line(f-.013),r,iron,f-.013],[line(f+.013),r,c,f+.013]],10);
    }
    coil=b.count;
    b.bar(line(.575),line(.594),.031,chrome,12,.575,.594);
    b.bar(foot.clone().addScaledVector(out,-.016),foot.clone().addScaledVector(out,.03),.028,iron,9);
    b.cap(foot.clone().addScaledVector(out,.03),out,.014,brass);
    // Pressure feed, with a service loop and a brass union on the barrel.
    const port=line(.18).addScaledVector(out,.027);
    const bend=port.clone().add(v(0,.015,.063));
    b.tube([[at(stop,.245,.20),.006,rubber,0],[at(stop+.027,.28,.13),.006,edge,0],
      [bend,.006,rubber,.18],[port,.006,rubber,.18]],6);
    b.bar(port,bend.lerp(port,.62),.012,brass,6,.18,.18);
  }else{
    // Coils load between the control arm and a fixed pocket. The pitch
    // changes with travel but the wire diameter stays constant.
    const winding:Ring[]=[],steps=46,coilRadius=front?.038:.024;
    for(let i=0;i<=steps;i++){
      const t=i/steps,f=.08+.84*t,angle=5*tau*t;
      const point=line(f).add(v(side*coilRadius*Math.cos(angle),0,coilRadius*Math.sin(angle)));
      winding.push([point,front?.0078:.0064,i<3||i>steps-3?iron:0xbb8c4e,f]);
    }
    coil=b.count+(steps/2)*5;
    b.tube(winding,5);
    b.tube([[line(.91),upper*.92,iron,.91],[line(.934),upper,alloy,.934],[line(1),upper*.64,iron,1]],10);
    // Telescoping polished piston and painted shock tube, with dust seal.
    b.bar(line(.035),line(.71),.009,chrome,8,.035,.71);
    b.tube([[line(.43),.018,rubber,.43],[line(.48),.018,alloy,.48],
      [line(.50),.016,0x71231d,.50],[foot,.016,0x9b3528,1]],9);
  }
  // A pair of triangular front arms and a steering link. The rear uses a
  // shorter axle housing and trailing links. Only the upright steers.
  const knuckle=axis-.123;
  for(const dir of [-1,1]){
    b.bar(at(stop,-.081,dir*.164),at(knuckle,-.073,0),.022,iron,7,0,1);
    if(front)b.bar(at(stop,.132,dir*.177),at(knuckle,.096,0),.014,alloy,7,0,1);
  }
  if(!front)b.bar(at(.34,0,0),at(axis-.044,0,0),.043,iron,10);
  b.bar(at(knuckle,-.083,0),at(knuckle,front?.105:.04,0),.029,edge,8);
  b.bar(at(knuckle,0,0),at(axis-.054,0,0),.047,iron,10);
  if(!red)b.bar(foot,at(knuckle,-.073,0),.018,iron,8);
  b.joint=STEER;
  const h=(x:number,y:number,z:number)=>at(axis+x,y,z);
  if(front){
    b.bar(at(stop,-.018,-.206),h(-.123,-.018,-.088),.011,alloy,6,0,1);
    b.bar(h(-.123,-.018,-.088),h(-.09,-.018,0),.014,iron);
  }
  const radius=red?.124:.138;
  // Non-rotating brake backplate and hose from the hard line at the frame.
  const upright=b.count;
  b.bar(h(-.085,0,0),h(-.066,0,0),radius*.968,iron,18);
  b.tube([[at(stop,.128,-.183),.005,edge,0],[at(stop+.023,.084,-.207),.005,rubber,.12],
    [at(stop+.032,.018,-.172),.005,edge,.34],[h(-.096,.04,-.114),.005,rubber,.8],
    [h(-.065,.048,-.105),.005,rubber,1]],6);
  if(front){
    const color=red?0xc1892b:0x962524;
    b.tube([[h(-.01,-.055,-.101),.014,ink],[h(-.01,-.034,-.112),.025,color],
      [h(-.01,.034,-.112),.025,color],[h(-.01,.055,-.101),.014,ink]],8);
    for(const y of [-.033,0,.033]){
      const z=y?-.108:-.115;
      b.bar(h(-.076,y,z),h(-.013,y,z),.022,color,8);
      if(y)b.cap(h(.011,y,z),out,.007,alloy);
    }
  }
  // Recessed hat, concentric wear bands and studs behind the wire spokes.
  b.joint=ROTOR;
  const face=front?0x717883:iron;
  b.tube([[h(-.071,0,0),.001,ink],[h(-.067,0,0),radius,ink],
    [h(-.056,0,0),radius,iron],[h(-.040,0,0),radius,face],
    [h(-.040,0,0),radius*.965,front?0x464c52:ink],[h(-.040,0,0),radius*.94,front?0xa3aeba:edge],
    [h(-.040,0,0),.085,face],[h(-.04,0,0),.078,ink],
    [h(-.034,0,0),.065,edge],[h(-.023,0,0),.062,ink],[h(-.023,0,0),.0001,edge]],24);
  for(let i=0;i<5;i++)b.cap(h(-.022,.048*Math.cos(i*tau/5),.048*Math.sin(i*tau/5)),out,.008,alloy);
  b.cap(h(-.023,0,0),out,.022,metal,12);
  return {name:labels[b.corner],frame,coil,upright};
}

function build(panel:T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>,hubs:Hub[],red:boolean){
  const b=new Builder(),src=panel.geometry,p=src.attributes.position;
  const stock=panel.material.color;
  for(let i=0;i<p.count;i++){
    b.xyz.push(p.getX(i),p.getY(i),p.getZ(i));b.rgb.push(stock.r,stock.g,stock.b);
    b.follow.push(0);b.influence.push(0);
  }
  for(let i=0;i<src.index!.count;i++)b.indices.push(src.index!.getX(i));
  const firstLiner=b.count;
  for(const {hub,front} of hubs)arch(b,hub.position,front,red);
  const endLiner=b.count;
  const corners:Corner[]=hubs.map(({hub,front},i)=>{
    b.corner=i;
    const mount=red?panel.parent!.getObjectByName('Hydraulic_'+labels[i]+'_ChassisMount')?.position:undefined;
    const eye=red?hub.getObjectByName('Hydraulic_'+labels[i]+'_HubMount')?.position:undefined;
    return hardware(b,hub.position,front,red,mount,eye);
  });
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(b.xyz,3));
  g.setAttribute('color',new T.Float32BufferAttribute(b.rgb,3));
  g.setIndex(b.indices);
  g.computeVertexNormals();
  const n=src.attributes.normal;
  for(let i=0;i<p.count;i++)g.attributes.normal.setXYZ(i,n.getX(i),n.getY(i),n.getZ(i));
  g.userData.suspension={firstLiner,endLiner,corners};
  g.computeBoundingBox();
  g.boundingSphere=g.boundingBox!.getBoundingSphere(new T.Sphere());
  g.boundingSphere.radius+=.45; // Dynamic travel, without inflating static model dimensions.
  // Each batch has a single affine transform, from a rest joint into
  // current body space. The rim rotation never drags a caliper or a hose.
  const batches:Array<{first:number;end:number;joint:number}>=[];
  for(let i=endLiner;i<b.count;){
    const first=i,joint=b.follow[i++];
    while(i<b.count&&b.follow[i]===joint)i++;
    if(joint)batches.push({first,end:i,joint});
  }
  return {g,batches,weights:new Float32Array(b.influence)};
}

const restShapes=new WeakMap<T.BufferGeometry,ReturnType<typeof build>>();
export class CadillacSuspension {
  private readonly geometry:T.BufferGeometry;
  private readonly material:T.MeshStandardMaterial;
  private readonly original:T.BufferGeometry;
  private readonly paint:T.MeshStandardMaterial;
  private readonly rest:ReturnType<typeof build>;
  private readonly inverse=new T.Matrix4();
  private readonly temp=new T.Matrix4();
  private readonly spin=new T.Matrix4();
  private readonly point=new T.Vector3();
  private readonly joints=Array.from({length:13},()=>new T.Matrix4());
  private readonly last=Array.from({length:13},()=>new T.Matrix4());
  private readonly centres:T.Vector3[];
  static fit(body:T.Object3D,hubs:Hub[],red:boolean){
    const panel=body.getObjectByName('PanelReveals');
    if(!(panel instanceof T.Mesh)||!panel.geometry.index||panel.geometry.userData.suspension||
       !(panel.material instanceof T.MeshStandardMaterial)||hubs.length!==4)return;
    return new CadillacSuspension(panel,body,hubs,red);
  }
  private constructor(private panel:T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>,
    private body:T.Object3D,private hubs:Hub[],private red:boolean){
    this.original=panel.geometry;
    this.paint=panel.material;
    this.centres=hubs.map(({hub})=>hub.position.clone());
    const shape=restShapes.get(this.original)??build(panel,hubs,red);
    restShapes.set(this.original,shape);
    this.rest=shape;
    this.material=this.paint.clone();
    this.material.vertexColors=true;this.material.color.set(0xffffff);
    this.geometry=shape.g.clone();
    for(const attr of ['position','normal'])(this.geometry.attributes[attr] as T.BufferAttribute).setUsage(T.DynamicDrawUsage);
    panel.geometry=this.geometry;panel.material=this.material;
    this.update();
  }
  /** The tire position is authoritative. A visual bump stop prevents
   * body pitch and roll consuming more space than the opening provides. */
  update(){
    const body=this.body;
    if(this.red){
      // Pivot the hydraulic shell near the rear axle. Rolling about the
      // floor drags the inner tub sideways into the high tire on a bank.
      const height=this.centres[2].y;
      body.position.x=(height+.115-Math.min(.12,body.position.y))*Math.sin(body.rotation.z);
      body.position.z=-height*Math.sin(body.rotation.x)*Math.cos(body.rotation.z);
    }
    body.updateMatrix();
    this.inverse.copy(body.matrix).invert();
    let bump=0;
    for(let i=0;i<4;i++){
      const {hub,front}=this.hubs[i];
      const compression=this.point.copy(hub.position).applyMatrix4(this.inverse).y-this.centres[i].y;
      // The rounded shoulder also approaches the lip fore/aft under pitch.
      const dz=Math.abs(this.point.z-this.centres[i].z);
      const travel=this.red?.119:front?.040:.025;
      bump=Math.max(bump,compression+.45*dz-travel);
    }
    if(bump>1e-6){
      body.position.y+=bump/Math.max(.5,this.inverse.elements[5]);
      body.updateMatrix();this.inverse.copy(body.matrix).invert();
    }
    for(let i=0;i<4;i++){
      const {hub,spin}=this.hubs[i],home=this.centres[i],k=1+i*3;
      this.temp.makeTranslation(-home.x,-home.y,-home.z);
      this.joints[k].makeTranslation(hub.position.x,hub.position.y,hub.position.z).premultiply(this.inverse).multiply(this.temp);
      this.spin.makeRotationX(spin.rotation.x);
      hub.updateMatrix();
      this.joints[k+1].multiplyMatrices(this.inverse,hub.matrix);
      this.joints[k+2].copy(this.joints[k+1]).multiply(this.spin).multiply(this.temp);
      this.joints[k+1].multiply(this.temp);
    }
    const {g,batches,weights}=this.rest;
    const pos=this.geometry.attributes.position as T.BufferAttribute;
    const normal=this.geometry.attributes.normal as T.BufferAttribute;
    const base=g.attributes.position.array,n=g.attributes.normal.array;
    let dirty=false;
    for(const batch of batches){
      const {first,end,joint}=batch,transform=this.joints[joint];
      if(this.last[joint].equals(transform))continue;
      this.last[joint].copy(transform);
      const e=transform.elements;
      for(let i=first;i<end;i++){
        const j=i*3,t=weights[i],s=1-t;
        const x=base[j],y=base[j+1],z=base[j+2];
        pos.setXYZ(i,s*x+t*(e[0]*x+e[4]*y+e[8]*z+e[12]),
          s*y+t*(e[1]*x+e[5]*y+e[9]*z+e[13]),s*z+t*(e[2]*x+e[6]*y+e[10]*z+e[14]));
        const a=n[j],b=n[j+1],c=n[j+2];
        normal.setXYZ(i,s*a+t*(e[0]*a+e[4]*b+e[8]*c),
          s*b+t*(e[1]*a+e[5]*b+e[9]*c),s*c+t*(e[2]*a+e[6]*b+e[10]*c));
      }
      dirty=true;
    }
    if(dirty){pos.needsUpdate=true;normal.needsUpdate=true;}
  }
  dispose(){
    this.panel.geometry=this.original;this.panel.material=this.paint;
    this.geometry.dispose();this.material.dispose();
  }
}
