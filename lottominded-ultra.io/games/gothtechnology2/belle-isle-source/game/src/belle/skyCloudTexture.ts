import * as T from 'three';

// Each octave is periodic. Keep two horizontally interpolated rows until
// the next lattice boundary. Float64 preserves the original byte rounding.
export function cloudTexture(){
 const size=512,pixels=new Uint8Array(size*size*4);
 const hash=(x:number,y:number)=>{let n=Math.imul(x,374761393)^Math.imul(y,668265263);n=Math.imul(n^(n>>>13),1274126177);return((n^(n>>>16))>>>0)/4294967295;};
 function octave(n:number){
  const step=size/n,corners=new Float64Array(n);
  const fade=Float64Array.from({length:step},(_,i)=>{const t=i/step;return t*t*(3-2*t);});
  const fill=(y:number,row:Float64Array)=>{
   for(let x=0;x<n;x++)corners[x]=hash(x,y);
   for(let x=0;x<n;x++)for(let i=0;i<step;i++)
    row[x*step+i]=T.MathUtils.lerp(corners[x],corners[(x+1)%n],fade[i]);
  };
  let low=new Float64Array(size),high=new Float64Array(size);
  const result=new Float64Array(size);
  fill(0,high);
  return (y:number)=>{
   if(y%step===0){const prior=low;low=high;high=prior;fill((y/step+1)%n,high);}
   for(let x=0;x<size;x++)result[x]=T.MathUtils.lerp(low[x],high[x],fade[y%step]);
   return result;
  };
 }
 const layer8=octave(8),layer16=octave(16),layer32=octave(32),layer64=octave(64),layer128=octave(128);
 for(let y=0;y<size;y++){
  const a=layer8(y),b=layer16(y),c=layer32(y),d=layer64(y),e=layer128(y);
  for(let x=0;x<size;x++){
   // Preserve octave weights (.55 halved each time) and summation order.
   const f=a[x]*.55+b[x]*.275+c[x]*.1375+d[x]*.06875+e[x]*.034375;
   const i=(y*size+x)*4;
   pixels[i]=Math.round(f*255);
   // Green and blue use the unweighted samples from the last two octaves.
   pixels[i+1]=Math.round(d[x]*255);pixels[i+2]=Math.round(e[x]*255);pixels[i+3]=255;
  }
 }
 const texture=new T.DataTexture(pixels,size,size);texture.wrapS=texture.wrapT=T.RepeatWrapping;texture.magFilter=T.LinearFilter;texture.minFilter=T.LinearMipmapLinearFilter;texture.generateMipmaps=true;texture.needsUpdate=true;return texture;
}
