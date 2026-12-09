import {planDogChase,type DogChaseMessage,type DogChaseCancel,type DogChaseResult} from './dogChasePlan.ts';

// This entry is bundled by Vite as a dedicated module worker. No DOM, scene,
// Three.js object, callback, or collision permission crosses this boundary.
const scope=self as unknown as {onmessage:((event:MessageEvent<DogChaseMessage|DogChaseCancel>)=>void)|null;postMessage:(value:DogChaseResult)=>void};
let generation=-1,cancelledThrough=-1;
scope.onmessage=event=>{
 const message=event.data;if(!message||!Number.isInteger(message.requestId)||!Number.isInteger(message.generation))return;
 if(message.type==='cancel'){generation=Math.max(generation,message.generation);cancelledThrough=Math.max(cancelledThrough,message.requestId);return;}
 if(message.type!=='plan'||message.generation<generation||message.requestId<=cancelledThrough)return;
 generation=message.generation;
 const result=planDogChase(message,message.requestId);
 scope.postMessage(result);
};
