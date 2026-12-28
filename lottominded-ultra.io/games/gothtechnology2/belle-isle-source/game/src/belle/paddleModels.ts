import * as T from 'three';

type Kind='kayak'|'canoe';
type Point=[number,number,number];
type Vertex=[number,number,number,number]; // x, y, z, sRGB
const iron=0x273136, black=0x12191e, silver=0xb5c3c6, ash=0xeab773, walnut=0x82452a;
const amber=0xffb539, orange=0xf56119, ivory=0xf3e5c5, pine=0x134a41;
const axis=new T.Vector3(0,1,0);
const tubeTemplates=new Map<number,T.CylinderGeometry>();
let square:T.BoxGeometry|undefined,rounded:T.BoxGeometry|undefined;
function boxTemplate(bevel:boolean){
 if(!bevel)return square??=new T.BoxGeometry();
 if(rounded)return rounded;
 // Each corner has three arc samples. The outer sample is shared by
 // adjacent faces, so round its normal toward both (or all three) axes.
 rounded=new T.BoxGeometry(1,1,1,3,3,3);
 const {position,normal}=rounded.attributes,n=new T.Vector3();
 for(let i=0;i<position.count;i++){
  n.fromBufferAttribute(position,i).multiplyScalar(1.5).round().normalize();
  normal.setXYZ(i,n.x,n.y,n.z);
 }
 return rounded;
}

// Batch the fittings along with the lofts, preserving real cross sections,
// smooth normals, surface-specific shading and one draw per material.
export class Finish {
 private xyz:number[]=[];
 private normal:number[]=[];
 private rgb:number[]=[];
 private indices:number[]=[];
 // Transform the cached unit fittings directly into their destination.
 private fitting(g:T.BufferGeometry,color:number,center:T.Vector3,size:T.Vector3,q:T.Quaternion,bevel=0){
  const {position,normal}=g.attributes,base=this.xyz.length/3,c=new T.Color(color);
  const p=new T.Vector3(),n=new T.Vector3();
  for(let i=0;i<position.count;i++){
   p.fromBufferAttribute(position,i);
   n.fromBufferAttribute(normal,i);
   if(bevel)p.set(Math.sign(p.x),Math.sign(p.y),Math.sign(p.z)).multiply(size).addScaledVector(n,bevel);
   else p.multiply(size);
   p.applyQuaternion(q).add(center);n.applyQuaternion(q);
   this.xyz.push(p.x,p.y,p.z);this.normal.push(n.x,n.y,n.z);this.rgb.push(c.r,c.g,c.b);
  }
  const index=g.index!;
  for(let i=0;i<index.count;i++)this.indices.push(base+index.getX(i));
 }
 box(color:number,center:Point,size:Point,bevel=0,tilt=0){
  const extent=new T.Vector3(...size);
  if(bevel)extent.multiplyScalar(.5).subScalar(bevel);
  const rotation=new T.Quaternion().setFromAxisAngle(new T.Vector3(1,0,0),tilt);
  this.fitting(boxTemplate(!!bevel),color,new T.Vector3(...center),extent,rotation,bevel);
 }
 tube(color:number,a:Point,b:Point,r:number,sides=10){
  let g=tubeTemplates.get(sides);
  if(!g){g=new T.CylinderGeometry(1,1,1,sides);tubeTemplates.set(sides,g);}
  const start=new T.Vector3(...a),end=new T.Vector3(...b);
  const rotation=new T.Quaternion().setFromUnitVectors(axis,end.clone().sub(start).normalize());
  const size=new T.Vector3(r,start.distanceTo(end),r);
  this.fitting(g,color,start.lerp(end,.5),size,rotation);
 }
 // A row runs across a surface, consecutive rows run along its length.
 // Weld collapsed tips so each tapered surface ends in a fan.
 loft(rows:Vertex[][],reverse=false){
  const xyz:number[]=[],idx:number[]=[],c=new T.Color(),base=this.xyz.length/3;
  let prev:number[]=[];
  rows.forEach((row,i)=>{
   const current:number[]=[];
   row.forEach(([x,y,z,color],j)=>{
    const last=xyz.length-3;
    if(j&&xyz[last]===x&&xyz[last+1]===y&&xyz[last+2]===z)current.push(last/3);
    else{
     current.push(xyz.length/3);xyz.push(x,y,z);c.set(color);this.rgb.push(c.r,c.g,c.b);
    }
    if(i&&j){
     const a=prev[j-1],b=prev[j],k=current[j-1],d=current[j];
     if(a!==b)idx.push(a,reverse?k:b,reverse?b:k);
     if(k!==d)idx.push(b,reverse?k:d,reverse?d:k);
    }
   });
   prev=current;
  });
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  g.setIndex(idx);g.computeVertexNormals();
  const normals=g.attributes.normal.array;
  for(let i=0;i<xyz.length;i++){this.xyz.push(xyz[i]);this.normal.push(normals[i]);}
  for(const index of idx)this.indices.push(base+index);
  g.dispose();
 }
 finish(parent:T.Group,name:string,roughness:number,metalness=0){
  if(!this.xyz.length)return;
  const g=new T.BufferGeometry();
  for(const [key,data] of [['position',this.xyz],['normal',this.normal],['color',this.rgb]] as const)
   g.setAttribute(key,new T.Float32BufferAttribute(data,3));
  g.setIndex(this.indices);g.computeBoundingSphere();
  const mesh=new T.Mesh(g,new T.MeshStandardMaterial({name,vertexColors:true,roughness,metalness}));
  mesh.name=name;mesh.castShadow=mesh.receiveShadow=true;
  parent.add(mesh);
 }
}

