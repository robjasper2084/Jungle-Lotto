import * as T from 'three';
import {GLTFLoader,type GLTF} from 'three/addons/loaders/GLTFLoader.js';
import {clone} from 'three/addons/utils/SkeletonUtils.js';
import {ThreeRiderView} from '../../runtime/elmwood-source/src/detroit/riding/threeRiderView.ts';
import {HUMAN_PROFILE} from '../../runtime/ride-core/src/profiles.ts';
import {applySlideSeat} from './slideSeat.ts';
import type {ParkTerrain} from './terrain.ts';
import type {BelleOnlineRooms} from './onlineRooms.ts';
import {PLAYER_COLORS} from './onlineProtocol.ts';
import {applyRealisticMaterials} from './realisticMaterials.ts';
import {authoredChoice} from './vehicles/choices.ts';
import {createVehicleModel,type VehicleModel} from './vehicles/models.ts';
import {prepareCadillacActor,type CadillacActor} from './cadillacActors.ts';
import {hoverPatrolControls} from './hoverPatrolControls.ts';
import {applyTrick} from './patrolTricks.ts';
import {HoverControls} from './hoverControls.ts';
import {HoverRiderRig} from './hoverRiderMotion.ts';
import {fitBikeRider} from './bikeRiderKit.ts';
import {bikeRider,type BikeRider} from './bikeRiderChoice.ts';
import {isCadillacVariant} from './rideChoice.ts';
type Remote={view:ThreeRiderView;label:T.Sprite;marker:T.Mesh;hover?:T.Object3D;hoverRig?:HoverRiderRig;controls?:HoverControls;rotors?:T.Object3D[];patrol?:ReturnType<typeof hoverPatrolControls>;riderKit?:{rider:BikeRider;kit:ReturnType<typeof fitBikeRider>};last:number;color:string;model?:VehicleModel;cadillac?:CadillacActor;selection?:string;generation?:number;loading?:boolean;retryAt?:number;closed?:boolean;surfaceMaterials?:T.Material[]};
export class OnlineRiders{
 private riders=new Map<string,Remote>();private hoverAsset?:GLTF;private hoverLoading?:Promise<void>;private ring=new T.RingGeometry(.65,.73,24);
 private lastDiagnostics=0;
 private reduced=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
 constructor(private scene:T.Scene,private terrain:ParkTerrain,private rider:GLTF,private wheel:GLTF,private prepare:(model:T.Object3D)=>Promise<unknown>=async()=>{}){}
 update(online:BelleOnlineRooms,now:number,x:number,z:number){
  const ids=new Set(online.members.map(m=>m.id));for(const [id,r]of this.riders)if(!ids.has(id)){r.closed=true;r.patrol?.dispose();r.riderKit?.kit.dispose();r.controls?.dispose();r.hoverRig?.dispose();r.model?.dispose();r.cadillac?.dispose();r.view.dispose();r.hover?.removeFromParent();r.label.removeFromParent();r.label.material.map?.dispose();r.label.material.dispose();r.marker.removeFromParent();(r.marker.material as T.Material).dispose();r.surfaceMaterials?.forEach(material=>material.dispose());this.riders.delete(id);}
  let created=false;
  for(const [i,m]of online.members.entries()){
   if(m.id===online.self)continue;const sample=online.buffers.get(m.id)?.sample(now),distance=sample?Math.hypot(sample.pose.x-x,sample.pose.z-z):Infinity;let r=this.riders.get(m.id);
   if(!r&&sample&&distance<350&&!created){created=true;const view=new ThreeRiderView(this.rider,this.wheel,this.terrain,{...HUMAN_PROFILE,id:'DS_Armored_Rider_01'});view.root.traverse(o=>{if((o as T.Mesh).isMesh)(o as T.Mesh).castShadow=false;});const c=document.createElement('canvas');c.width=384;c.height=64;const ctx=c.getContext('2d')!;ctx.fillStyle='#071d26dd';ctx.fillRect(0,0,384,64);ctx.fillStyle=PLAYER_COLORS[i];ctx.fillRect(0,0,8,64);ctx.font='bold 26px system-ui';ctx.fillStyle='#fff';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(m.name,192,32,360);const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;const label=new T.Sprite(new T.SpriteMaterial({map,depthTest:true,depthWrite:false}));label.scale.set(2.4,.4,1);const marker=new T.Mesh(this.ring,new T.MeshBasicMaterial({color:PLAYER_COLORS[i],side:T.DoubleSide,depthWrite:false}));marker.rotation.x=-Math.PI/2;r={view,label,marker,last:0,color:PLAYER_COLORS[i]};this.riders.set(m.id,r);this.scene.add(view.root,label,marker);}
   if(!r)continue;r.surfaceMaterials??=applyRealisticMaterials(r.view.root);if(r.color!==PLAYER_COLORS[i]){r.color=PLAYER_COLORS[i];(r.marker.material as T.MeshBasicMaterial).color.set(r.color);const map=r.label.material.map!,c=map.image as HTMLCanvasElement,ctx=c.getContext('2d')!;ctx.fillStyle=r.color;ctx.fillRect(0,0,8,64);map.needsUpdate=true;}const visible=!!sample&&distance<450;r.view.root.visible=visible&&sample!.mode!=='hover';r.label.visible=r.marker.visible=visible;if(r.hover)r.hover.visible=visible&&sample!.mode==='hover';if(r.model)r.model.root.visible=visible&&sample?.mode==='hover';if(r.cadillac)r.cadillac.ride.model.visible=visible&&isCadillacVariant(sample?.vehicle);if(!visible||!sample){
    r.patrol?.quiet();r.hoverRig?.suspend();r.cadillac?.ride.road?.audio(false);continue;
   }
   const policeBike=sample.vehicle==='patrol-hover';
   if(!policeBike&&r.patrol){r.patrol.dispose();r.patrol=undefined;}

   const p=sample.pose;r.label.position.set(p.x,p.y+(sample.vehicle==='corleo'?2.4:2.6),p.z);r.marker.position.set(p.x,p.y+.025,p.z);
   const choice=sample.mode==='hover'?authoredChoice(sample):undefined;
   const car=isCadillacVariant(sample.vehicle)?sample.vehicle:undefined;
   const selection=car??(choice?JSON.stringify(choice):'');
   if(selection!==r.selection){r.selection=selection;r.generation=(r.generation??0)+1;r.model?.dispose();r.cadillac?.dispose();r.model=undefined;r.cadillac=undefined;r.loading=false;r.retryAt=0;}
   if(car){
    r.view.root.visible=false;
    if(!r.cadillac&&!r.loading&&now>=(r.retryAt??0)){
     r.loading=true;
     const remote=r,generation=r.generation;
     void prepareCadillacActor(this.terrain,car).then(async actor=>{
      if(remote.closed||remote.generation!==generation){actor.dispose();return;}
      try{await this.prepare(actor.ride.model);}catch(error){actor.dispose();throw error;}
      if(remote.closed||remote.generation!==generation){actor.dispose();return;}
      remote.cadillac=actor;remote.loading=false;this.scene.add(actor.ride.model);
     }).catch(error=>{
      if(remote.closed||remote.generation!==generation)return;
      remote.loading=false;remote.retryAt=performance.now()+10000;console.error('Remote Cadillac failed to load',error);
     });
    }
    const ride=r.cadillac?.ride;
    if(ride){
     ride.model.visible=true;
     Object.assign(ride.sim.pose,{x:p.x,y:p.y,z:p.z,heading:p.headingY,speed:p.speed,pitch:p.groundPitch,roll:p.groundRoll,steering:sample.cadillac?.steering??0});
     ride.sim.gear=sample.cadillac?.gear??'D';ride.sim.braking=sample.brake??false;
     ride.present(Math.min(.1,(now-r.last)/1000),0,false,undefined,0,sample.cadillac?.suspension);
     if(sample.cadillac?.road)ride.remoteLights(sample.cadillac.road);
     ride.road?.audio(true,sample.cadillac?.road?.siren??0,distance);
     if(sample.cadillac?.panels)ride.presentNetworkPanels(sample.cadillac.panels);
    }
    r.last=now;continue;
   }
   if(choice){
    r.view.root.visible=false;if(r.hover)r.hover.visible=false;
    if(!r.model&&!r.loading&&now>=(r.retryAt??0)){r.loading=true;const remote=r,generation=r.generation;void createVehicleModel(choice).then(async model=>{if(remote.closed||remote.generation!==generation){model.dispose();return;}try{await this.prepare(model.root);}catch(error){model.dispose();throw error;}if(remote.closed||remote.generation!==generation){model.dispose();return;}remote.model=model;remote.loading=false;this.scene.add(model.root);}).catch(error=>{if(remote.closed||remote.generation!==generation)return;remote.loading=false;remote.retryAt=performance.now()+10000;console.error('Remote vehicle failed to load',error);});}
    if(r.model){
     r.model.root.visible=true;
     r.model.update({x:p.x,y:p.y,z:p.z,heading:p.headingY,pitch:p.groundPitch,roll:p.groundRoll,speed:p.speed,lift:0,corleoAction:sample.corleoAction,corleoTime:sample.corleoTime,corleoPhase:sample.corleoPhase,rpm:choice.vehicle==='jetson'?Math.min(1,Math.max(0,(p.y-this.terrain.height(p.x,p.z)-.18)/.8)):0},Math.min(.1,(now-r.last)/1000),true,Math.min(1,Math.abs(p.speed)/21),sample.energy??1,sample.lights??true,sample.brake??false,choice.vehicle==='jetson'?{floor:(x,z)=>this.terrain.height(x,z)}:undefined);
     if(choice.vehicle==='jetson')applyTrick(r.model.root,sample.trick,true);
    }
    r.last=now;continue;
   }
   if(sample.mode==='hover'){
    if(!this.hoverAsset&&!this.hoverLoading)this.hoverLoading=new GLTFLoader().loadAsync('./belle/vehicles/hero-hoverbike.glb').then(asset=>{this.hoverAsset=asset;}).catch(()=>{});
    if(!r.hover&&this.hoverAsset){
     const bike=r.hover=clone(this.hoverAsset.scene),rotors:T.Object3D[]=[];
     const clip=this.hoverAsset.animations.find(a=>a.name.includes('Ride_Steer'));
     if(clip){const mix=new T.AnimationMixer(bike);mix.clipAction(clip).play();mix.setTime(clip.duration*.5);}
     r.controls=new HoverControls(bike);
     r.hoverRig=HoverRiderRig.create(bike);
     r.hoverRig?.reset({x:p.x,y:p.y,z:p.z,heading:p.headingY,pitch:p.groundPitch,roll:p.groundRoll,speed:p.speed,lift:0,rpm:0},true);
     bike.traverse(o=>{
      if(o.name==='Hero_FPVArms')o.visible=false;
      if(o.name.startsWith('Rotor_'))rotors.push(o);
      if((o as T.Mesh).isMesh)(o as T.Mesh).castShadow=false;
     });
     r.rotors=rotors;
     r.surfaceMaterials.push(...applyRealisticMaterials(bike));
     this.scene.add(bike);
    }
    if(r.hover){
     const rider=sample.bikeRider??bikeRider(sample.vehicle);
     if((r.riderKit?.rider??'hero')!==rider){
      r.riderKit?.kit.dispose();
      r.riderKit=rider==='hero'?undefined:{rider,kit:fitBikeRider(r.hover,rider)};
     }
     const dt=Math.max(0,Math.min(.1,(now-r.last)/1000)),reduced=!!this.reduced?.matches;
     if(policeBike){
      r.patrol??=hoverPatrolControls(r.hover);
      r.patrol.updateRemote(dt,sample.hoverPatrol?.beacon??false,sample.hoverPatrol?.siren??0,distance,reduced);
     }
     r.hover.visible=true;r.hover.position.set(p.x,p.y,p.z);r.hover.rotation.set(p.groundPitch,p.headingY,p.groundRoll,'YXZ');
     const rpm=Math.min(1,Math.max(0,(p.y-this.terrain.height(p.x,p.z)-.18)/.8));
     r.rotors?.forEach((rotor,i)=>rotor.rotateY(dt*rpm*(i%2?-1:1)*32));
     if(distance<140){
      r.hoverRig?.update(dt,{x:p.x,y:p.y,z:p.z,heading:p.headingY,pitch:p.groundPitch,roll:p.groundRoll,speed:p.speed,lift:0,rpm},rpm<.05,0,true,reduced);
     }else r.hoverRig?.suspend();
    }
    r.last=now;continue;
   }
   if(distance>140&&now-r.last<100)continue;r.last=now;r.view.apply(p);if(sample.mode==='slide'&&sample.seat>0)applySlideSeat(r.view,p.headingY,sample.seat);
  }
  if(now-this.lastDiagnostics>250){this.lastDiagnostics=now;const profile=document.getElementById('profile');if(profile)profile.dataset.onlineModels=JSON.stringify([...this.riders].map(([id,r])=>({id,suspensionHeight:r.cadillac?.ride.suspensionHeight,choice:r.model?.choice??(r.cadillac?{vehicle:r.cadillac.ride.variant}:undefined),visible:(r.cadillac?.ride.model??r.model?.root)?.visible??false,position:(r.cadillac?.ride.model??r.model?.root)?.position.toArray(),instance:(r.cadillac?.ride.model??r.model?.root)?.uuid,corleoAction:r.model?.root.userData.corleoAction,corleoTime:r.model?.root.userData.corleoTime,corleoPhase:r.model?.root.userData.corleoPhase})));}
 }
}
