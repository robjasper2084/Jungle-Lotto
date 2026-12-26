import * as T from 'three';
import {AVIAN_FLIGHT_SECONDS} from './avianPopulationPlan.ts';
import {waterfowlPose,type WaterfowlRoute} from './waterfowlPlan.ts';

// One draw for nearby wakes, water contacts and foot shadows. Soft disks and
// thin crests share a static index buffer. No render target or texture fetch.
const sectors=32, stride=3, vertices=sectors*stride, indices=sectors*12;
const nearBirds=12, bankBirds=6;
const limit=nearBirds*7+bankBirds*3;
const sin=new Float32Array(sectors),cos=new Float32Array(sectors);
for(let i=0;i<sectors;i++){
 sin[i]=Math.sin(i*Math.PI*2/sectors);cos[i]=Math.cos(i*Math.PI*2/sectors);
}
export function waterfowlContact(scene:T.Scene){
 const geometry=new T.BufferGeometry(),index=new Uint16Array(limit*indices);
 const position=new T.BufferAttribute(new Float32Array(limit*vertices*3),3).setUsage(T.DynamicDrawUsage);
 const color=new T.BufferAttribute(new Float32Array(limit*vertices*4),4).setUsage(T.DynamicDrawUsage);
 for(let r=0;r<limit;r++)for(let i=0;i<sectors;i++){
  const a=r*vertices+i*stride,b=r*vertices+(i+1)%sectors*stride;
  index.set([a,b,a+1,b,b+1,a+1,a+1,b+1,a+2,b+1,b+2,a+2],r*indices+i*12);
 }
 geometry.setIndex(new T.BufferAttribute(index,1));
 geometry.setAttribute('position',position);geometry.setAttribute('color',color);
 // Approximate the reflected plumage only under nearby mallards. Evaluate a
 // handful of soft ellipsoids in the bird's frame, independent of camera yaw.
 // This works in a second view without another render of the island.
 const reflection=new T.BufferAttribute(new Float32Array(limit*vertices*4),4).setUsage(T.DynamicDrawUsage);
 geometry.setAttribute('reflection',reflection);
 const material=new T.MeshBasicMaterial({transparent:true,vertexColors:true,depthWrite:false,side:T.DoubleSide});
 material.onBeforeCompile=shader=>{
  const varyings='varying vec4 mirrorPoint; varying vec3 mirrorSight;\n';
  shader.vertexShader=varyings+'attribute vec4 reflection;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
   #include <begin_vertex>
   mirrorPoint=vec4(0.);
   mirrorSight=vec3(0.);
   if(reflection.z!=0.){
    vec2 forward=color.xy;
    vec2 across=vec2(forward.y,-forward.x);
    vec2 relative=(position.xz-reflection.xy)/abs(reflection.z);
    vec3 eye=cameraPosition-position;
    mirrorPoint=vec4(dot(relative,across),dot(relative,forward),reflection.z,reflection.w);
    mirrorSight=vec3(-dot(eye.xz,across),eye.y,-dot(eye.xz,forward));
    vColor=vec4(1.,1.,color.b,color.a*smoothstep(.01,.2,eye.y));
   }
  `);
  shader.fragmentShader=varyings+`
   float fowlRegion(vec3 origin,vec3 ray,vec3 centre,vec3 radii){
    vec3 delta=(origin-centre)/radii;
    vec3 direction=ray/radii;
    float travel=max(0.,-dot(delta,direction)/dot(direction,direction));
    vec3 closest=delta+travel*direction;
    return 1.-smoothstep(.50,1.38,dot(closest,closest));
   }
  `+shader.fragmentShader.replace('#include <color_fragment>',`
   #include <color_fragment>
   if(mirrorPoint.z!=0.){
    vec3 ray=mirrorSight/max(length(mirrorSight),.0001);
    vec3 point=vec3(mirrorPoint.x,0.,mirrorPoint.y);
    float dist=length(mirrorPoint.xy);
    float along=dot(mirrorPoint.xy,ray.xz);
    float t=mirrorPoint.w;
    float chop=sin(67.*along+2.*sin(14.*point.z+t)+t)
              +.48*sin(111.*along-1.7*t+4.*point.x);
    ray.y=max(.001,ray.y+chop*.025);
    ray.x+=.037*sin(along*94.+t+4.*point.z);
    bool green=mirrorPoint.z>0.;
    vec3 tint=green?vec3(.36,.33,.29):vec3(.125,.067,.03);
    float body=fowlRegion(point,ray,vec3(0.,.025,-.015),vec3(.164,.127,.324));
    float wing=fowlRegion(point,ray,vec3(0.,.093,-.105),vec3(.145,.074,.227));
    float bib=fowlRegion(point,ray,vec3(0.,.064,.17),vec3(.126,.11,.123));
    float turn=vColor.b-1.;
    vec3 headCentre=vec3(.027*turn,.215,.205);
    float head=fowlRegion(point,ray,headCentre,vec3(.083,.117,.096));
    float bill=fowlRegion(point,ray,headCentre+vec3(.071*turn,-.04,.135),vec3(.039,.022,.09));
    tint=mix(tint,green?vec3(.107,.092,.078):vec3(.068,.036,.018),wing);
    tint=mix(tint,green?vec3(.065,.022,.019):vec3(.27,.155,.065),bib);
    tint=mix(tint,green?vec3(.008,.075,.046):vec3(.185,.113,.06),head);
    tint=mix(tint,green?vec3(.435,.262,.024):vec3(.42,.146,.01),bill);
    diffuseColor.rgb=tint*(.77+chop*.21);
    diffuseColor.a*=max(max(body,wing),max(max(bib,head),bill))*(1.-smoothstep(.9,1.54,dist));
   }
  `);
 };
 material.customProgramCacheKey=()=>'waterfowl-contact-v2';
 material.forceSinglePass=true;
 const mesh=new T.Mesh(geometry,material);
 mesh.name='Waterfowl · surface contacts';mesh.frustumCulled=false;mesh.renderOrder=2;
 mesh.visible=false;mesh.userData.warmIslandShaders=true;
 geometry.setDrawRange(0,0);scene.add(mesh);
 let cursor=0;
 function oval(x:number,y:number,z:number,s:number,c:number,w:number,h:number,alpha:number,width=0,phase=0){
  if(alpha<.003||cursor>=limit)return;
  const start=cursor++*vertices;
  const phaseS=width?Math.sin(phase):0,phaseC=width?Math.cos(phase):0;
  for(let i=0;i<sectors;i++){
   const v=cos[i],u=sin[i],j=start+i*stride;
   const wave=width===0?0:sin[(8*i)%sectors]*phaseC*.009+cos[(8*i)%sectors]*phaseS*.009
    +(cos[(5*i)%sectors]*phaseC+sin[(5*i)%sectors]*phaseS)*.013;
   const dx=w*u*(1+wave),dz=h*v*(1+wave);
   const px=dx*c+dz*s,pz=dz*c-dx*s;
   const f=width===0?0:1-width;
   const g=width===0?.54:1;
   const k=width===0?1:1+width;
   position.setXYZ(j,x+px*f,y,z+pz*f);
   position.setXYZ(j+1,x+px*g,y,z+pz*g);
   position.setXYZ(j+2,x+px*k,y,z+pz*k);
   if(width===0){
    color.setXYZW(j,.006,.014,.016,alpha);
    color.setXYZW(j+1,.008,.020,.022,alpha*.66);
    color.setXYZW(j+2,.014,.033,.038,0);
   }else{
    color.setXYZW(j,.012,.045,.055,.36*alpha);
    color.setXYZW(j+1,.83,.96,1,alpha*(.68+wave*14));
    color.setXYZW(j+2,.61,.76,.81,0);
   }
  }
 }
 return {
  begin(){
   if(cursor)reflection.array.fill(0,0,cursor*vertices*4);
   cursor=0;
  },
  bank(x:number,y:number,z:number,heading:number,scale:number,stride:number,liftR:number,liftL:number){
   const s=Math.sin(heading),c=Math.cos(heading);
   oval(x,y+.003,z,s,c,.218*scale,.345*scale,.33);
   const chick=scale<.6;
   for(let side=-1;side<=1;side+=2){
    const footX=side*.082*scale,footZ=(.048+side*stride*(chick?.024:.067))*scale;
    const lift=side>0?liftR:liftL;
    oval(x+c*footX+s*footZ,y+.003,z+c*footZ-s*footX,s,c,.078*scale,.128*scale,.53*(1-lift));
   }
  },
  water(route:WaterfowlRoute,p:ReturnType<typeof waterfowlPose>,time:number,elapsed:number,depth:number,size:number,look=0){
   // These small decals only sit on planar inland water. The river uses
   // the moving surface and the original wake lines on its diving flocks.
   const y=(route.surfaceY??1.05)+.004;
   const air=elapsed>=0&&elapsed<AVIAN_FLIGHT_SECONDS;
   const since=air?elapsed:elapsed-AVIAN_FLIGHT_SECONDS;
   if(since>=0&&since<1.36){
    // Both rings stay at the contact point even as the bird moves away.
    const impact=waterfowlPose(route,time-since);
    for(let i=0;i<2;i++){
     const t=(since-i*.144)/1.2;
     if(t<0||t>=1)continue;
     const r=(.145+.59*Math.sqrt(t))*size;
     oval(impact.x,y,impact.z,0,1,r,r,.77*(1-t)**2,.058-.04*t,6*t);
    }
   }
   if(air||depth>.1)return;
   const s=Math.sin(p.heading),c=Math.cos(p.heading);
   const strength=(1-T.MathUtils.smoothstep(depth,0,.1))*T.MathUtils.smoothstep(since,0,.38);
   oval(p.x,y,p.z,s,c,.224*size,.416*size,.72*strength);
   if((route.plumage==='drake'||route.plumage==='hen')&&strength>.01&&cursor<limit){
    const start=cursor*vertices;
    oval(p.x,y,p.z,s,c,1.55*size,1.55*size,strength);
    const signed=route.plumage==='drake'?size:-size;
    for(let j=start;j<start+vertices;j++){
     reflection.setXYZW(j,p.x,p.z,signed,(time%(20*Math.PI))*5);
     color.setXYZW(j,s,c,1+look,.82*strength);
    }
   }
   // Narrow bow ripple and two pulses expanding behind the tail.
   oval(p.x,y,p.z,s,c,.161*size,.303*size,.48*strength,.046,3*time+route.phase);
   for(let i=0;i<2;i++){
    const f=(time*.81+.5*i+route.phase)%1,t=f<0?f+1:f;
    const drift=(.04+.54*t)*size;
    oval(p.x-drift*s,y,p.z-drift*c,s,c,(.16+t*.21)*size,(.28+t*.27)*size,
     .47*strength*(1-t)**2*T.MathUtils.smoothstep(t,0,.16),.044-.023*t,t*7);
   }
  },
  finish(){
   mesh.visible=cursor>0;
   geometry.setDrawRange(0,cursor*indices);
   if(!cursor)return;
   position.clearUpdateRanges();position.addUpdateRange(0,cursor*vertices*3);position.needsUpdate=true;
   reflection.clearUpdateRanges();reflection.addUpdateRange(0,cursor*vertices*4);reflection.needsUpdate=true;
   color.clearUpdateRanges();color.addUpdateRange(0,cursor*vertices*4);color.needsUpdate=true;
  }
 };
}
export type WaterfowlContact=ReturnType<typeof waterfowlContact>;
