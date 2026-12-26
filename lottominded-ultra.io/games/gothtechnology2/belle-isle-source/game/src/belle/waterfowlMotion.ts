import * as T from 'three';
import {AVIAN_FLIGHT_SECONDS} from './avianPopulationPlan.ts';

// Four shared shape keys per species. Closed wings point aft, open primaries
// sweep out from the shoulder. Separate left/right looks keep the bill rigid.
export function rigWaterfowl(g:T.BufferGeometry,swan:boolean){
 const pos=g.attributes.position,normal=g.attributes.normal,mask=g.attributes.articulation;
 const pivot=swan?.186:.109,shoulderY=swan?.31:.148,shoulderZ=swan?.19:.103;
 const neck=swan?.415:.213,chin=swan?.6:.238;
 const p=new T.Vector3(),n=new T.Vector3(),pin=new T.Vector3();
 const turn=new T.Vector3(0,1,0),flap=new T.Vector3(0,0,1),pitch=new T.Vector3(1,0,0);
 g.morphTargetsRelative=true;g.morphAttributes.position=[];g.morphAttributes.normal=[];
 for(let k=0;k<4;k++){
  const dx=new T.BufferAttribute(new Float32Array(pos.count*3),3);
  const dn=new T.BufferAttribute(new Float32Array(pos.count*3),3);
  const sign=k%2===0?1:-1;
  for(let i=0;i<pos.count;i++){
   const wing=mask.getX(i),look=mask.getY(i);
   const mallard=mask.itemSize===4,foot=mallard&&mask.getW(i)>0;
   const flightPose=mallard&&(foot||look>0);
   if(k<2?!wing&&!flightPose:!look)continue;
   p.fromBufferAttribute(pos,i);n.fromBufferAttribute(normal,i);
   if(k<2&&flightPose){
    if(foot){
     p.z-=.018+.27*Math.max(0.,-p.y-.063);
    }else{
     // Reach forward over the breast in flight, with the head still attached.
     const reach=T.MathUtils.smoothstep(p.y,.08,.197);
     p.z+=.128*reach;p.y-=.052*reach;
    }
   }else if(k<2&&mallard){
    const fan=mask.getZ(i),q=Math.max(0,.106-p.z);
    const t=Math.min(1,q/.41);
    const angle=sign*wing*(.61+.30*t);
    const x=p.x*wing;
    p.set(wing*(q*1.27+.16*(x-.103)),(x-.116)*.75,
     (p.y-.10)*1.86-.49*q*q+.109*fan*t*t);
    pin.set(wing*.092,.089,.08);
    p.applyAxisAngle(flap,angle).add(pin);
    n.set(-wing*n.z,wing*n.x,n.y).normalize().applyAxisAngle(flap,angle);
   }else if(k<2){
    pin.set(wing*pivot,shoulderY,shoulderZ);
    const opening=-wing*1.35,angle=sign*wing*(.62+Math.min(.18,Math.abs(p.z)*.24));
    p.sub(pin).applyAxisAngle(turn,opening);p.x*=1.25;
    p.applyAxisAngle(flap,angle).add(pin);
    n.applyAxisAngle(turn,opening).applyAxisAngle(flap,angle);
   }else{
    pin.set(0,mallard?.163:chin,mallard?.191:neck);
    const angle=sign*.47*look,lower=look*(sign<0?.18:-.055);
    p.sub(pin).applyAxisAngle(turn,angle).applyAxisAngle(pitch,lower).add(pin);
    n.applyAxisAngle(turn,angle).applyAxisAngle(pitch,lower);
   }
   dx.setXYZ(i,p.x-pos.getX(i),p.y-pos.getY(i),p.z-pos.getZ(i));
   dn.setXYZ(i,n.x-normal.getX(i),n.y-normal.getY(i),n.z-normal.getZ(i));
  }
  g.morphAttributes.position.push(dx);g.morphAttributes.normal.push(dn);
 }
 g.deleteAttribute('articulation');
 // Include the full wing reach in culling, without inflating the bind pose box.
 g.boundingSphere=new T.Sphere(new T.Vector3(0,swan?.48:.16,0),swan?1.85:.98);
}

export function animateWaterfowl(body:T.Mesh,time:number,phase:number,swan:boolean,elapsed=Infinity){
 const weights=body.morphTargetInfluences;
 if(!weights)return;
 const air=Number.isFinite(elapsed)&&elapsed>0&&elapsed<AVIAN_FLIGHT_SECONDS;
 const spread=air?T.MathUtils.smoothstep(Math.min(elapsed,AVIAN_FLIGHT_SECONDS-elapsed),0,.30):0;
 const stroke=spread*(.5+.5*Math.sin(time*(swan?17:29)+phase));
 const look=(1-spread)*Math.sin(.94*time+phase*2+.47*Math.sin(2.52*time+phase))*
  (.55+.42*Math.sin(.64*time+phase));
 weights[0]=stroke;weights[1]=spread-stroke;
 weights[2]=Math.max(0,look);weights[3]=Math.max(0,-look);
 body.rotation.x=-.015*Math.sin(2.44*time+phase)-.13*spread;
}
