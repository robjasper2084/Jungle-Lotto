import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {cloudField,cloudVolume} from './cloudField.ts';

test('the complete periodic cloud texture matches the original five octaves and two detail channels',()=>{
 const size=512,pixels=new Uint8Array(size*size*4);
 const hash=(x:number,y:number)=>{let n=Math.imul(x,374761393)^Math.imul(y,668265263);n=Math.imul(n^(n>>>13),1274126177);return((n^(n>>>16))>>>0)/4294967295;};
 const noise=(x:number,y:number,n:number)=>{let ix=Math.floor(x),iy=Math.floor(y),u=x-ix,v=y-iy;u=u*u*(3-2*u);v=v*v*(3-2*v);const h=(a:number,b:number)=>hash((a+n)%n,(b+n)%n);return T.MathUtils.lerp(T.MathUtils.lerp(h(ix,iy),h(ix+1,iy),u),T.MathUtils.lerp(h(ix,iy+1),h(ix+1,iy+1),u),v);};
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){let f=0,amp=.55;for(let o=0;o<5;o++){const n=8<<o;f+=noise(x/size*n,y/size*n,n)*amp;amp*=.5;}const i=(y*size+x)*4;pixels[i]=Math.round(f*255);pixels[i+1]=Math.round(noise(x/size*64,y/size*64,64)*255);pixels[i+2]=Math.round(noise(x/size*128,y/size*128,128)*255);pixels[i+3]=255;}
 const result=cloudField();
 assert.equal(result.size,size);
 assert.deepEqual(result.pixels,pixels);
});

test('all voxels of the volumetric sky and its two erosion channels match the original field',()=>{
 const n=64,data=new Uint8Array(n*n*n*4);
 const hash=(x:number,y:number,z:number)=>{let a=Math.imul(x,374761393)^Math.imul(y,668265263)^Math.imul(z,1442695041);a=Math.imul(a^(a>>>13),1274126177);return((a^(a>>>16))>>>0)/4294967295;};
 const noise=(x:number,y:number,z:number,size:number)=>{const ix=Math.floor(x),iy=Math.floor(y),iz=Math.floor(z);let u=x-ix,v=y-iy,w=z-iz;u*=u*(3-2*u);v*=v*(3-2*v);w*=w*(3-2*w);const h=(a:number,b:number,c:number)=>hash((a+size)%size,(b+size)%size,(c+size)%size);const mix=T.MathUtils.lerp;return mix(mix(mix(h(ix,iy,iz),h(ix+1,iy,iz),u),mix(h(ix,iy+1,iz),h(ix+1,iy+1,iz),u),v),mix(mix(h(ix,iy,iz+1),h(ix+1,iy,iz+1),u),mix(h(ix,iy+1,iz+1),h(ix+1,iy+1,iz+1),u),v),w);};
 for(let z=0;z<n;z++)for(let y=0;y<n;y++)for(let x=0;x<n;x++){const i=((z*n+y)*n+x)*4;const a=noise(x/8,y/8,z/8,8),b=noise(x/4,y/4,z/4,16),c=noise(x/2,y/2,z/2,32);data[i]=Math.round((a*.66+b*.25+c*.09)*255);data[i+1]=Math.round(b*255);data[i+2]=Math.round(c*255);data[i+3]=255;}
 const result=cloudVolume();
 assert.equal(result.n,n);
 assert.deepEqual(result.data,data);
});
