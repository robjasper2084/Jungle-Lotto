import * as T from 'three';

// Both cars share the same non-textured door-gap draw. Append the wells to
// its private geometry so a car still submits one draw for these dark parts.
// All authored panel vertices and material instances survive disposal.
type Hub={hub:T.Object3D;spin:T.Object3D;front:boolean};
type Corner={name:string;frame:number;coil:number;upright:number;springStart:number;springEnd:number;arm:number;stub:number;foot:T.Vector3};
const labels=['FL','FR','RL','RR'];
const pi=Math.PI,tau=2*pi;
const v=(x:number,y:number,z:number)=>new T.Vector3(x,y,z);
const ink=0x10151c,liner=0x1e252c,edge=0x39434d,iron=0x3a4149,alloy=0x818e9b,
  chrome=0xd6e1ee,rubber=0x161719,brass=0xcd934c;
const FRAME=0,CARRIER=1,STEER=2,ROTOR=3,AXLE=13,STRUT=14,JOINTS=STRUT+4;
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
    this.follow.push(this.joint===FRAME||this.joint>=AXLE?this.joint:this.corner*3+this.joint);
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
    // A single shallow hexagonal head is enough for the small outward-facing
    // fasteners. Their backs and stems are buried in the casting.
    if(sides===6){
      const start=this.count;
      this.add(end,c);
      for(let i=0;i<6;i++){
        const angle=tau*i/6;
        this.add(at.clone().add(v(0,r*Math.cos(angle),axis.x*r*Math.sin(angle))),c);
        this.indices.push(start,start+1+i,start+1+(i+1)%6);
      }
      return;
    }
    this.tube([[at,r,ink],[end,r,c]],sides);
    const start=this.count-sides;
    this.add(end,c);
    for(let i=0;i<sides;i++)this.indices.push(start+i,start+(i+1)%sides,start+sides);
  }
  // y is the exposed underside. Keep the underside normal independent of
  // the vertical return, even on the very shallow pressed floor pieces.
  box(x:number,y:number,z:number,w:number,h:number,d:number,color:number){
    const p=[v(x-w/2,y,z-d/2),v(x+w/2,y,z-d/2),v(x+w/2,y,z+d/2),v(x-w/2,y,z+d/2)];
    const face=(a:T.Vector3,c:T.Vector3,e:T.Vector3,f:T.Vector3)=>{
      const i=this.count;for(const q of [a,c,e,f])this.add(q,color);this.quad(i,i+1,i+2,i+3);
    };
    const top=p.map(a=>a.clone().add(v(0,h,0)));
    face(p[0],p[1],p[2],p[3]);face(top[3],top[2],top[1],top[0]);
    for(let i=0;i<4;i++){const j=(i+1)%4;face(p[i],top[i],top[j],p[j]);}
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
  const pivot=(dir:number)=>front?v(side*.397,.302,center.z+dir*.115):v(side*.455,.314,center.z+.272);
  const frame=b.count;
  b.joint=FRAME;
  // Stamped reinforcement at the two inner pivots and the upper perch.
  for(const dir of front?[-1,1]:[1]){
    const pin=pivot(dir);
    b.bar(pin.clone().addScaledVector(out,-.037),pin,.034,iron,8);
    b.cap(pin,out,.017,metal);
    b.bar(pin,v(pin.x,front?.716:.642,pin.z),.021,metal,6);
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
  const upper=red||front?.053:.035;
  const plate=head.clone().addScaledVector(out,-.012);
  b.bar(at(stop,.16,head.z-center.z),plate,upper*.75,edge,8);
  if(red){
    b.bar(at(stop-.045,.245,.2),at(stop,.245,.2),.02,iron,7);
    b.bar(at(stop-.06,.16,0),at(stop+.005,.16,0),.037,iron,8);
  }
  b.tube([[line(-.07),upper*.81,iron],[head,upper,edge],[line(.055),upper,alloy],[line(.062),upper*.77,rubber]],12);
  b.joint=STRUT+b.corner;
  // Each turn follows the same two attachment points as the ram. Weight
  // whole rings so the wire gauge stays constant throughout the stroke.
  const winding:Ring[]=[],steps=red?(front?44:36):46;
  const coilRadius=red?.042:front?.038:.024;
  for(let i=0;i<=steps;i++){
    const t=i/steps,f=.08+.84*t,angle=(red&&!front?4:5)*tau*t;
    const point=line(f).add(v(side*coilRadius*Math.cos(angle),0,coilRadius*Math.sin(angle)));
    winding.push([point,front?.0078:.0064,i<2||i>steps-2?iron:red?0xffcd62:0xbb8c4e,f]);
  }
  const springStart=b.count,coil=springStart+(steps/2)*5;
  b.tube(winding,5);
  const springEnd=b.count;
  if(red){
    // The original 28 mm ram and 13 mm piston already follow these
    // mounts. The seal, lock ring and ferrules dress the existing stroke.
    for(const [f,r,c] of [[.065,.033,brass],[.53,.031,alloy],[.61,.035,brass],[.648,.022,rubber]]){
      b.tube([[line(f-.013),r,iron,f-.013],[line(f+.013),r,c,f+.013]],8);
    }
    b.bar(line(.575),line(.594),.031,chrome,12,.575,.594);
    b.bar(line(.91),line(.946),.050,brass,9,.91,.946);
    b.bar(foot.clone().addScaledVector(out,-.016),foot.clone().addScaledVector(out,.03),.028,iron,9);
    b.cap(foot.clone().addScaledVector(out,.03),out,.014,brass);
    // Pressure feed, with a service loop and a brass union on the barrel.
    const port=line(.18).addScaledVector(out,.027);
    const bend=port.clone().add(v(0,.015,.063));
    b.tube([[at(stop,.245,.20),.006,rubber,0],[at(stop+.027,.28,.13),.006,edge,0],
      [bend,.006,rubber,.18],[port,.006,rubber,.18]],6);
    b.bar(port,bend.lerp(port,.62),.012,brass,6,.18,.18);
  }else{
    b.tube([[line(.91),upper*.92,iron,.91],[line(.934),upper,alloy,.934],[line(1),upper*.64,iron,1]],10);
    // Telescoping polished piston and painted shock tube, with dust seal.
    b.bar(line(.035),line(.71),.009,chrome,8,.035,.71);
    b.tube([[line(.43),.018,rubber,.43],[line(.48),.018,alloy,.48],
      [line(.50),.016,0x71231d,.50],[foot,.016,0x9b3528,1]],9);
  }
  const knuckle=axis-.123,arm=b.count;
  if(front){
    b.joint=STEER;
    for(const dir of [-1,1]){
      b.bar(pivot(dir),at(knuckle,-.073,0),.022,metal,7,0,1);
      b.bar(at(stop,.132,dir*.177),at(knuckle,.096,0),.014,alloy,7,0,1);
    }
  }else{
    b.joint=AXLE;
    b.bar(pivot(1),at(.455,0,0),.018,metal,7,0,1);
    b.joint=CARRIER;
  }
  b.bar(at(knuckle,-.083,0),at(knuckle,front?.105:.04,0),.029,edge,8);
  b.bar(foot,at(knuckle,-.073,0),.018,iron,8);
  b.joint=STEER;
  const stub=b.count;
  b.bar(at(knuckle,0,0),at(axis-.005,0,0),.032,metal,10);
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
  b.tube([[h(-.067,0,0),.030,ink],[h(-.067,0,0),radius,iron],[h(-.040,0,0),radius,face],
    [h(-.040,0,0),radius*.965,front?0x464c52:ink],[h(-.040,0,0),radius*.94,front?0xa3aeba:edge],
    [h(-.04,0,0),.078,face],[h(-.023,0,0),.062,ink],
    [h(-.023,0,0),.022,edge]],24);
  for(let i=0;i<5;i++)b.cap(h(-.022,.048*Math.cos(i*tau/5),.048*Math.sin(i*tau/5)),out,.008,alloy);
  b.cap(h(-.023,0,0),out,.022,metal,12);
  return {name:labels[b.corner],frame,coil,upright,springStart,springEnd,arm,stub,foot};
}

// Adapt the Fleetwood underbody and subframe to the two different GLB origins.
// Everything except the solid axle and its trailing links stays on the frame.
function underbody(b:Builder,hubs:Hub[],red:boolean){
  const front=hubs[0].hub.position.z,rear=hubs[2].hub.position.z;
  const mid=(front+rear)/2,floor=red?.242:.221,steel=0xabb8c3,bronze=0xbd8546;
  const beam=red?0xf8b743:alloy;
  const fixed=b.count;
  b.joint=FRAME;
  for(const dz of [-.115,.115])b.bar(v(-.397,.302,front+dz),v(.397,.302,front+dz),.022,beam,7);
  // Finned sump and centre bearing guard.
  b.box(0,.406,front,.352,.22,.278,iron);
  for(const x of [-.10,0,.10])b.box(x,.396,front,.019,.013,.203,steel);
  b.box(0,floor,mid,.149,.034,2.30,edge);
  for(const dz of [-.91,.887])b.box(0,floor-.002,mid+dz,.218,.038,.049,alloy);
  const tank=b.count,tankZ=rear-.887,tankY=red?.296:.281;
  b.box(0,tankY,tankZ,.94,.112,.638,0x535d68);
  b.box(0,tankY+.016,tankZ,.97,.019,.666,alloy);
  const pipes:number[]=[],feeds:number[]=[];
  for(const s of [-1,1]){
    b.box(s*.255,tankY-.004,tankZ,.058,.148,.746,steel);
    for(const dz of [-.35,.35])b.box(s*.255,tankY-.007,tankZ+dz,.089,.154,.046,iron);
    b.box(s*.559,floor,mid,.098,.058,2.27,iron);
    for(const dz of [-.76,.76])b.box(s*.559,floor-.002,mid+dz,.13,.067,.049,alloy);
    // Boxed kick-ups over the axle and wishbones carry the tower brackets.
    for(const z of [rear,front]){
      const rearward=z===rear,stop=rearward?.684:.537;
      b.box(s*.437,rearward?.618:.60,z,.13,.123,rearward?.59:.38,iron);
      if(rearward)b.box(s*.541,.615,z,.33,.056,.25,edge);
      else for(const d of [-1,1])b.box(s*.456,.464,z+d*.177,.17,.161,.049,edge);
    }
    // Two continuous exhaust runs with over-axle clearance, mufflers, hanger
    // straps and a bright rolled tip folded back around a dark bore.
    pipes.push(b.count);
    const x=s*.219,q=s*.581,y=floor+.025;
    b.tube([[v(x,.505,front+.24),.024,bronze],[v(x,.543,front),.024,steel],
      [v(x,y,front-.47),.024,alloy],[v(x,y,rear+.46),.024,steel],
      [v(x,.55,rear+.25),.027,bronze],[v(x,.613,rear+.09),.027,steel],
      [v(x,.613,rear-.096),.027,steel],[v(x,.52,rear-.26),.027,bronze],
      [v(s*.25,tankY+.074,rear-.386),.026,steel],[v(q,tankY+.033,rear-.477),.026,steel],
      [v(q,tankY+.03,rear-1.211),.026,steel],[v(q,tankY+.031,rear-1.326),.032,chrome],
      [v(q,tankY+.031,rear-1.329),.024,ink],[v(q,tankY+.031,rear-1.291),.024,ink]],6);
    b.box(x,floor-.001,mid-.32,.131,.062,.48,steel);
    for(const dz of [-.18,.18])b.box(x,floor-.003,mid-.32+dz,.145,.070,.021,bronze);
    b.box(q,tankY+.012,tankZ,.114,.078,.034,iron);
    // Hard lines mate the trunk manifold to each strut's flexible service
    // loop. Route through the inner wheel wall and clip to the chassis rail.
    feeds.push(b.count);
    const rack=v(s*(red?.302:.290),red?.696:.702,red?-2.052:-1.775);
    const junction=v(s*.613,.611,rear+.20);
    for(const d of [-1,1]){
      const a=s*(.618+d*.010),color=d===1?0xd2925e:rubber;
      const points=[rack.clone().add(v(0,d*.009,0)),v(a,.594,rear-.33),
        junction.clone().add(v(0,d*.009,0)),v(a,floor+.006,rear+.56),
        v(a,floor+.006,front-.56),v(s*.48,.584,front-.28),v(s*.537,.245+hubs[0].hub.position.y,front+.2)];
      b.tube(points.map((p,i)=>[p,.0065,i===0||i===6?brass:color]),5);
    }
    b.bar(junction,v(s*.684,.245+hubs[2].hub.position.y,rear+.20),.009,brass,5);
    if(!red)for(const z of [front,rear]){
      const stop=z===front?.537:.684;
      b.bar(v(s*stop,.591,z+.20),v(s*stop,.603,z),.007,brass,5);
    }
  }
  // Follow the upturn of the trunk pan. With both front valves high and
  // the rear fully dumped, a horizontal tank and tips would scrape the road.
  for(let i=tank;i<b.count;i++){
    const z=b.xyz[3*i+2];
    if(z<rear-.36&&b.xyz[3*i+1]<.5)b.xyz[3*i+1]-=.08*(z-tankZ);
  }
  // Axle-local geometry. Its orientation is driven by both rear hubs, with
  // no steering or wheel spin, so the two ends cannot separate on a bank.
  const axle=b.count,cy=hubs[2].hub.position.y;
  b.joint=AXLE;
  b.bar(v(-.718,cy,rear),v(.718,cy,rear),.034,beam,10);
  for(const s of [-1,1])for(const x of [.455,.682])
    b.bar(v(s*(x-.024),cy,rear),v(s*(x+.024),cy,rear),.044,bronze,8);
  const diff=b.count;
  b.tube([[-.143,.035],[-.088,.085],[0,.102],[.088,.085],[.143,.035]]
    .map(([x,r])=>[v(x,cy-.022,rear),r,beam]),10);
  b.tube([[v(0,cy-.022,rear-.037),.089,bronze],[v(0,cy-.022,rear-.076),.095,beam],
    [v(0,cy-.022,rear-.088),.078,alloy],[v(0,cy-.022,rear-.112),.0001,bronze]],10);
  return {fixed,tank,pipes,feeds,axle,diff};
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
  const chassis=underbody(b,hubs,red);
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(b.xyz,3));
  g.setAttribute('color',new T.Float32BufferAttribute(b.rgb,3));
  g.setIndex(b.indices);
  g.computeVertexNormals();
  const n=src.attributes.normal;
  for(let i=0;i<p.count;i++)g.attributes.normal.setXYZ(i,n.getX(i),n.getY(i),n.getZ(i));
  g.userData.suspension={firstLiner,endLiner,corners,chassis};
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
  return {g,batches,weights:new Float32Array(b.influence),feet:corners.map(c=>c.foot)};
}

