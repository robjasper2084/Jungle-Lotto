import {duckForm,plumageFinish} from './duckForms.ts';
import {waterfowlContact} from './waterfowlContact.ts';
import {addDuckFamily} from './duckFamily.ts';
import type {ParkTerrain} from './terrain.ts';
import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {WATERFOWL,NATIVE_DIVING_DUCKS,divingDepth,waterfowlPose,type WaterfowlRoute} from './waterfowlPlan.ts';
import canalResidents from './canalWaterfowl.json' with {type:'json'};
import {LAKE_SWANS,avianFlightHeight,AVIAN_FLIGHT_SECONDS} from './avianPopulationPlan.ts';
import {createBirdImpostor} from './birdImpostor.ts';

import {featherAtlas,featherUV,type Tract} from './featherAtlas.ts';
import {animateWaterfowl,rigWaterfowl} from './waterfowlMotion.ts';

type Point=[number,number,number];
type Shape=(x:number,y:number,z:number)=>Point;
type Mark=(x:number,y:number,z:number)=>number|undefined;
type Plumage=WaterfowlRoute['plumage'];
const black=0x141517,white=0xfaf9f2;
export function waterfowlMaterial(paddle?:{value:number}){
 return plumageFinish(new T.MeshStandardMaterial({name:'Waterfowl plumage',map:featherAtlas(),vertexColors:true,roughness:.74}),paddle);
}

/** One indexed draw, including both eyes, the bill and the folded primaries.
 * The y origin is the point where buoyancy meets the water, +z points forward. */
