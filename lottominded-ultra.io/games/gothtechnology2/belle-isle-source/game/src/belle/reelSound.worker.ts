import {narration,reelSound} from './reelScore.ts';

// Synthesis stays off the rendering thread and out of the initial page load.
let recording:Promise<Int16Array|undefined>|undefined;
self.onmessage=async({data}:{data:{shot:Parameters<typeof reelSound>[0];url:string}})=>{
 const {shot,url}=data;
 if((shot==='map'||narration[shot])&&!recording){
  // After opt-in, use the map time to fetch Jasper in parallel with the score.
  // A slow connection can retry at the next spoken chapter without pausing video.
  const controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),shot==='map'?15000:6000);
  recording=fetch(url,{signal:controller.signal}).then(async response=>{
   if(!response.ok)return;
   const bytes=await response.arrayBuffer();
   return bytes.byteLength===787200?new Int16Array(bytes):undefined;
  }).catch(()=>undefined).then(voice=>{
   clearTimeout(timeout);
   if(!voice)recording=undefined;
   return voice;
  });
 }
 const cue=reelSound(shot,narration[shot]?await recording:undefined);
 self.postMessage({shot,...cue},{transfer:[cue.left.buffer,cue.right.buffer]});
};