const restShapes=new WeakMap<T.BufferGeometry,ReturnType<typeof build>>();
// Both stock GLBs close the chassis with a matte sheet across the axle
// stations. Raise only the existing inboard floor vertices. The door and
// trunk index selections must keep addressing the original vertex numbers.
function recessFloor(body:T.Object3D,hubs:Hub[],red:boolean){
  const trim=body.getObjectByName(red?'Cadillac_Body_Mesh_6':'Coachwork_3');
  if(!(trim instanceof T.Mesh)||trim.geometry.attributes.position.count!==(red?3703:9451))return;
  let source:T.BufferGeometry=trim.geometry;
  const pan=source.clone(),p=pan.attributes.position,front=hubs[0].hub.position.z,rear=hubs[2].hub.position.z;
  const moved=new Set<number>();
  for(let i=0;i<p.count;i++){
    const x=Math.abs(p.getX(i)),y=p.getY(i),z=p.getZ(i);
    if(y>.573)continue;
    const aft=x<.668&&Math.abs(z-rear)<.474;
    if(!aft&&!(x<.513&&y<.345&&Math.abs(z-front)<.393))continue;
    p.setY(i,(aft?.652:.607)+.05*(y-.25));
    moved.add(i);
  }
  pan.computeVertexNormals();
  const n=pan.attributes.normal,original=source.attributes.normal;
  for(let i=0;i<n.count;i++)if(!moved.has(i))n.setXYZ(i,original.getX(i),original.getY(i),original.getZ(i));
  trim.geometry=pan;
  return {
    sync(){
      // The silver panel controller swaps the index on opening and closing.
      if(trim.geometry===pan)return;
      source=trim.geometry;pan.setIndex(source.index);trim.geometry=pan;
    },
    dispose(){if(trim.geometry===pan)trim.geometry=source;pan.dispose();}
  };
}
// A hidden car can move repeatedly before its next draw. Keep earlier
// writes for each attribute until Three transfers that buffer.
function queueSuspensionSpan(attribute:T.BufferAttribute,first:number,end:number){
  let start=first*attribute.itemSize,limit=end*attribute.itemSize;
  for(const range of attribute.updateRanges){
    start=Math.min(start,range.start);
    limit=Math.max(limit,range.start+range.count);
  }
  attribute.clearUpdateRanges();
  attribute.addUpdateRange(start,limit-start);
  attribute.needsUpdate=true;
}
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
  private readonly joints=Array.from({length:JOINTS},()=>new T.Matrix4());
  private readonly last=Array.from({length:JOINTS},()=>new T.Matrix4());
  private readonly axleRotation=new T.Quaternion();
  private readonly axleAxis=v(1,0,0);
  private readonly axleCentre=new T.Vector3();
  private readonly unit=v(1,1,1);
  private readonly centres:T.Vector3[];
  private readonly floor:ReturnType<typeof recessFloor>;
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
    this.floor=recessFloor(body,hubs,red);
    const shape=restShapes.get(this.original)??build(panel,hubs,red);
    restShapes.set(this.original,shape);
    this.rest=shape;
    this.material=this.paint.clone();
    this.material.vertexColors=true;this.material.color.set(0xffffff);
    // Preview and gameplay clone before fitting. One live renderer owns
    // each fitted geometry because Three consumes ranges per attribute.
    this.geometry=shape.g.clone();
    for(const name of ['position','normal']){
      const attribute=this.geometry.attributes[name] as T.BufferAttribute;
      // Initial allocation and context restoration upload the entire array.
      // Unlike a subrange update, r185 leaves those ranges queued.
      attribute.setUsage(T.DynamicDrawUsage).onUpload(()=>attribute.clearUpdateRanges());
    }
    panel.geometry=this.geometry;panel.material=this.material;
    this.update();
  }
  /** The tire position is authoritative. A visual bump stop prevents
   * body pitch and roll consuming more space than the opening provides. */
  update(){
    this.floor?.sync();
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
      // Interpolate the displacement of the eye rather than rotating the
      // whole helix around the steering axis. Its centre stays on the rod.
      const foot=this.rest.feet[i];
      this.point.copy(foot).applyMatrix4(this.joints[k+1]).sub(foot);
      this.joints[STRUT+i].makeTranslation(this.point);
    }
    const left=this.hubs[2].hub.position,right=this.hubs[3].hub.position;
    this.axleRotation.setFromUnitVectors(this.axleAxis,this.point.subVectors(left,right).normalize());
    this.axleCentre.lerpVectors(left,right,.5);
    this.temp.makeTranslation(0,-this.centres[2].y,-this.centres[2].z);
    this.joints[AXLE].compose(this.axleCentre,this.axleRotation,this.unit).premultiply(this.inverse).multiply(this.temp);
    const {g,batches,weights}=this.rest;
    const pos=this.geometry.attributes.position as T.BufferAttribute;
    const normal=this.geometry.attributes.normal as T.BufferAttribute;
    const base=g.attributes.position.array,n=g.attributes.normal.array;
    let firstChanged=Infinity,endChanged=0;
    for(const batch of batches){
      const {first,end,joint}=batch,transform=this.joints[joint];
      if(this.last[joint].equals(transform))continue;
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
      firstChanged=Math.min(firstChanged,first);
      endChanged=Math.max(endChanged,end);
    }
    if(endChanged){
      // A trailing arm and the axle housing can share a joint across
      // separate batches. Snapshot it only after all have been updated.
      for(let i=1;i<JOINTS;i++)this.last[i].copy(this.joints[i]);
      queueSuspensionSpan(pos,firstChanged,endChanged);
      queueSuspensionSpan(normal,firstChanged,endChanged);
    }
  }
  dispose(){
    this.floor?.dispose();
    this.panel.geometry=this.original;this.panel.material=this.paint;
    this.geometry.dispose();this.material.dispose();
  }
}
