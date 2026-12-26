// All five octaves use the same hash on nested power-of-two grids.
// Evaluate each corner once, then reuse its exact horizontal interpolation
// on the rows between grid lines. Keep double precision until byte packing.
export function cloudField(){
 const size=512,pixels=new Uint8Array(size*size*4);
 const lattice=new Float64Array(128*128),sum=new Float64Array(size*size);
 for(let y=0;y<128;y++)for(let x=0;x<128;x++){
  let n=Math.imul(x,374761393)^Math.imul(y,668265263);
  n=Math.imul(n^(n>>>13),1274126177);
  lattice[y*128+x]=((n^(n>>>16))>>>0)/4294967295;
 }
 const rows=new Float64Array(128*size);
 for(let n=8,amp=.55;n<=128;n*=2,amp*=.5){
  const step=size/n;
  for(let y=0;y<n;y++)for(let x=0;x<size;x++){
   const ix=Math.floor(x/step),dx=x/step-ix,u=dx*dx*(3-2*dx);
   rows[y*size+x]=(1-u)*lattice[y*128+ix]+u*lattice[y*128+((ix+1)%n)];
  }
  for(let y=0;y<size;y++){
   const iy=Math.floor(y/step),dy=y/step-iy,v=dy*dy*(3-2*dy);
   const a=iy*size,b=((iy+1)%n)*size;
   for(let x=0;x<size;x++){
    const noise=(1-v)*rows[a+x]+v*rows[b+x],i=y*size+x;
    sum[i]+=noise*amp;
    if(n===64)pixels[4*i+1]=Math.round(noise*255);
    if(n===128){
     pixels[4*i]=Math.round(sum[i]*255);
     pixels[4*i+2]=Math.round(noise*255);
     pixels[4*i+3]=255;
    }
   }
  }
 }
 return {size,pixels};
}

// The volume has three periodic lattices. Interpolate each plane once in
// X and Y before mixing adjacent planes in Z, in the original arithmetic order.
export function cloudVolume(){
 const n=64,plane=n*n,data=new Uint8Array(plane*n*4),sum=new Float64Array(plane*n);
 const corners=new Float64Array(32*32*32),rows=new Float64Array(32*n),slices=new Float64Array(32*plane);
 for(let z=0;z<32;z++)for(let y=0;y<32;y++)for(let x=0;x<32;x++){
  let a=Math.imul(x,374761393)^Math.imul(y,668265263)^Math.imul(z,1442695041);
  a=Math.imul(a^(a>>>13),1274126177);
  corners[z*1024+y*32+x]=((a^(a>>>16))>>>0)/4294967295;
 }
 for(const size of [8,16,32]){
  const step=n/size,weight=size===8?.66:size===16?.25:.09;
  for(let z=0;z<size;z++){
   for(let y=0;y<size;y++){
    const start=z*1024+y*32;
    for(let x=0;x<n;x++){
     const ix=Math.floor(x/step),dx=x/step-ix,u=dx*dx*(3-2*dx);
     rows[y*n+x]=(1-u)*corners[start+ix]+u*corners[start+(ix+1)%size];
    }
   }
   for(let y=0;y<n;y++){
    const iy=Math.floor(y/step),dy=y/step-iy,v=dy*dy*(3-2*dy);
    const a=iy*n,b=((iy+1)%size)*n;
    for(let x=0;x<n;x++)slices[z*plane+y*n+x]=(1-v)*rows[a+x]+v*rows[b+x];
   }
  }
  for(let z=0;z<n;z++){
   const iz=Math.floor(z/step),dz=z/step-iz,w=dz*dz*(3-2*dz);
   const a=iz*plane,b=((iz+1)%size)*plane;
   for(let xy=0;xy<plane;xy++){
    const i=z*plane+xy,value=(1-w)*slices[a+xy]+w*slices[b+xy];
    sum[i]+=value*weight;
    if(size===16)data[4*i+1]=Math.round(value*255);
    if(size===32){
     data[4*i]=Math.round(sum[i]*255);
     data[4*i+2]=Math.round(value*255);
     data[4*i+3]=255;
    }
   }
  }
 }
 return {n,data};
}
