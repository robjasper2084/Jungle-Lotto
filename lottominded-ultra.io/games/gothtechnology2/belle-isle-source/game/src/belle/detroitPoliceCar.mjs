import * as T from 'three';
import {shadowFor} from './carShade.mjs';
import {policeLivery} from './detroitPoliceLivery.mjs';
import {patrolCabin} from './patrolCabin.mjs';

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

// Recessed five-spoke steel centers and a short polished hub cover.
function utilityWheel(radius){
 const b=batch();
 function rim(section,color){
  b.grid(steps(40),section,(t,[r,x])=>[x,r*Math.cos(t*Math.PI*2),r*Math.sin(t*Math.PI*2)],color);
 }
 rim([[0,-.102],[radius-.033,-.106],[radius,-.072],[radius,.073],[radius-.009,.10],
  [radius-.032,.118],[.261,.126],[.237,.12],[.231,.088],[0,.088]],0x181b20);
 rim([[.238,.122],[.234,.127],[.224,.125],[.212,.096],[.208,.09]],0x3c424c);
 rim([[.077,.124],[.06,.144],[.03,.148],[0,.148]],0x939eab);
 for(let i=0;i<5;i++){
  const a=i*2*Math.PI/5;
  b.grid([-.52,-.41,0,.41,.52],[.051,.09,.14,.212,.219],(q,r)=>{
   const t=a+q*(1.53-4.2*r);
   return [.126-.019*(r/.216)**3-.019*Math.abs(q),r*Math.cos(t),r*Math.sin(t)];
  },0x343942);
  b.box(.136,.091*Math.cos(a),.091*Math.sin(a),.017,.015,.015,0xb4bcc3);
 }
 return b.finish();
}


// Lathed 20-inch GT wheels. Calipers attach to the knuckles, independent of wheel spin.
function gtWheel(radius){
 const {grid,finish}=batch(),tau=Math.PI*2;
 const lathe=(profile,color,n=56)=>grid(steps(n),profile,(a,[r,x])=>[x,r*Math.cos(a*tau),r*Math.sin(a*tau)],color);
 lathe([[0,-.096],[.324,-.098],[.352,-.094],[radius,-.077],[radius,.074],[.36,.095],[.351,.105],[.331,.116],[.308,.119],[.27,.116],[.25,.11],[.245,.044],[0,.042]],0x171a21);
 for(const r of [.28,.316,.34])lathe([[r,.115],[r+.002,.12],[r+.004,.116]],0x2a2e35);
 lathe([[.263,.119],[.261,.126],[.255,.129],[.241,.124],[.234,.089],[.229,.05]],0x353b45);
 lathe([[.254,.129],[.252,.13]],0x82858a);
 lathe([[.202,.059],[.197,.067],[.072,.067],[.069,.088]],0x5c6369);
 lathe([[.087,.092],[.072,.125],[.05,.129],[0,.13]],0x232732);
 lathe([[.036,.131],[.032,.136],[0,.136]],0x767d85,24);
 lathe([[.03,.137],[0,.138]],0x192635,24);
 for(let j=0;j<5;j++){
  const a=j*tau/5;
  const pt=(r,q,x)=>[x,r*Math.cos(a+q),r*Math.sin(a+q)];
  for(const sign of sides){
   const rib=(q,r)=>{
    const k=(r-.065)/.18,angle=sign*(.12+.226*k)+.024*k;
    const w=(.021+.012*k)*q;
    return [.124+.012*Math.sin(k*Math.PI)-.033*q**6,r*Math.cos(a+angle)-w*Math.sin(a+angle),r*Math.sin(a+angle)+w*Math.cos(a+angle)];
   };
   grid([-1,-.83,-.65,.47,.8,1],[.055,.083,.13,.185,.228,.246],rib,0x242932);
   grid([-.81,-.68],[.074,.13,.185,.24],rib,0x69727e);
  }
  grid([-.15,0,.15],[.085,.163,.242],(q,r)=>pt(r,q,.109-.02*Math.abs(q)),0x10151a);
  // Machined rim of each rounded pentagonal opening.
  const petal=(t,k)=>{
   const theta=t*tau,wide=.068-.011*k;
   const y=.161+(.074-.011*k)*Math.cos(theta),z=wide*Math.sin(theta)*(.935+.135*Math.cos(theta));
   const phi=a+Math.PI*.2;
   return [.132+.002*Math.sin(k*Math.PI),y*Math.cos(phi)-z*Math.sin(phi),y*Math.sin(phi)+z*Math.cos(phi)];
  };
  grid(steps(32),[0,.31,1],petal,0xc3ccd3);
  grid(steps(6),[[.014,.129],[.01,.134],[0,.138]],(t,[r,h])=>[h,.052*Math.cos(a)+r*Math.cos(t*tau),.052*Math.sin(a)+r*Math.sin(t*tau)],0x8a8e96);
 }
 return finish();
}