const stations=(n:number)=>Array.from({length:n+1},(_,i)=>i/n);
const sides=[-1,1];
const canoeBeam=(z:number)=>.47*(1-Math.pow(Math.min(1,Math.abs(z)/2.4),2.22));
const canoeRise=(z:number)=>.16*(z/2.4)**4;
const kayakRise=(z:number)=>.045*(z/1.95)**4;
const kayakBeam=(z:number)=>.44*Math.pow(1-(Math.abs(z)/1.95)**(z>0?2.8:4),z>0?.83:.39);

// The keel sits below the datum. The raised sole keeps visible water
// outside the cockpit without cutting a hole through the river surface.
function canoeShell(paint:Finish,wood:Finish,metal:Finish){
 for(const sign of sides){
  const stationsZ=stations(56).map(t=>4.8*t-2.4);
  paint.loft(stationsZ.map(z=>{
   const w=sign*canoeBeam(z),h=canoeRise(z);
   const p=(u:number,y:number,color:number):Vertex=>
    [u*w,y+h,z-.24*(z/2.4)**9*Math.max(0,(.291-y)/.42)**2,color];
   return [
    p(0,-.129,0x0f2421),p(.44,-.12,0x102d28),p(.68,-.091,0x13382d),
    p(.83,-.045,0x144333),p(.94,.034,pine),p(.99,.119,0x185247),
    p(1,.185,pine),p(.996,.222,pine),p(.995,.225,ivory),p(.992,.237,ivory),
    p(.991,.24,pine),p(.989,.25,pine),p(.988,.253,amber),p(.986,.257,amber),
    p(.985,.26,pine),p(.971,.303,0x10362d),p(.921,.303,0x134436),
    p(.946,.204,0x2e6354),p(.925,.139,0x23564b),p(.85,.085,0x194035),
    p(.72,.055,0x173d36),p(0,.055,0x12352e),
   ];
  }),sign<0);
  wood.loft(stationsZ.map(z=>{
   const w=sign*canoeBeam(z),h=canoeRise(z);
   return ([[.902,.289,walnut],[.999,.289,walnut],[1,.308,0xbe8142],[.989,.318,ash],
    [.964,.321,0xffcf8d],[.921,.318,ash],[.902,.309,0xb7793f],[.902,.289,walnut]] as Point[])
    .map(([x,y,c]):Vertex=>[x*w,h+y,z,c]);
  }),sign<0);
  for(let i=-8;i<=8;i++){
   const z=i*.24,w=sign*canoeBeam(z),h=canoeRise(z);
   wood.loft([z-.014,z+.014].map(zz=>
    ([[0,.058,0xb77b41],[.7,.058,ash],[.83,.09,ash],[.91,.143,0xb77b41],
      [.932,.202,ash],[.907,.306,walnut]] as Point[]).map(([x,y,c]):Vertex=>[x*w,y+h,zz,c])
   ),sign>0);
   if(i%2===0)metal.tube(silver,[w*.956,h+.319,z],[w*.956,h+.323,z],.005);
  }
  // Small triangular stem decks and through-handles.
  wood.loft(stations(12).map(t=>{
   const z=sign*(2.04+.36*t),w=canoeBeam(z)*.95,h=.309+canoeRise(z);
   return [[-w,h,z,walnut],[0,h+.012,z,ash],[w,h,z,walnut]];
  }),sign>0);
  const z=sign*1.95,w=canoeBeam(z)*.95;
  wood.tube(ash,[-w,.349,z],[w,.349,z],.019,14);
 }
}

