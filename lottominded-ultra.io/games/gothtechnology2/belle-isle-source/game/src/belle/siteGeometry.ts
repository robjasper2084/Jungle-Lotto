import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

export type SitePoint=[number,number,number];
// Each rigid detail group draws once per material and keeps the site's bounds.
export class SiteGeometry{
  private parts=new Map<T.Material,T.BufferGeometry[]>();
  add(material:T.Material,geometry:T.BufferGeometry){
    const parts=this.parts.get(material);
    if(parts)parts.push(geometry);else this.parts.set(material,[geometry]);
  }
  box(material:T.Material,x:number,y:number,z:number,w:number,h:number,d:number){
    this.add(material,new T.BoxGeometry(w,h,d).translate(x,y,z));
  }
  beam(material:T.Material,a:SitePoint,b:SitePoint,width:number,depth=width){
    const v=new T.Vector3().fromArray(b).sub(new T.Vector3().fromArray(a));
    const geo=new T.BoxGeometry(width,v.length(),depth);
    geo.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),v.normalize()));
    this.add(material,geo.translate((a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2));
  }
  finish(parent:T.Object3D,name:string){
    for(const [material,parts] of this.parts){
      // Primitive generators return both indexed boxes and nonindexed molded holds.
      const indexed=parts.every(p=>p.index!==null);
      const ready=parts.map(p=>!indexed&&p.index?p.toNonIndexed():p);
      const geo=mergeGeometries(ready)!;
      for(const p of new Set([...parts,...ready]))p.dispose();
      const mesh=new T.Mesh(geo,material);mesh.name=name+' '+material.name;
      mesh.castShadow=true;mesh.receiveShadow=true;parent.add(mesh);
    }
    this.parts.clear();
  }
}
