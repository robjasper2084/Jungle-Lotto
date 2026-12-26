import {Vector3} from 'three';
import extension from './jeffersonExtension.json' with {type:'json'};
import {localPoint,type Face} from './landmarkGeometry.ts';
import {addHartPlaza} from './hartPlaza.ts';
import {hart} from './hartPlazaGround.ts';

const hall=16,ballroom=17,atrium=18,screen=19,paving=20,stone=21,slate=22,silver=24,lamp=26;
const wall=30,walk=31,rail=32,leaf=33,bark=35;
const bank=localPoint(-3400,2110,.525),c=Math.cos(.525),s=Math.sin(.525);
const tau=Math.PI*2;
type Pair=[number,number];

// Verify the hall, former arena, three projections and glass link in the
// skyline export before adding any trim. Never classify nearby street walls.
export function addRiverfront(stoneXYZ:Float32Array,glassXYZ:Float32Array,stoneIds:Uint8Array,glassIds:Uint8Array,face:Face){
 const faces=[
  [0,433,173,17,-4114.19,-3770.96,2036.67,2397.89,hall],
  [433,608,70,20,-3783.46,-3684.29,2238.66,2337.82,ballroom],
  [10758,10813,22,20,-3786.03,-3770.96,2322.42,2347.22,stone],
  [10873,10918,18,20,-3920.51,-3904.09,2396.44,2414.45,stone],
  [10918,10938,8,16.4,-3914.37,-3909.93,2394.92,2398.78,hall],
  [2625,2710,34,18,-3799.72,-3742.24,2277.77,2357.13,atrium]
 ];
 for(const [a,b,bottom,height,minX,maxX,minZ,maxZ,id] of faces){
  const pos=id===atrium?glassXYZ:stoneXYZ,ids=id===atrium?glassIds:stoneIds;
  if(b>ids.length)return false;
  let left=Infinity,right=-Infinity,near=Infinity,far=-Infinity;
  for(let i=a;i<b;i++){
   if(ids[i]!==0||!(Math.abs(pos[i*3+1]-(i<a+bottom?2:height))<.01))return false;
   const x=pos[i*3],z=pos[i*3+2];
   left=Math.min(left,x);right=Math.max(right,x);near=Math.min(near,z);far=Math.max(far,z);
  }
  if(!(Math.max(Math.abs(minX-left),Math.abs(maxX-right),Math.abs(minZ-near),Math.abs(maxZ-far))<.01))return false;
 }
 for(const row of faces){
  const id=row[8];
  (id===atrium?glassIds:stoneIds).fill(id,row[0],row[1]);
 }
 addHuntingtonPlace(face);
 addRiverWalk(face);
 addHartPlaza(face);
 const plaza=localPoint(hart.east,hart.south,hart.bearing);
 for(const [x,z,n,dx,dz] of [[-154,-18,6,8.5,0],[-151,18,3,10,0],[-143,84,4,0,8.5],
  [-115,92,3,7,0],[-114,106,3,7,0],[14,-14,3,9,0],[15,20,3,8,0],[-24,32,4,0,8.4]]){
  for(let i=0;i<n;i++){
   const p=plaza(x+i*dx,hart.deck+.46,z+i*dz);
   const u=c*(p.x+3400)-s*(p.z-2110),v=s*(p.x+3400)+c*(p.z-2110);
   tree(face,u,v,3.24+.63*Math.cos(u*.51),p.y);
  }
 }
 return true;
}

function block(face:Face,id:number,x:number,z:number,w:number,d:number,lo:number,hi:number){
 const a=bank(x-w,hi,z+d),b=bank(x+w,hi,z+d),e=bank(x+w,hi,z-d),f=bank(x-w,hi,z-d);
 const top=[a,b,e,f],bottom=top.map(p=>p.clone().setY(lo));
 for(let i=0;i<4;i++){
  const j=(i+1)%4;
  face(id,bottom[i],bottom[j],top[j],top[i]);
 }
 face(id,a,b,e,f);
}