// Pearlescent pigment swirls through rotomolded polyethylene. Bake the
// large graphite/khaki transitions and fine marbling at construction.
function kayakShell(paint:Finish){
 const dark=new T.Color(0x181a1c),sand=new T.Color(0xc8b893),olive=new T.Color(0x70663f);
 const c=new T.Color(),smooth=T.MathUtils.smoothstep;
 for(const sign of sides){
  paint.loft(stations(96).map(t=>{
   const z=(t-.5)*3.9,w=sign*kayakBeam(z),h=kayakRise(z);
   const keel=smooth(Math.abs(z),1.37,1.92);
   const deck=.107+.107*smooth(z,1.145,1.227)+.093*smooth(-z,1.57,1.72);
   const p=(k:number,y:number,shade=1):Vertex=>{
    const x=k*w;
    const a=z+.11*Math.sin(8*x+4*z+10*y)+.024*Math.sin(30*x-22*z+15*y);
    const band=.5+.5*Math.sin(5*a-3*x+5*y+1.7*Math.cos(6*a-10*y));
    const fleck=.5+.5*Math.sin(15*a+8*x-13*y+3*Math.sin(38*y+18*x+4*a));
    const edge=smooth(Math.abs(z),1.36,1.83);
    const carbon=smooth(Math.abs(a),.95,1.35)*(.64+.36*band);
    c.copy(olive).lerp(sand,.58*band+.36*fleck)
     .lerp(dark,Math.max(edge,carbon,1.0*smooth(band+.35*fleck,.96,1.27)))
     .multiplyScalar(shade);
    return [x,y,z-(z>0?.187:.055)*(z/1.95)**7*Math.max(0,(.189-y)/.336)**2,c.getHex()];
   };
   return [
    p(0,-.08-.067*keel,.42),p(.26,-.093-.052*keel,.53),p(.48,-.147+.004*keel,.58),
    p(.64,-.138,.64),p(.77,-.104,.66),p(.9,-.031,.77),p(.93,.022,.85),
    p(.943,.058),p(.957,.095),p(.979,.136),p(.998,.155),p(1,.16,.26),p(1,.164,.31),
    p(.987,.17),p(.968,.208+h),p(.94,.224+h),p(.898,.228+h),p(.82,.228+h),
    p(.786,.213+h,.79),p(.762,.178+h+.042*keel,.65),
    p(.727,deck+.019,.76),p(.69,deck+.004,.92),p(.63,deck),
    p(.48,deck),p(.32,deck),p(.16,deck),p(0,deck)
   ];
  }),sign<0);
 }
}

