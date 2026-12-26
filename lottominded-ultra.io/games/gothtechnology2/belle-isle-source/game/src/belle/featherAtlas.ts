import * as T from 'three';

// Higgsfield feather study. Use the same GPU texture for all near flocks.
export type Tract='wing'|'mottle'|'down'|'flank'|'bare';
let shared:T.Texture|undefined;
export function featherAtlas(){
 if(typeof Image==='undefined')return null;
 if(!shared){
  const canvas=document.createElement('canvas');canvas.width=canvas.height=1;
  const ctx=canvas.getContext('2d')!;ctx.fillStyle='white';ctx.fillRect(0,0,1,1);
  const map=new T.Texture<HTMLCanvasElement|HTMLImageElement>(canvas);map.needsUpdate=true;
  map.name='Belle Isle · Higgsfield plumage';map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
  new T.ImageLoader().load('./belle/birds/plumage.webp',image=>{
   map.image=image;map.needsUpdate=true;
  });
  shared=map;
 }
 return shared;
}

// Sample within a padded tile. Keep the bill and eyes on a single neutral texel.
// Coordinates run from the crown towards the tail on both sides of the bird.
export function featherUV(g:T.BufferGeometry,tract:Tract,backwards=0){
 const uv=g.attributes.uv,colors=g.attributes.color;
 const right=tract==='mottle'||tract==='flank',upper=tract==='mottle'||tract==='wing';
 const gain=tract==='wing'?2.62:tract==='flank'?2.12:tract==='mottle'?1.82:1.20;
 for(let i=0;i<uv.count;i++){
  const u=T.MathUtils.clamp(uv.getX(i),0,1),v=T.MathUtils.clamp(uv.getY(i),0,1);
  const a=u*2*Math.PI,s=Math.sin(v*Math.PI);
  const y=-Math.cos(v*Math.PI),z=Math.sin(a)*s;
  const across=backwards?.5+.46*(y*.88-z*.32):u;
  const along=tract==='mottle'&&!backwards?Math.abs(2*v-1):backwards?.5+.46*(z*.88+y*.32):v;
  if(tract==='bare')uv.setXY(i,.241,.265);
  else uv.setXY(i,(right?.52:.02)+.46*across,(upper?.52:.02)+.46*along);
  colors.setXYZ(i,colors.getX(i)*gain,colors.getY(i)*gain,colors.getZ(i)*gain);
 }
}