function addHuntingtonPlace(face:Face){
 // Grand Riverview Ballroom, laid out from the mapped circular footprint.
 // Broad overhanging eaves, a louvered drum and a low radial roof lantern.
 const center=localPoint(-3733.91,2288.25,.525),steps=35;
 function point(j:number,r:number,h:number){
  const a=3.88-tau*j/steps;
  return center(r*Math.cos(a),h,r*Math.sin(a));
 }
 const rings=[[49.85,19.97],[49.85,26.1],[51.45,26.45],[51.45,26.98],[11.2,29.5],[11.2,30.35]];
 for(let i=0;i<steps;i++){
  const at=(row:number,j:number)=>point(j,rings[row][0],rings[row][1]);
  for(let j=0;j<rings.length-1;j++)face([screen,slate,stone,silver,screen][j],at(j,i),at(j,i+1),at(j+1,i+1),at(j+1,i));
  face(stone,at(5,i),at(5,i+1),center(0,30.35,0));
  // Reveals are narrow enough to stay clear of the atrium on the west side.
  for(const [lo,hi,r] of [[2.1,20,49.94],[20,26.48,50.35]]){
   const a=point(i-.042,r,lo),b=point(i+.042,r,lo);
   face(stone,a,b,b.clone().setY(hi),a.clone().setY(hi));
  }
 }
 // Atwater entrance portal and roof plant on the long exhibition hall.
 block(face,stone,-436,35.4,1.1,1.65,2,25.9);
 block(face,stone,-414,35.4,1.1,1.65,2,25.9);
 block(face,stone,-425,35.4,12.1,1.65,25.9,28.5);
 block(face,atrium,-425,32.3,10,1.55,18,25.92);
 block(face,stone,-524,-5.7,60.8,2.95,16.95,18.2);
 for(let i=0;i<4;i++){
  block(face,screen,-594+i*44,-63,13.3,10.5,17,19.35);
  block(face,stone,-594+i*44,-63,13.6,10.8,19.35,19.9);
 }
 // Elevated guideway wraps around the river face of the old arena.
 const line:Pair[]=[[-848,-42],[-770,1],[-700,16],[-636,27],[-573,32],[-513,36],[-455,41],[-414,46],[-380,48.6]];
 for(let i=1;i<=12;i++){
  const t=i*Math.PI/24;
  line.push([-380+65*Math.sin(t),-14+62.6*Math.cos(t)]);
 }
 line.push([-315,-52],[-315,-95],[-315,-153],[-315,-206]);
 for(let i=0;i<line.length-1;i++){
  const [u,v]=line[i],[x,z]=line[i+1];
  const edge=(t:number,side:number,h:number)=>{
   const j=i+t,[a,b]=line[Math.max(0,j-1)],[m,n]=line[Math.min(line.length-1,j+1)];
   const f=side/Math.hypot(m-a,n-b);
   return bank(line[j][0]-(n-b)*f,h,line[j][1]+(m-a)*f);
  };
  const cross=[[1.85,11.25],[1.85,12.6],[-1.85,12.6],[-1.85,11.25]];
  for(let j=0;j<4;j++){
   const [w,h]=cross[j],[w2,h2]=cross[(j+1)%4];
   face(j===1?slate:stone,edge(0,w,h),edge(1,w,h),edge(1,w2,h2),edge(0,w2,h2));
  }
  if(i<8||i%3===0||i>=20)block(face,stone,u,v,.78,.83,1.95,11.25);
  if(Math.hypot(x-u,z-v)>49)block(face,stone,(x+u)*.5,(z+v)*.5,.78,.83,1.95,11.25);
 }
}

