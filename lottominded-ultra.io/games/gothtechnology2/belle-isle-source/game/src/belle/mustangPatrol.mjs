// Distinct two-door fastback. Axle centres, the long front door, glazing
// and the interior all reference the same dimensions in local metres.
export const fastback={
 length:2.399,width:.961,height:1.394,radius:.346,
 axles:[1.385,-1.335],jamb:-.486,hinge:.804,
 front:.898,back:-1.971,roofFront:.102,roofBack:-.783,base:.981,
 mirror:.614,bar:1.488,
};
const sides=[-1,1],black=0x0c131e,trim=0x252f3c,steel=0x75818c,alloy=0xb4c4d4,chrome=0xe2e8f2,white=0xffffff;
const steps=n=>Array.from({length:n+1},(_,i)=>i/n);
const tau=2*Math.PI,lerp=(a,b,t)=>a+(b-a)*t;

// Low profile tires, staggered tread grooves and a split five-spoke alloy.
export function pursuitWheel(b){
 const R=fastback.radius;
 const round=(section,tint,count=48)=>b.grid(steps(count),section,(u,[r,x])=>[x,r*Math.cos(u*tau),r*Math.sin(u*tau)],tint);
 round([[0,-.106],[.312,-.123],[.334,-.113],[R,-.093],[R,-.056],[R-.006,-.05],[R,-.045],
  [R,.008],[R-.007,.014],[R,.02],[R,.06],[R-.006,.066],[R,.072],[R,.097],[.332,.114],
  [.3,.124],[.26,.121],[.256,.110],[.246,.112],[.241,.107],[.241,-.09]],0x15191f);
 round([[.321,.118],[.315,.12]],0x30363d);
 round([[.259,.109],[.254,.119],[.241,.114],[.233,.108],[.222,.082],[.222,-.067]],trim);
 round([[.25,.12],[.242,.119]],alloy);
 round([[.056,.053],[.185,.053],[.185,.036]],steel);
 round([[.153,.054],[.155,.054]],alloy);
 round([[0,.119],[.034,.12],[.044,.114],[.076,.108],[.092,.078],[.073,.043]],trim);
 round([[.033,.121],[.038,.12]],chrome);
 for(let i=0;i<5;i++){
  const a=i*tau/5;
  b.box(.119,Math.cos(a)*.052,Math.sin(a)*.052,.015,.016,.016,alloy);
  for(const s of sides){
   const spoke=(u,v,x)=>{
    const r=lerp(.065,.238,u),angle=a+.045*u+s*(.055+.14*u)+v*.019/r;
    return [x-.018*Math.sin(Math.PI*u),r*Math.cos(angle),r*Math.sin(angle)];
   };
   b.grid(steps(5),[-1,1],(u,v)=>spoke(u,v,.115),steel);
   b.grid(steps(5),[-.73,.73],(u,v)=>spoke(u,v,.116),alloy);
   for(const edge of sides)b.grid(steps(5),[.08,.115],(u,d)=>spoke(u,edge,d),trim);
  }
 }
 for(let i=0;i<28;i++){
  const a=i*tau/28;
  b.grid(steps(6),[0,.004],(u,r)=>[.054,.167*Math.cos(a)+r*Math.cos(tau*u),.167*Math.sin(a)+r*Math.sin(tau*u)],black);
 }
 return b.finish();
}

