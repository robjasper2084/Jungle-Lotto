// Chromium can own the MediaSource off the main thread. One compressed
// 105 s timeline, one hardware decoder, no second 3D context or raw frames.
self.onmessage=({data:urls})=>{
 const fail=()=>postMessage({failed:true});
 try{
  const media=new MediaSource();
  media.addEventListener('sourceopen',async()=>{
   try{
    const buffer=media.addSourceBuffer('video/mp4; codecs="avc1.64002a"');
    buffer.mode='sequence';
    for(const [i,url] of urls.entries()){
     // Buffer the opening chapter before starting the clock on a cold
     // connection. Stream later chapters immediately at lower priority.
     const res=await fetch(url,{priority:i===0?'high':'low'});
     if(!res.ok)throw Error('Missing shot');
     if(i===0){
      const opening=await res.arrayBuffer();
      await new Promise((resolve,reject)=>{
       buffer.onupdateend=resolve;buffer.onerror=reject;buffer.appendBuffer(opening);
      });
      continue;
     }
     // Append the original stream incrementally. Backpressure keeps one
     // read outstanding and allows decoding before the whole MP4 arrives.
     const reader=res.body.getReader();
     try{
      for(;;){
       const {done,value}=await reader.read();
       if(done)break;
       await new Promise((resolve,reject)=>{
        buffer.onupdateend=resolve;buffer.onerror=reject;buffer.appendBuffer(value);
       });
      }
     }finally{reader.releaseLock()}
    }
    media.endOfStream();
   }catch{fail()}
  },{once:true});
  const handle=media.handle;
  postMessage({handle},[handle]);
 }catch{fail()}
};
