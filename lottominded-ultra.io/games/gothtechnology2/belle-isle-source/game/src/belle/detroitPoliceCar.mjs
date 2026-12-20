import * as T from 'three';
import {shadowFor} from './carShade.mjs';
import {policeLivery} from './detroitPoliceLivery.mjs';
import {patrolCabin} from './patrolCabin.mjs';
import {fastback,fastbackDetails,pursuitWheel} from './mustangPatrol.mjs';

const black=0x121922,trim=0x28303a,white=0xf9fbff,chrome=0xc1ced4,glass=0x162333;
const sides=[-1,1],mix=T.MathUtils.lerp,clamp=T.MathUtils.clamp;
const steps=n=>Array.from({length:n+1},(_,i)=>i/n);
const uv=(x,y)=>[x/1024,1-y/768];

// Bake curved panels, trim and hardware into one indexed draw per body.
// A point carries xyz and, for painted panels, its pixel on the door atlas.
function batch(){
 const positions=[],indices=[],colors=[],uvs=[],paint=new T.Color();
 let target;
 function grid(cols,rows,at,color){
  if(target)return target.grid(cols,rows,at,color);
  const start=positions.length/3;
  for(let j=0;j<rows.length;j++)for(let i=0;i<cols.length;i++){
   const [x,y,z,u=.94,v=.05]=at(cols[i],rows[j]);
   positions.push(x,y,z);uvs.push(u,v);
   paint.set(color);colors.push(paint.r,paint.g,paint.b);
   if(i&&j){
    const d=start+j*cols.length+i,a=d-cols.length-1;
    indices.push(a,a+1,d,a,d,d-1);
   }
  }
 }
 function box(x,y,z,w,h,l,color){
  for(const s of sides){
   grid(sides,sides,(i,j)=>[x+i*w/2,y+j*h/2,z+s*l/2],color);
   grid(sides,sides,(i,j)=>[x+i*w/2,y+s*h/2,z+j*l/2],color);
   grid(sides,sides,(i,j)=>[x+s*w/2,y+i*h/2,z+j*l/2],color);
  }
 }
 function tube(a,b,r,color,n=8){
  const axis=new T.Vector3().subVectors(b,a).normalize();
  const u=new T.Vector3().crossVectors(axis,Math.abs(axis.y)>.95?new T.Vector3(1,0,0):new T.Vector3(0,1,0)).setLength(r);
  const v=new T.Vector3().crossVectors(axis,u);
  grid(steps(n),[a,b],(t,p)=>{
   const angle=t*Math.PI*2;
   return p.clone().addScaledVector(u,Math.cos(angle)).addScaledVector(v,Math.sin(angle)).toArray();
  },color);
 }
 function rail(points,r,color){
  for(let i=1;i<points.length;i++)tube(new T.Vector3(...points[i-1]),new T.Vector3(...points[i]),r,color);
 }
 function finish(){
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uvs,2));
  g.setIndex(indices);g.computeVertexNormals();g.computeBoundingSphere();
  return g;
 }
 return {grid,box,rail,finish,route(to){target=to;},get count(){return indices.length;}};
}

function steelWheel(radius,suv){
 const b=batch(),rim=suv?.236:.224;
 function lathe(section,color,n=36){
  b.grid(steps(n),section,(t,[r,x])=>[x,r*Math.cos(t*2*Math.PI),r*Math.sin(t*2*Math.PI)],color);
 }
 lathe([[.01,-.11],[radius-.04,-.11],[radius,-.078],[radius,.078],[radius-.021,.109],
  [radius-.062,.125],[rim,.118],[rim,.095]],0x1b1c20);
 lathe([[rim,.115],[rim-.009,.119],[rim-.023,.086],[.16,.081],[.124,.104],[.01,.11]],0x171b22);
 lathe([[rim,.116],[rim-.006,.12]],0x646b74);
 lathe([[.082,.11],[.07,.14],[.055,.15],[0,.156]],chrome,20);
 for(let i=0;i<15;i++){
  const a=i*Math.PI*2/15;
  b.grid(steps(8),[0,1],(t,f)=>{
   const d=a+Math.sin(t*2*Math.PI)*.129*f,r=.172+Math.cos(t*2*Math.PI)*.022*f;
   return [.09,r*Math.cos(d),r*Math.sin(d)];
  },0x050709);
  if(i%3===0)b.box(.133,.099*Math.cos(a),.099*Math.sin(a),.041,.018,.018,chrome);
 }
 return b.finish();
}

