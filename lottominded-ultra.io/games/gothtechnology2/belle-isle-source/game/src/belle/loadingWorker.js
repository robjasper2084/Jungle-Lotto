// Chromium can own the MediaSource off the main thread. One compressed
// 28 s timeline, one hardware decoder, no second 3D context or raw frames.
self.onmessage=({data:urls})=>{
 const fail=()=>postMessage({failed:true});
 try{
  const media=new MediaSource();
  media.addEventListener('sourceopen',async()=>{
   try{
    const buffer=media.addSourceBuffer('video/mp4; codecs="avc1.64002a"');
    buffer.mode='sequence';
    for(const [i,url] of urls.entries()){
     // Let island textures use the network before later chapters.
     if(i>=2)await new Promise(resolve=>setTimeout(resolve,4700));
     const res=await fetch(url,{priority:i===0?'auto':'low'});
     if(!res.ok)throw Error('Missing shot');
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