function kayakRig(paint:Finish,rubber:Finish,metal:Finish,cloth:Finish){
 const graphite=0x25272a,carbon=0x111315,slate=0x45484b,trim=0x797974;
 for(const s of sides){
  // Grooved EVA pads, toe stops and scupper plugs.
  rubber.box(carbon,[s*.153,.112,.341],[.257,.013,.82],.005);
  for(let i=0;i<19;i++){
   const z=-.034+i*.041;
   rubber.box(i%4===0?graphite:0x363839,[s*.153,.12,z],[.226,.005,.032]);
  }
  rubber.box(graphite,[s*.176,.162,.627],[.146,.105,.036],.012,.19);
  for(const z of [-.045,.716,-1.03]){
   rubber.tube(carbon,[s*.17,.103,z],[s*.17,.124,z],.025,16);
   metal.tube(trim,[s*.17,.124,z],[s*.17,.126,z],.01);
  }
  // Follow the gunwale instead of extending a straight rail past the bow.
  for(const span of [[-.59,-.09],[.024,.948]]){
   const [a,b]=span;
   metal.loft(stations(14).map(t=>{
    const z=a+(b-a)*t,x=.872*kayakBeam(z),y=.226+kayakRise(z);
    return ([[-.022,0,carbon],[.022,0,carbon],[.022,.013,graphite],
     [.017,.017,slate],[.006,.017,graphite],[.005,.009,black],[-.005,.009,black],
     [-.006,.017,graphite],[-.017,.017,slate],[-.022,.013,graphite],[-.022,0,carbon]] as Point[])
     .map(([u,v,c]):Vertex=>[s*(x+u),y+v,z,c]);
   }),s<0);
   for(let i=0;i<=3;i++){
    const z=a+.021+(b-a-.042)*i/3,x=s*kayakBeam(z)*.872,y=.242+kayakRise(z);
    metal.tube(trim,[x,y-.009,z],[x,y+.002,z],.006,8);
   }
  }
  // Flush black rod sockets with recessed bores and stainless fasteners.
  const x=s*kayakBeam(-.701)*.869;
  rubber.tube(graphite,[x,.195,-.701],[x,.237,-.701],.049,20);
  rubber.tube(carbon,[x,.237,-.701],[x,.241,-.701],.038,20);
  rubber.tube(0x040506,[x,.241,-.701],[x,.242,-.701],.029,20);
  for(const dz of [-.043,.043])metal.tube(trim,[x,.236,-.701+dz],[x,.24,-.701+dz],.004,8);
  // A side grip doubles as a recessed tie-down.
  const grip=s*.425;
  rubber.tube(carbon,[grip,.189,-.312],[grip,.189,-.091],.014);
  for(const z of [-.312,-.091])metal.box(black,[s*.412,.172,z],[.04,.046,.036],.009);

  // Three laced sections over the open aft well.
  for(let i=0;i<=3;i++){
   const z=-.78-i*.253,x=s*kayakBeam(z)*.837,y=.237+kayakRise(z);
   rubber.box(black,[x,y-.008,z],[.032,.026,.041],.006);
   metal.tube(iron,[x,y,z-.014],[x,y+.013,z],.005,6);
   metal.tube(iron,[x,y+.013,z],[x,y,z+.014],.005,6);
   if(i<3){
    const end=z-.253;
    cloth.tube(carbon,[x,y+.006,z],[-s*kayakBeam(end)*.837,.243+kayakRise(end),end],.005,6);
   }
  }
  // Ribbed tank well, forward hatch toggle and protective bumper handles.
  for(const dx of [.074,.178])paint.box(0x655e42,[s*dx,.11,-1.11],[.024,.012,.72],.005);
  const z=s*1.799;
  rubber.tube(carbon,[-.078,.272,z],[.078,.272,z],.016,12);
  for(const u of sides)rubber.tube(black,[u*.078,.272,z],[u*.085,.195,z],.014);

  // Tubular folding cradle, hinges, webbing and lumbar side bolsters.
  metal.tube(slate,[s*.216,.111,-.397],[s*.216,.284,-.016],.014);
  metal.tube(iron,[s*.216,.111,-.016],[s*.216,.284,-.397],.014);
  metal.tube(iron,[s*.225,.251,-.376],[s*.225,.666,-.476],.015);
  metal.tube(slate,[s*.225,.666,-.476],[s*.169,.724,-.489],.015);
  metal.tube(silver,[s*.209,.267,-.376],[s*.244,.267,-.376],.019);
  metal.tube(black,[s*.243,.267,-.376],[s*.249,.267,-.376],.011);
  cloth.box(carbon,[s*.227,.42,-.237],[.022,.53,.012],.004,-.955);
  metal.tube(iron,[s*.198,.574,-.453],[s*.248,.574,-.453],.015);
  metal.tube(trim,[s*.238,.574,-.453],[s*.25,.574,-.453],.007);
  metal.tube(iron,[s*.196,.267,-.023],[s*.241,.267,-.023],.016);
  metal.tube(slate,[s*.225,.265,-.018],[s*.225,.265,-.381],.011);
  rubber.box(graphite,[s*.228,.424,-.242],[.032,.079,.024],.008,-.955);
  cloth.box(0x343536,[s*.18,.46,-.41],[.058,.319,.054],.021,-.236);
  cloth.tube(trim,[s*.151,.31,-.408],[s*.151,.62,-.482],.0035,6);
  cloth.tube(graphite,[s*.075,.305,-.403],[s*.075,.624,-.479],.0045,6);
  cloth.tube(slate,[s*.079,.304,-.373],[s*.079,.304,-.02],.0045,6);
 }
 metal.tube(slate,[-.245,.249,-.019],[.245,.249,-.019],.016);
 metal.tube(iron,[-.223,.127,-.397],[.223,.127,-.397],.017);
 cloth.box(0x464849,[0,.275,-.199],[.447,.061,.389],.027);
 cloth.tube(iron,[-.215,.295,-.011],[.215,.295,-.011],.009,8);
 for(const s of sides){
  cloth.tube(0x696b68,[s*.205,.298,-.02],[s*.205,.298,-.383],.005,8);
  cloth.box(graphite,[s*.206,.457,-.445],[.027,.332,.039],.011,-.236);
 }
 cloth.box(0x4a4b4c,[0,.467,-.426],[.404,.344,.046],.02,-.236);
 cloth.box(0x292b2d,[0,.667,-.481],[.352,.132,.043],.018,-.236);
 cloth.box(graphite,[0,.364,-.374],[.332,.102,.045],.02,-.236);
 // Fine mesh ribs across the tensioned back and contrasting top seam.
 for(let i=0;i<26;i++){
  const h=i*.0118;
  cloth.box(0x383b3c,[0,.319+h,-.415-.24*h],[.339,.004,.006],0,-.236);
 }
 cloth.tube(trim,[-.192,.612,-.488],[.192,.612,-.488],.0035,6);
 metal.tube(iron,[-.175,.715,-.486],[.175,.715,-.486],.015);

 // Recessed triangular foredeck cap. Leave the floor behind it clear for
 // the motor cassette, from z=.83 to 1.11 at y=.107.
 const widths=[.176,.202,.189,.174,.153,.131,.107,.08,.061,.036];
 for(const s of sides){
  rubber.loft(widths.map((w,i)=>{
   const z=1.226+i*.053;
   return ([[0,.207,black],[1,.207,black],[1,.229,carbon],[.966,.244,graphite],
    [.868,.247,slate],[.832,.233,graphite],[.778,.231,carbon],[0,.231,graphite]] as Point[])
    .map(([u,v,c]):Vertex=>[s*w*u,v,z,c]);
  }),s<0);
  rubber.tube(0x383b3d,[s*.131,.232,1.275],[-s*.061,.232,1.607],.012,8);
  rubber.box(black,[s*.117,.23,1.222],[.047,.027,.062],.009);
  rubber.box(orange,[s*.117,.246,1.22],[.036,.012,.026],.004);
 }
 rubber.box(graphite,[0,.227,1.229],[.351,.035,.018],.008);
 rubber.box(carbon,[0,.222,1.699],[.076,.031,.027],.011);
}

