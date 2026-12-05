import * as T from 'three';
export function waterBurst(scene){
 const n=196,g=new T.BufferGeometry(),pos=new T.Float32BufferAttribute(new Float32Array(3*n),3);
 g.setAttribute('position',pos);
 const m=new T.PointsMaterial({color:0xc6faff,size:.046,transparent:true,depthWrite:false});
 const drops=new T.Points(g,m);drops.visible=false;drops.frustumCulled=false;scene.add(drops);
 let age=5;
 const burst=(p,dt,trigger,alt=0,pitch=0,level=0)=>{
  if(trigger){age=0;drops.position.set(p.x,level,p.z)}
  age+=dt;drops.visible=age<1.35||alt>0;
  if(!drops.visible)return;
  m.opacity=alt?.76:Math.max(0,.9-age*.67);
  for(let i=0;i<n;i++){
   const a=i*2.39996,r=.38+age*(1+i%11*.29);
   if(alt>0&&i%3===0){
    const u=(i/n-.5)*3.6,b=(i%2?1:-1)*.58,h=p.heading;
    const t=(age*2+i*.37)%1;
    pos.setXYZ(i,p.x-drops.position.x+b*Math.cos(h)+u*Math.cos(pitch)*Math.sin(h),
     alt+u*Math.sin(pitch)-t*t*1.25,p.z-drops.position.z-b*Math.sin(h)+u*Math.cos(pitch)*Math.cos(h));
   }else pos.setXYZ(i,r*Math.cos(a),age*(2+i%17*.27-4.905*age),r*Math.sin(a));
  }
  pos.needsUpdate=true;
 };
 burst.dispose=()=>{scene.remove(drops);g.dispose();m.dispose()};
 return burst;
}
