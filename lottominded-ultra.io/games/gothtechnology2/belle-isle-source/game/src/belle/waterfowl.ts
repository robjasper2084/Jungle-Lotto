import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {WATERFOWL,NATIVE_DIVING_DUCKS,divingDepth,waterfowlPose,type WaterfowlRoute} from './waterfowlPlan.ts';
import canalResidents from './canalWaterfowl.json' with {type:'json'};
import {LAKE_SWANS,avianFlightHeight} from './avianPopulationPlan.ts';
import {createBirdImpostor} from './birdImpostor.ts';

/** Original small meshes; a single vertex-colour draw per bird, no asset download. */
export function waterfowlGeometry(kind:WaterfowlRoute['plumage']){
 const parts:T.BufferGeometry[]=[];
 const add=(g:T.BufferGeometry,color:number)=>{const c=new T.Color(color),a=new Float32Array(g.attributes.position.count*3);for(let i=0;i<a.length;i+=3){a[i]=c.r;a[i+1]=c.g;a[i+2]=c.b;}g.setAttribute('color',new T.BufferAttribute(a,3));if(g.index){parts.push(g.toNonIndexed());g.dispose();}else parts.push(g);};
 const ell=(color:number,p:number[],s:number[],tilt=0)=>{const g=new T.SphereGeometry(1,14,10);g.scale(s[0],s[1],s[2]);g.rotateX(tilt);g.translate(p[0],p[1],p[2]);add(g,color);};
 const white=0xf4f1e6,black=0x151b18;
 // Reshape the existing 14×10 shells in bird space (+Z toward the bill).
 // Keep the same triangles and bake the feather shading into the shared draw.
 type Point=[number,number,number];
 type Shape=(x:number,y:number,z:number)=>Point;
 const shade=(g:T.BufferGeometry,colors:Float32Array)=>{
  g.computeVertexNormals();g.setAttribute('color',new T.BufferAttribute(colors,3));
  parts.push(g.toNonIndexed());g.dispose();
 };
 const form=(low:number,high:number,shape:Shape,mark?:(x:number,y:number,z:number)=>number|undefined)=>{
  const g=new T.SphereGeometry(1,14,10),pos=g.attributes.position;
  const colors=new Float32Array(pos.count*3),base=new T.Color(low),light=new T.Color(high),tone=new T.Color();
  for(let i=0;i<pos.count;i++){
   const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i);
   const pigment=mark?.(x,y,z);
   if(pigment!==undefined)tone.setHex(pigment);
   else tone.copy(base).lerp(light,T.MathUtils.clamp(.45+.44*y+.12*z,0,1));
   tone.toArray(colors,3*i);
   pos.setXYZ(i,...shape(x,y,z));
  }
  shade(g,colors);
 };
 const eye=(side:number,cx:number,cy:number,cz:number,r:number)=>{
  form(0x040508,0x302923,(x,y,z)=>[side*cx+x*r,cy+y*r,cz+z*r],
   (x,y,z)=>side*x>.75&&y>.3&&y<.45&&z>0&&z<.55?0xc4d7ce:undefined);
 };
 if(kind==='white'){
  form(0xaaa99c,white,(x,y,z)=>[.34*x*(1+.15*z),.154+.26*y+.055*z*z,-.08+.62*z]);
  for(const side of [-1,1]){
   form(0xc0c1ba,0xfffcf0,(x,y,z)=>[side*.186+.168*x*(1+.19*z),.277+.208*y-.055*z,-.14+.456*z]);
   // The four primary tips overlap on the outside of the folded wing.
   for(let i=0;i<4;i++)form(0x9fa5aa,0xfffcf2,(x,y,z)=>{
    const rear=(1-z)/2;
    return [side*(.337-.178*rear*rear-.007*i)+x*.046*(1+.42*z),
     .17+i*.060+y*.061*(1+.38*z)+rear*(.045+.019*i),-.312-.026*i+z*(.30+.014*i)];
   });
  }
  form(0xbcbcb2,white,(x,y,z)=>[x*.144*(1+.5*z),.226+.093*y-.082*z,-.64+.24*z]);
  const curve=new T.CatmullRomCurve3([[0,.22,.31],[0,.48,.45],[0,.76,.39],[0,1.02,.37],[0,1.13,.52],[0,1.10,.654]].map(p=>new T.Vector3(...p as Point)));
  const neck=new T.TubeGeometry(curve,22,.075,8,false),pos=neck.attributes.position;
  const colors=new Float32Array(pos.count*3),tone=new T.Color(white);
  for(let i=0;i<pos.count;i++){
   const t=Math.floor(i/9)/22,center=curve.getPointAt(t),radius=.84+1.18*(1-t)**5+.29*t**6;
   const v=new T.Vector3().fromBufferAttribute(pos,i).sub(center).multiplyScalar(radius).add(center);
   pos.setXYZ(i,v.x,v.y,v.z);tone.setHex(white).multiplyScalar(.77+.23*t).toArray(colors,3*i);
  }
  shade(neck,colors);
  form(0xc8c6b7,0xfffcf2,(x,y,z)=>[.105*x*(1-.22*z),1.09+.102*y-.025*z,.65+.153*z],
   (x,y,z)=>z>.2&&y>-.28&&y<.34+.33*z?0x161b19:undefined);
  form(0x9f3f16,0xff983d,(x,y,z)=>[x*.057*(1-.19*z),1.047+.035*y*(1-.52*z)-.035*z,.815+.12*z],
   (x,y,z)=>z>.9||y<-.84?black:undefined);
  form(0x0c1011,0x292e2d,(x,y,z)=>[x*.061,1.106+.045*y-.016*z,.767+.047*z]);
  for(const side of [-1,1])eye(side,.091,1.11,.69,.014);
 }else if(kind==='canvasback'||kind==='redhead'||kind==='bufflehead'){
  const small=kind==='bufflehead',long=kind==='canvasback';
  const length=small?.235:long?.36:.31,head=small?0x273e42:long?0x924c32:0x9c512f;
  ell(small?0xe6e8e0:long?0xe2dfd6:0x9b9e9c,[0,.083,0],[length*.55,length*.43,length]);
  ell(small?0xe4e6dc:0x222a2b,[0,.12,length*.55],[length*.46,length*.43,length*.41]);
  for(const side of [-1,1])ell(small?0x242c32:0x737877,[side*length*.30,.17,-length*.15],[length*.24,length*.20,length*.72],-.08);
  const neckY=small?.24:.30;
  ell(head,[0,neckY,length*.76],[small?.083:.099,small?.098:.117,long?.145:.107],long?.34:0);
  if(small)ell(0xf5f1e4,[0,neckY+.035,length*.59],[.085,.070,.067]);
  ell(long?0x282b2b:small?0x54636a:0x657785,[0,neckY-.031,length*(long?1.25:1.18)],[small?.034:.043,.022,long?.098:.065],long?.20:.11);
  for(const side of [-1,1])ell(long?0xb44638:small?black:0xd4a949,[side*(small?.077:.089),neckY+.027,length*.88],[.008,.009,.009]);
  ell(0x272d30,[0,.12,-length*.87],[length*.23,.045,length*.36],-.22);
 }else{
  const drake=kind==='drake';
  form(drake?0x777a73:0x68442b,drake?0xdbd9cb:0xbc935b,
   (x,y,z)=>[x*.18*(1+.13*z),.095+y*.15+.035*z*z,.32*z]);
  form(drake?0x562a21:0x62412a,drake?0xa25a36:0xb98b51,
   (x,y,z)=>[x*.139*(1-.25*y),.147+y*.131,.192+.167*z+.019*y]);
  form(drake?0x082a26:0x8a5b34,drake?0x20755a:0xe3bb77,
   (x,y,z)=>[x*.094*(1-.14*z),.30+y*.108-.013*z,.28+.117*z-.015*y],
   (x,y,z)=>drake?(y>.78?0x0e443c:undefined):
    y>.76?0x5b3823:y>.22&&y<.46?0x382418:y>.46?0xe2bd82:undefined);
  if(drake)form(0xccc9b5,white,(x,y,z)=>[.103*x,.223+.013*y-.026*z,.226+.128*z]);
  form(drake?0xac7015:0x9c4a21,drake?0xffcf38:0xdf8c48,
   (x,y,z)=>[x*.061*(1+.2*z),.276+y*.023*(1-.38*z)-.017*z,.418+.095*z],
   (x,y,z)=>z>.91||y<-.88||!drake&&y>.7?0x362c20:undefined);
  for(const side of [-1,1]){
   form(drake?0x565952:0x513922,drake?0x9f9d8f:0x9b7545,
    (x,y,z)=>[side*.128+x*.061*(1+.18*z),.154+y*.087-.027*z,-.049+.23*z]);
   form(0x192445,0x5267ba,(x,y,z)=>[side*(.182+.018*z)+x*.014,.128+y*.033-.018*z,-.096+.105*z],
    (x,y,z)=>Math.abs(y)>.73?white:undefined);
   eye(side,.084,.327,.316,.011);
   for(let i=0;i<4;i++)form(drake?0x353e42:0x47301c,drake?0xb9b6a6:0xbf965a,(x,y,z)=>{
    const rear=(1-z)/2;
    return [side*(.192-.098*rear*rear-.005*i)+x*.014,
     .164+i*.019+y*.022*(1+.28*z)+.012*rear,-.109-.022*i+z*(.139+.006*i)];
   },(x,y,z)=>y<-.56?(drake?0xe1ded1:0xd2aa72):undefined);
  }
  form(0x131917,drake?0x394241:0x75573c,(x,y,z)=>[x*.083*(1+.44*z),.149+y*.044-.047*z,-.30+.13*z]);
 }
 const g=mergeGeometries(parts)!;parts.forEach(p=>p.dispose());g.computeBoundingSphere();return g;
}
const warmupBodies=new WeakMap<T.Scene,T.Mesh>();
export function waterfowlWarmupBody(scene:T.Scene){
 const body=warmupBodies.get(scene);
 if(!body)throw Error('The scene has no prepared waterfowl');
 return body;
}
export function addWaterfowl(scene:T.Scene){
 const group=new T.Group();group.name='Lagoon and canal swans and ducks';scene.add(group);
 const material=new T.MeshStandardMaterial({name:'Waterfowl plumage',vertexColors:true,roughness:.72,metalness:0});
 const geometries=new Map<WaterfowlRoute['plumage'],T.BufferGeometry>();
 const wakeMaterial=new T.LineBasicMaterial({color:0xc1d7ce,transparent:true,opacity:.18,depthWrite:false});
 const routes:WaterfowlRoute[]=[...WATERFOWL,...canalResidents as WaterfowlRoute[],...LAKE_SWANS,...NATIVE_DIVING_DUCKS];
 const birds=routes.map((route,i)=>{
  if(!geometries.has(route.plumage))geometries.set(route.plumage,waterfowlGeometry(route.plumage));
  const holder=new T.Group(),body=new T.Mesh(geometries.get(route.plumage),material);body.scale.setScalar(route.species==='swan'?.93+(i%4)*.035:.98+(i%3)*.035);holder.add(body);body.receiveShadow=false;body.castShadow=false;body.name=(route.surfaceY!==undefined?route.plumage:route.species)+' '+(i+1);holder.visible=false;group.add(holder);
  // All plumage meshes share the same program layout. Prepare one hidden bird
  // with the island so the first visible bird does not link during the ride.
  if(i===0)holder.userData.warmIslandShaders=true;
  const size=route.species==='swan'?1:.5,points:T.Vector3[]=[];
  for(const s of [-1,1])for(let k=0;k<8;k++){const t=k/8,t2=(k+1)/8;points.push(new T.Vector3(s*(.15+t*.6)*size,.015,-(.32+t*1.9)*size),new T.Vector3(s*(.15+t2*.6)*size,.015,-(.32+t2*1.9)*size));}
  const wake=new T.LineSegments(new T.BufferGeometry().setFromPoints(points),wakeMaterial);holder.add(wake);return {holder,body,wake,route,lastTakeoff:-Infinity};
 });
 const farSwans=createBirdImpostor(scene,'swan',16),farDucks=createBirdImpostor(scene,'duck',12);
 let lastUpdate=-Infinity,nearLimit=9,farLimit=12;
 const stats={swans:routes.filter(r=>r.species==='swan').length,lakeSwans:LAKE_SWANS.length,nativeDivingDucks:NATIVE_DIVING_DUCKS.length,ducks:routes.filter(r=>r.species==='duck').length,maxVisible:nearLimit,visible:0,billboards:0,triangles:birds.reduce((n,b)=>n+b.body.geometry.attributes.position.count/3,0),updateIntervalMs:125};
 warmupBodies.set(scene,birds[0].body);
 return{stats,warmupBody:birds[0].body,
  setQuality(quality:string){nearLimit=quality==='smooth'?5:quality==='high'?12:9;farLimit=quality==='smooth'?6:quality==='high'?12:10;stats.maxVisible=nearLimit;lastUpdate=-Infinity;},
  update(time:number,x:number,z:number){
   if(!Number.isFinite(time)||time-lastUpdate<.125)return;lastUpdate=time;
   const candidates=birds.map(bird=>({bird,distance:Math.hypot(x-bird.route.x,z-bird.route.z)})).sort((a,b)=>a.distance-b.distance);
   let close=0,farS=0,farD=0;
   for(const {bird,distance} of candidates){
    bird.holder.visible=false;
    const diving=bird.route.surfaceY!==undefined;
    const depth=diving?divingDepth(time,bird.route.phase):0;
    if(depth>.52)continue;
    if(distance<100&&close<nearLimit){
     if(!diving&&distance<22&&time-bird.lastTakeoff>19)bird.lastTakeoff=time;
     const p=waterfowlPose(bird.route,time);
     bird.holder.position.set(p.x,p.y-depth+avianFlightHeight(time-bird.lastTakeoff,'swan'),p.z);
     bird.holder.rotation.y=p.heading;bird.body.rotation.z=p.roll;
     bird.wake.visible=depth<.04&&distance<42&&time-bird.lastTakeoff>4.5;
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
   farSwans.finish(farS);farDucks.finish(farD);
   stats.visible=close;stats.billboards=farS+farD;
  }
 };

}