function addRiverWalk(face:Face){
 // Match the playable Jefferson extension exactly along its waterfront.
 // Only the west end needs an apron to close the gap to the coarser GLB bank.
 const profile=extension.flat[0][0];
 const west=new Vector3(-4500,2.04,2700),east=new Vector3(profile[4][0],2.04,profile[4][1]);
 const tie=new Vector3(east.x,2.04,2110-(east.x+3400)*590/1100);
 face(paving,west,east,tie);
 const line=[west,west.clone().lerp(east,.42),...profile.slice(4,26).map(([x,z])=>new Vector3(x,2,z))];
 line.splice(line.length-1,0,line[line.length-2].clone().lerp(line[line.length-1],.48));
 const uv=line.map(p=>new Vector3(c*(p.x+3400)-s*(p.z-2110),0,s*(p.x+3400)+c*(p.z-2110)));
 // Inset the paving on the waterline's two near-vertical steps. The
 // shared ends form a continuous strip at both changes in direction.
 const edges=uv.map(({x,z},i)=>{
  const width=i===0||i===uv.length-1?0:x>=73&&x<220?5.45:7.5;
  const inside=i>0&&uv[i-1].x>x?uv[i-1].x+.84:x;
  return {x,z,width,inside};
 });
 function pavement(a:Vector3,b:Vector3,c:Vector3){
  if((b.z-a.z)*(c.x-a.x)>(b.x-a.x)*(c.z-a.z))face(walk,a,b,c);
  else face(walk,a,c,b);
 }
 // A raised cap gives the vertical quay its own silhouette at water level.
 for(let i=0;i<edges.length-1;i++){
  const p=edges[i],q=edges[i+1];
  const at=(p:typeof edges[number],y:number,inset:number)=>bank(inset?p.inside:p.x,y,p.z-inset);
  const a=at(p,2.18,0),b=at(q,2.18,0);
  face(wall,at(p,-1.25,0),at(q,-1.25,0),b,a);

  if(q.width>0)pavement(a,b,at(q,2.18,q.width));
  if(p.width>0)pavement(a,at(q,2.18,q.width),at(p,2.18,p.width));
  const lowP=at(p,1.97,p.width),lowQ=at(q,1.97,q.width);
  face(stone,lowQ,lowP,at(p,2.18,p.width),at(q,2.18,q.width));
  if(!p.width||!q.width)continue;
  // Continuous steel top rail above the concrete cap.
  const side=(h:number,d:number)=>[at(p,h,d),at(q,h,d)];
  const [a0,b0]=side(3.14,.36),[a1,b1]=side(3.27,.36);
  const [a2,b2]=side(3.27,.54),[a3,b3]=side(3.14,.54);
  face(rail,a0,b0,b1,a1);face(silver,a1,b1,b2,a2);face(rail,a2,b2,b3,a3);
  for(let u=p.x;u<q.x;u+=7.8){
   const v=p.z+(q.z-p.z)*(u-p.x)/(q.x-p.x)-.45;
   post(face,rail,u,v,2.16,3.2,.09);
  }
 }
 // Keep street furniture inland of the rail. The main stairs and the narrow
 // customs pier remain open. Setback and canopy heights vary deterministically.
 for(let u=-704;u<490;u+=16){
  const j=edges.findIndex(p=>p.x>u);
  const a=edges[j-1],b=edges[j],v=a.z+(b.z-a.z)*(u-a.x)/(b.x-a.x);
  if(u%32===0){
   post(face,rail,u,v-1,2.17,6.55,.13);
   post(face,lamp,u,v-1,6.55,7.36,.27,true);
  }
  if((u>76&&u<182)||(u> -183&&u< -136)||u===-448||u===-416)continue;
  if(u%48===0&&u<380){
   block(face,slate,u+6,v-5.6,1.48,.34,2.18,2.58);
   block(face,29,u+6,v-5.6,1.58,.4,2.58,2.72);
  }
  const shift=2.7*Math.sin(.46*u);
  tree(face,u,v-13.4+shift,3.73+.92*Math.cos(.324*u));
  if(u< -455&&u> -636&&u%32===0)tree(face,u+6,v-20.6+shift,3.48);
 }
 // Approach from the public RiverWalk to the south steps of Hart Plaza.
 const plaza=localPoint(hart.east,hart.south,hart.bearing);
 const path=(x:number,z:number)=>plaza(x,2.07,z);
 function join(x:number){
  const start=path(x,135),u=c*(start.x+3400)-s*(start.z-2110);
  const j=edges.findIndex(p=>p.x>u);
  const a=edges[j-1],b=edges[j],t=(u-a.x)/(b.x-a.x);
  return bank(u,2.18,a.z-a.width+(b.z-b.width-a.z+a.width)*t);
 }
 face(paving,path(-101,135),join(-101),join(-85),path(-85,135));
 for(const x of [-104,-82])for(const z of [141,155,166]){
  const p=path(x,z);
  const u=c*(p.x+3400)-s*(p.z-2110),v=s*(p.x+3400)+c*(p.z-2110);
  post(face,rail,u,v,2,3.05,.19);post(face,lamp,u,v,3.05,3.36,.21,true);
 }
}

function post(face:Face,id:number,x:number,z:number,y:number,h:number,r:number,cap=false){
 const a=bank(x-r,y,z+r),b=bank(x+r,y,z+r),c=bank(x+r,y,z-r),d=bank(x-r,y,z-r);
 const low=[a,b,c,d],high=low.map(p=>p.clone().setY(h));
 for(let i=0;i<4;i++){
  const j=(i+1)%4;
  face(id,low[i],low[j],high[j],high[i]);
 }
 if(cap)face(id,high[0],high[1],high[2],high[3]);
}
function tree(face:Face,u:number,v:number,r:number,ground=2){
 const h=ground+1.96+r*.99;
 post(face,bark,u,v,ground-.02,h,.21);
 const bottom=bank(u,h-r*.54,v),top=bank(u+.47,h+1.17*r,v-.22);
 const row=(t:number)=>Array.from({length:7},(_,i)=>{
  const a=-i*tau/7+t*.31+u;
  const radius=r*(.85+.21*Math.cos(i*21+u)-.16*t);
  return bank(u+Math.cos(a)*radius,h+r*(.58*t+.24*Math.sin(i*5+u+t)),v+Math.sin(a)*radius);
 });
 const lo=row(0),hi=row(1);
 for(let i=0;i<7;i++){
  const j=(i+1)%7;
  face(leaf,bottom,lo[j],lo[i]);
  face(leaf,lo[i],lo[j],hi[i]);
  face(leaf,hi[i],lo[j],hi[j]);
  face(leaf+1,hi[i],hi[j],top);
 }
}

