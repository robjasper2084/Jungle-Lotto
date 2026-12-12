// Choose short foraging walks, or a clear retreat when approached.
// Goals are local to a dry, unobstructed clearing. No rails or gate.
export function decideWoodland(pair,time,visitor,dog){
 for(const a of pair){
  const other=pair[0]===a?pair[1]:pair[0];
  const distance=p=>p?Math.hypot(a.target.x-p.x,a.target.z-p.z):Infinity;
  const threat=distance(dog)<9?dog:distance(visitor)<4.8?visitor:null;
  if(threat){
   if(a.state==='graze'||a.state==='walk'){
    a.state='alert';a.wait=time+.3;a.lastDogX=Infinity;
   }
   a.calm=time+2;
   if(time<a.wait)continue;
   if(Math.hypot(threat.x-a.lastDogX,threat.z-a.lastDogZ)>1.25){
    const tx=threat.x-a.target.x+a.x,tz=threat.z-a.target.z+a.z;
    let best=-Infinity;
    for(let i=0;i<16;i++){
     const x=5.7*Math.cos(i*Math.PI/8),z=5.7*Math.sin(i*Math.PI/8);
     const score=Math.hypot(x-tx,z-tz)-.17*Math.hypot(x-a.x,z-a.z)
      -3*Math.max(0,2.6-Math.hypot(x-other.goalX,z-other.goalZ));
     if(score>best){best=score;a.goalX=x;a.goalZ=z;}
    }
    a.lastDogX=threat.x;a.lastDogZ=threat.z;a.state='flee';
   }
  }else if((a.state==='alert'||a.state==='flee')&&time>=a.calm){
   a.state='walk';a.goalX=a.homeX;a.goalZ=a.homeZ;
  }else if(a.state==='graze'){
   if(!a.wait)a.wait=time+(a===pair[0]?5:8);
   if(time>=a.wait){
    const angle=time*.44+a.homeX;
    a.goalX=a.homeX+1.35*Math.cos(angle);
    a.goalZ=a.homeZ+1.8*Math.sin(angle);
    a.state='walk';a.wait=time+6;
   }
  }
  if(Math.hypot(a.goalX-a.x,a.goalZ-a.z)<.2){
   if(a.state==='walk'){a.state='graze';a.wait=time+4+Math.abs(a.homeX);}
   else if(a.state==='flee')a.state='alert';
  }
 }
}