export function detroitPoliceCar(kind,playable=false){
 const suv=kind==='dpd-utility',gt=kind==='dpd-mustang';
 const root=new T.Group();
 root.name=gt?'Detroit Police • Mustang GT 260517':suv?'Detroit Police • Interceptor Utility 235026':'Detroit Police • Charger 230841';
 const {length:L,width:W,height:H,radius:R,axles,base,front,back,roofFront,roofBack,jamb,hinge,mirror:mirrorZ}=gt?fastback:{
  length:suv?2.53:2.55,width:suv?.995:.957,height:suv?1.77:1.455,
  radius:suv?.385:.355,axles:suv?[1.56,-1.465]:[1.53,-1.52],
  base:suv?1.11:1.015,front:suv?1.03:1.13,back:suv?-2.35:-1.86,
  roofFront:suv?.37:.275,roofBack:suv?-2.11:-1.04,jamb:-.07,hinge:1.035,mirror:.841,
 };
 const split=f=>mix(jamb,gt?-.548:-.14,f);
 const paint=new T.MeshStandardMaterial({map:policeLivery(kind),vertexColors:true,side:T.DoubleSide,roughness:.34,metalness:.18});
 const windows=batch(),privacy=batch();
 // Keep autonomous units batched. Only the player models need movable
 // panels, separate glazing, turning controls and reverse lamps.
 const player=gt||playable&&!suv;
 const doorSkin=player&&batch(),doorGlass=player&&batch(),mirrorLed=player&&batch(),reverse=player&&batch();
 const lamps={blue:batch(),red:batch(),driving:batch(),brake:batch(),left:batch(),right:batch()};
 function coachwork(far){
  const b=batch(),{grid,box,rail}=b;
  const haunch=z=>Math.exp(-Math.pow((z+1.36)/.46,2));
  const width=z=>gt?W-.038+.061*haunch(z)+.026*Math.exp(-Math.pow((z-1.4)/.44,2))-.127*(z/L)**10:
   W-.16*Math.pow(Math.abs(z/L),14)-.045*Math.pow(z/L,4);
  const belt=z=>gt?base-.012*z+.052*haunch(z)-.143*Math.max(0,z/L)**5-.052*Math.max(0,-z/L)**8:
   base-.028*z-.11*Math.pow(Math.max(0,z/L),7)-.05*Math.pow(Math.max(0,-z/L),9);
  const panel=(z,y)=>width(z)-.06*Math.pow((y-.62)/.55,2)+.014*Math.cos((y-.76)*10);
  const arch=R+.039;
  const zs=[-L,L,back,front,0,...steps(far?10:32).map(t=>L*(t*2-1))];
  for(const z of axles){
   zs.push(z-arch-.02,z+arch+.02);
   for(const t of steps(far?6:18))zs.push(z+arch*Math.cos(Math.PI*t));
  }
  if(player)zs.push(jamb,hinge);
  const slices=[...new Set(zs)].sort((a,b)=>a-b);
  for(const s of sides){
   const moving=player&&s===1;
   const skin=(draw,range)=>draw.grid(range,far?[0,.6,1]:[0,.07,.22,.52,.81,.92,1],(z,t)=>{
    const dz=Math.min(...axles.map(a=>Math.abs(z-a)));
    const bottom=dz<=arch+1e-6?R+Math.sqrt(Math.max(0,arch*arch-dz*dz)):.195;
    const y=mix(bottom,belt(z),t);
    return [s*panel(z,y),y,z,...uv(clamp(512-509*s*z/L,3,1021),(s<0?256:0)+clamp((1.2-y)*212,2,253))];
   },0xffffff);
   if(moving){
    skin(b,slices.filter(z=>z<=jamb));
    skin(doorSkin,slices.filter(z=>z>=jamb&&z<=hinge));
    skin(b,slices.filter(z=>z>=hinge));
    for(const z of [jamb,hinge]){
     doorSkin.grid([0,1],steps(9),(u,t)=>{
      const y=mix(.24,belt(z),t);
      return [mix(.822,panel(z,y),u),y,z];
     },trim);
     rail([[.839,.235,z],[.839,belt(z),z]],.024,black);
    }
    doorSkin.box(.872,.269,(hinge+jamb)/2,.105,.058,hinge-jamb-.004,trim);
   }else skin(b,slices);
   for(const z of axles){
    // Rolled fender edge and dark wheel well behind the tire.
    const arc=steps(far?7:24);
    grid(arc,[0,1],(t,f)=>{
     const a=t*Math.PI,r=arch+.026*f,y=R+Math.sin(a)*r,d=z+Math.cos(a)*r;
     return [s*(panel(d,y)+.008),y,d];
    },suv||gt?trim:white);
    grid(arc,[0,1],(t,f)=>{
     const a=t*Math.PI,y=R+Math.sin(a)*arch,d=z+Math.cos(a)*arch;
     return [s*(panel(d,y)-.32*f),y,d];
    },black);
    grid(arc,[0,1],(t,f)=>[s*(W-.29),R+arch*f*Math.sin(t*Math.PI),z+arch*f*Math.cos(t*Math.PI)],0x07090c);
    if(far)grid(steps(12),[0,1],(t,f)=>[s*(W-.03),R+R*f*Math.cos(t*Math.PI*2),z+R*f*Math.sin(t*Math.PI*2)],black);
   }
   box(s*(W-.07),gt?.222:.232,0,.089,gt?.065:.082,gt?1.923:2.08,black);
   if(gt)box(s*(W-.051),.183,0,.094,.036,1.979,trim);
  }
  box(0,.35,0,1.39,.30,gt?4.42:4.71,black);
  const cross=steps(far?6:16).map(t=>2*t-1);
  const deck=(t,z)=>{
   const scoop=gt&&z>front?.047*Math.sin(Math.PI*(z-front)/(L-front))*(1-T.MathUtils.smoothstep(Math.abs(t),.28,.62)):0;
   return [t*panel(z,belt(z)),belt(z)+.062*(1-t*t)+scoop,z];
  };
  grid(cross,slices.filter(z=>z>=front),deck,suv?white:black);
  grid(cross,slices.filter(z=>z<=back),deck,suv?white:black);
  if(!suv&&!far)grid(steps(gt?24:8),steps(gt?20:8),(u,v)=>{
   const p=deck((u-.5)*1.47,mix(front+.055,L-.07,v));p[1]+=.006;
   return [...p,...uv(3+u*499,523+v*236)];
  },0xffffff);
  for(const d of sides){
   grid(cross,[0,.12,.55,1],(t,f)=>{
    const z=d*L,y=mix(.205,belt(z),f);
    return [t*panel(z,y),y+.062*(1-t*t)*f,z];
   },gt?black:white);
   grid(cross,[[.195,.001],[.226,.028],[.323,.042],[.372,.012]],(t,[y,offset])=>
    [t*(panel(d*L,y)+.011),y,d*(L+offset*(1-t*t))],black);
  }
  // Curved side glass and raked windscreens share their perimeter with the
  // roof and belt. Individual pillar edges follow the window angle.
  function windowPoint(t,z,f){
   const top=mix(roofBack,roofFront,(z-back)/(front-back));
   const edge=deck(t,z);
   const y=H-.055*t*t-.054*Math.pow((top-(roofFront+roofBack)/2)/((roofFront-roofBack)/2),4);
   return [mix(edge[0],t*(W-.212),f)+.035*t*Math.sin(f*Math.PI),
    mix(edge[1],y,f),mix(z,top,f)];
  }
  const rows=steps(far?2:6);
  for(const z of [front,back]){
   const pane=far?b:z===front?windows:privacy;
   pane.grid(cross,rows,(t,f)=>windowPoint(t,z,f),far?glass:0xffffff);
   if(far)continue;
   for(const f of [.017,.97])rail(cross.map(t=>windowPoint(t,z,f)),.023,black);
   for(const t of sides)rail(rows.map(f=>windowPoint(t,z,f)),.032,black);
   if(z===front){
    for(const s of sides){
     rail(steps(7).map(t=>windowPoint(.41*s-.31+.68*t,z,.071+.04*t)),.009,black);
     rail([windowPoint(.41*s+.37,z,.019),windowPoint(.41*s,z,.09)],.009,black);
    }
   }else{
    for(let i=1;i<9;i++)rail(cross.map(t=>windowPoint(t*.93,z,.08+i*.094)),.0019,trim);
   }
  }
  grid(cross,steps(far?4:12),(t,f)=>windowPoint(t,mix(back,front,f),1),black);
  for(const s of sides){
   const win=(z,f,extra=0)=>{
    const p=windowPoint(s,z,f);p[0]+=s*extra;return p;
   };
   if(far)grid(steps(5),rows,(t,f)=>win(mix(back,front,t),f),glass);
   else{
    const sideGlass=(glassBatch,start,end)=>glassBatch.grid(steps(10),rows,(t,f)=>{
     const min=mix(back,roofBack,f),max=mix(front,roofFront,f);
     const z=mix(start?split(f):min,end?split(f):max,t);
     return win(mix(back,front,(z-min)/(max-min)),f);
    },0xffffff);
    sideGlass(privacy,false,true);
    if(player&&s===1){
     const guide=(z,f,dx=0)=>{
      const min=mix(back,roofBack,f),max=mix(front,roofFront,f);
      return win(mix(back,front,(z-min)/(max-min)),f,dx);
     };
     const edge=f=>mix(hinge,roofFront-.068,f);
     doorGlass.grid(steps(10),rows,(t,f)=>guide(mix(split(f),edge(f),t),f),white);
     for(const fn of [split,edge])doorSkin.rail(rows.map(f=>guide(fn(f),f,.006)),.016,black);
     for(const f of [.03,.963]){
      rail(steps(9).map(t=>guide(mix(mix(back,roofBack,f),split(f),t),f,.008)),.019,black);
      doorSkin.rail(steps(8).map(t=>guide(mix(split(f),edge(f),t),f,.008)),.019,black);
     }
    }else sideGlass(windows,true,false);
   }
   if(far)continue;
   const pillar=(a,b,topA,topB,color)=>grid([0,1],rows,(t,f)=>{
    const u=mix(mix(a,b,t),mix(topA,topB,t),f);
    const depth=mix(back,roofBack,f),end=mix(front,roofFront,f);
    return win(mix(back,front,clamp((u-depth)/(end-depth),0,1)),f,.012);
   },color);
   if(gt)pillar(jamb-.057,jamb-.013,-.596,-.548,black);
   else pillar(-.132,-.015,-.195,-.083,black);
   rail(rows.map(f=>win(mix(back,front,(split(f)-mix(back,roofBack,f))/mix(front-back,roofFront-roofBack,f)),f,-.026)),.044,black);
   pillar(front-.095,front,roofFront-.069,roofFront,black);
   if(suv){
    pillar(-1.29,-1.17,-1.35,-1.22,white);
    pillar(back,back+.13,roofBack,roofBack+.12,black);
   }else if(gt)pillar(back,-1.166,roofBack,-.672,black);
   else pillar(back,-1.29,roofBack,-.865,black);
   if(!player||s!==1)for(const f of [.03,.963])rail(steps(14).map(t=>win(mix(back,front,t),f,.008)),.019,black);
   for(const z of gt?[-.33]:[.106,-.91]){
    const y=belt(z)-.085;
    (player&&s===1&&z>jamb?doorSkin:b).box(s*panel(z,y),y,z,.055,.042,.20,black);
   }
   if(player&&s===1)b.route(doorSkin);
   box(s*(W+.014),base+.067,mirrorZ-.011,.185,.067,.095,black);
   grid(steps(12),steps(6),(a,t)=>{
    const r=Math.sin(t*Math.PI);
    return [s*(W+.102+.14*Math.cos(a*2*Math.PI)*r),base+.112+.079*Math.cos(t*Math.PI),mirrorZ+.096*Math.sin(a*2*Math.PI)*r];
   },black);
   grid(steps(12),[0,1],(a,t)=>[s*(W+.103+.112*t*Math.cos(a*2*Math.PI)),base+.119+.06*t*Math.sin(a*2*Math.PI),mirrorZ-.069],chrome);
   b.route();
   if(suv)rail([[s*.71,H-.06,-2.03],[s*.71,H+.03,-1.88],[s*.71,H+.045,.09],[s*.71,H-.07,.31]],.026,trim);
  }
  if(gt){
   fastbackDetails(b,lamps,reverse,mirrorLed,deck,panel,uv);
   return b.finish();
  }
  const head=suv?.84:.739,tail=suv?.923:.834,guard=suv?.96:.825;
  box(0,head-.054,L+.025,1.1,suv?.343:.203,.083,black);
  box(0,.422,L+.024,1.14,.181,.065,black);
  box(0,tail,-L-.011,1.27,.21,.029,suv?white:black);
  if(!far){
   // Liftgate and trunk lid cut lines, recessed plate and rear hatch wiper.
   for(const side of sides){
    rail([[side*.654,.996,-L-.009],[side*.453,tail-.125,-L-.011],[side*.397,.433,-L-.01]],.006,trim);
    rail([[side*.161,.61,-L-.021],[side*.18,.575,-L-.055],[side*.178,.425,-L-.047]],.009,trim);
   }
   box(0,.51,-L-.025,.354,.187,.045,black);
   if(suv)rail([windowPoint(-.51,back,.092),windowPoint(0,back,.053),windowPoint(.16,back,.043)],.012,black);
  }
  // Rear wordmark and plate face back. The camera's right is -X there.
  function label(y,w,h,x1,y1,x2,y2){
   grid([0,1],[0,1],(u,v)=>[(.5-u)*w,y+(.5-v)*h,-L-.055,...uv(mix(x1,x2,u),mix(y1,y2,v))],0xffffff);
  }
  label(tail,.75,.184,522,522,1013,624);
  label(.507,.317,.159,526,646,744,753);
  box(0,.619,-L-.035,.418,.027,.052,trim);
  box(0,.393,-L-.009,1.41,.041,.064,trim);
  if(suv)box(0,H-.061,roofBack-.01,1.58,.066,.21,black);
  const bar=H+.112;
  box(0,bar-.04,-.28,1.24,.04,.268,black);
  box(0,bar+.039,-.28,1.24,.016,.253,chrome);
  for(const s of sides){
   box(.467*s,H+.037,-.28,.095,.103,.137,black);
   box(.32*s,bar,-.28,.61,.065,.25,s===1?0x2663af:0xb6232d);
   if(!far){
    for(let i=0;i<6;i++)box(s*(.021+i*.117),bar,-.28,.009,.073,.269,chrome);
    box(.354*s,bar+.043,-.28,.528,.008,.216,0x889599);
   }
   box(.66*s,head,L-.006,.30,.167,.092,trim);
   box(.656*s,head,L+.042,.253,.116,.015,chrome);
   // Contour the rear lenses into the quarter panel instead of square pods.
   const lens=(t,h,depth)=>[s*mix(.46+.06*Math.abs(h),panel(-L,tail+h*.098)+.009,t),
    tail+h*.098,-L-(1-t*t)*depth];
   grid(steps(7),[-1,-.8,.8,1],(t,h)=>lens(t,h,.04-.008*h*h),0x710d1a);
   if(!far)for(const h of [-.57,.57])lamps.brake.grid(steps(7),[h-.138,h+.138],(t,y)=>lens(t,y,.049),white);
   // Push bumper uprights with a swept-back wrap around each lamp.
   box(.376*s,(guard+.27)/2,L+.172,.084,guard-.194,.107,black);
   const outer=(W+.047)*s;
   rail([[.375*s,guard,L+.171],[.55*s,guard,L+.14],[.8*s,guard-.04,L+.114],
    [.93*s,guard-.057,L-.012],[outer,guard-.073,L-.319]],.032,black);
   // Wrap the taillights and the front lamp surrounds onto the quarters.
   for(const d of sides){
    const y=d<0?tail:head;
    const wrap=(start,end,color,offset)=>grid(steps(7),[start,end],(t,h)=>{
     const z=d*(L-t*(d<0?.31:.211));
     return [s*(panel(z,h)+offset),h,z];
    },color);
    wrap(y-.104,y+.078,d<0?0x911420:trim,.009);
    if(d<0){
     for(const h of [-.055,.055])wrap(y+h-.014,y+h+.012,0xf32633,.014);
     wrap(y-.027,y+.027,0x481623,.014);
    }else wrap(y-.048,y+.041,chrome,.014);
    wrap(.199,.365,black,.011);
   }
   if(far)continue;
   rail([[.375*s,.545,L+.163],[.8*s,.538,L+.102],[.93*s,.543,L-.012],
    [outer,.551,L-.319],[outer,guard-.073,L-.319]],.031,black);
   rail([[outer,.551,L-.319],[(W-.096)*s,.551,L-.319]],.025,black);
   box(.658*s,.465,L+.016,.174,.097,.064,black);
   box(.658*s,.465,L+.049,.10,.02,.006,chrome);
   box(.57*s,.25,-L-.049,.138,.067,.082,chrome);
   box(.57*s,.25,-L-.095,.114,.045,.012,black);
   for(const y of [.48,.808])box(.376*s,y,L+.091,.08,.069,.145,trim);
   for(let i=0;i<3;i++)box(s*(.577+.077*i),head,L+.054,.043,.077,.009,white);
   box(.725*s,head+.012,L+.055,.049,.072,.01,0xff9419);
   const led=s===1?lamps.blue:lamps.red;
   for(let i=0;i<5;i++)led.box(s*(.079+.118*i),bar,-.28,.106,.054,.263,0xffffff);
   led.box(.621*s,bar,-.28,.021,.054,.232,0xffffff);
   led.box(.238*s,head-.018,L+.215,.158,.048,.035,0xffffff);
   (player&&s===1?mirrorLed:led).box((W+.099)*s,base+.119,.932,.121,.031,.018,0xffffff);
   if(player)reverse.box(.492*s,tail-.017,-L-.053,.071,.032,.01,white);
   lamps.driving.box(.647*s,head-.032,L+.061,.227,.025,.014,white);
   lamps.driving.box(.564*s,head,L+.061,.045,.073,.012,white);
   lamps.brake.box(.601*s,tail,-L-.041,.124,.033,.009,white);
   const turn=s===1?lamps.left:lamps.right;
   turn.box(.757*s,head+.008,L+.06,.057,.066,.016,white);
   turn.box(.705*s,tail,-L-.023,.046,.062,.014,white);
  }
  for(const y of [.35,.557,head-.025])box(0,y,L+.157,.77,.065,.095,black);
  if(!far){
   for(const s of sides){
    for(const x of [.585,.674]){
     const lens=(z,r,color)=>grid(steps(14),[0,1],(a,f)=>[s*x+r*f*Math.sin(2*Math.PI*a),head+.011+r*f*Math.cos(2*Math.PI*a),z],color);
     lens(L+.065,.049,black);lens(L+.066,.039,chrome);lens(L+.067,.03,0x657383);
    }
    rail([[s*.38,.403,L+.067],[s*.73,.39,L+.039],[s*.87,.426,L-.179]],.012,trim);
    rail([[s*.12,.34,-L-.045],[s*.685,.34,-L-.045],[s*.84,.345,-L+.145]],.014,chrome);
   }
   for(let i=-3;i<=2;i++)box(0,head+i*(suv?.049:.028),L+.072,1.045,.01,.012,trim);
   for(let i=-14;i<=14;i++)box(i*.034,head-.037,L+.071,.009,suv?.25:.142,.014,trim);
   for(const s of sides)rail(steps(12).map(t=>deck(s*(.677+.05*t),mix(front+.02,L-.042,t))),.005,suv?0x646e78:trim);
   for(const [w,h,z,color]of [[.112,.046,.083,chrome],[.102,.036,.085,suv?0x15458f:trim]]){
    grid(steps(16),[0,1],(a,f)=>[w*f*Math.cos(2*Math.PI*a),head+h*f*Math.sin(2*Math.PI*a),L+z],color);
   }
   rail([[.53,H-.016,-.83],[.546,H+.266,-.902]],.008,black);
   if(!suv){
    lamps.brake.box(0,tail-.099,-L-.066,1.36,.015,.018,white);
    lamps.brake.box(0,tail+.099,-L-.066,1.36,.015,.018,white);
   }
  }
  return b.finish();
 }

 const near=coachwork(false),far=player?undefined:coachwork(true);
 const cabin=patrolCabin(batch(),batch(),suv,base,H,player?batch:null,gt);
 function glazing(parts,opacity){
  const mesh=new T.Mesh(parts.finish(),new T.MeshStandardMaterial({color:0x263e57,roughness:.135,metalness:.24,
   side:T.DoubleSide,transparent:true,opacity,depthWrite:false}));
  mesh.name='Tinted safety glass';root.add(mesh);return mesh;
 }
 const clear=glazing(windows,.39),tinted=glazing(privacy,.77);
 root.add(cabin.shell,cabin.mesh);
 const exterior=new T.Mesh(near,paint);
 exterior.name=kind+' body';exterior.receiveShadow=true;
 const contact=shadowFor(new T.Vector4(R,...axles,1));
 root.add(exterior,contact);
 const wheels=[],wheel=gt?pursuitWheel(batch()):steelWheel(R,suv);
 for(const z of axles)for(const s of sides){
  const mesh=new T.Mesh(wheel,paint);
  mesh.position.set(s*(W-.152),R,z);
  wheels.push(mesh);root.add(mesh);
 }
 function light(parts,color){
  const m=new T.Mesh(parts.finish(),new T.MeshBasicMaterial({color,side:T.DoubleSide,vertexColors:true,toneMapped:false}));
  root.add(m);return m;
 }
 const blue=light(lamps.blue,0x188dff),red=light(lamps.red,0xff2434);
 const fronts=light(lamps.driving,white),tails=light(lamps.brake,0xfa1425);
 const left=light(lamps.left,0xffa417),right=light(lamps.right,0xffa417);
 if(player){
  if(gt){
   left.userData.sweep=lamps.left.sweep;
   right.userData.sweep=lamps.right.sweep;
  }
  const door=new T.Group();door.position.set(gt?.88:.908,.83,hinge);
  door.name='DriverDoor';root.add(door);
  const pane=glazing(doorGlass,.39),mirror=light(mirrorLed,0x188dff);
  const panel=new T.Mesh(doorSkin.finish(),paint);
  panel.name='Driver door with handle and mirror';panel.castShadow=true;
  for(const item of [pane,panel,cabin.trim,mirror]){
   door.add(item);item.position.sub(door.position);
  }
  exterior.castShadow=true;
  return {root,exterior,door,contact,wheels,cabin,clear,pane,mirror,
   blue,red,fronts,tails,left,right,reverse:light(reverse,white),radius:R};
 }
 function update(v,time,night,reduced){
  const detailed=v.d<108;
  exterior.geometry=detailed?near:far;
  clear.visible=tinted.visible=cabin.shell.visible=detailed;
  cabin.mesh.visible=v.d<40;
  if(cabin.mesh.visible)cabin.update(v);
  clear.material.opacity=.52+.1*night;
  exterior.castShadow=detailed;
  contact.visible=detailed;contact.userData.night=night;
  for(const m of wheels){
   m.visible=detailed;
   if(detailed){
    const s=Math.sign(m.position.x);
    m.rotation.set(s*v.spin/R,(s<0?Math.PI:0)+(m.position.z>0?clamp(v.steer??0,-.58,.58):0),0,'YXZ');
   }
  }
  fronts.visible=tails.visible=v.d<260;
  fronts.material.color.set(white).multiplyScalar(.61+.9*night);
  tails.material.color.set(0xff1525).multiplyScalar(v.brake?1.45:.27+.35*night);
  left.visible=detailed&&v.turn<0&&(reduced||time%1<.5);
  right.visible=detailed&&v.turn>0&&(reduced||time%1<.5);
  // Quiet patrols. Slow alternating light banks, with a steady accessible mode.
  blue.visible=red.visible=v.d<310;
  const phase=reduced?0:.5*Math.sin(time*4+(suv?0:Math.PI));
  blue.material.color.set(0x178cff).multiplyScalar(.69+phase);
  red.material.color.set(0xff2635).multiplyScalar(.69-phase);
 }
 return {root,exterior,update};
}
