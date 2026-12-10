/** Read-only preparation evidence; never changes GL commands or claims equivalence. */
export const warmupBindingMethods=["activeTexture","bindTexture","deleteTexture","bindVertexArray","deleteVertexArray","bindBuffer","deleteBuffer","framebufferTexture2D","framebufferTextureLayer"];
export function createWarmupBindingEvidence(gl) {
 const ids=new WeakMap();let nextId=0;
 const id=value=>value===null?0:value&&typeof value==='object'?(ids.has(value)?ids.get(value):(ids.set(value,++nextId),nextId)):null;
 const textureBindings=new Map(),attachments=new Map(),buffers=new Map(),elementBuffers=new Map(),pointers=new Map(),divisors=new Map(),stats={},writes=new Map(),mipmaps=[];
 let unit='initial-unobserved-unit',vao,drawFramebuffer,readFramebuffer,omittedMipmaps=0,omittedWrites=0,omittedState=0;
 const textureKey=target=>unit+':'+target;
 const put=(map,key,value)=>{if(map.has(key)||map.size<8192)map.set(key,value);else omittedState++;};
 const phaseStats=phase=>stats[phase]??={pointerCalls:0,matchedPointerCalls:0,unattributedPointerCalls:0,divisorCalls:0,matchedDivisorCalls:0,unattributedDivisorCalls:0};
 const same=(a,b)=>!!a&&a.length===b.length&&a.every((v,i)=>Object.is(v,b[i]));
 function observe(name,args,phase,draw) {
  const [a,b,c,d]=args;
  switch(name){
   case 'activeTexture':unit=typeof a==='number'&&a>=gl.TEXTURE0?String(a):'unknown';return;
   case 'bindTexture':put(textureBindings,textureKey(a),b);return;
   case 'deleteTexture':for(const [k,v] of textureBindings)if(v===a)textureBindings.delete(k);for(const [k,v] of attachments)if(v===a)attachments.delete(k);return;
   case 'bindFramebuffer':if(a===gl.FRAMEBUFFER||a===gl.DRAW_FRAMEBUFFER)drawFramebuffer=b;if(a===gl.FRAMEBUFFER||a===gl.READ_FRAMEBUFFER)readFramebuffer=b;return;
   case 'framebufferTexture2D':
   case 'framebufferTextureLayer':{
    const framebuffer=id(a===gl.READ_FRAMEBUFFER?readFramebuffer:drawFramebuffer);
    if(framebuffer!==null&&framebuffer!==0)put(attachments,framebuffer+':'+b,name==='framebufferTexture2D'?d:c);
    return;
   }
   case 'bindVertexArray':vao=a;return;
   case 'deleteVertexArray':if(vao===a)vao=undefined;return;
   case 'bindBuffer':{
    if(a===gl.ELEMENT_ARRAY_BUFFER){const v=id(vao);if(v!==null)put(elementBuffers,v,b);}
    else put(buffers,a,b);
    return;
   }
   case 'deleteBuffer':for(const [k,v] of buffers)if(v===a)buffers.delete(k);for(const [k,v] of elementBuffers)if(v===a)elementBuffers.delete(k);return;
  }
  if(!phase)return;
  if(name==='generateMipmap'){
   if(mipmaps.length>=16){omittedMipmaps++;return;}
   const handle=textureBindings.get(textureKey(a));
   const textureId=id(handle);
   mipmaps.push({phase,target:a,unit,textureId,handle,draw:draw??null,framebufferAttachments:handle?[...attachments].filter(([,v])=>v===handle).map(([k])=>k):[]});
  }else if(name==='vertexAttribPointer'||name==='vertexAttribIPointer'){
   const row=phaseStats(phase);row.pointerCalls++;
   const v=id(vao),buffer=id(buffers.get(gl.ARRAY_BUFFER));
   if(v===null||buffer===null||buffer===0||typeof a!=='number'){row.unattributedPointerCalls++;return;}
   const key=v+':'+a,tuple=[name,buffer,...args];
   if(same(pointers.get(key),tuple))row.matchedPointerCalls++;
   put(pointers,key,tuple);
  }else if(name==='vertexAttribDivisor'){
   const row=phaseStats(phase);row.divisorCalls++;
   const v=id(vao);if(v===null||typeof a!=='number'){row.unattributedDivisorCalls++;return;}
   const key=v+':'+a;
   if(divisors.has(key)&&Object.is(divisors.get(key),b))row.matchedDivisorCalls++;
   put(divisors,key,b);
  }else if(name==='bufferData'||name==='bufferSubData'){
   const handle=a===gl.ELEMENT_ARRAY_BUFFER?elementBuffers.get(id(vao)):buffers.get(a);
   const bufferId=id(handle);
   const key=phase+':'+a+':'+bufferId;
   if(!writes.has(key)&&writes.size>=64){omittedWrites++;return;}
   if(!writes.has(key))writes.set(key,{phase,target:a,bufferId,allocations:0,subUpdates:0});
   const row=writes.get(key);
   if(name==='bufferData')row.allocations++;else row.subUpdates++;
  }
 }
 function report(resolveTexture){
  return {mipmaps:mipmaps.map(({handle,...row})=>{
   let owners=[];if(handle&&resolveTexture)try{owners=resolveTexture(handle)??[];}catch{/* unavailable identity */}
   return {...row,owners};
  }),vertexAttributes:stats,bufferWrites:[...writes.values()],omittedMipmaps,omittedWrites,omittedState,
  note:'Observed native calls only; no GL state queries, byte comparison, state reuse, or skipped commands. Matched attribute tuples are candidates, not proof of safe suppression. Unknown initial bindings and extension attachments remain unknown.'};
 }
 return {observe,report};
}
export function findWarmupTextureOwners(scene,properties,handle) {
 if(!handle||typeof properties?.has!=='function'||typeof properties?.get!=='function')return [];
 const rows=[],seen=new Set(),materials=new Set();
 const add=(texture,owner,slot)=>{
  if(rows.length>=24||!texture?.isTexture||!properties.has(texture)||properties.get(texture).__webglTexture!==handle)return;
  const key=texture.uuid+':'+owner+':'+slot;if(seen.has(key))return;seen.add(key);
  const img=texture.image;const url=img?.currentSrc||img?.src;
  rows.push({textureId:typeof texture.id==='number'?texture.id:null,uuid:texture.uuid??null,name:texture.name??'',owner,slot,version:texture.version??null,
   renderTarget:!!texture.isRenderTargetTexture,width:img?.width??null,height:img?.height??null,
   source:typeof url==='string'&&!url.startsWith('data:')?url.slice(0,512):null});
 };
 const uniforms=(u,owner)=>{for(const [slot,entry] of Object.entries(u??{})){
  const v=entry?.value;if(Array.isArray(v))v.forEach((t,i)=>add(t,owner,slot+'['+i+']'));else add(v,owner,slot);
 }};
 add(scene.background,'scene','background');add(scene.environment,'scene','environment');
 scene.traverse(object=>{
  if(rows.length>=24)return;
  const list=Array.isArray(object.material)?object.material:object.material?[object.material]:[];
  for(const m of list){
   if(!m||materials.has(m))continue;materials.add(m);
   const owner=(m.name||m.type||'material')+' #'+(m.id??'unknown');
   for(const [slot,value] of Object.entries(m))add(value,owner,slot);
   uniforms(m.uniforms,owner);
   if(properties.has(m))uniforms(properties.get(m).uniforms,owner);
  }
 });
 return rows;
}