export function waterfowlGeometry(kind:Plumage){
 if(kind==='drake'||kind==='hen')return duckForm(kind,false);
 const parts:T.BufferGeometry[]=[];
 const swan=kind==='white';
 const add=(g:T.BufferGeometry,c:Float32Array,tract:Tract,wing=0,look=0,across=false)=>{
  g.computeVertexNormals();g.setAttribute('color',new T.BufferAttribute(c,3));
  const pos=g.attributes.position,mask=new T.BufferAttribute(new Float32Array(pos.count*2),2);
  for(let i=0;i<pos.count;i++){
   const w=look<0?T.MathUtils.smoothstep(pos.getY(i),.48,1.02):look;
   mask.setXY(i,wing,w);
  }
  g.setAttribute('articulation',mask);featherUV(g,tract,Number(across));parts.push(g);
 };
 function form(tract:Tract,low:number,high:number,shape:Shape,mark?:Mark,wing=0,look=0,segments=14,rows=10,across=false){
  const g=new T.SphereGeometry(1,segments,rows),pos=g.attributes.position,c=new Float32Array(pos.count*3);
  const base=new T.Color(low),light=new T.Color(high),tone=new T.Color();
  for(let i=0;i<pos.count;i++){
   const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i);
   const pigment=mark?.(x,y,z);
   if(pigment!==undefined)tone.setHex(pigment);
   else tone.copy(base).lerp(light,T.MathUtils.clamp(.45+.44*y+.11*z,0,1));
   const p=shape(x,y,z);
   tone.multiplyScalar(.72+.28*T.MathUtils.smoothstep(p[1],-.01,swan?.17:.08)).toArray(c,3*i);
   pos.setXYZ(i,...p);
  }
  add(g,c,tract,wing,look,across);
 }
 function dot(cx:number,cy:number,cz:number,r:number,color=0x0b0908,shine=true){
  form('bare',color,color,(x,y,z)=>[cx+x*r,cy+y*r,cz+z*r],shine?
    (x,y,z)=>Math.abs(x)>.69&&y>.2&&y<.58&&z>.1&&z<.6?0xdbeaff:undefined:undefined,0,1,10,7);
 }
 if(swan){
  form('down',0x999b92,white,(x,y,z)=>[.338*x*(1+.24*z),.09+.285*y+.101*z*z-.045*z,-.066+.66*z],undefined,0,0,24,16);
  for(const side of [-1,1]){
   form('down',0xc8ced3,white,(x,y,z)=>[side*.17+.171*x*(1+.27*z),.23+.187*y-.107*z,-.13+.5*z],undefined,side,0,16,10,true);
   for(let i=0;i<5;i++)form('down',0xb6bec2,white,(x,y,z)=>{
    const rear=(1-z)*.5;
    return [side*(.327-.232*rear*rear-.006*i)+x*.032*(1+.46*z),
     .105+i*.054+y*.057*(1+.29*z)+rear*(.195+.012*i),-.225-.018*i+z*(.394+.016*i)];
   },undefined,side,0,10,7,true);
  }
  form('wing',0xc8c6bc,white,(x,y,z)=>[x*.147*(1+.46*z),.203+.079*y-.109*z,-.61+.25*z],undefined,0,0,12,7,true);
  const curve=new T.CatmullRomCurve3([[0,.18,.314],[0,.43,.461],[0,.69,.364],[0,.96,.36],[0,1.102,.515],[0,1.07,.655]].map(p=>new T.Vector3(...p as Point)));
  const neck=new T.TubeGeometry(curve,24,.075,12,false),pos=neck.attributes.position;
  const c=new Float32Array(pos.count*3),tone=new T.Color(white);
  for(let i=0;i<pos.count;i++){
   const t=Math.floor(i/13)/24,center=curve.getPointAt(t),radius=.815+1.55*(1-t)**5+.22*t**6;
   const v=new T.Vector3().fromBufferAttribute(pos,i).sub(center).multiplyScalar(radius).add(center);
   pos.setXYZ(i,v.x,v.y,v.z);tone.setHex(white).multiplyScalar(.77+.23*t).toArray(c,3*i);
   neck.attributes.uv.setXY(i,(i%13)/12,t);
  }
  add(neck,c,'down',0,-1);
  form('down',0xc8c6b7,white,(x,y,z)=>[.092*x*(1-.22*z),1.06+.097*y-.032*z,.645+.152*z],
   (x,y,z)=>z>.15&&y>-.25&&y<.34+.44*z?black:undefined,0,1,20,14);
  form('bare',0x9f3f16,0xff8930,(x,y,z)=>[x*.054,1.003+.032*y*(1-.54*z)-.046*z,.814+.126*z],
   (x,y,z)=>z>.9||y<-.64?black:undefined,0,1,16,9);
  form('bare',black,0x242326,(x,y,z)=>[x*.054,1.071+.052*y-.026*z,.767+.049*z],undefined,0,1,12,8);
  for(const side of [-1,1])dot(side*.086,1.071,.687,.0135);
 }else{
  const small=kind==='bufflehead',long=kind==='canvasback';
  const chest=small?0xeaeaea:0x292525;
  const head=small?0x22223e:long?0x923b26:0xb95022;
  form(long?'flank':'down',0x86827e,0xedeae1,
   (x,y,z)=>[x*.161*(1+.25*z),.047+y*.160+.064*z*z-.041*z,.358*z-.015]);
  form('down',chest,chest,
   (x,y,z)=>[x*.144*(1-.26*y),.083+y*.157,.183+.184*z+.032*y],undefined,0,0,18,12);
  // Blend the neck into the cheek with a clean bib.
  form('down',head,head,(x,y,z)=>[x*.09,.200+.085*y,.228+.093*z+.017*y],undefined,0,.35,12,8);
  form('down',0x262029,head,
   (x,y,z)=>[x*.089*(1-.19*z),.289+y*(small?.114:.094)-.012*z,.26+(long?.148:.115)*z-.013*y],
   (x,y,z)=>{
    return small&&z<-.20&&y>-.30?white:undefined;
   },0,1,24,17);
  const bill=long?black:0x737e87;
  form('bare',black,bill,
   (x,y,z)=>[x*.048*(1+.18*z),.256+y*.018*(1-.48*z)-.018*z+.006*z*z,.397+.085*z],
   (x,y,z)=>y<-.45||z>.64?0x241f19:undefined,0,1,20,10);
  for(const side of [-1,1]){
   dot(side*.082,.308,.296,.012,long?0xb7361c:kind==='redhead'?0xe0b74e:0x0c0905);
   dot(side*.021,.28,.366,.004,0x261e14,false);
   form('wing',0x493e35,0x656e72,
    (x,y,z)=>[side*.095+x*.072*(1+.3*z),.128+y*.079-.039*z,-.052+.251*z],undefined,side,0,18,10,true);
   for(let i=0;i<4;i++)form('wing',0x252932,0xa8a39a,(x,y,z)=>{
    const rear=(1-z)*.5;
    return [side*(.158-.12*rear*rear-.005*i)+x*.015*(1+.39*z),
     .139+i*.018+y*.023*(1+.36*z)+.048*rear,-.11-.021*i+z*(.191+.007*i)];
   },(x,y,z)=>y<-.70?0xcbad84:undefined,side,0,10,6,true);
  }
  form('wing',black,0x2a2726,(x,y,z)=>[x*.083*(1+.44*z),.123+y*.041-.05*z,-.299+.137*z],undefined,0,0,12,7,true);
 }
 const g=mergeGeometries(parts)!;parts.forEach(p=>p.dispose());
 g.setAttribute('featherZone',new T.BufferAttribute(new Float32Array(g.attributes.position.count*4),4));
 if(kind==='bufflehead')g.scale(.80,.87,.84);
 g.computeBoundingSphere();return g;
}

