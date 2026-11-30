import * as T from 'three';
import {inside,type ParkMap,ParkTerrain} from './terrain.ts';
import {roadIndex} from './streetPlan.ts';
import {finishBank} from './surfaceFinish.ts';
import {canalRetainingEdge} from './shoreStrata.ts';
import {riverBankFrames} from './riverBank.ts';
import {bankGrassGeometry,createShoreDetailPool,type ShoreInstance} from './shoreDetail.ts';

/** Keep the built pond edges and the established dry-bank sedge clusters. */
export function addWaterBanks(scene:T.Scene,map:ParkMap,terrain:ParkTerrain,wetlandSedges:ShoreInstance[]){
 const retaining:number[]=[],reeds:{x:number;z:number;h:number;angle:number}[]=[];
 const occupied=roadIndex(map.roads),formalEdge=canalRetainingEdge(map);
 let seed=592;const rand=()=>{seed=Math.imul(seed,1664525)+1013904223|0;return(seed>>>0)/4294967296;};
 for(const water of map.water){
  for(const [ringIndex,ring] of [water.points,...water.holes].entries()){
   const frames=riverBankFrames(ring,ringIndex===0);
   for(const [i,frame] of frames.entries()){
    const next=frames[(i+1)%frames.length],a=frame.point,b=next.point;
    const dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);
    if(len<.03)continue;
    const mx=(a[0]+b[0])/2,mz=(a[1]+b[1])/2;
    if(formalEdge(mx,mz)){
     const topA=[a[0],2.005,a[1]],topB=[b[0],2.005,b[1]];
     const footA=[a[0]+frame.normal[0]*.1,.92,a[1]+frame.normal[1]*.1];
     const footB=[b[0]+next.normal[0]*.1,.92,b[1]+next.normal[1]*.1];
     retaining.push(...topA,...topB,...footA,...topB,...footB,...footA);
     continue;
    }
    if(len<3||reeds.length>=1200)continue;
    const flip=frame.flipped?-1:1,nx=dz/len*flip,nz=-dx/len*flip;
    const n=Math.floor(len/4);
    for(let j=0;j<n&&reeds.length<1200;j++){
     const t=(j+.25+rand()*.5)/n,x=a[0]+(b[0]-a[0])*t-nx*.28,z=a[1]+(b[1]-a[1])*t-nz*.28;
     const patch=.5+.25*Math.sin(x*.13+Math.sin(z*.07)*2)+.25*Math.cos(z*.19-x*.05);
     if(rand()>patch||!terrain.land(x,z)||occupied(x,z,'',2)||map.buildings.some(b=>inside(x,z,b.points)))continue;
     for(let k=0;k<3&&reeds.length<1200;k++){
      const along=(rand()-.5)*2.2,inland=rand()*.7,rx=x+(b[0]-a[0])/len*along-nx*inland,rz=z+(b[1]-a[1])/len*along-nz*inland;
      if(!terrain.land(rx,rz)||occupied(rx,rz,'',1.6)||terrain.obstructed(rx,rz,.5))continue;
      reeds.push({x:rx,z:rz,h:.40+rand()*.85,angle:rand()*Math.PI*2});
     }
    }
   }
  }
 }
 if(retaining.length){
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(retaining,3));geometry.computeVertexNormals();
  const material=new T.MeshStandardMaterial({color:0x899083,roughness:.97,side:T.DoubleSide});
  finishBank(material,1.05,2,true);
  const mesh=new T.Mesh(geometry,material);mesh.name='Formal pond retaining edges';mesh.receiveShadow=true;scene.add(mesh);
 }
 const tint=new T.Color(),instances=reeds.map(r=>({x:r.x,y:terrain.height(r.x,r.z)+.012,z:r.z,yaw:r.angle,sx:1,sy:r.h,sz:1,color:tint.setHSL(.18+rand()*.035,.25,.23+rand()*.1).getHex()}));
 const material=new T.MeshStandardMaterial({color:0xffffff,roughness:1,side:T.DoubleSide});material.name='Bank sedge grass';
 const sedges=createShoreDetailPool(scene,bankGrassGeometry(),material,instances.concat(wetlandSedges),'plants','Irregular waterside sedge clusters');
 return {bankVertices:retaining.length/3,reeds:reeds.length+wetlandSedges.length,stats:sedges.stats,setQuality:sedges.setQuality,update:sedges.update};
}
