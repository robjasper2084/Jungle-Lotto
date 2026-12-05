import {planChase,type ChasePlan} from './chasePlan.ts';
self.onmessage=({data}:MessageEvent<ChasePlan>)=>self.postMessage({epoch:data.epoch,targets:planChase(data)});
