import * as T from 'three';
import type {ParkMap} from './terrain.ts';
import {makeRiverTraffic,vesselPose,type VesselPose} from './riverTrafficPlan.ts';
import {vesselModel} from './riverVessels.ts';
import {fixedWaterPose,getDisplayedWater,registerDisplayedWater,newWaterPose,sampleWaterPose} from './displayedWater.ts';
import {RiverBoatMotion,RiverFoamGrid,bowFoamGLSL} from './riverBoatMotion.ts';
import {aerationGLSL} from './wakeFoam.ts';
import {riverWaveGLSL} from './riverWaves.ts';
import {getWorldWeather} from './weatherRegistry.ts';
import {DRY_MARITIME_FRAME,observeMaritime} from './maritimePresentation.ts';
import {attachDetroitRiverFoam} from './detroitRiverBedFoam.ts';
import {DETROIT_RIVER_REALISM_ENABLED} from './detroitRiverEnvironment.ts';
import type {WeatherSample} from './weatherState.ts';
export type ShipWake={x:number;z:number;dx:number;dz:number;length:number;width:number;power:number};
/** Fixed fleet: no repeated allocations, model loads, or route searches during play. */
export function createRiverTraffic(scene:T.Scene,map:ParkMap,realism=DETROIT_RIVER_REALISM_ENABLED){
 const fleet=scene.userData.fleetRoom?[]:makeRiverTraffic(map),root=new T.Group();root.name='Detroit River traffic';scene.add(root);
 const surface=getDisplayedWater(scene)??registerDisplayedWater(scene,map);
 const time={value:0},light={value:1},riverTime={value:0},riverCentre={value:new T.Vector2()},riverGridScale={value:1},riverFlat={value:0};let previous:number|undefined,clock=0;
 const entries=fleet.map(v=>{
  const model=vesselModel(v.kind,v.length,v.width,!!getWorldWeather(scene));model.group.name=v.id;root.add(model.group);
  const pose:VesselPose={x:0,z:0,heading:0,speed:0,visible:false,fade:0};
  const motion=new RiverBoatMotion(v);
  const wake:ShipWake={x:0,z:0,dx:0,dz:1,length:v.kind==='fishing'?18:Math.min(240,v.length*1.5),width:v.width,power:v.anchored?0:Math.min(1,v.speed/4)};
  const alpha={value:0},breadth=v.width+Math.max(12,wake.length*.5);
  const origin={value:new T.Vector4()},grid=new RiverFoamGrid(motion,wake.length,breadth,surface.adaptive);
  const material=new T.ShaderMaterial({uniforms:{time,light,alpha,riverTime,riverCentre,riverFlat,riverGridScale,origin,trail:{value:wake.length},breadth:{value:breadth},hullWidth:{value:v.width},hullLength:{value:v.length},flow:{value:motion.speed}},transparent:true,depthWrite:false,side:T.DoubleSide,
   vertexShader:`uniform float riverTime,riverFlat,riverGridScale,trail,breadth;uniform vec2 riverCentre;uniform vec4 origin;attribute float forePatch;varying vec3 vUv;
void main(){vec3 p=position;vec2 wp=p.xz;float edge=1.-smoothstep(165.,195.,max(abs(wp.x-riverCentre.x),abs(wp.y-riverCentre.y))/riverGridScale);
p.y+=(${riverWaveGLSL})*edge*(1.-riverFlat);vec2 offset=wp-origin.xy;
vUv=vec3(dot(offset,vec2(origin.w,-origin.z))/breadth+.5,-dot(offset,origin.zw)/trail,forePatch);
gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
   fragmentShader:`${realism?aerationGLSL:''}${bowFoamGLSL}uniform float time,light,alpha,trail,breadth,hullWidth,hullLength,flow;varying vec3 vUv;
void main(){
 float aft=vUv.y*trail,transverse=(vUv.x-.5)*breadth,side=abs(transverse);
 float foam,arms,churn,breakup,progress;
 if(vUv.z>.5){
  float bowDistance=aft+.99*hullLength;
  if(bowDistance>hullLength*.42||side>.97*hullWidth)discard;
  foam=alpha*bowWash(bowDistance,transverse,hullLength,hullWidth,flow,time);
  churn=foam;arms=0.;breakup=1.;progress=0.;
 }else{
 if(vUv.x<0.||vUv.x>1.||vUv.y<0.||vUv.y>1.)discard;
 progress=aft/trail;
${realism?`
float halfWake=.62*hullWidth+.30*aft+.48;
float across=(vUv.x-.5)*breadth/halfWake;
float energy=alpha*(1.-smoothstep(.12,1.,progress));
vec4 wash=wakeFoam(across,(aft-time*flow*.82)/max(1.,hullWidth*.18),time,energy);
arms=wash.y;churn=wash.z;breakup=wash.w;
foam=min(.91,wash.x*energy*smoothstep(0.,min(1.2,.032*trail),aft));
`:`float wakeWidth=max(.22,hullWidth*.074+aft*.017);
 float travel=aft-time*flow*.82;
 float ripple=sin(travel*.8+transverse*.5)*.28;
 float transverseEdge=(side-hullWidth*.42-aft*.22+ripple)/wakeWidth;
 arms=exp(-transverseEdge*transverseEdge);
 float screw=(side-.135*hullWidth)/(hullWidth*.15+aft*.067);
 churn=exp(-screw*screw-progress*4.);
 breakup=.52+.23*sin(travel*1.7+transverse*2.3)*sin(transverse*3.-travel*.7+time)
  +.18*sin(4.7*travel+transverse*5.6+ripple*8.);
 foam=(arms*.60+churn*.77)*breakup*(1.-smoothstep(.28,1.,progress))*smoothstep(0.,.016,progress)*alpha;`}
 }
if(foam<.004)discard;gl_FragColor=vec4(vec3(.67,.79,.77)*light,foam);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`});
  attachDetroitRiverFoam(scene,material,'vec3(.67,.79,.77)*light',
   'max(churn,.42*arms)*breakup*(1.-smoothstep(.06,.46,progress))','light',realism);
  const foam=new T.Mesh(grid.geometry,material);foam.name=v.id+' ripple wake';foam.frustumCulled=false;root.add(foam);
  const weatherSample:WeatherSample={rain:0,exposure:1,wetness:0,windX:0,windZ:0,fogDensity:0,night:0};
  // Zero-speed routes hold the same five map coordinates. Each probe
  // still evaluates the exact water frame selected for this view.
  const berth=v.anchored&&v.speed===0?vesselPose(v,0,0,0,{...pose}):undefined;
  const mooredContact=berth&&fixedWaterPose(surface,berth.x,berth.z,berth.heading,v.length,v.width);
  return{v,model,pose,wake,foam,motion,alpha,breadth,origin,grid,contact:newWaterPose(),mooredContact,inverse:new T.Matrix4(),weatherSample};
 });
 const selected:ShipWake[]=[];
 const rayOrigin=new T.Vector3(),rayDirection=new T.Vector3();
 const unobserve=observeMaritime(root,'fleet-contact',()=>({water:surface.snapshot(),clock,wakes:selected.length,vessels:entries.map(e=>({id:e.v.id,visible:e.pose.visible,anchored:e.v.anchored,pose:{x:e.pose.x,y:e.model.group.position.y,z:e.pose.z,heading:e.pose.heading,pitch:e.model.group.rotation.x,roll:e.model.group.rotation.z},contact:{...e.contact},wakeTriangles:e.foam.geometry.drawRange.count/3,collisionBounds:{min:e.model.localBounds.min.toArray(),max:e.model.localBounds.max.toArray()}}))}));
 return {stats:{vessels:fleet.length,industrial:fleet.filter(v=>v.kind==='freighter'||v.kind==='tanker').length,excursion:1,fishing:fleet.filter(v=>v.kind==='fishing').length,anchored:fleet.filter(v=>v.anchored).length},
  raycast(o:{x:number;y:number;z:number},d:{x:number;y:number;z:number},max:number,half=1){let nearest:number|null=null;for(const e of entries){if(e.pose.fade<.01)continue;rayOrigin.set(o.x,o.y,o.z).applyMatrix4(e.inverse);rayDirection.set(d.x,d.y,d.z).transformDirection(e.inverse);const b=e.model.localBounds;let enter=0,exit=max;for(const axis of ['x','y','z'] as const){const p=rayOrigin[axis],v=rayDirection[axis],lo=b.min[axis]-half,hi=b.max[axis]+half;if(Math.abs(v)<1e-8){if(p<lo||p>hi){enter=max+1;break;}}else{const a=(lo-p)/v,c=(hi-p)/v;enter=Math.max(enter,Math.min(a,c));exit=Math.min(exit,Math.max(a,c));}}if(enter<=exit&&enter<=max&&(nearest===null||enter<nearest))nearest=enter;}return nearest;},
  update(t:number,x:number,z:number,night:number,skyLight:number,running=true){const weather=getWorldWeather(scene),weatherFrame=weather?.getSnapshot();running=running&&(weatherFrame?.running??true);if(previous!==undefined&&running)clock+=Math.max(0,Math.min(.1,t-previous));previous=t;
   const frame=surface.forView(t,x,z,weatherFrame?.visualTime??clock,running,weatherFrame?.reducedMotion??false),presentation=weatherFrame??{...DRY_MARITIME_FRAME,visualTime:frame.time,running,night};time.value=riverTime.value=frame.time;riverCentre.value.set(frame.centreX,frame.centreZ);riverGridScale.value=frame.scale??1;riverFlat.value=Number(frame.flat);light.value=Math.max(.13,skyLight);selected.length=0;
   for(const e of entries){const {v,pose,model,wake,foam}=e;vesselPose(v,clock,x,z,pose);model.group.visible=pose.visible;model.fade.value=pose.fade;
    const contact=e.mooredContact?e.mooredContact(frame,e.contact):sampleWaterPose(surface,pose.x,pose.z,pose.heading,v.length,v.width,e.contact);
    e.motion.update(contact,clock,frame.reducedMotion||frame.flat);
    model.group.position.set(pose.x,contact.height,pose.z);model.group.rotation.set(e.motion.pitch,pose.heading,e.motion.roll,'YXZ');
    // Collision uses only the hull's inverse. The renderer walks its
    // children before drawing, including shadow and reflection views.
    if(scene.matrixWorldAutoUpdate&&model.group.matrixAutoUpdate)model.group.updateWorldMatrix(false,false);
    else model.group.updateMatrixWorld(true);
    e.inverse.copy(model.group.matrixWorld).invert();
    model.updatePresentation(presentation,weather?.sample(pose.x,contact.height+1,pose.z,e.weatherSample),{anchored:v.anchored,night});
    wake.dx=Math.sin(pose.heading);wake.dz=Math.cos(pose.heading);wake.x=pose.x-wake.dx*v.length*.49;wake.z=pose.z-wake.dz*v.length*.49;
    foam.visible=pose.visible&&e.motion.power>0;
    e.origin.value.set(wake.x,wake.z,wake.dx,wake.dz);
    if(foam.visible){
     const bow=v.length*.5+e.motion.bowLead;
     e.grid.update(wake.x,wake.z,pose.x+wake.dx*bow,pose.z+wake.dz*bow,pose.heading,surface);
    }
    e.alpha.value=pose.fade*e.motion.power;
    if(!v.anchored&&pose.visible&&Math.hypot(pose.x-x,pose.z-z)<650)selected.push(wake);
   }
   selected.sort((a,b)=>Math.hypot(a.x-x,a.z-z)-Math.hypot(b.x-x,b.z-z));selected.length=Math.min(4,selected.length);return selected;
  },dispose(){unobserve();for(const e of entries){e.model.dispose();e.grid.dispose();(e.foam.material as T.Material).dispose();}root.removeFromParent();}
 };
}