function canoeRig(wood:Finish,metal:Finish,cloth:Finish){
 // The second woven seat is ahead of the solo station, leaving boot room.
 for(const z of [-.23,1.214]){
  const y=.274+canoeRise(z),width=Math.min(.47,1.48*canoeBeam(z+.14));
  for(const sign of sides){
   const end=z+sign*.13,beam=canoeBeam(end)*.956;
   wood.box(ash,[0,y,end],[beam*2,.037,.045],.01);
   for(const side of sides)metal.tube(silver,[side*beam*.88,y+.017,end],[side*beam*.88,y+.023,end],.007);
   wood.box(walnut,[sign*width*.5,y,z],[.034,.035,.29],.008);
  }
  for(let i=-6;i<=6;i++)cloth.box(i%2?0x6c5334:0x836940,[width*i/14,y+.007,z],[width*.055,.018,.252]);
  for(let i=-3;i<=3;i++)cloth.box(0x493820,[0,y+.019,z+i*.031],[width,.007,.019]);
 }
 const beam=canoeBeam(-1.34)*.96;
 wood.box(ash,[0,.298,-1.34],[beam*2,.037,.07],.016);
 // A rolled dry bag lashed behind the angler with a compression strap.
 cloth.tube(0xb7431b,[0,.173,-1.196],[0,.173,-.78],.114,24);
 for(const z of [-1.114,-.859]){
  cloth.tube(0xd94f1b,[0,.173,z-.049],[0,.173,z+.049],.118,24);
  cloth.tube(iron,[0,.173,z-.014],[0,.173,z+.014],.122,24);
  metal.box(iron,[0,.299,z],[.058,.016,.043],.006);
  metal.box(silver,[0,.308,z],[.033,.005,.024]);
  for(const side of sides){
   const anchor:Point=[side*.21,.062,z];
   cloth.tube(0x272522,[side*.091,.25,z],anchor,.006);
   metal.box(iron,anchor,[.033,.023,.042],.008);
  }
 }
 cloth.tube(orange,[-.102,.174,-1.203],[.102,.174,-1.203],.025);
 cloth.tube(iron,[-.101,.174,-1.224],[.101,.174,-1.224],.007);
}

