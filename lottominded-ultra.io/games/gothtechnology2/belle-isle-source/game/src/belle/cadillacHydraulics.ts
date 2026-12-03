import * as T from 'three';
import {CadillacSuspension,CADILLAC_CORNERS,CADILLAC_DRIVING_SUSPENSION,type CadillacSuspensionAnchors} from './cadillacSuspension.ts';

const corners=CADILLAC_CORNERS;
export const hydraulicCadillacControls='Page Up / Page Down · raise / lower. Hold U, O, J or L for one corner. Right Shift + Z / X · front / rear hop. Right Shift + Y · cruise stance.';
export type HydraulicPose={heave:number;pitch:number;roll:number;front:number;rear:number};
export const hydraulicGroups=[
 {key:'0',label:'All wheels',short:'All',corners:[0,1,2,3]},
 {key:'4',label:'Front axle',short:'Front',corners:[0,1]},
 {key:'6',label:'Rear axle',short:'Rear',corners:[2,3]},
 {key:'7',label:'Front left',short:'FL',corners:[0]},
 {key:'9',label:'Front right',short:'FR',corners:[1]},
 {key:'1',label:'Rear left',short:'RL',corners:[2]},
 {key:'3',label:'Rear right',short:'RR',corners:[3]},
] as const;
export type HydraulicGroup=typeof hydraulicGroups[number]['key'];
export const hydraulicHoldKeys=['ShiftRight','PageUp','PageDown','Numpad8','Numpad2','KeyU','KeyO','KeyJ','KeyL'];

export class CadillacHydraulics {
  readonly suspension:CadillacSuspension;
  private readonly start=new T.Vector3();
  private readonly end=new T.Vector3();
  private readonly difference=new T.Vector3();
  private readonly up=new T.Vector3(0,1,0);
  group:HydraulicGroup='0';
  readonly hubs:{hub:T.Group;spin:T.Object3D;front:boolean}[];
  private readonly cylinders:{chassis:T.Object3D;wheel:T.Object3D;sections:{part:T.Object3D;scale:number;fraction:number}[]}[];
  get heave(){return this.suspension.pose.heave;}
  get pitch(){return this.suspension.pose.pitch;}
  get roll(){return this.suspension.pose.roll;}

  constructor(private readonly root:T.Object3D,body:T.Object3D){
    const requirePart=(name:string)=>{
      const part=root.getObjectByName(name);
      if(!part)throw Error('Hydraulic Cadillac part missing: '+name);
      return part;
    };
    this.hubs=corners.map(corner=>{
      const spin=requirePart('Wheel_'+corner);
      const hub=new T.Group();
      hub.name='HydraulicHub'+corner;
      hub.position.copy(spin.position);
      spin.parent!.add(hub);
      hub.add(spin);
      spin.position.set(0,0,0);
      hub.attach(requirePart('Hydraulic_'+corner+'_HubMount'));
      return {hub,spin,front:corner.startsWith('F')};
    });
    this.cylinders=corners.map(corner=>{
      const prefix='Hydraulic_'+corner+'_';
      const chassis=requirePart(prefix+'ChassisMount'),wheel=requirePart(prefix+'HubMount');
      body.attach(chassis);
      chassis.getWorldPosition(this.start);
      const rest=wheel.getWorldPosition(this.end).distanceTo(this.start);
      return {chassis,wheel,sections:['Barrel','Rod'].map((name,index)=>{
        const part=requirePart(prefix+name);
        return {part,scale:part.scale.y/rest,fraction:index===0?.32:.78};
      })};
    });
    this.suspension=new CadillacSuspension(Object.fromEntries(corners.map((corner,index)=>{
      const p=this.hubs[index].hub.position;return[corner,{x:p.x,y:p.y,z:p.z}];
    })) as unknown as CadillacSuspensionAnchors);
  }

  reset(){
    this.suspension.reset();this.group='0';
  }

  stance(value:'low'|'cruise'|'raised'){
    const height=value==='low'?CADILLAC_DRIVING_SUSPENSION.min:value==='raised'?CADILLAC_DRIVING_SUSPENSION.max:0;
    return this.suspension.setDrivingTargets({FL:height,FR:height,RL:height,RR:height});
  }

  hop(front:boolean,speed:number,reducedMotion=false){
    if(!Number.isFinite(speed)||Math.abs(speed)>2)return false;
    return this.suspension.hop(front?'front':'rear',reducedMotion);
  }

  key(code:string,shift:boolean,repeat:boolean,speed:number,reducedMotion=false){
    const group=hydraulicGroups.find(item=>code==='Numpad'+item.key);
    const level=code==='Numpad5'||shift&&code==='KeyY';
    const front=code==='NumpadAdd'||shift&&code==='KeyZ';
    const rear=code==='NumpadSubtract'||shift&&code==='KeyX';
    if(!group&&!level&&!front&&!rear)return false;
    if(!repeat){
      if(group)this.group=group.key;
      else if(level)this.stance('cruise');
      else this.hop(front,speed,reducedMotion);
    }
    return true;
  }

  get selectedCorners():readonly number[]{
    return (hydraulicGroups.find(item=>item.key===this.group)??hydraulicGroups[0]).corners;
  }

  get selectedHeight(){
    const current=this.suspension.current,selected=this.selectedCorners;
    return selected.reduce((total,index)=>total+current[corners[index]],0)/selected.length;
  }

  diagnostics(){const current=this.suspension.current;return {group:this.group,travelM:corners.map(corner=>current[corner]),heaveM:this.heave};}

  updateCylinders(){
    this.root.updateWorldMatrix(true,true);
    for(const {chassis,wheel,sections} of this.cylinders){
      this.root.worldToLocal(chassis.getWorldPosition(this.start));
      this.root.worldToLocal(wheel.getWorldPosition(this.end));
      this.difference.subVectors(this.end,this.start);
      const length=this.difference.length();
      if(length<.01)continue;
      this.difference.multiplyScalar(1/length);
      for(const {part,scale,fraction} of sections){
        part.position.copy(this.start).lerp(this.end,fraction);
        part.quaternion.setFromUnitVectors(this.up,this.difference);
        part.scale.y=scale*length;
      }
    }
  }
}
