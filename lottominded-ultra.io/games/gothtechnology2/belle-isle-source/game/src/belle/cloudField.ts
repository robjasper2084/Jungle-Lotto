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
