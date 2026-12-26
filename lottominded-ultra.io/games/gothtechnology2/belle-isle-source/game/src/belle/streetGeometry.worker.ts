import {decodeStreetTiles,type StreetSource} from './streetGeometry.ts';

self.onmessage=({data}:MessageEvent<StreetSource>)=>{
 const result=decodeStreetTiles(data);
 const transfer:ArrayBuffer[]=[];
 for(const tile of result.tiles)for(const array of [tile.p,tile.n,tile.indices])transfer.push(array.buffer as ArrayBuffer);
 self.postMessage(result,{transfer});
};