// Work in the same metre grid on the original glass, stone and new surfaces.
export const riverVertex=`
if(citySite>=15.5){
 vec2 uv=mat2(.865324,.501213,-.501213,.865324)*(cityWorld.xz-vec2(-3400.,2110.));
 return vec3(citySite,uv);
}`;
export const riverGrid=`
if(site>=16.){
 if(site<=19.){
  facade=vec2(cityLandmark.y,cityWorld.y-2.);
  if(site==17.||site==19.){
   vec2 drum=cityLandmark.yz+vec2(378.28,13.12);
   facade.x=atan(drum.y,drum.x)*49.65;
  }
  cityGlass=site<19.?1.:0.;
  storey=3.83;
 }else{
  facade=cityLandmark.yz;
  if(site==24.||site==25.||site==32.)cityGlass=1.;
 }
}`;

export const riverSurface=`
if(site>=16.){
 vec2 uv=cityLandmark.yz;
 float h=cityWorld.y;
 float detail=1.-smoothstep(.12,.56,footprint);
 float light=clamp(.65+.34*cn.y+.17*cn.x+.09*cn.z,.29,1.);
 vec3 tint=vec3(.28,.27,.24);
 vec2 fountainOffset=cityWorld.xz-vec2(-3486.77,2188.94);
 float plazaDistance=length(fountainOffset);
 if(site<=19.){
  float course=abs(fract(cell.y)-.5);
  float lines=mix(.10,smoothstep(.43,.49,course),detail);
  float fins=1.-smoothstep(.012,.04,abs(fract(facade.x/2.6+.5)-.5));
  float frame=max(lines,fins*detail);
  float ceiling=site==17.?19.3:site==18.?25.8:16.55;
  float pane=smoothstep(2.4,3.6,h)*(1.-smoothstep(ceiling-.4,ceiling,h));
  vec3 glassColor=mix(vec3(.014,.065,.084),vec3(.08,.248,.254),.27+.49*sheen+.19*columnGlow);
  glassColor+=(texel*.091+vec3(.026,.067,.099)*edge)*variation;
  vec3 backing=vec3(.364,.384,.371);
  vec3 skin=mix(glassColor,vec3(.39,.414,.422),frame*.75);
  if(site==16.){
   float riverSide=step(-10.,uv.y);
   pane*=mix(.12,.94,riverSide);
   float rib=abs(fract(uv.x/8.7+.5)-.5);
   pane*=mix(.92,smoothstep(.028,.064,rib),detail);
   backing*=.79+.21*belts;
  }
  if(site==17.){
   float mid=1.-smoothstep(.47,.79,abs(h-10.8));
   pane*=1.-mid;
  }
  if(site==19.){
   pane=0.;
   float vent=mix(.72,.73+.24*cos(h*20.),detail*detail);
   backing=vec3(.158,.153,.134)*vent;
  }
  float membrane=mix(.9,.98-.12*step(.958,fract(uv.x/4.8))-.05*step(.91,fract(uv.y/12.)),detail);
  tint=mix(vec3(.285,.286,.269)*membrane,mix(backing,skin,pane),wall);
  float occupied=.6+.25*floorOccupancy+.15*variation;
  siteGlow=wall*(vec3(.32,.186,.072)*occupied*pane*(1.-frame)*(.53+.5*detail)+vec3(.022,.042,.064)*sheen);
  siteGlow+=vec3(.123,.177,.213)*(1.-smoothstep(.12,.45,abs(h-ceiling)))*wall;
 }else if(site==20.||site==23.||site==31.){
  vec2 grid=uv/(site==31.?vec2(2.35,1.18):vec2(1.22));
  vec2 slab=abs(fract(grid)-.5);
  float joint=smoothstep(.458,.499,max(slab.x,slab.y))*detail;
  float mottling=.5+.5*sin(dot(floor(grid),vec2(7.51,13.49)));
  tint=site==23.?vec3(.33,.122,.079):site==31.?vec3(.36,.321,.252):vec3(.45,.379,.307);
  tint*=(.89+.11*mottling*detail)*(1.-.45*joint);
  if(h>2.4&&wall<.5){
   float basin=1.-smoothstep(3.,21.,plazaDistance);
   float wash=1.-smoothstep(0.,21.,length(uv-vec2(-92.,-76.)));
   float concentric=1.-smoothstep(.062,.139,abs(fract(plazaDistance*.5)-.5));
   float seating=abs(length(cityWorld.xz-vec2(-3547.,2163.))-30.);
   float rim=1.-smoothstep(0.,7.,seating);
   float apron=1.-smoothstep(0.,4.,abs(plazaDistance-18.7));
   float warm=1.-smoothstep(0.,24.,length(cityWorld.xz-vec2(-3551.,2090.)));
   tint*=1.-.22*basin*concentric*detail;
   siteGlow=vec3(.041,.031,.025)*(.91+.09*mottling)+vec3(.014,.16,.223)*basin
     +vec3(.164,.082,.031)*(wash+.43*rim+.29*apron+.64*warm);
   siteGlow*=1.-.36*joint;
  }else siteGlow=vec3(.027,.021,.014);
  if(site==31.){
   float lampDist=abs(fract(uv.x/32.+.5)-.5)*32.;
   float pool=(1.-smoothstep(0.,8.,lampDist))*step(-706.,uv.x)*step(uv.x,489.);
   siteGlow=vec3(.36,.187,.063)*(.07+.86*pool);
  }
 }else if(site==21.){
  tint=vec3(.544,.515,.446);
  float shine=1.-smoothstep(.02,.16,abs(fract(h*.7)-.5));
  siteGlow=vec3(.076,.058,.036)*light*(1.+.21*shine*detail);
 }else if(site==22.||site==32.){
  tint=vec3(.041,.058,.068);
  siteGlow=vec3(.007,.018,.029);
 }else if(site==24.){
  float glint=.55+.35*sheen+.24*edge;
  tint=mix(vec3(.31,.36,.409),vec3(.59,.63,.67),glint);
  float fountain=1.-smoothstep(4.,15.,plazaDistance);
  float highlight=pow(abs(dot(ray,normalize(vec3(.86,.24,.45)))),8.);
  tint*=.62+.69*highlight;
  siteGlow=(vec3(.092,.169,.236)+vec3(.03,.39,.58)*fountain+vec3(.18,.26,.29)*highlight)*glint;
 }else if(site==25.||site==28.){
  float ripples=.83+.17*sin(uv.x*4.+sin(uv.y*3.))*detail;
  tint=site==25.?vec3(.015,.136,.163)*ripples:vec3(.57,.795,.91);
  siteGlow=(site==25.?vec3(.007,.125,.17):vec3(.144,.61,.86))*ripples;
 }else if(site==26.){
  tint=vec3(.94,.84,.576);
  siteGlow=vec3(2.13,1.17,.43);
 }else if(site==27.){
  tint=vec3(.108,.195,.067);
  siteGlow=vec3(.011,.028,.012);
 }else if(site==29.){
  tint=vec3(.284,.153,.062);
  siteGlow=vec3(.052,.036,.008);
 }else if(site==30.){
  float wet=smoothstep(.1,1.16,h+.12*sin(uv.x*2.));
  float joints=1.-smoothstep(.012,.024,abs(fract(uv.x/4.)-.5));
  tint=mix(vec3(.028,.055,.05),vec3(.214,.199,.166),wet)*(1.-.48*joints*detail);
  tint=mix(tint,vec3(.49,.45,.364),smoothstep(1.72,1.94,h));
  siteGlow=vec3(.032,.028,.024)*wet;
 }else if(site==33.||site==34.){
  float foliage=.65+.35*cos(dot(uv,vec2(.45,.65)));
  vec3 greens=mix(vec3(.025,.087,.032),vec3(.129,.242,.043),foliage);
  vec3 seed=fract(floor(cityWorld*vec3(4.,5.,4.))*.1031);
  seed+=dot(seed,seed.yzx+33.33);
  float clumps=fract((seed.x+seed.y)*seed.z);
  float leafDetail=1.-smoothstep(.025,.22,footprint);
  float flecks=(clumps-.5)*leafDetail+.17*cos(dot(uv,vec2(3.4,4.2))+h*2.34)*detail;
  tint=greens*(site==33.?.63:.96)*max(.17,1.+flecks);
  siteGlow=vec3(.019,.045,.018)*(.47+.53*light)*(.99+.55*flecks);
 }else if(site==35.){
  tint=vec3(.112,.068,.044);
 }
 diffuseColor.rgb=tint*light;
}`;
