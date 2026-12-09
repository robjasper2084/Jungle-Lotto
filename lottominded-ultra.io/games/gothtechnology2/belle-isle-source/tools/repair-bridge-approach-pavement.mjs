/** Correct the copied build asset, never the byte-pinned source/replay asset. */
import {readFile,writeFile} from 'node:fs/promises';
import {repairBridgePavement} from '../game/src/belle/bridgeApproachRepair.mjs';
const dist=new URL('../game/dist/belle/',import.meta.url),metaFile=new URL('pavement.json',dist),binFile=new URL('pavement.bin',dist);
const [map,meta,bytes]=await Promise.all([readFile(new URL('map.json',dist),'utf8').then(JSON.parse),readFile(metaFile,'utf8').then(JSON.parse),readFile(binFile)]);
const result=repairBridgePavement(meta,bytes,map.bridge);
if(!result.receipts.some(p=>p.clipped>0))throw Error('Expected original bridge joint overlap not found');
await writeFile(binFile,result.bytes);
await writeFile(metaFile,JSON.stringify(result.meta));
console.log(JSON.stringify({bridgeApproachRepair:true,originalTriangles:meta.triangles,triangles:result.meta.triangles,originalBytes:bytes.byteLength,bytes:result.bytes.byteLength,parts:result.receipts}));