// The GT has a closed, patterned nose panel. The lower opening and
// outer brake ducts sit below it. Lamp strips share the fender curvature.
function gtNose(b,fascia,lamps,far){
 const {grid,rail}=b;
 const across=steps(far?12:28).map(t=>2*t-1),rows=steps(far?6:14).map(t=>2*t-1);
 const nose=(u,v,h)=>fascia(1,u*(.557+.021*v-.044*v**4-.081*Math.max(v,0)**2),.665+v*.143+.009*u*u,h);
 grid(across,rows,(u,v)=>nose(u,v,.014),0x0b1018);
 for(const sign of sides){
  rail(across.map(u=>nose(u,sign,.02)),.009,0x263344);
  rail(rows.map(v=>nose(sign,v,.021)),.009,0x263344);
 }
 if(!far){
  for(let i=-5;i<=5;i++)for(let j=-5;j<=5;j++){
   const c=(j+.5*(i%2))*.177;
   if(Math.abs(c)>.926)continue;
   grid([-.073,-.063,.063,.073],[-.06,.0,.052],(u,v)=>nose(c+u*(1-4*Math.abs(v)),i*.161+v,.016+.003*(1-15*Math.abs(v))),i%2?0x293441:0x394554);
  }
  // Small silver galloping silhouette along the upper third.
  const horse=[[-.079,.014],[-.067,.029],[-.052,.026],[-.049,.033],[-.04,.022],[-.018,.016],[.031,.018],[.045,.014],[.07,.024],[.096,.027],[.066,.011],[.05,.005],[.055,-.005],[.077,-.025],[.05,-.018],[.029,-.007],[.007,-.007],[-.009,-.019],[-.039,-.033],[-.044,-.03],[-.019,-.01],[-.044,-.012],[-.058,-.02],[-.064,-.015],[-.032,.003],[-.049,.014],[-.068,.006]];
  const triangles=T.ShapeUtils.triangulateShape(horse.map(([x,y])=>new T.Vector2(x,y)),[]);
  for(const tri of triangles)grid([0,1],[0,1],(i,j)=>{
   const [x,y]=horse[tri[j?2:i]];return fascia(1,x,.707+y,.039);
  },0xc3d6e5);
 }
 const intake=(u,v,h)=>fascia(1,u*(.569-.058*v-.021*v**6),.336+.069*v+.005*u*u,h);
 grid(across,rows,(u,v)=>intake(u,v,.011),0x080f17);
 for(const s of sides){
  const lens=(t,h,o)=>{
   const span=Math.sin(Math.PI*t)**.56;
   return fascia(1,s*(.432+.538*t+.037*h*span),.792-.014*span+.07*t**2+h*(.009+.05*span),o);
  };
  const along=steps(far?7:24);
  grid(along,rows,(t,v)=>lens(t,v,.026),0x0a131e);
  const duct=(u,v)=>fascia(1,s*(.815+.096*u*(1-.203*v**6)-.03*v),.447+.121*v+.009*u,.015);
  grid(rows,rows,duct,black);
  if(far)continue;
  for(const h of [-1,1])rail(along.map(t=>lens(t,h,.031)),.005,0x495561);
  for(const x of [.365,.611,.777]){
   grid([-.074,-.065,.037,.069],[-.58,.28,.61],(q,v)=>lens(x+q,v,.032),0x5a6673);
   grid([-.058,.043],[-.43,.43],(q,v)=>lens(x+q,v,.036),0x151e29);
   lamps.driving.grid([-.076,-.045],[-.63,.57],(q,v)=>lens(x+q+.015*v,v,.044),white);
  }
  lamps.driving.grid(along,[.45,.68],(t,v)=>lens(.12+t*.782,v,.041),white);
  (s===1?lamps.left:lamps.right).grid([.842,.92],[-.3,.4],(t,h)=>lens(t,h,.046),white);
  grid([.846,.928],[-.34,.41],(t,h)=>lens(t,h,.039),0xeb8a22);
  for(const v of [-.44,.37])rail(rows.map(q=>duct(.91*q,v)),.007,0x323a45);
  rail(rows.map(u=>fascia(1,s*(.751+.153*u),.47,.026)),.012,0x1f2733);
  for(let i=0;i<4;i++){
   const led=s===1?lamps.blue:lamps.red;
   led.grid([0,.035],[-.014,.014],(q,h)=>fascia(1,s*(.152+.043*i+q),.63+h,.038),white);
  }
 }
 if(!far)for(let k=-2;k<=2;k++)rail(across.map(u=>intake(u,k*.337,.015)),.004,0x303b49);
}


// Mach-E grille guard. Stamped steel uprights, sacrificial rubber strips
// and two through-bumper braces on each chassis rail. Keep it in the body
// batch so the guard follows pitch and roll and needs no extra draw calls.
function machEPushBar({box,grid,rail},L,lamps,far){
 const frame=0x222b35,pad=0x0c1016,z=L+.137;
 // The upper tube wraps around each upright. Keep the pony and the
 // projector lenses clear, with the warning heads below the badge.
 rail([[-.36,.852,z-.041],[.36,.852,z-.041]],.023,frame);
 box(0,.536,z-.012,.724,.071,.061,frame);
 box(0,.314,z-.008,.724,.044,.055,frame);
 for(const s of sides){
  const x=s*.368;
  // A continuous rolled section follows the rake of the hood.
  const plate=[[.241,-.029,.014],[.278,-.058,.052],[.372,-.093,.062],
   [.607,-.098,.062],[.813,-.102,.037],[.874,-.098,.002],[.89,-.068,-.036]];
  const section=[[-1,0],[1,0],[1,1],[-1,1],[-1,0]];
  const blade=(a,b,tint,rows)=>grid(section,rows,([u,v],[y,back,face])=>
   [x+u*a,y,z+mix(back,face,v)+b],tint);
  blade(.021,0,frame,plate);
  for(const [y,back,face] of [plate[0],plate[plate.length-1]])
   grid(sides,[back,face],(u,d)=>[x+.021*u,y,z+d],frame);
  for(const y of [.384,.595])box(x,y,L+.003,.052,.054,.162,trim);
  if(far)continue;
  blade(.03,.004,pad,[[.272,.021,.023],[.302,.036,.077],[.375,.05,.089],
   [.61,.05,.089],[.809,.023,.065],[.85,.006,.028],[.86,.006,.008]]);
  // Steel retaining bolts, reinforcing tabs and a ribbed rubber face.
  for(const y of [.384,.595]){
   box(x,y,L+.017,.099,.105,.028,frame);
   for(const k of sides)grid(steps(6),[[.02,.012],[.028,.012],[.03,.01],[.03,0]],
    (t,[d,r])=>[x+k*d,y+r*Math.sin(t*2*Math.PI),z-.003+r*Math.cos(t*2*Math.PI)],0x8693a2);
  }
  for(const d of [-.015,0,.015])
   rail([[x+d,.328,z+.086],[x+d,.376,z+.094],[x+d,.608,z+.094],[x+d,.801,z+.071]],.003,0x242933);
  box(s*.186,.536,z+.025,.178,.055,.024,pad);
  for(let i=0;i<4;i++){
   const cx=s*(.128+i*.039);
   box(cx,.536,z+.038,.034,.033,.006,0x454f5a);
   (s>0?lamps.blue:lamps.red).box(cx,.536,z+.044,.032,.03,.008,white);
  }
 }
}

