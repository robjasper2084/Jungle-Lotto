export const meadow=Object.freeze({minX:3071.5,maxX:3084.5,minZ:10.65,maxZ:19});
// Keep even an extended landing or a grazing buck inside the rails.
const edge=1.3,left=meadow.minX-3078+edge,right=meadow.maxX-3078-edge,
 front=meadow.minZ-13+edge,back=meadow.maxZ-13-edge;
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const gap=(a,b)=>.97*(a.s+b.s);
const escape=[];
for(let i=0;i<20;i++){
 const x=left+(right-left)*i/20,z=front+(back-front)*i/20;
 escape.push([x,front],[right,z],[-x,back],[left,back+front-z]);
}

// At most 15 decisions/s. Reserve distinct escape destinations to prevent
// the whole herd converging on a single corner.
export function decideHerd(herd,time,dog){
 const x=dog?.x-3078,z=dog?.z-13;
 for(const a of herd){
  const threat=dog&&Math.hypot(x-a.x,z-a.z)<11;
  if(threat){
   if(a.state==='graze'||a.state==='walk'){
    a.state='alert';a.wait=time+.24;a.lastDogX=Infinity;
   }
   a.calm=time+2.3;
   if(time>=a.wait&&(a.lastDogX===Infinity||Math.hypot(a.lastDogX-x,a.lastDogZ-z)>1.65)){
    let best=-Infinity;
    for(const [gx,gz] of escape){
     let score=Math.hypot(x-gx,z-gz)-.32*Math.hypot(a.x-gx,a.z-gz);
     for(const b of herd)if(a!==b)score-=8*Math.max(0,gap(a,b)+.13-Math.hypot(b.goalX-gx,b.goalZ-gz));
     if(score>best){best=score;a.goalX=gx;a.goalZ=gz}
    }
    a.lastDogX=x;a.lastDogZ=z;a.state='flee';
   }
  }else if((a.state==='flee'||a.state==='alert')&&time>a.calm){
   a.state='walk';a.goalX=a.homeX;a.goalZ=a.homeZ;
  }
  if(Math.hypot(a.goalX-a.x,a.goalZ-a.z)<.19){
   if(a.state==='walk')a.state='graze';
   else if(a.state==='flee')a.state='alert';
  }
 }
}

const pen={x:3078,z:13,left,right,front,back};
export function advanceHerd(herd,dt,dog,range=pen){
 const {x:X,z:Z,left,right,front,back}=range;
 const dogX=dog?.x-X,dogZ=dog?.z-Z;
 for(const a of herd){
  const dx=a.goalX-a.x,dz=a.goalZ-a.z,d=Math.hypot(dx,dz);
  const moving=a.state==='flee'||a.state==='walk';
  if(moving&&d>.08){
   let vx=dx/d,vz=dz/d;
   for(const b of herd){
    const x=a.x-b.x,z=a.z-b.z,r=Math.hypot(x,z),range=gap(a,b);
    if(r===0||r>range*1.2||x*vx+z*vz>=0)continue;
    const bias=(1.2-r/range)*1.5/r;
    vx+=(x-z*.7)*bias;vz+=(z+x*.7)*bias;
   }
   // Turn across the line of pursuit before a passing deer can run into the dog.
   if(dog){
    const x=a.x-dogX,z=a.z-dogZ,r=Math.hypot(x,z);
    if(r<2.5&&r>0&&x*vx+z*vz<0){
     const side=x*vz-z*vx<0?-1:1,bias=(2.5-r)/r;
     vx+=(x-side*z)*bias;vz+=(z+side*x)*bias;
    }
   }
   const delta=Math.atan2(-vz,vx)-a.theta;
   const turn=Math.atan2(Math.sin(delta),Math.cos(delta));
   a.theta+=clamp(turn,-7*dt,7*dt);
   const wanted=Math.min(d*4,a.state==='flee'?5.4:1.1)*Math.max(0,Math.cos(turn));
   a.speed+=clamp(wanted-a.speed,-13*dt,10*dt);
   a.x+=Math.cos(a.theta)*a.speed*dt;a.z-=Math.sin(a.theta)*a.speed*dt;
   a.stride+=a.speed*dt;
  }else a.speed=Math.max(0,a.speed-13*dt);
 }
 // Project overlapping centers apart within the current habitat.
 for(let i=0;i<herd.length;i++){
  const a=herd[i];
  for(let j=i+1;j<herd.length;j++){
   const b=herd[j],dx=b.x-a.x,dz=b.z-a.z,d=Math.hypot(dx,dz);
   if(d===0||d>=gap(a,b)*.78)continue;
   const push=.5*(gap(a,b)*.78-d)/d;
   a.x-=push*dx;a.z-=push*dz;b.x+=push*dx;b.z+=push*dz;
  }
  a.x=clamp(a.x,left,right);a.z=clamp(a.z,front,back);
  // Moving deer also respect the dog's swept-contact separation. If
  // pushed against a rail, keep the last safe hoof placement.
  if(dog){
   const x=a.x-dogX,z=a.z-dogZ,r=Math.hypot(x,z);
   if(r<1.06){
    const nx=dogX+x*1.06/(r||1),nz=dogZ+z*1.06/(r||1);
    if(r&&nx>=left&&nx<=right&&nz>=front&&nz<=back){a.x=nx;a.z=nz;}
    else{a.x=a.target.x-X;a.z=a.target.z-Z;}
   }
  }
  a.target.x=X+a.x;a.target.z=Z+a.z;
 }
}
