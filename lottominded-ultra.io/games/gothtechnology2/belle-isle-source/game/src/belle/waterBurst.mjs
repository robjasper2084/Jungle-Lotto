import * as T from 'three';
export function waterBurst(scene){
 const n=196,g=new T.BufferGeometry(),pos=new T.Float32BufferAttribute(new Float32Array(3*n),3);
 g.setAttribute('position',pos);
 const m=new T.PointsMaterial({color:0xc6faff,size:.046,transparent:true,depthWrite:false});
 const drops=new T.Points(g,m);drops.visible=false;drops.frustumCulled=false;scene.add(drops);
 // A small always-pooled spray emitter for sharp carving, pitching and skimming.
 // It makes no WebGL submissions when the craft is stationary or submerged.
 const sprayN=36,sprayGeo=new T.BufferGeometry();
 const sprayPos=new T.Float32BufferAttribute(new Float32Array(3*sprayN),3);
 sprayGeo.setAttribute('position',sprayPos);
 const sprayMat=new T.PointsMaterial({color:0xc2f0fc,size:.041,transparent:true,opacity:.5,depthWrite:false});
 const spray=new T.Points(sprayGeo,sprayMat);spray.frustumCulled=false;spray.visible=false;
 scene.add(spray);
 let age=5,sprayClock=0;
 const clamp=(v,a,b)=>Math.max(a,Math.min(b,Number.isFinite(v)?v:0));
 const burst=(p,dt,trigger,alt=0,pitch=0,level=0,flow={})=>{
  sprayClock+=clamp(dt,0,.1);
  const speed=Math.abs(flow.speed||0),strength=clamp(flow.sprayIntensity||0,0,1);
  const steering=clamp(Math.abs(flow.yawRate||0),0,1),nose=clamp(Math.abs(pitch),0,1);
  const wet=(p.depth||0)<.9&&!alt;
  spray.visible=wet&&speed>1.4&&strength>.16&&!flow.emergency;
  if(spray.visible){
   const count=Math.min(sprayN,Math.max(6,Math.round(sprayN*strength)));
   const h=p.heading,fx=Math.sin(h),fz=Math.cos(h),rx=Math.cos(h),rz=-Math.sin(h);
   spray.position.set(p.x,level,p.z);sprayGeo.setDrawRange(0,count);
   sprayMat.opacity=.28+.5*strength;
   for(let i=0;i<count;i++){
    const t=(sprayClock*(1.3+speed*.2)+i*.618033989)%1,side=i%2?1:-1;
    const along=1.65-t*(1.8+speed*.28),lateral=side*(.46+t*(.4+.8*steering));
    const y=.04+t*(.34+.75*nose+.26*steering)-.55*t*t;
    sprayPos.setXYZ(i,fx*along+rx*lateral,y,fz*along+rz*lateral);
   }
   sprayPos.needsUpdate=true;
  }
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
 burst.dispose=()=>{scene.remove(drops,spray);g.dispose();m.dispose();
  sprayGeo.dispose();sprayMat.dispose()};
 return burst;
}