// Spoon blades: a shallow dished working face, a raised spine on the
// reverse, and a protective edge. Positive local X is the canoe blade end.
function buildPaddle(kind:Kind){
 const paddle=new T.Group(),kayak=kind==='kayak',shaft=new Finish(),blade=new Finish();
 paddle.name=kayak?'Carbon double paddle':'Ash beavertail paddle';
 shaft.tube(kayak?iron:ash,[-.738,0,0],[kayak?.738:.291,0,0],.015,16);
 for(const side of kayak?sides:[1]){
  const root=kayak?.685:.218;
  if(kayak){
   for(const [x,w,r,c] of [[.173,.008,.016,amber],[.456,.012,.0165,amber],
    [.598,.013,.037,black],[.611,.018,.021,iron],[.672,.024,.02,orange]]){
    shaft.tube(c,[(x-w*.5)*side,0,0],[(x+w*.5)*side,0,0],r,16);
   }
   shaft.tube(0x344147,[side*.186,0,0],[side*.45,0,0],.016,16);
  }
  for(const face of sides){
   // Width and tip radius describe a touring blade or a round-tipped beavertail.
   blade.loft(stations(24).map(t=>{
    const x=side*(root+t*((kayak?1.16:.76)-root));
    const w=kayak?.104*(.16+.84*T.MathUtils.smoothstep(t,0,.55))*(1-t**8)**.34:
     .084*(.175+.825*T.MathUtils.smoothstep(t,0,.64))*Math.sqrt(1-t**7);
    const centre=kayak?.016*Math.sin(t*Math.PI):0;
    const cup=kayak?.019*t*t:.004*t*t;
    return [-1,-.94,-.89,-.62,-.6,-.26,-.24,0,.24,.26,.6,.62,.89,.94,1].map((u):Vertex=>{
     const a=Math.abs(u);
     const edge=a>.94||t>.99;
     const color=kayak?(edge?iron:t>.88&&t<.93&&a<.61?orange:a<.24?0x343639:0x181b1f)
      :(edge?walnut:a<.25?0xb76a2e:a>.61&&a<.90?walnut:ash);
     const rib=.014*(1-t)**1.4*Math.max(0,1-3*a);
     const z=cup+u*u*w*.084+face*(.0035*Math.sqrt(1-u*u)+rib)*(1-t**12);
     return [x,side*(centre+u*w),z,color];
    });
   }),face===1);
  }
 }
 if(kayak){
  shaft.tube(black,[-.048,0,0],[.048,0,0],.018,16);
  shaft.tube(amber,[-.004,0,0],[.004,0,0],.0185,16);
 }else{
  shaft.tube(walnut,[-.736,-.066,0],[-.736,.066,0],.0235,18);
  shaft.tube(ash,[-.736,-.049,0],[-.736,.049,0],.024,18);
  shaft.tube(walnut,[.195,0,0],[.246,0,0],.018,16);
 }
 shaft.finish(paddle,kayak?'Graphite shaft':'Varnished ash wood shaft',.37);
 blade.finish(paddle,kayak?'Molded touring blades':'Laminated wood blade',.34);
 return paddle;
}

/** Local metres, +Y up, +Z forward. Keep the paddle outside the hull
 * so the rider can stow it or articulate it around either hand. */
export function createPaddleModel(kind:Kind){
 const hull=new T.Group(),paint=new Finish(),wood=new Finish();
 const rubber=new Finish(),metal=new Finish(),cloth=new Finish();
 const kayak=kind==='kayak';
 hull.name=kayak?'Belle Isle · Fishing kayak':'Belle Isle · Touring canoe';
 if(kayak){
  kayakShell(paint);
  kayakRig(paint,rubber,metal,cloth);
 }else{
  canoeShell(paint,wood,metal);
  canoeRig(wood,metal,cloth);
 }
 paint.finish(hull,kayak?'Molded fishing hull':'Canoe enamel paint',.39);
 wood.finish(hull,'Ash and walnut wood',.48);
 rubber.finish(hull,'Rubber deck fittings',.77);
 metal.finish(hull,'Marine metal hardware',.31,.62);
 cloth.finish(hull,'Marine fabric',.82);
 return {hull,paddle:buildPaddle(kind),hip:kayak?new T.Vector3(0,.405,-.19):new T.Vector3(0,.385,-.23)};
}