export function fastbackDetails(b,lamps,reverse,mirrorLed,deck,panel,uv){
 const {box,grid,rail}=b;
 const {length:L,height:H,front,bar,base,mirror}=fastback;
 const nose=L+.04;
 // Hexagonal grille surround, mesh, lower splitter and twin intakes.
 const cross=steps(24).map(t=>t*2-1);
 const grille=(t,f,d=0)=>[t*(.415+.104*f),.45+.318*f+.012*(1-t*t),nose-.034*t*t+d];
 grid(cross,[0,1],(t,f)=>grille(t,f),black);
 for(const f of [0,1])rail(cross.map(t=>grille(t,f,.005)),.012,steel);
 for(const s of sides)rail([grille(s,0),grille(s,1)],.013,trim);
 for(let i=0;i<13;i++)rail([grille(-1,i/13,.003),grille(0,i/13,.003),grille(1,i/13,.003)],.004,trim);
 for(let i=-15;i<=15;i++)rail([grille(i/16,0,.004),grille(i/16,1,.004)],.003,trim);
 // Small GT badge in the grille.
 const badge=path=>rail(path.map(([x,y])=>[x,.62+y,nose+.018]),.008,chrome);
 badge([[-.014,.036],[-.071,.036],[-.083,.018],[-.083,-.019],[-.071,-.035],[-.014,-.035],[-.014,-.003],[-.043,-.003]]);
 badge([[.007,.036],[.089,.036]]);badge([[.049,.036],[.049,-.035]]);
 grid(cross,[[.21,.11],[.242,.116],[.267,.085]],(t,[y,d])=>[.819*t,y,L+d-.115*Math.pow(t,4)],black);
 box(0,.353,L+.017,1.034,.153,.061,black);
 for(let i=-3;i<=3;i++)box(i*.128,.352,L+.052,.013,.13,.013,trim);
 // Recessed rear panel, plate, lip spoiler and under-bumper diffuser.
 box(0,.807,-L-.014,1.589,.262,.031,black);
 box(0,.499,-L-.022,.414,.209,.043,black);
 const decal=(y,w,h,x1,y1,x2,y2)=>grid([0,1],[0,1],(u,v)=>[(.5-u)*w,y+(.5-v)*h,-L-.05,...uv(lerp(x1,x2,u),lerp(y1,y2,v))],white);
 decal(.804,.682,.147,522,522,1013,624);decal(.499,.327,.168,526,646,744,753);
 grid(cross,[0,1],(t,f)=>[.824*t,1.039-.047*t*t+.039*f,-L+.143-.206*f+.072*t*t],black);
 rail(cross.map(t=>[.821*t,1.078-.047*t*t,-L-.063+.072*t*t]),.013,trim);
 box(0,.256,-L-.003,1.514,.117,.116,black);
 for(let i=-3;i<=3;i++)box(i*.112,.226,-L-.069,.016,.091,.061,trim);
 lamps.brake.box(0,.976,-L-.012,.48,.018,.018,white);
 reverse.box(0,.321,-L-.039,.241,.028,.017,white);
 // Slim roof bar follows the lower roof crown.
 box(0,bar-.026,-.313,1.085,.022,.218,black);
 box(0,bar+.037,-.313,1.086,.014,.203,trim);
 rail([[.321,H-.018,-.632],[.323,H+.21,-.719]],.007,black);
 for(const s of sides){
  const led=s>0?lamps.blue:lamps.red,signal=s>0?lamps.left:lamps.right;
  box(s*.36,H+.035,-.313,.086,.112,.084,black);
  box(s*.271,bar,-.313,.537,.048,.176,s>0?0x0b3383:0x790d21);
  for(let i=0;i<5;i++)led.box(s*(.066+.106*i),bar+.003,-.313,.092,.042,.197,white);
  led.box(s*.54,bar,-.313,.018,.038,.182,white);
  led.box(s*.286,.633,nose+.016,.123,.032,.019,white);
  (s===1?mirrorLed:led).box(s*1.062,base+.119,mirror+.093,.112,.022,.014,white);
  // Wrap the bumper lip, intake chamfer and rear valance into the haunches.
  for(const d of sides){
   const wrap=(t,h,dx=0)=>{
    const z=d*(L-t*.51),y=h+.032*Math.sin(Math.PI*t);
    return [s*(panel(z,y)+.009+dx),y,z];
   };
   grid(steps(16),[.187,.231],(t,h)=>wrap(t,h),trim);
   rail(steps(17).map(t=>wrap(t,.24,.004)),.004,steel);
   rail(steps(17).map(t=>wrap(t,.595-.089*t,.003)),.004,trim);
  }
  rail([[s*.51,.551,L+.016],[s*.596,.575,L+.028],[s*.769,.562,L+.024],
   [s*.832,.506,L-.124],[s*.875,.482,L-.187]],.012,trim);
  rail([[s*.51,.30,L+.049],[s*.693,.31,L+.053],[s*.768,.342,L+.032],
   [s*.77,.538,L+.026]],.011,steel);
  rail([[s*.56,.377,-L-.039],[s*.738,.387,-L-.031],[s*.816,.414,-L+.108]],.009,trim);
  // Hood bulge, extraction vents, individual vanes and front crease.
  const hood=(u,v,h)=>{const p=deck(s*u,lerp(front+.033,L-.027,v));p[1]+=h;return p;};
  rail(steps(18).map(v=>hood(.704+.06*v,v,.007)),.005,steel);
  grid([.41,.625],[.37,.58],(u,v)=>hood(u,v,.018),black);
  for(let i=0;i<6;i++){
   const t=.378+i*.036;
   rail([hood(.422,t,.028),hood(.612,t,.027)],.007,trim);
  }
  const head=(t,h,d=0)=>[s*(.494+t*.299),.681+.058*t+h*(.067-.022*t),L+.034-.029*t*t+d];
  grid(steps(9),[-1,1],(t,h)=>head(t,h),black);
  for(let i=0;i<3;i++){
   const t=.186+.235*i;
   lamps.driving.grid([t,t+.107],[-.48,.66],(u,v)=>head(u+.045*v,v,.011),white);
  }
  lamps.driving.rail(steps(8).map(t=>head(t,.83,.009)),.008,white);
  signal.rail([head(.82,-.6,.012),head(.966,.48,.012)],.012,white);
  box(.664*s,.421,L+.011,.182,.188,.031,black);
  for(let i=-1;i<=1;i++)box(.664*s,.416+.048*i,L+.033,.166,.013,.012,trim);
  lamps.driving.box(.664*s,.393,L+.045,.108,.02,.011,white);
  for(const dir of sides){
   grid(steps(8),[0,1],(u,f)=>{
    const z=dir*(L-.23*u),y=(dir>0?.71:.793)+.027*u+.034*f;
    return [s*(panel(z,y)+.009),y,z];
   },dir>0?0xff931f:0xb81024);
  }
  // Turn-signals share one draw per side. Advance its indexed range to light
  // the three blades in sequence from the center outwards.
  signal.sweep=[];
  for(let i=0;i<3;i++){
   const blade=(u,v,d)=>[s*(.408+.137*i+.084*u+.029*Math.abs(v)),.808+.107*v,-L-d+.007*i];
   grid([-.12,1.12],[-1,-.08,0,.08,1],(u,v)=>blade(u,v,.051),0x6b0a1e);
   lamps.brake.grid([.06,.94],[-.91,0,.91],(u,v)=>blade(u,v,.06),white);
   signal.grid([.13,.87],[-.86,0,.86],(u,v)=>blade(u,v,.064),white);
   signal.sweep.push(signal.count);
  }
  for(const x of [.514,.654])for(const [r,d,tint] of [[.063,.091,chrome],[.053,.099,black]]){
   grid(steps(20),[0,1],(u,f)=>[s*x+Math.cos(tau*u)*r*f,.274+Math.sin(tau*u)*r*f,-L-d],tint);
  }
 }
}
