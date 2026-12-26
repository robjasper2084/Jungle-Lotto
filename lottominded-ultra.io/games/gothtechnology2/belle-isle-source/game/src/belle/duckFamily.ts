import * as T from 'three';
import type {WaterfowlContact} from './waterfowlContact.ts';
import type {ParkTerrain} from './terrain.ts';

type Kind='drake'|'hen'|'pekin'|'duckling';
const TAU=Math.PI*2;
const banks=[
 // Clear flat ground ahead of the two habitat viewpoints. Keep these
 // short paths off the trail, riprap, and adjacent water polygons.
 {name:'Blue Heron Lagoon',x:3951.7,z:-174.3,phase:1.2,
  flock:[['pekin',1.10,0],['duckling',1.04,.61],['duckling',1.17,.94],['duckling',1.03,1.27]]},
 {name:'Lake Okonoka',x:3235.7,z:735.7,phase:-.8,
  flock:[['drake',1.08,0],['hen',.96,.93]]}
] as const;

// +Z is forward. One shared template per kind, with four relative shapes:
// counter-stepping feet, separate toe lifts and a grazing dip about the hip.
function gait(g:T.BufferGeometry,chick:boolean){
 const p=g.attributes.position,n=g.attributes.normal,h=chick?.037:.103;
 const offsets=Array.from({length:4},()=>new T.BufferAttribute(new Float32Array(p.count*3),3));
 const normals=Array.from({length:4},()=>new T.BufferAttribute(new Float32Array(p.count*3),3));
 const angle=chick?.35:.43,c=Math.cos(angle),s=Math.sin(angle);
 for(let i=0;i<p.count;i++){
  const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
  const leg=1-T.MathUtils.smoothstep(y,h*.28,h);
  offsets[0].setZ(i,Math.sign(x)*leg*(chick?.024:.067));
  offsets[x>0?1:2].setY(i,leg*(chick?.012:.028));
  const w=T.MathUtils.smoothstep(y,h*.42,h*1.38);
  offsets[3].setXYZ(i,0,w*((c-1)*(y-h)-s*z),w*(s*(y-h)+(c-1)*z));
  normals[3].setXYZ(i,0,w*((c-1)*n.getY(i)-s*n.getZ(i)),w*(s*n.getY(i)+(c-1)*n.getZ(i)));
 }
 g.morphTargetsRelative=true;g.morphAttributes.position=offsets;g.morphAttributes.normal=normals;
 g.computeBoundingSphere();
 return g;
}

export function addDuckFamily(scene:T.Scene,terrain:ParkTerrain,make:(kind:Kind)=>T.BufferGeometry,material:T.Material,contacts?:WaterfowlContact){
 const templates=new Map<Kind,T.BufferGeometry>();
 const colonies=banks.map(({name,x,z,phase,flock})=>{
  const group=new T.Group();group.name=name+' · bank ducks';
  group.position.set(x,terrain.height(x,z),z);
  group.visible=false;group.userData.warmIslandShaders=true;scene.add(group);
  const members=flock.map(([kind,r,lag],i)=>{
   const chick=kind==='duckling';
   if(!templates.has(kind))templates.set(kind,gait(make(kind),chick));
   const bird=new T.Mesh(templates.get(kind)!,material);
   bird.receiveShadow=true;
   bird.name=kind+' · '+name+' '+(i+1);group.add(bird);
   return {bird,r,lag,steps:Math.round(TAU*r/(chick?.096:.268))};
  });
  return {group,members,x,z,phase};
 });
 return (time:number,x:number,z:number)=>{
  if(!Number.isFinite(time))return;
  for(const b of colonies){
   const dx=x-b.x,dz=z-b.z;
   b.group.visible=dx*dx+dz*dz<85*85;
   if(!b.group.visible)continue;
   // All follow the same eased clock so each chick keeps its place during pauses.
   const t=time*.16+b.phase,pace=.5-.5*Math.cos(4*t),a=t-.25*Math.sin(4*t);
   for(const {bird,r,lag,steps} of b.members){
    const heading=a-lag,stride=(heading*steps/TAU+.25)%1;
    const cycle=stride<0?stride+1:stride,lift=Math.sin(TAU*cycle);
    const m=bird.morphTargetInfluences!;
    m[0]=1-4*Math.abs(cycle-.5);
    m[1]=Math.max(0,lift)*pace;m[2]=Math.max(0,-lift)*pace;
    m[3]=(1-pace)**4*(.54+.46*Math.sin(3*time+lag*7));
    bird.position.set(r*Math.sin(heading),0,r*Math.cos(heading));
    bird.rotation.y=heading+Math.PI/2+.045*pace*lift+.16*(1-pace)*Math.sin(time*1.67+lag*5);
    if(contacts&&dx*dx+dz*dz<32*32)contacts.bank(b.x+bird.position.x,b.group.position.y,b.z+bird.position.z,
     bird.rotation.y,bird.geometry.userData.duckSize,m[0],m[1],m[2]);
   }
  }
 };
}
