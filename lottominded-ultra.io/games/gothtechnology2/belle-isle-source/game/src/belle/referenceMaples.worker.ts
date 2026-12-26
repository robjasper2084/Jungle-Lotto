import {buildCanopies,type CanopySource} from './referenceMaples.ts';

self.onmessage=({data}:MessageEvent<CanopySource>)=>{
 const result=buildCanopies(data),transfer:ArrayBuffer[]=[];
 for(const {matrix,color} of result.tiles.values())transfer.push(matrix.buffer as ArrayBuffer,color.buffer as ArrayBuffer);
 self.postMessage(result,{transfer});
};
