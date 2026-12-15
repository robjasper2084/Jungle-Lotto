import {deerBodyPacked,deerBodyVertexCount,deerBodyIndexCount} from './deerBodyData.mjs';
import {deerBodyWeights} from './deerBodySkinning.mjs';

let decoded;
export function makeDeerBody(T){
 if(!decoded){
  const bytes=Uint8Array.from(atob(deerBodyPacked),c=>c.charCodeAt(0)),view=new DataView(bytes.buffer);
  const position=new Float32Array(deerBodyVertexCount*3),normal=new Float32Array(position.length);
  const skinIndex=new Uint16Array(deerBodyVertexCount*4),skinWeight=new Float32Array(skinIndex.length);
  const index=new Uint16Array(deerBodyIndexCount);
  for(let i=0;i<deerBodyVertexCount;i++){
   for(let k=0;k<3;k++){position[i*3+k]=view.getInt16(i*12+k*2,true)/16000;normal[i*3+k]=view.getInt16(i*12+6+k*2,true)/32767;}
   const weights=deerBodyWeights(...position.subarray(i*3,i*3+3));
   const entries=[...weights.entries()].filter(([,weight])=>weight>0);
   for(let k=0;k<entries.length;k++){skinIndex[i*4+k]=entries[k][0];skinWeight[i*4+k]=entries[k][1];}
  }
  for(let i=0;i<index.length;i++)index[i]=view.getUint16(deerBodyVertexCount*12+i*2,true);
  decoded={position,normal,skinIndex,skinWeight,index};
 }
 const geometry=new T.BufferGeometry();
 for(const name of ['position','normal','skinIndex','skinWeight'])geometry.setAttribute(name,new T.BufferAttribute(decoded[name].slice(),name.startsWith('skin')?4:3));
 geometry.setIndex(new T.BufferAttribute(decoded.index.slice(),1));
 return geometry;
}
