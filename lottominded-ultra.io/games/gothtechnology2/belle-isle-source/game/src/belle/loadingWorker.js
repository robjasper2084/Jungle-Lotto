// Keep one decoder. Fetch only the current shot and the next three, even
// while the map is showing or the viewer has paused a long story.
self.onmessage=({data:urls})=>{
 const fail=()=>postMessage({failed:true});
 let chapter=0,time=0,resume;
 self.onmessage=({data})=>{
  chapter=data.chapter;
  time=data.time;
  resume?.();
 };
 try{
  const media=new MediaSource();
  media.addEventListener('sourceopen',async()=>{
   try{
    const buffer=media.addSourceBuffer('video/mp4; codecs="avc1.64002a"');
    buffer.mode='sequence';
    const change=action=>new Promise((resolve,reject)=>{
     buffer.onupdateend=resolve;buffer.onerror=reject;action();
    });
    for(const [i,url] of urls.entries()){
     while(i>chapter+3)await new Promise(resolve=>{resume=resolve});
     resume=undefined;
     // Leave a margin behind the playhead for keyframes. Trim in batches
     // so the source buffer never needs space for the entire film.
     if(buffer.buffered.length&&time-buffer.buffered.start(0)>30){
      await change(()=>buffer.remove(0,time-12));
     }
     // Buffer the opening chapter before starting the clock on a cold
     // connection. Stream later chapters immediately at lower priority.
     const res=await fetch(url,{priority:i===0?'high':'low'});
     if(!res.ok)throw Error('Missing shot');
     if(i===0){
      const opening=await res.arrayBuffer();
      await change(()=>buffer.appendBuffer(opening));
      continue;
     }
     // Append the original stream incrementally. Backpressure keeps one
     // read outstanding and allows decoding before the whole MP4 arrives.
     const reader=res.body.getReader();
     try{
      for(;;){
       const {done,value}=await reader.read();
       if(done)break;
       await change(()=>buffer.appendBuffer(value));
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