export function swimmingGeometry(kind:Plumage){
 const geometry=waterfowlGeometry(kind);
 rigWaterfowl(geometry,kind==='white');
 return geometry;
}
const warmupBodies=new WeakMap<T.Scene,T.Mesh>();
export function waterfowlWarmupBody(scene:T.Scene){
 const body=warmupBodies.get(scene);
 if(!body)throw Error('The scene has no prepared waterfowl');
 return body;
}
export function addWaterfowl(scene:T.Scene,terrain?:ParkTerrain){
 const group=new T.Group();group.name='Lagoon and canal swans and ducks';scene.add(group);
 const paddle={value:0},material=waterfowlMaterial(paddle);
 const contacts=waterfowlContact(scene);
 const family=terrain?addDuckFamily(scene,terrain,kind=>duckForm(kind,true),material,contacts):undefined;
 const geometries=new Map<WaterfowlRoute['plumage'],T.BufferGeometry>();
 const wakeMaterial=new T.LineBasicMaterial({color:0xc1d7ce,transparent:true,opacity:.18,depthWrite:false});
 const routes:WaterfowlRoute[]=[...WATERFOWL,...canalResidents as WaterfowlRoute[],...LAKE_SWANS,...NATIVE_DIVING_DUCKS];
 const birds=routes.map((route,i)=>{
  if(!geometries.has(route.plumage))geometries.set(route.plumage,swimmingGeometry(route.plumage));
  const holder=new T.Group(),body=new T.Mesh(geometries.get(route.plumage),material);body.scale.setScalar(route.species==='swan'?.93+(i%4)*.035:.98+(i%3)*.035);holder.add(body);body.receiveShadow=false;body.castShadow=false;body.name=(route.surfaceY!==undefined?route.plumage:route.species)+' '+(i+1);holder.visible=false;group.add(holder);
  // All plumage meshes share the same program layout. Prepare one hidden bird
  // with the island so the first visible bird does not link during the ride.
  if(i===0)holder.userData.warmIslandShaders=true;
  // The curved river patch still uses its original lightweight wake.
  if(route.surfaceY!==.05)return {holder,body,route,lastTakeoff:-Infinity,armed:true,wake:undefined,near:false};
  const size=route.species==='swan'?1:.5,points:T.Vector3[]=[];
  for(const s of [-1,1])for(let k=0;k<8;k++){const t=k/8,t2=(k+1)/8;points.push(new T.Vector3(s*(.15+t*.6)*size,.015,-(.32+t*1.9)*size),new T.Vector3(s*(.15+t2*.6)*size,.015,-(.32+t2*1.9)*size));}
  const wake=new T.LineSegments(new T.BufferGeometry().setFromPoints(points),wakeMaterial);holder.add(wake);return {holder,body,wake,route,lastTakeoff:-Infinity,armed:true,near:false};
 });
 const farSwans=createBirdImpostor(scene,'swan',16),farDucks=createBirdImpostor(scene,'duck',12);
 let lastUpdate=-Infinity,nearLimit=9,farLimit=12;
 const stats={swans:routes.filter(r=>r.species==='swan').length,lakeSwans:LAKE_SWANS.length,nativeDivingDucks:NATIVE_DIVING_DUCKS.length,ducks:routes.filter(r=>r.species==='duck').length,maxVisible:nearLimit,visible:0,billboards:0,triangles:birds.reduce((n,b)=>n+b.body.geometry.index!.count/3,0),updateIntervalMs:125};
 const visible:typeof birds=[];
 function pose(b:typeof birds[number],time:number){
  const elapsed=time-b.lastTakeoff;
  const flying=elapsed>0&&elapsed<AVIAN_FLIGHT_SECONDS;
  const mallard=b.route.plumage==='drake'||b.route.plumage==='hen';
  // Add one lap of the already surveyed route. The first and last velocities
  // match the swimming bird, so a complete flight cannot leave a position jump.
  const u=flying&&mallard?elapsed/AVIAN_FLIGHT_SECONDS:0;
  const progress=u-Math.sin(2*Math.PI*u)/(2*Math.PI);
  const p=waterfowlPose(b.route,time+progress*b.route.period);
  const diving=b.route.surfaceY!==undefined,depth=diving?divingDepth(time,b.route.phase):0;
  const swan=b.route.species==='swan';
  b.holder.position.set(p.x,p.y-depth+avianFlightHeight(elapsed,'swan')*(swan?1:.61),p.z);
  b.holder.rotation.y=p.heading;b.body.rotation.z=p.roll+.31*Math.sin(Math.PI*u)**2;
  animateWaterfowl(b.body,time,b.route.phase,swan,elapsed);
  if(b.wake){
   b.wake.scale.x=1+.085*Math.sin(time*2+b.route.phase);
   b.wake.visible=b.near&&depth<.04;
  }else if(b.near)contacts.water(b.route,p,time,elapsed,depth,b.body.scale.x*(swan?2:1),
    b.body.morphTargetInfluences![2]-b.body.morphTargetInfluences![3]);
 }
 warmupBodies.set(scene,birds[0].body);
 return{stats,warmupBody:birds[0].body,
  setQuality(quality:string){nearLimit=quality==='smooth'?5:quality==='high'?12:9;farLimit=quality==='smooth'?6:quality==='high'?12:10;stats.maxVisible=nearLimit;lastUpdate=-Infinity;},
  update(time:number,x:number,z:number){
   if(!Number.isFinite(time))return;
   paddle.value=time*5.1;
   contacts.begin();
   family?.(time,x,z);
   // Evaluate only the visible birds at render cadence. Keep sorting, route
   // selection and population culling on the original 125 ms schedule.
   if(time>=lastUpdate&&time-lastUpdate<.125){
    for(const b of visible)pose(b,time);
    contacts.finish();
    return;
   }
   lastUpdate=time;visible.length=0;
   const candidates=birds.map(bird=>({bird,distance:Math.hypot(x-bird.route.x,z-bird.route.z)})).sort((a,b)=>a.distance-b.distance);
   let close=0,farS=0,farD=0;
   for(const {bird,distance} of candidates){
    bird.holder.visible=false;
    const diving=bird.route.surfaceY!==undefined;
    const depth=diving?divingDepth(time,bird.route.phase):0;
    if(distance>26)bird.armed=true;
    if(depth>.52)continue;
    if(distance<100&&close<nearLimit){
     if(!diving&&distance<22&&bird.armed&&time-bird.lastTakeoff>19){
      bird.lastTakeoff=time;bird.armed=false;
     }
     bird.near=distance<42;visible.push(bird);pose(bird,time);
     if(!bird.holder.parent)group.add(bird.holder);
     bird.holder.visible=true;close++;
    }else if(distance>=100&&distance<250){
     const far=bird.route.species==='swan'?farSwans:farDucks;
     const index=bird.route.species==='swan'?farS:farD;
     const max=bird.route.species==='swan'?16:12;
     if(index>=farLimit||index>=max)continue;
     const p=waterfowlPose(bird.route,time),swan=bird.route.species==='swan';
     far.place(index,p.x,p.y-depth+(swan?.9:.5),p.z,swan?2:1,swan?2:1,x,z);
     if(swan)farS++;else farD++;
    }
   }
   // Three updates world matrices for hidden descendants too. Keep the shared
   // shader warmup bird attached and reattach the other holders on approach.
   for(let i=group.children.length-1;i>=0;i--){
    const holder=group.children[i];
    if(!holder.visible&&!holder.userData.warmIslandShaders)group.remove(holder);
   }
   contacts.finish();
   farSwans.finish(farS);farDucks.finish(farD);
   stats.visible=close;stats.billboards=farS+farD;
  }
 };

}