// Longitudinal dimensions in metres, excluding the bolt-on guards and light bar.
// Ford 2025 PI Utility tech sheet and Mach-E GT fleet guide.
const profiles={
 'dpd-utility':{L:2.525,W:1.002,H:1.763,R:.382,axles:[1.521,-1.504],base:1.128,front:1.147,back:-1.998,roofFront:.385,roofBack:-1.938},
 'dpd-mach-e':{L:2.371,W:.941,H:1.608,R:.365,axles:[1.479,-1.506],base:1.055,front:1.138,back:-1.984,roofFront:.285,roofBack:-1.03}
};
export function detroitPoliceCar(kind,playable=false){
 const suv=kind==='dpd-utility',ev=kind==='dpd-mach-e';
 const root=new T.Group();
 root.name=suv?'Detroit Police • Interceptor Utility 235026':'Detroit Police • Mustang Mach-E GT 313';
 const {L,W,H,R,axles,base,front,back,roofFront,roofBack}=profiles[kind];
 root.userData.wheelbase=axles[0]-axles[1];
 const paint=new T.MeshStandardMaterial({map:policeLivery(kind),vertexColors:true,side:T.DoubleSide,roughness:.247,metalness:.32});
 const windows=batch(),privacy=batch();
 // Unit 313 shares its painted shell, glass and hardware with the traffic car.
 // Split the interactive panels only for the driver-controlled version.
 const player=playable&&ev,jamb=-.07,hinge=.93;
 const doorSkin=player&&batch(),doorGlass=player&&batch(),mirrorLed=player&&batch(),reverse=player&&batch();
 const lamps={blue:batch(),red:batch(),driving:batch(),brake:batch(),left:batch(),right:batch()};
 function coachwork(far){
  const b=batch(),{grid,box,rail}=b;
  const bell=(x,w)=>Math.exp(-((x/w)**2)),ramp=(x,a,b)=>T.MathUtils.smoothstep(x,a,b);
  const arch=R+(suv?.048:.036),end=L-.33;
  const belt=z=>base-(suv?.022:.036)*z
   +(suv?.009:.071)*bell(z-axles[1],.51)+(ev?.012:.02)*bell(z-axles[0],.41)
   -(suv?.053:.169)*ramp(z,front+.199,L+.04)-(ev?.058:.061)*ramp(-z,1.65,L+.17);
  const well=z=>Math.min(...axles.map(a=>Math.abs(z-a)));
  function panel(z,y){
   const h=belt(z)-y,d=well(z);
   const radius=Math.hypot(d,Math.max(0,y-R));
   return W-.026-.008*(z/end)**4-.053*(Math.max(0,.591-y)/.44)**2
    +.028*bell(d,.48)+.019*bell(radius-arch-.025,.051)
    -(ev?.031:.011)*bell(y-.574-.024*z,.151)+ (ev?.018*bell(h-.204,.046):0)+.013*bell(h-.091,.044)-(ev?.063:.047)*bell(h,.059)
    -.009*bell(y-.35,.033)-.043*ramp(Math.abs(z),end-.35,end+.135);
  }
  // Roll the end sections into the fenders, then round under the sill.
  const setback=u=>.109*u*u+.038*u**4+.142*u**10+.041*u**24;
  const roll=(y,d)=>(ev&&d>0?.064*ramp(y,.513,1.021):0)+.062*bell(y-.2,.099)+.038*bell(y-belt(d*end),.093)-.022*bell(y-.478,.065);
  const point=(s,z,y,offset=0)=>[s*(panel(z,y)+offset),y,z-Math.sign(z)*roll(y,Math.sign(z))*ramp(Math.abs(z),end-.28,end)];
  const endPoint=(d,u,y,offset=0)=>[u*panel(d*end,y),y,d*(L-setback(u)-roll(y,d)+offset)];
  const sill=.203;
  function lower(z){
   const d=well(z);
   return d<=arch+1e-6?R+Math.sqrt(Math.max(0,arch**2-d**2)):sill+.017*ramp(Math.abs(z),1.85,end);
  }
  const zs=[-end,end,back,front,0,...steps(far?14:54).map(t=>end*(t*2-1))];
  for(const z of axles){
   zs.push(z-arch-.009,z+arch+.009);
   for(const t of steps(far?8:24))zs.push(z+arch*Math.cos(Math.PI*t));
  }
  if(player)zs.push(jamb,hinge);
  const slices=[...new Set(zs)].sort((a,b)=>a-b);
  const levels=far?[0,.45,.82,.94,1]:[0,.025,.08,.149,.19,.28,.4,.5,.61,.69,.76,.82,.864,.897,.922,.945,.969,.988,1];
  for(const s of sides){
   const skin=(parts,range,rows)=>parts.grid(range,rows,(z,t)=>{
    const y=mix(lower(z),belt(z),t);
    return [...point(s,z,y),...uv(clamp(512-509*s*z/L,3,1021),(s<0?256:0)+clamp((1.2-y)*212,2,253))];
   },0xffffff);
   if(player&&s===1){
    // Keep the rocker and both fenders fixed. Use the exact same samples
    // and atlas coordinates on the two sides of each door cut.
    const span=slices.filter(z=>z>=jamb&&z<=hinge),cut=.149;
    const bottom=z=>mix(lower(z),belt(z),cut);
    skin(b,slices.filter(z=>z<=jamb),levels);
    skin(b,slices.filter(z=>z>=hinge),levels);
    skin(b,span,levels.filter(t=>t<=cut));
    skin(doorSkin,span,levels.filter(t=>t>=cut));
    for(const z of [jamb,hinge]){
     doorSkin.grid([0,1],levels.filter(t=>t>=cut),(u,t)=>{
      const y=mix(lower(z),belt(z),t);
      return [mix(.815,panel(z,y),u),y,z];
     },trim);
     rail([[.823,bottom(z),z],[.823,belt(z),z]],.019,black);
    }
    for(const yAt of [bottom,belt])doorSkin.grid(span,[0,1],(z,u)=>{
     const y=yAt(z);
     return [mix(.815,panel(z,y),u),y,z];
    },trim);
    box(.803,.328,(hinge+jamb)/2,.128,.038,hinge-jamb,trim);
   }else skin(b,slices,levels);
   for(const z of axles){
    const arc=steps(far?10:32);
    const lip=(t,r,h)=>point(s,z+r*Math.cos(t*Math.PI),R+Math.sin(t*Math.PI)*r,h);
    grid(arc,[0,1],(t,f)=>lip(t,arch,-.26*f),0x0e1014);
    grid(arc,[0,1],(t,f)=>[s*(W-.271),R+arch*f*Math.sin(t*Math.PI),z+arch*f*Math.cos(t*Math.PI)],0x08090d);
    if(far)grid(steps(16),[0,1],(t,f)=>[s*(W-.036),R+R*f*Math.cos(t*Math.PI*2),z+R*f*Math.sin(t*Math.PI*2)],black);
    {
     grid(arc,[0,.18,.68,1],(t,k)=>lip(t,arch+k*(suv?.05:.049),.007+.009*Math.sin(k*Math.PI)),ev?white:0x1e242b);
    }
   }
   const runner=(t,y)=>point(s,mix(axles[1]+arch+.009,axles[0]-arch-.009,t),y,.014);
   grid(steps(18),[.155,.192,.237,suv?.336:.323],(t,y)=>runner(t,y+(ev&&y>.3?.055*Math.sin(Math.PI*t)-.047:0)),0x161c25);
   if(!far)rail(steps(12).map(t=>runner(t,suv?.286:.274)),.007,chrome);
  }
  box(0,.326,0,1.27,.225,2*end,black);
  const cross=steps(far?14:40).map(t=>2*t-1);
  const crown=(t,z)=>.039*(1-t*t)+.029*(1-t**12)+(ev?.033:.014)*bell(Math.abs(t)-.652,ev?.17:.074)*ramp(z,front,front+.261)*(ev?1-ramp(z,end-.297,end):1);
  const deck=(t,z)=>{
   const d=Math.sign(z),f=ramp(Math.abs(z),end-.28,end);
   return [t*panel(z,belt(z)),belt(z)+crown(t,z),z+d*f*(.33-setback(t)-roll(belt(z),d))];
  };
  for(const d of sides){
   const from=d<0?back:front;
   const face=slices.filter(z=>d*z>=d*from);
   grid(cross,face,deck,white);
   if(!far&&d===1){
    const hood=(t,f)=>{const p=deck(t*(.642+.075*f),mix(front,end,f));p[1]+=.005;return p};
    for(const s of sides)rail(steps(22).map(f=>hood(s,f)),.004,0x536479);

   }
   grid(cross,levels,(u,f)=>{
    const y=mix(lower(d*end),belt(d*end),f);
    const p=endPoint(d,u,y);p[1]+=crown(u,d*end)*f**4;return p;
   },white);
   const skirt=[.175,.196,.226,.263,suv?.337:d===1?.229:.345];
   grid(cross,skirt,(u,y)=>endPoint(d,u,y,.01),0x222a32);
   for(const s of sides){
    const distance=end-arch-Math.abs(axles[d<0?1:0])-.009;
    grid(steps(10),skirt,(t,y)=>{
     const p=point(s,d*(end-t*distance),y,.004+.004*t);p[2]+=d*.012*(1-t);return p;
    },0x20262e);
   }
  }
  // A bowed windshield, an arched cant rail and a tucked-in roof edge.
  function windowPoint(t,z,f){
   const a=(z-back)/(front-back),top=mix(roofBack,roofFront,a);
   const edge=deck(t,z);
   const y=H-.042*t*t-.024*t**12-(a<.5?(suv?.039:.077):.063)*Math.abs(2*a-1)**2.35;
   const sweep=.108*(1-t*t)*(2*a-1);
   return [mix(edge[0],t*(W-(suv?.235:.207)+.042*Math.sin(Math.PI*a)),f)+.034*t*Math.sin(f*Math.PI),
    mix(edge[1],y,f)+.049*Math.sin(Math.PI*f),
    mix(edge[2],top,f)+sweep*f+.022*(2*a-1)*Math.sin(f*Math.PI)];
  }

  const rows=steps(far?3:18);
  for(const z of [front,back]){
   const pane=far?b:z===front?windows:privacy;
   pane.grid(cross,rows,(t,f)=>windowPoint(t,z,f),far?glass:0xffffff);
   if(far)continue;
   for(const f of [.017,.97])rail(cross.filter((_,i)=>i%2===0).map(t=>windowPoint(t,z,f)),.023,black);
   for(const t of sides)rail(rows.map(f=>windowPoint(t,z,f)),.032,black);
   if(z===front){
    for(const s of sides){
     rail(steps(7).map(t=>windowPoint(.41*s-.31+.68*t,z,.071+.04*t)),.009,black);
     rail([windowPoint(.41*s+.37,z,.019),windowPoint(.41*s,z,.09)],.009,black);
    }
   }else{
    for(let i=1;i<9;i++)rail(cross.filter((_,i)=>i%2===0).map(t=>windowPoint(t*.93,z,.08+i*.094)),.0019,trim);
   }
  }
  grid(cross,steps(far?7:21),(t,f)=>windowPoint(t,mix(back,front,f),1),ev?0x10141b:white);
  for(const s of sides){
   const win=(z,f,extra=0)=>{
    const p=windowPoint(s,z,f);p[0]+=s*extra;return p;
   };
   if(far)grid(steps(5),rows,(t,f)=>win(mix(back,front,t),f),glass);
   else{
    const split=f=>mix(jamb,-.14,f);
    const sideGlass=(glassBatch,start,end)=>glassBatch.grid(steps(24),rows,(t,f)=>{
     const min=mix(back,roofBack,f),max=mix(front,roofFront,f);
     const z=mix(start?split(f):min,end?split(f):max,t);
     return win(mix(back,front,(z-min)/(max-min)),f);
    },0xffffff);
    sideGlass(privacy,false,true);
    if(player&&s===1){
     // The fixed quarter light meets the A-pillar. Rotate only the glass
     // and seals behind the hinge, with the mirror and the outer skin.
     const guide=(z,f,extra=0)=>{
      const min=mix(back,roofBack,f),max=mix(front,roofFront,f);
      return win(mix(back,front,(z-min)/(max-min)),f,extra);
     };
     const leading=f=>mix(hinge,roofFront-.069,f);
     const frontEdge=f=>mix(front,roofFront,f);
     doorGlass.grid(steps(20),rows,(t,f)=>guide(mix(split(f),leading(f),t),f),white);
     windows.grid(steps(4),rows,(t,f)=>guide(mix(leading(f),frontEdge(f),t),f),white);
     for(const edge of [leading,split])doorSkin.rail(rows.map(f=>guide(edge(f),f,.008)),.013,black);
     for(const f of [.03,.963]){
      const r=ev&&f>.8?.029:.018,color=f>.8?white:black;
      rail(steps(26).map(t=>guide(mix(mix(back,roofBack,f),split(f),t),f,.008)),r,color);
      doorSkin.rail(steps(15).map(t=>guide(mix(split(f),leading(f),t),f,.008)),r,color);
      rail(steps(3).map(t=>guide(mix(leading(f),frontEdge(f),t),f,.008)),r,color);
     }
     doorSkin.rail(steps(6).map(t=>point(s,jamb+.019+.093*t,belt(jamb)-.02,.012+.018*Math.sin(t*Math.PI))),.009,black);
    }else sideGlass(windows,true,false);
   }
   if(far)continue;
   const pillar=(a,b,topA,topB,color)=>grid([0,1],rows,(t,f)=>{
    const u=mix(mix(a,b,t),mix(topA,topB,t),f);
    const depth=mix(back,roofBack,f),end=mix(front,roofFront,f);
    return win(mix(back,front,clamp((u-depth)/(end-depth),0,1)),f,.012);
   },color);
   pillar(-.132,-.015,-.195,-.083,black);
   rail(rows.map(f=>win(mix(back,front,(mix(-.07,-.14,f)-mix(back,roofBack,f))/mix(front-back,roofFront-roofBack,f)),f,-.026)),.044,black);
   pillar(front-.095,front,roofFront-.069,roofFront,suv?black:white);
   if(suv){
    pillar(-1.29,-1.17,-1.35,-1.22,white);
    pillar(back,back+.13,roofBack,roofBack+.12,black);
   }else{
    grid(steps(12),rows,(t,f)=>{
     const start=mix(back,roofBack,f),end=mix(front,roofFront,f);
     const width=.187+.729*(1-ramp(f,-.06,.476))-.064*f;
     return win(mix(back,front,width*t/(end-start)),f,.018);
    },white);
   }
   if(!player||s!==1)for(const f of [.03,.963])rail(steps(44).map(t=>win(mix(back,front,t),f,.008)),ev&&f>.8?.029:.018,!suv&&f>.8?white:black);
   // Body color around the latch recess, with a separate pull and shadow line.
   if(ev&&!far){
    // Rolled charging flap on the driver side and release buttons on the pillars.
    if(s===1)rail(steps(32).map(t=>{
     const sign=q=>Math.sign(q)*Math.abs(q)**.54;
     const y=.902+.091*sign(Math.sin(t*2*Math.PI));
     return point(s,1.254+.118*sign(Math.cos(t*2*Math.PI)),y,.006);
    }),.003,0x3c4756);
    for(const z of [-.118]){
     const zz=mix(back,front,(z-mix(back,roofBack,.12))/mix(front-back,roofFront-roofBack,.12));
     const p=win(zz,.12,.02);
     grid(steps(12),[0,1],(a,r)=>[p[0],p[1]+.017*r*Math.cos(a*Math.PI*2),p[2]+.017*r*Math.sin(a*Math.PI*2)],black);
    }
    // A separate caliper stays stationary inside the spinning GT wheel.
    for(const z of axles){
     grid(steps(12),[.127,.144,.181,.193],(t,r)=>{
      const a=(z>0?-1:1)*1.28+.83*(t-.5);
      return [s*(W-.067+.005*Math.sin(Math.PI*t)),R+r*Math.cos(a),z+r*Math.sin(a)];
     },0xb12023);
    }
   }

   if(!ev)for(const z of [.096,-.91]){
    const y=belt(z)-.114;
    const pad=(u,v,deep)=>point(s,z+.104*u,y+.022*v,deep);
    grid(steps(16),[0,1],(t,r)=>pad(r*Math.cos(t*2*Math.PI),1.3*r*Math.sin(t*2*Math.PI),.006),0x18232f);
    grid(steps(12),steps(6),(t,k)=>pad(2*t-1,.42*Math.sin(k*Math.PI*2),.009+.026*Math.sin(t*Math.PI)+.01*Math.cos(k*Math.PI*2)),chrome);
   }
   const housing=player&&s===1?doorSkin:b;
   housing.rail([[s*(W-.117),base-.012,.829],[s*(W+.035),base+.079,.83]],.033,black);
   housing.grid(steps(18),steps(10),(a,t)=>{
    const r=Math.sin(t*Math.PI);
    return [s*(W+.029+.121*Math.cos(a*2*Math.PI)*r),base+.086+.067*Math.cos(t*Math.PI),.843+.091*Math.sin(a*2*Math.PI)*r];
   },black);
   housing.grid(steps(18),[0,1],(a,t)=>[s*(W+.033+.102*t*Math.cos(a*2*Math.PI)),base+.082+.056*t*Math.sin(a*2*Math.PI),.789-.023*(1-t*t)],chrome);
   if(player)(s===1?mirrorLed:lamps.red).grid(steps(12),[-.009,.009],(t,h)=>{
    const a=.34+t*1.26;
    return [s*(W+.029+.123*Math.cos(a)),base+.086+h,.843+.093*Math.sin(a)];
   },white);
   if(suv)rail([[s*.68,H-.09,-1.94],[s*.68,H+.012,-1.73],[s*.68,H+.032,.042],[s*.68,H-.09,.307]],.021,trim);
  }
  // Project every aperture and lens onto the same wrapped fascia as the paint.
  const fascia=(d,u,y,depth=0)=>{
   const p=endPoint(d,u,y,depth);
   const f=clamp((y-.22)/(belt(d*end)-.22),0,1);
   p[2]+=d*((ev&&d>0?.039:.012)*f**4);return p;
  };
  const head=suv?.949:.793,tail=suv?.967:.966;
  const throat=.537,gh=.174,mid=head-.069;
  const screen=(u,v,h)=>fascia(1,u*(throat+.038*v-.067*v**6),mid+v*gh+.012*u*u,h);
  const rowsFace=steps(far?4:14).map(t=>2*t-1);
  if(ev){
   gtNose(b,fascia,lamps,far);
   machEPushBar(b,L,lamps,far);
  }
  else{
  grid(cross,rowsFace,(u,v)=>screen(u,v,.014),0x090f14);
  for(const sign of sides){
   rail(cross.map(u=>screen(u,sign,.019)),.012,0x707c84);
   rail(rowsFace.map(v=>screen(sign,v,.019)),.012,trim);
  }
  const intake=(u,v)=>fascia(1,u*(.65-v*.039-.029*v**6),.391+v*.067+.018*u*u,.012);
  grid(cross,rowsFace,intake,0x0b1017);
  if(!far){
   for(const v of [-.66,-.22,.22,.66])rail(rowsFace.map(u=>intake(u,v)),.007,0x4e5965);
   if(!ev){
    for(let i=-4;i<=4;i++)rail(rowsFace.map(u=>screen(u,i*.191,.02)),.005,0x434e5b);
    for(let i=-12;i<=12;i++)rail(rowsFace.map(v=>screen(i/13,v,.019)),.004,trim);
   }
    for(const [w,h,o,col] of [[.114,.044,.035,chrome],[.102,.037,.039,0x114783]])
     grid(steps(32),[0,1],(t,r)=>fascia(1,w*r*Math.cos(Math.PI*2*t),mid+h*r*Math.sin(Math.PI*2*t),o),col);
  }
  }
  for(const s of sides){
   const headlight=(t,v,o)=>fascia(1,s*mix(throat-.02+v*.029,.976-.039*v**4,t),
    head+t*t*(.03)+v*(.079)*(1-.27*t*t)-.013*Math.sin(Math.PI*t),o);
   if(suv)grid(rowsFace.map(t=>.5+.5*t),rowsFace,(t,v)=>headlight(t,v,.018),0x101720);
   const lens=(x,y,rad,col,h,aspect=1,dir=1)=>grid(steps(22),[0,.78,1],(t,r)=>
    fascia(dir,s*(x+rad*r*Math.cos(t*Math.PI*2)*aspect),y+rad*r*Math.sin(t*Math.PI*2),h+.004*(1-r)),col);
   const lamp=(u,v,h)=>fascia(-1,s*mix(suv?.618:.311,.993-.047*v**4,u),
    tail+(suv?.024:.039)*u+v*(suv?.135:.089)*(.67+.39*Math.sin(Math.PI*u)),h);
   grid(steps(far?6:18),rowsFace,(u,v)=>lamp(u,v,.015),0x320f18);
   if(!far){
    const turn=s===1?lamps.left:lamps.right;
    if(suv){
    for(const [x,y,r]of [[throat+.088,head-.003,.049],[throat+.223,head-.001,.041]]){
     lens(x,y,r,chrome,.025);lens(x,y,r*.86,0x26313f,.031);
     lens(x,y,r*.7,0x8096a6,.036);lens(x,y,r*.57,0x233443,.041);
     lens(x,y+.006,.012,white,.046);
    }
    for(const h of [-.94,.95])rail(steps(20).map(t=>headlight(t,h,.026)),.005,chrome);
    lamps.driving.grid(steps(20),[.54,.79],(t,h)=>headlight(t,h,.048),white);
    lamps.driving.grid(steps(18),[0,1],(a,r)=>fascia(1,s*(throat+.088+.022*r*Math.cos(2*Math.PI*a)),head+.022*r*Math.sin(2*Math.PI*a),.049),white);
    turn.grid([.727,.78],[-.61,.43],(t,h)=>headlight(t,h,.029),white);
    grid([.714,.795],[-.64,.46],(t,h)=>headlight(t,h,.025),0xff9629);
    }
    if(ev){
     if(player)turn.sweep=[];
     for(let j=0;j<3;j++){
      const stripe=(u,v,h)=>lamp(.393+.174*j+.088*u+.056*v,.88*v,h);
      grid([0,1],rowsFace,(u,v)=>stripe(u,v,.023),0x9f1527);
      grid([.18,.83],[-.83,-.68,-.06],(u,v)=>stripe(u,v,.035),0x9bafc0);
      lamps.brake.grid([.16,.86],[-.04,.8],(u,v)=>stripe(u,v,.033),white);
      if(player){
       // Existing three lenses, indexed from the inner blade out. The
       // front indicator is always included in every draw range.
       reverse.grid([.2,.8],[-.83,-.57],(u,v)=>stripe(u,v,.039),white);
       turn.grid([.16,.86],[-.53,-.07,.8],(u,v)=>stripe(u,v,.041),white);
       turn.sweep.push(turn.count);
      }
     }
    }else if(suv){
     for(const v of [-.6,.26,.69])lamps.brake.grid(steps(14),[v,v+.19],(u,h)=>lamp(u,h,.029),white);
    }
    if(!player)turn.grid([.68,.83],[-.47,-.24],(u,v)=>lamp(u,v,.037),white);
    if(suv){
    const fog=(u,v)=>fascia(1,s*(.77+.128*u*(1-.23*v**4)),.429+.095*v+.025*u,.013);
    grid(rowsFace,rowsFace,fog,0x151b22);
    rail(rowsFace.map(u=>fog(u,-.847)),.008,chrome);
    for(const v of [-.37,.16,.64])rail(rowsFace.map(u=>fog(.8*u,v)),.006,0x5b6874);
    }
   }
  }
  const panelRear=(u,v,k)=>fascia(-1,u*(suv?.60:.324),tail+.089*v,k);
  grid(cross,[-1,1],(u,v)=>panelRear(u,v,.013),white);
  grid(cross,[0,1],(u,v)=>[...panelRear(-u*.835,1-2*v,.024),...uv(mix(522,1013,.5+.5*u),mix(522,624,v))],0xffffff);
  const plateY=suv?.652:.546;
  box(0,plateY,-L-.012,.347,.188,.044,black);
  grid([0,1],[0,1],(u,v)=>[(.5-u)*.32,plateY+(.5-v)*.162,-L-.039,...uv(526+218*u,646+107*v)],0xffffff);
  if(!far){
   for(const s of sides){
    rail(steps(18).map(t=>fascia(-1,s*(.357+.213*t*t),mix(plateY-.152,tail+.114,t),.012)),.005,trim);
    if(!ev){
     grid(steps(28),[[.061,.031],[.056,.037],[.044,.036],[.042,.014]],(t,[r,k])=>
      fascia(-1,s*(.643+r*1.45*Math.cos(t*Math.PI*2)),.268+r*.69*Math.sin(t*Math.PI*2),k),chrome);
     grid(steps(20),[0,1],(t,r)=>fascia(-1,s*(.643+r*.063*Math.cos(t*Math.PI*2)),.268+r*.032*Math.sin(t*Math.PI*2),.018),black);
    }
   }
   rail(cross.map(u=>fascia(-1,.86*u,.386+.015*u*u,.018)),.009,chrome);
   if(suv)rail([windowPoint(-.51,back,.092),windowPoint(0,back,.053),windowPoint(.16,back,.043)],.012,black);
  }
  {
   grid(cross,[0,.08,.9,1],(u,q)=>{
    const p=windowPoint(u,back,1);p[1]+=.01+.033*Math.sin(q*Math.PI)-.023*q;p[2]-=.164*q;return p;
   },black);
  }
   if(ev){
    // Dark upper extension over the backlight and a high brake strip.
    grid(cross,[0,.24,.94,1],(u,k)=>{
     const p=windowPoint(.999*u,back,1);
     p[1]+=.028-.053*k+.019*Math.sin(k*Math.PI);
     p[2]-=.353*k*(1-.53*u*u);return p;
    },0x131921);
    if(!far)lamps.brake.grid(steps(18),[0,1],(t,k)=>{
     const u=.92*t-.46,p=windowPoint(u,back,1);
     p[1]-=.024-.011*k;p[2]-=.354*(1-.53*u*u);return p;
    },white);
    for(const s of sides){
     grid(steps(14),[0,.2,.8,1],(t,k)=>{
      const y=tail+.021+k*.033-.019*t;
      return point(s,-end+t*.146*(1-.48*k),y,.007);
     },0x260e16);
     grid(steps(19),[0,1],(t,v)=>fascia(-1,s*(.53+.389*t),.388+.018*v+.015*t,.012),0xa12332);
     grid(steps(8),[0,1],(t,v)=>point(s,end-.065+.023*v,.307+.141*t,.009),0xec8828);
    }
    grid(cross,[.18,.24,.31,.35],(u,y)=>fascia(-1,u*(.976-.15*ramp(y,.24,.35)),y,.021),0x191e24);
   }
  if(ev&&!far){
   const fin=windowPoint(0,mix(back,front,.167),1);
   grid(steps(12),[0,.24,.86,1],(a,k)=>[.039*(1-k)*Math.cos(a*Math.PI*2),fin[1]-.019+.101*k,
    fin[2]-.067*k+.113*(1-k)*Math.sin(a*Math.PI*2)],0x131723);
   rail(steps(16).map(i=>windowPoint(-.514+i*.585,back,.114+.023*i)),.01,black);
   const spoiler=(t,h)=>{
    const p=windowPoint(.93*t,back,1);
    p[1]+=.016-.041*h;p[2]-=.348*(1-.53*t*t);return p;
   };
   grid(cross,[0,1],spoiler,0x0c1017);
   grid(cross,[0,.63,1],(u,k)=>fascia(-1,u*(.755-.112*k),.635+.052*k+.059*u*u,.006+.025*k),white);
   grid(cross,[0,1],(u,k)=>fascia(-1,u*.725,.841+.01*k+.018*u*u,.015),0x51575d);
  }
  const bar=H+.072;
  for(const s of sides){
   box(.449*s,H+.023,-.28,.091,.095,.132,black);
   box(.314*s,bar,-.28,.616,.059,.231,s===1?0x154880:0x952532);
   if(!far){
    for(let i=0;i<6;i++)box(s*(.025+i*.112),bar,-.28,.009,.064,.232,chrome);
    const led=s===1?lamps.blue:lamps.red;
    for(let i=0;i<5;i++)led.box(s*(.081+.112*i),bar,-.28,.098,.046,.235,white);
    led.box(.617*s,bar,-.28,.023,.049,.207,white);
    if(suv)led.box(.243*s,head-.017,L+.171,.162,.038,.029,white);
   }
   if(!ev){
    const guard=1.003;
    rail([[s*.374,.234,L+.128],[s*.372,.32,L+.163],[s*.349,guard-.047,L+.138],[s*.327,guard,L+.082],[s*.317,guard-.013,L+.019]],.038,black);
    for(const y of [.385,.599])box(s*.37,y,L+.046,.053,.047,.193,trim);
   }
  }
  for(const k of [-1,1])box(0,bar+k*.035,-.28,1.244,.012,.235,k<0?black:chrome);
  if(!ev)for(const y of [.302,.537,head-.017])box(0,y,L+.136,.727,.05,.054,black);
  if(!far&&suv)rail([[.314,H-.046,-.788],[.344,H+.183,-.944]],.006,black);
  return b.finish();
 }

 const near=coachwork(false);
 const far=player?undefined:coachwork(true);
 const cabin=patrolCabin(batch(),batch(),suv,base,H,player?batch:null,ev);
 function glazing(parts,opacity){
  const mesh=new T.Mesh(parts.finish(),new T.MeshStandardMaterial({color:0x263e57,roughness:.135,metalness:.24,
   side:T.DoubleSide,transparent:true,opacity,depthWrite:false}));
  mesh.name='Tinted safety glass';root.add(mesh);return mesh;
 }
 const clear=glazing(windows,.39),tinted=glazing(privacy,.853);
 root.add(cabin.shell,cabin.mesh);
 const exterior=new T.Mesh(near,paint);
 exterior.name=kind+' body';exterior.receiveShadow=true;
 const contact=shadowFor(new T.Vector4(R,...axles,1));
 root.add(exterior,contact);
 const wheels=[],wheel=suv?utilityWheel(R):gtWheel(R);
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
  left.userData.sweep=lamps.left.sweep;
  right.userData.sweep=lamps.right.sweep;
  const door=new T.Group();door.position.set(.875,.83,hinge);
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
  clear.material.opacity=.655+.1*night;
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
 function dispose(){
  // Release only the resources owned by this unit. Traffic beams and
  // contact shadows use shared geometry and materials.
  const materials=new Set(),geometry=new Set([near,far]);
  for(const mesh of [clear,tinted,cabin.shell,cabin.mesh,exterior,...wheels,blue,red,fronts,tails,left,right]){
   materials.add(mesh.material);geometry.add(mesh.geometry);
  }
  for(const g of geometry)g.dispose();
  for(const m of materials){m.map?.dispose();m.dispose()}
 }
 const car={root,exterior,update,dispose};
 return car;
}
