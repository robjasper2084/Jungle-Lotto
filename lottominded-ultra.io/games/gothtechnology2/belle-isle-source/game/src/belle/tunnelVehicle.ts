import * as T from 'three';
import {TUNNEL_HEADING,tunnelLocal} from './jeffersonTunnel.ts';

// A scene can be loaded more than once during a session. Keep the active
// car's footprint local to its road, including for reflection renders.
const contacts=new WeakMap<object,T.Vector4>();
export function createTunnelContact(terrain:object){
 const contact=new T.Vector4(1e4,1e4,1,0);
 contacts.set(terrain,contact);
 return contact;
}

export class TunnelVehicleLight{
 private lit=false;
 private finishes?:Map<T.MeshStandardMaterial,T.Color>;
 private contact?:T.Vector4;
 reset(){
  if(this.contact)this.contact.set(1e4,1e4,1,0);
  if(this.lit)this.finishes?.forEach((color,mat)=>mat.color.copy(color));
  this.lit=false;
 }
 update(terrain:object,model:T.Object3D,p:{x:number;y:number;z:number;heading:number}){
  const contact=contacts.get(terrain);
  if(!contact)return false;
  const t=tunnelLocal(p.x,p.z);
  if(!t||Math.abs(t.x)>14||t.s< -163||t.s>223||(Math.abs(t.s)<24&&p.y>1)){
   this.reset();
   return false;
  }
  this.contact=contact;
  const angle=p.heading-TUNNEL_HEADING;
  contact.set(t.x,-t.s,Math.cos(angle),Math.sin(angle));
  const cover=1-T.MathUtils.smoothstep(Math.abs(t.s),18,34);
  if(cover>0&&Math.abs(t.x)<6){
   if(!this.finishes){
    const colors=this.finishes=new Map<T.MeshStandardMaterial,T.Color>();
    model.traverse(obj=>{
     if(!(obj instanceof T.Mesh))return;
     for(const m of Array.isArray(obj.material)?obj.material:[obj.material]){
      if(m instanceof T.MeshStandardMaterial&&!m.transparent&&!m.emissive.getHex()&&!colors.has(m))colors.set(m,m.color.clone());
     }
    });
   }
   const lamps=.5+.5*Math.cos(t.s*2*Math.PI*17/90);
   for(const [m,c] of this.finishes){
    m.color.setRGB(c.r*(1-cover*(.62-.17*lamps)),c.g*(1-cover*(.74-.09*lamps)),c.b*(1-cover*(.83-.04*lamps)));
   }
   this.lit=true;
  }else if(this.lit){
   this.finishes?.forEach((color,m)=>m.color.copy(color));
   this.lit=false;
  }
  return true;
 }
}

