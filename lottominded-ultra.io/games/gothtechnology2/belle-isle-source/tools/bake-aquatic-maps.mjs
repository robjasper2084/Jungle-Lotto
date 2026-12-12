/** Bake the four original 2K Higgsfield PNGs to game maps. Requires ffmpeg with libwebp.
 * Usage: node ../tools/bake-aquatic-maps.mjs fish.png plants.png fish-alt.png plants-alt.png */
import {execFileSync} from 'node:child_process';
import {mkdirSync,writeFileSync} from 'node:fs';
const out=new URL('../game/src/belle/aquatic/',import.meta.url);
const N=2048,H=N/2;
mkdirSync(out,{recursive:true});
function read(file){
 const dims=execFileSync('ffprobe',['-v','error','-select_streams','v:0','-show_entries','stream=width,height','-of','csv=p=0',file],{encoding:'utf8'}).trim();
 if(dims!=='2048,2048')throw Error('Expected a 2048-square image: '+file);
 const input=execFileSync('ffmpeg',['-v','error','-threads','1','-i',file,'-frames:v','1','-pix_fmt','rgba','-f','rawvideo','-'],{maxBuffer:N*N*5});
 if(input.length!==N*N*4)throw Error('Expected a 2048-square RGBA sheet');
 return input;
}
function save(name,a,b,size,quality){
 const stride=size*4,pixels=Buffer.alloc(stride*size*2);
 for(let y=0;y<size;y++){
  a.copy(pixels,2*y*stride,y*stride,(y+1)*stride);
  b.copy(pixels,(2*y+1)*stride,y*stride,(y+1)*stride);
 }
 const input=['-v','error','-f','rawvideo','-pix_fmt','rgba','-s',(2*size)+'x'+size,'-i','-','-frames:v','1','-c:v','libwebp','-threads','1','-quality',String(quality),'-f','webp','-'];
 const data=execFileSync('ffmpeg',input,{input:pixels,maxBuffer:N*N*4});
 writeFileSync(new URL(name+'.webp',out),data);
 console.log(name,data.length);
}
function bake(fish,plants){
const height=new Float32Array(H*H),normal=Buffer.alloc(H*H*4);
for(let y=0;y<N;y++)for(let x=0;x<N;x++){
 const i=(y*N+x)*4;
 height[(y>>1)*H+(x>>1)]+=(.21*fish[i]+.72*fish[i+1]+.07*fish[i+2])/1020;
 // Reserve a neutral patch for the untextured geometry (eyes, fins and bony scutes).
 if(x<40&&y<40)fish.fill(255,i,i+4);
}
for(let y=0;y<H;y++)for(let x=0;x<H;x++){
 const i=y*H+x,j=i*4;
 // Never take a derivative across species boundaries.
 const edge=(x%512===0||y%512===0||x%512===511||y%512===511||x<20&&y<20);
 const dx=edge?0:1.35*(height[i-1]-height[i+1]),dy=edge?0:1.35*(height[i+H]-height[i-H]);
 const k=127/Math.hypot(dx,dy,1);
 normal[j]=Math.round(128+dx*k);normal[j+1]=Math.round(128+dy*k);normal[j+2]=Math.round(128+k);normal[j+3]=255;
}
// Linear height derived from the plant silhouettes and fine veins. Average
// over 8x8 source pixels so the vertex shader needs only a 256-square map.
const lift=Buffer.alloc(256*256*4);
for(let y=0;y<256;y++)for(let x=0;x<256;x++){
 let h=0;
 for(let j=0;j<8;j++)for(let k=0;k<8;k++){
  const p=((y*8+j)*N+x*8+k)*4;
  h+=plants[p+3]/255*(.28*plants[p]+.65*plants[p+1]+.07*plants[p+2]);
 }
 const i=(y*256+x)*4;
 lift[i]=lift[i+1]=lift[i+2]=Math.round(h/64);lift[i+3]=255;
}
return {fish,plants,normal,lift};
}
const a=bake(read(process.argv[2]),read(process.argv[3]));
const b=bake(read(process.argv[4]),read(process.argv[5]));
save('scales',a.fish,b.fish,N,88);
save('relief',a.normal,b.normal,H,92);
save('flora',a.plants,b.plants,N,89);
save('flex',a.lift,b.lift,256,92);
