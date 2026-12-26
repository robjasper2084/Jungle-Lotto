import {ShapeUtils,Vector2,type Vector3} from 'three';
import {localPoint,type Face} from './landmarkGeometry.ts';
import {hart,plazaBoundary,type PlazaPoint as XY} from './hartPlazaGround.ts';

// Hart Plaza in the Jefferson street grid, anchored at the foot of the
// Pylon. The city's 2018 National Register nomination, pp. 8, 13, 17–19
// and 65, informs these estimates. Walkable heights use the same profile.
export function addHartPlaza(face:Face){
 const {east,south,bearing,ground,deck,ramp,north,southStairs,bowl,stage,pyramid}=hart;
 const p=localPoint(east,south,bearing);
 const concrete=20,granite=21,slate=22,rose=23,steel=24,pool=25,light=26,lawn=27,jet=28,bronze=29;
 const tau=Math.PI*2;
 const ring=(x:number,z:number,r:number,n:number,offset=0):XY[]=>Array.from({length:n},(_,i)=>{
  const a=offset-i*tau/n;
  return [x+r*Math.cos(a),z+r*Math.sin(a)];
 });
 const at=(path:XY[],y:number)=>path.map(([x,z])=>p(x,y,z));
 const rect=(x:number,z:number,w:number,d:number):XY[]=>[[x-w,z+d],[x+w,z+d],[x+w,z-d],[x-w,z-d]];
 function wrap(id:number,a:Vector3[],b:Vector3[]){
  for(let i=0;i<a.length;i++){
   const j=(i+1)%a.length;
   face(id,a[i],a[j],b[j],b[i]);
  }
 }
 function cap(id:number,path:Vector3[]){
  for(let i=1;i<path.length-1;i++)face(id,path[0],path[i],path[i+1]);
 }
 function block(id:number,path:XY[],lo:number,hi:number,top=id){
  const rim=at(path,hi);
  wrap(id,at(path,lo),rim);
  cap(top,rim);
 }

 // Leave openings in the deck for both theatres and the Jefferson
 // entrances. The stairs on the southern edge project toward the river.
 const site:XY[]=[],openings=new Set<number>();
 for(const point of plazaBoundary){
  site.push(point);
  for(const path of [ramp,north]){
   if(point[0]!==path.left||point[1]!==path.low)continue;
   // The entrance supplies its own retaining walls and treads.
   const start=site.length-1;
   openings.add(start).add(start+1).add(start+2);
   site.push([path.left,path.high],[path.right,path.high]);
  }
 }
 const seating=ring(bowl.x,bowl.z,bowl.radius,bowl.sections),stageRim=rect(stage.x,stage.z,stage.r,stage.r);
 const surface=at([...site,...seating,...stageRim],deck);
 const contour=(path:XY[])=>path.map(([x,z])=>new Vector2(x,-z));
 for(const [i,j,k] of ShapeUtils.triangulateShape(contour(site),[contour(seating),contour(stageRim)]))
  face(concrete,surface[i],surface[j],surface[k]);
 for(let i=0;i<site.length;i++){
  const j=(i+1)%site.length;
  const [x,z]=site[i],[u,v]=site[j];
  if(openings.has(i)||(z===southStairs.high&&v===z))continue;
  face(rose,p(u,ground,v),p(x,ground,z),surface[i],surface[j]);
 }
 // A 1:12 sloping walk and a ceremonial flight of steps cut down to
 // Jefferson grade. The stair on the opposite face leads to the water.
 face(concrete,p(ramp.left,ground,ramp.low),p(ramp.left,deck,ramp.high),
  p(ramp.right,deck,ramp.high),p(ramp.right,ground,ramp.low));
 face(rose,p(ramp.left,ground,ramp.low),p(ramp.left,deck,ramp.low),p(ramp.left,deck,ramp.high));
 face(rose,p(ramp.right,ground,ramp.low),p(ramp.right,deck,ramp.high),p(ramp.right,deck,ramp.low));
 for(let i=0;i<north.steps;i++){
  const z=north.low+i*(north.high-north.low)/north.steps,far=z+(north.high-north.low)/north.steps;
  const y=ground+(deck-ground)*i/north.steps,h=ground+(deck-ground)*(i+1)/north.steps;
  const l=north.left,r=north.right;
  face(i===0||i===north.steps-1?light:rose,p(l,y,z),p(l,h,z),p(r,h,z),p(r,y,z));
  face(granite,p(l,h,z),p(l,h,far),p(r,h,far),p(r,h,z));
  if(i===north.steps-1)continue;
  face(rose,p(l,h,z),p(l,deck,z),p(l,deck,far),p(l,h,far));
  face(rose,p(r,h,z),p(r,h,far),p(r,deck,far),p(r,deck,z));
 }
 const {left,right,high,low,steps}=southStairs;
 for(let i=0;i<steps;i++){
  const z=high+i*(low-high)/steps,y=deck-(deck-ground)*i/steps;
  const next=deck-(deck-ground)*(i+1)/steps,far=z+(low-high)/steps;
  const a=p(left,y,far),b=p(right,y,far);
  face(granite,p(left,y,z),a,b,p(right,y,z));
  face(i===1||i===steps-2?light:rose,p(left,next,far),p(right,next,far),b,a);
  for(const x of [left,right]){
   const lo=p(x,ground,z),hi=p(x,y,z),loEnd=p(x,ground,far),hiEnd=p(x,y,far);
   if(x===left)face(rose,lo,loEnd,hiEnd,hi);
   else face(rose,lo,hi,hiEnd,loEnd);
  }
 }

 // Pair the flights and ramp with sloped metal handrails. Each upright
 // starts on the actual tread or ramp, including on the descending side.
 for(const path of [north,southStairs,ramp]){
  const steps='steps' in path?path.steps:0;
  const intervals=steps?Math.ceil(steps/2):24;
  for(const x of [path.left+.36,path.right-.36]){
   const zAt=(t:number)=>path.low+(path.high-path.low)*t;
   const top=(t:number)=>ground+1.04+(deck-ground)*t;
   const section=(t:number)=>{
    const z=zAt(t),h=top(t);
    return [p(x-.052,h-.09,z),p(x+.052,h-.09,z),p(x+.052,h,z),p(x-.052,h,z)];
   };
   const a=section(0),b=section(1);
   const [front,back]=path.low<path.high?[a,b]:[b,a];
   wrap(steel,front,back);cap(steel,front.reverse());cap(steel,back);
   for(let i=0;i<=intervals;i++){
    // Use tread centres on stairs and a short end overhang on the ramp.
    const u=i/intervals,tread=Math.round(u*(steps-1));
    const t=steps?(tread+.5)/steps:.005+.99*u,z=zAt(t);
    const foot=ground+(deck-ground)*(steps?(tread+1)/steps:t);
    block(slate,rect(x,z,.045,.045),foot-.01,top(t)-.04);
    if(i===0||i===intervals)block(light,rect(x,z,.058,.058),top(t)-.24,top(t)-.16);
   }
  }
 }

 // The sunken main bowl has curved seating facing a recessed northern
 // stage. The open side is shaded behind a short colonnade.
 const circle=(r:number,y:number)=>at(ring(bowl.x,bowl.z,r,bowl.sections),y);
 const floor=bowl.base;
 cap(slate,circle(bowl.radius,floor));
 block(slate,ring(bowl.x,bowl.z,13.1,bowl.sections),floor,floor+.18,granite);
 const lip=circle(bowl.lip,deck+.26),inner=circle(bowl.radius,deck+.26);
 wrap(rose,circle(bowl.lip,deck),lip);
 wrap(granite,lip,inner);
 wrap(rose,inner,circle(bowl.radius,deck));
 const rows=bowl.rows,run=(bowl.radius-bowl.inner)/rows;
 for(let i=0;i<rows;i++){
  const y=floor+(deck-floor)*i/rows,hi=floor+(deck-floor)*(i+1)/rows;
  const r=bowl.inner+run*i;
  const base=circle(r,y),edge=circle(r,hi),back=circle(r+run,hi);
  for(let j=0;j<bowl.sections;j++){
   if(j>=3&&j<10)continue;
   const k=(j+1)%bowl.sections;
   face(rose,base[k],base[j],edge[j],edge[k]);
   face(granite,edge[j],back[j],back[k],edge[k]);
  }
  for(const j of [3,10]){
   const q=circle(r+run,floor)[j],b=circle(r,floor)[j];
   if(j===10)face(rose,b,q,back[j],edge[j]);
   else face(rose,b,edge[j],back[j],q);
  }
 }
 const lower=circle(bowl.radius,floor),lintel=circle(bowl.radius,deck-.65),rim=circle(bowl.radius,deck);
 const posts=ring(bowl.x,bowl.z,28.7,bowl.sections);
 for(let i=3;i<10;i++){
  face(slate,lower[i+1],lower[i],lintel[i],lintel[i+1]);
  face(granite,lintel[i+1],lintel[i],rim[i],rim[i+1]);
  const [x,z]=posts[i];
  block(rose,rect(x,z,.46,.46),floor,deck-.65,light);
 }

 // North-facing performance area cut into the stepped pyramid. The broad
 // rear terraces descend on the river side of the crest.
 const stageFloor=stage.base;
 cap(slate,at(stageRim,stageFloor));
 const top=at(stageRim,deck),bottom=at(stageRim,stageFloor);
 for(let i=1;i<=3;i++){
  const j=(i+1)%4;
  face(i===2?rose:concrete,bottom[j],bottom[i],top[i],top[j]);
 }
 block(slate,rect(-4,112,11,3.8),stageFloor,stageFloor+.42,rose);
 for(let i=0;i<stage.steps;i++){
  const z=stage.first+stage.tread*i,y=stageFloor+(deck-stageFloor)*i/stage.steps;
  const h=stageFloor+(deck-stageFloor)*(i+1)/stage.steps;
  face(rose,p(-18,y,z),p(-18,h,z),p(10,h,z),p(10,y,z));
  face(granite,p(-18,h,z),p(-18,h,z+stage.tread),p(10,h,z+stage.tread),p(10,h,z));
 }
 const {x,z,w,d,dw,dd,rise}=pyramid;
 for(let i=0;i<pyramid.rows;i++)
  block(concrete,rect(x,z,w-i*dw,d-i*dd),deck+i*rise,deck+(i+1)*rise,granite);
 const crest=deck+rise*pyramid.rows;
 block(slate,rect(x,z,4.6,2.5),crest,crest+2.1,concrete);

 // The Dodge Fountain. A wide apron slopes into a black granite basin,
 // with two inclined tubular supports carrying the hollow steel ring.
 const fountain=(r:number,y:number)=>at(ring(-55.3,100.5,r,20),y);
 wrap(rose,fountain(19.4,deck),fountain(17.7,deck+.12));
 wrap(rose,fountain(17.7,deck+.12),fountain(5.2,deck+.06));
 wrap(slate,fountain(5.2,deck+.06),fountain(4.7,deck+1.68));
 wrap(granite,fountain(4.7,deck+1.68),fountain(4.46,deck+1.68));
 cap(pool,fountain(4.46,deck+1.68));
 const crown=fountain(3.75,deck+9.14),soffit=fountain(3.75,deck+7.88);
 const inside=fountain(2.55,deck+9.14),nozzle=fountain(2.55,deck+7.88);
 wrap(steel,soffit,crown);wrap(steel,crown,inside);
 wrap(steel,inside,nozzle);wrap(slate,nozzle,soffit);
 for(const side of [-1,1]){
  const leg=(r:number,y:number)=>at(ring(-55.3+side*r*.52,100.5+side*r*.854,.98,10),y);
  wrap(steel,leg(11.8,deck+.04),leg(2.75,deck+8.78));
 }
 // Separated streams leave real gaps between them. Static geometry avoids
 // adding a particle system or a transparent pass on the distant shore.
 const fall=fountain(3.1,deck+7.87),spray=fountain(3.54,deck+1.69);
 for(let i=0;i<20;i++){
  const j=(i+1)%20;
  const a=fall[i],b=a.clone().lerp(fall[j],i%2?.32:.21),c=spray[i],d=c.clone().lerp(spray[j],i%2?.48:.35);
  face(jet,c,d,b,a);
  face(jet,a,b,d,c);
 }

 // The 120 ft Pylon turns a quarter revolution over its height. Split
 // each pair of twisted edges into two planes for correct steel highlights.
 const plinth=ground+.55;
 block(slate,rect(0,0,2.85,2.85),ground,plinth,granite);
 const twist=(t:number)=>at(ring(0,0,1.509,4,Math.PI*(.25+t*.5)),plinth+36.576*t);
 for(let i=0;i<12;i++){
  const a=twist(i/12),b=twist((i+1)/12);
  for(let j=0;j<4;j++){
   const k=(j+1)%4;
   face(steel,a[j],a[k],b[k]);face(steel,a[j],b[k],b[j]);
  }
 }
 cap(steel,twist(1));

 // The broken vertical ring on the Jefferson promenade.
 block(granite,ring(-64,-17,11.6,16),deck,deck+.46,concrete);
 const arch=(i:number)=>{
  const a=tau*(i/22*.952+.024);
  const section=(r:number,d:number)=>p(-64+r*Math.sin(a),deck+9.8+r*Math.cos(a),-17+d);
  return [section(9.5,-.56),section(9.5,.56),section(8.54,.56),section(8.54,-.56)];
 };
 for(let i=0;i<22;i++)wrap(steel,arch(i),arch(i+1));
 cap(bronze,arch(0).reverse());cap(bronze,arch(22));

 // Set stone borders, grass panels and raised cubes away from the cast
 // steelwork and theatre openings. The promenade remains clear across them.
 for(const [x,z,w,d] of [[-132,-18,27,9],[-89,-18,9,8],[32,0,8,6],[-141,18,16,6],
                         [-145,97,7,18],[-108,101,12,15],[23,20,13,8],[-27,53,10,18]])
  block(granite,rect(x,z,w,d),deck,deck+.46,lawn);
 block(slate,rect(-55.3,65,5,5),deck,deck+.18,pool);
 for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)
  block(granite,rect(-55.3+2.55*i,65+2.55*j,1.14,1.14),deck+.18,deck+.72+((i+2*j+3)%4)*.56);
}
