/** Authored preview sites, not a wildlife census or surveyed utility locations. */
export const LIVING_SPECIES=['cardinal','chickadee','squirrel','cottontail'] as const;
export type LivingSpecies=typeof LIVING_SPECIES[number];
export type LivingSite={x:number;z:number;species:LivingSpecies;phase:number;radius:number};
type Clearance=(x:number,z:number)=>boolean;
const TAU=Math.PI*2;

export function planLivingFauna(anchors:readonly (readonly number[])[],clear:Clearance):LivingSite[]{
 const result:LivingSite[]=[],cells=new Set<string>();
 for(const [i,a] of anchors.entries()){
  if(result.length>=96)break;
  if(!Number.isFinite(a[0])||!Number.isFinite(a[1]))continue;
  const cell=Math.floor(a[0]/100)+','+Math.floor(a[1]/100);
  if(cells.has(cell))continue;
  const species=LIVING_SPECIES[result.length%LIVING_SPECIES.length],radius=species==='squirrel'||species==='cottontail'?2.4:1.8;
  for(let k=0;k<6;k++){
   const phase=i*2.399963+k*TAU/6;
   const x=a[0]+Math.cos(phase)*8,z=a[1]+Math.sin(phase)*8;
   if(result.some(s=>Math.hypot(s.x-x,s.z-z)<8)||!clear(x,z))continue;
   let safe=true;
   // Interior and perimeter samples of the complete motion envelope, with body margin.
   for(const fraction of [.5,1])for(let j=0;j<12;j++){
    const angle=j*TAU/12,d=(radius+.55)*fraction;
    if(!clear(x+Math.cos(angle)*d,z+Math.sin(angle)*d))safe=false;
   }
   if(!safe)continue;
   result.push({x,z,species,phase,radius});cells.add(cell);break;
  }
 }
 return result;
}

/** Perch at each fence post for seven seconds; arc across the meadow between stops. */
export function perchPose(site:{x:number;z:number;endX:number;endZ:number;phase:number},time:number){
 const phase=((time+site.phase)%20+20)%20;
 const q=Math.min(1,Math.max(0,((phase%10)-7)/3));
 const u=q*q*(3-2*q),k=phase<10?u:1-u,flight=Math.sin(q*Math.PI);
 return {x:site.x+(site.endX-site.x)*k,z:site.z+(site.endZ-site.z)*k,
  up:1.4+flight*2.8,yaw:Math.atan2(site.endX-site.x,site.endZ-site.z)+(phase<10?0:Math.PI),flight};
}

export function livingPose(site:LivingSite,time:number){
 const t=Math.max(0,Number.isFinite(time)?time:0)+site.phase;
 const bird=site.species==='cardinal'||site.species==='chickadee';
 if(!bird){
  // Each bound covers one segment of a foraging circuit. Hold x/z at
  // contact, including the longer pause to listen after the third hop.
  const rabbit=site.species==='cottontail',step=rabbit?.83:.56,group=step*3+(rabbit?1.26:.97);
  const n=Math.floor(t/group),local=t-n*group,part=Math.min(2,Math.floor(local/step));
  const u=Math.min(1,(local-part*step)/(step*.61)),arc=4*u*(1-u);
  const at=n*3+part+u*u*(3-2*u),angle=site.phase+at*(rabbit?.186:.158);
  const radius=site.radius*(.72+.13*Math.sin(at*.27+site.phase));
  return {x:site.x+Math.cos(angle)*radius,z:site.z+Math.sin(angle)*radius,
   yaw:-angle,up:(rabbit?.12:.063)*arc,flight:0,flap:arc*(1-2*u)};
 }
 const period=13,cycle=((t%period)+period)%period;
 const flight=cycle<4?Math.sin(Math.PI*cycle/4)**2:0;
 const angle=site.phase+t*.18+.23*Math.sin(t*.38);
 const radius=site.radius*(.65+.2*Math.sin(t*.42));
 const hop=.035*Math.max(0,Math.sin(t*4))**8;
 return {x:site.x+Math.cos(angle)*radius,z:site.z+Math.sin(angle)*radius,
  yaw:-angle,up:flight*1.6+hop,flight,flap:flight*Math.sin(t*16)};
}

type DetailRoad={id:string;name:string;points:readonly (readonly number[])[];width:number;foot:boolean;bridge:boolean;surface:string;highway?:string;maxspeed?:string};
export type UtilitySite={x:number;z:number;radius:number;kind:'road-cover'|'walk-access';roadId:string};
export function planUtilityAccess(roads:readonly DetailRoad[],clear:(site:UtilitySite)=>boolean):UtilitySite[]{
 const sites:UtilitySite[]=[];
 for(const road of roads){
  if(sites.length>=96)break;
  if(road.bridge||!Number.isFinite(road.width)||road.width<1.6)continue;
  const foot=road.foot&&road.highway==='footway'&&/^(concrete|concrete:plates|paved)$/.test(road.surface);
  const street=!road.foot&&/^(residential|unclassified|service)$/.test(road.highway||'')&&/^(asphalt|concrete)$/.test(road.surface)&&road.width>=5;
  if(!foot&&!street)continue;
  for(let i=1;i<road.points.length&&sites.length<96;i++){
   const a=road.points[i-1],b=road.points[i],length=Math.hypot(b[0]-a[0],b[1]-a[1]);
   if(!Number.isFinite(length)||length<(foot?8:18))continue;
   const dx=(b[0]-a[0])/length,dz=(b[1]-a[1])/length;
   const offset=road.width*(foot?.12:.24);
   const site:UtilitySite={x:(a[0]+b[0])*.5+dz*offset,z:(a[1]+b[1])*.5-dx*offset,
    radius:foot?.24:.36,kind:foot?'walk-access':'road-cover',roadId:road.id};
   if(sites.some(s=>Math.hypot(s.x-site.x,s.z-site.z)<(s.kind===site.kind?(foot?38:70):12)))continue;
   if(clear(site))sites.push(site);
  }
 }
 return sites;
}

/** Design profile only. Do not mount or modify physics from this function. */
export function proposedHumpHeight(distance:number,length=3.6,height=.08){
 if(![distance,length,height].every(Number.isFinite)||length<=0||height<0||Math.abs(distance)>=length/2)return 0;
 return height*(.5+.5*Math.cos(distance*Math.PI*2/length));
}
