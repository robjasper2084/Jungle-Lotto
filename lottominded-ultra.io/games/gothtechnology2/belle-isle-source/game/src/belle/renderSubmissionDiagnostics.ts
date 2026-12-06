/** Opt-in CPU observations around existing renderer calls. No GPU queries,
 * synchronization, uploads or rendering decisions are added by this observer. */
export const renderSubmissionOperationNames = [
  'matrix', 'directDraw', 'bufferData', 'bufferSubData', 'textureUpload',
  'programCompile', 'programLink', 'programStatus', 'programUse', 'draw',
] as const;
export type RenderSubmissionOperationName = typeof renderSubmissionOperationNames[number];
const operationBits=Object.fromEntries(renderSubmissionOperationNames.map((name,index)=>[name,1<<index])) as Record<RenderSubmissionOperationName,number>;

export interface RenderSubmissionOperation {
  calls:number; cpuMs:number; maxCpuMs:number;
  outsideDirectCalls:number; outsideDirectCpuMs:number;
}
export interface RenderDirectDrawRow {
  cpuMs:number;
  objectId:number|null; object:string; parentId:number|null; parent:string;
  geometryId:number|null; materialId:number|null; material:string; materialType:string;
}
export const renderProgramLinkLimit=128;
export const renderProgramKeyLimit=8192;
const lightUniformNames=['directionalLights','pointLights','spotLights','hemisphereLights','rectAreaLights','directionalLightShadows','pointLightShadows','spotLightShadows','spotLightMap'] as const;
type TextureReceipt={id:number|null;mapping:number|null;width:number|null;height:number|null};
export interface RenderProgramState {
  available:boolean;programId:number|null;cacheKey:string|null;cacheKeyLength:number|null;
  materialVersion:number|null;preparedVersion:number|null;lightsStateVersion:number|null;
  toneMapping:number|null;outputColorSpace:string|null;numClippingPlanes:number|null;numIntersection:number|null;
  environment:TextureReceipt|null;envMap:TextureReceipt|null;fog:string|null;
  uniformLightCounts:Record<typeof lightUniformNames[number],number|null>;
}
export interface RenderProgramContext {
  available:boolean;environment:TextureReceipt|null;fog:string|null;
  target:{texture:TextureReceipt|null;width:number|null;height:number|null}|null;
  toneMapping:number|null;outputColorSpace:string|null;shadowEnabled:boolean|null;shadowType:number|null;
}
export interface RenderProgramLinkRow extends RenderDirectDrawRow {
  linkCalls:number;completed:boolean;
  before:RenderProgramState;after:RenderProgramState;
  atLink:RenderProgramContext;afterDraw:RenderProgramContext;
}
export interface RenderSubmissionFrame {
  operations:Record<RenderSubmissionOperationName,RenderSubmissionOperation>;
  invalidObservations:number;
  topDirectDraws:RenderDirectDrawRow[];
  programLinks:RenderProgramLinkRow[];
  linkedDirectDraws:number;linkedDirectCalls:number;droppedProgramLinks:number;
}
export interface RenderSubmissionHookCoverage {
  name:string; status:'installed'|'missing'|'failed'; reason?:string;
}
export interface RenderSubmissionCoverage {
  installed:boolean;
  status:'complete'|'partial'|'unavailable'|'disposed';
  context:'available'|'missing'|'failed';
  hooks:RenderSubmissionHookCoverage[];
  notes:string[];
}
export interface RenderSubmissionProbe {
  beginFrame(enabled:boolean):void;
  finishFrame():RenderSubmissionFrame|undefined;
  cancelFrame():void;
  dispose():void;
  coverage():RenderSubmissionCoverage;
}

const notes = [
  'CPU wall-clock observations only; native call duration is not GPU execution time or proof of driver transfers. No byte counts are inferred.',
  'Each operation cpuMs is the union of its active call scopes. Same-operation reentry counts every call without counting its time twice. Different operation scopes can overlap and must not be added as disjoint phases.',
  'directDraw includes its nested GL work. outsideDirectCpuMs counts only portions with no active directDraw scope; outsideDirectCalls classifies call entry. Both outside fields are zero for directDraw itself.',
  'matrix wraps only the supplied world scene updateMatrixWorld; separate camera and other-object matrix updates are not intercepted.',
  'Only the listed core-context methods are intercepted. Extension calls, including WEBGL_multi_draw, are not intercepted. Missing or failed hooks make coverage partial.',
  'Program status includes status/log and uniform/attribute introspection calls. Texture operations include allocation, copy and mipmap calls. Calls and durations are observations of the original invocations.',
  'Linked direct draws retain cached program state before and after the original call, plus renderer context at its first native link and after the draw. Only existing JavaScript data and Three\'s JS cache/target accessors are read; no shader reflection, GL query or extra draw is issued. Cached uniform arrays can already reflect the current light setup; the raw program cache key is the evidence for the previous compiled layout.',
  'Program receipts retain at most 128 linked direct draws per callback and 8192 UTF-16 code units per raw key; droppedProgramLinks and cacheKeyLength expose truncation. Missing snapshots remain explicit and never change the original timing verdict. Metadata adds diagnostic CPU overhead.',
];
const glHooks:readonly (readonly [string,RenderSubmissionOperationName])[] = [
  ['bufferData','bufferData'], ['bufferSubData','bufferSubData'],
  ...['texImage2D','texSubImage2D','texImage3D','texSubImage3D',
    'compressedTexImage2D','compressedTexSubImage2D','compressedTexImage3D','compressedTexSubImage3D',
    'texStorage2D','texStorage3D','copyTexImage2D','copyTexSubImage2D','copyTexSubImage3D','generateMipmap']
    .map(name=>[name,'textureUpload'] as const),
  ['compileShader','programCompile'], ['linkProgram','programLink'],
  ...['getProgramParameter','getShaderParameter','getProgramInfoLog','getShaderInfoLog',
    'getUniformLocation','getAttribLocation','getActiveUniform','getActiveAttrib',
    'getUniformBlockIndex','getActiveUniformBlockParameter','getUniformIndices','getActiveUniforms']
    .map(name=>[name,'programStatus'] as const),
  ['useProgram','programUse'],
  ...['drawArrays','drawElements','drawRangeElements','drawArraysInstanced','drawElementsInstanced']
    .map(name=>[name,'draw'] as const),
];
type Callable = (this:unknown,...args:unknown[])=>unknown;
type Token = {epoch:number; operation:RenderSubmissionOperationName; start:number|undefined; faults:number;direct?:{args:unknown[];links:number;before:RenderProgramState;atLink?:RenderProgramContext}};
type InstalledHook = {target:object; method:string; own:PropertyDescriptor|undefined; wrapper:Callable; coverage:RenderSubmissionHookCoverage};
const isObject=(value:unknown):value is object=>value!==null&&(typeof value==='object'||typeof value==='function');
const operation=():RenderSubmissionOperation=>({calls:0,cpuMs:0,maxCpuMs:0,outsideDirectCalls:0,outsideDirectCpuMs:0});

export function createEmptyRenderSubmissionFrame():RenderSubmissionFrame {
  const operations={} as Record<RenderSubmissionOperationName,RenderSubmissionOperation>;
  for(const name of renderSubmissionOperationNames)operations[name]=operation();
  return {operations,invalidObservations:0,topDirectDraws:[],programLinks:[],linkedDirectDraws:0,linkedDirectCalls:0,droppedProgramLinks:0};
}

const nullableCount=(n:unknown)=>n===null||typeof n==='number'&&Number.isSafeInteger(n)&&n>=0;
function copyTextureReceipt(value:TextureReceipt|null):TextureReceipt|null {
  if(value===null)return null;
  if(!value||!['id','mapping','width','height'].every(key=>nullableCount(value[key as keyof TextureReceipt])))throw Error('Invalid texture receipt');
  return {id:value.id,mapping:value.mapping,width:value.width,height:value.height};
}
function copyProgramState(value:RenderProgramState):RenderProgramState {
  if(!value||typeof value.available!=='boolean'||!['programId','cacheKeyLength','materialVersion','preparedVersion','lightsStateVersion','toneMapping','numClippingPlanes','numIntersection'].every(key=>nullableCount(value[key as keyof RenderProgramState])))throw Error('Invalid program state');
  if(value.cacheKey!==null&&(typeof value.cacheKey!=='string'||value.cacheKey.length>renderProgramKeyLimit||value.cacheKeyLength===null||value.cacheKeyLength<value.cacheKey.length)||value.cacheKey===null&&value.cacheKeyLength!==null)throw Error('Invalid program key');
  for(const key of ['outputColorSpace','fog'] as const)if(value[key]!==null&&(typeof value[key]!=='string'||value[key]!.length>96))throw Error('Invalid program label');
  const counts={} as RenderProgramState['uniformLightCounts'];
  for(const name of lightUniformNames){if(!nullableCount(value.uniformLightCounts?.[name]))throw Error('Invalid light receipt');counts[name]=value.uniformLightCounts[name];}
  return {available:value.available,programId:value.programId,cacheKey:value.cacheKey,cacheKeyLength:value.cacheKeyLength,
    materialVersion:value.materialVersion,preparedVersion:value.preparedVersion,lightsStateVersion:value.lightsStateVersion,
    toneMapping:value.toneMapping,outputColorSpace:value.outputColorSpace,numClippingPlanes:value.numClippingPlanes,numIntersection:value.numIntersection,
    environment:copyTextureReceipt(value.environment),envMap:copyTextureReceipt(value.envMap),fog:value.fog,uniformLightCounts:counts};
}
function copyProgramContext(value:RenderProgramContext):RenderProgramContext {
  if(!value||typeof value.available!=='boolean'||!nullableCount(value.toneMapping)||!nullableCount(value.shadowType)||value.shadowEnabled!==null&&typeof value.shadowEnabled!=='boolean')throw Error('Invalid render context');
  for(const key of ['outputColorSpace','fog'] as const)if(value[key]!==null&&(typeof value[key]!=='string'||value[key]!.length>96))throw Error('Invalid render label');
  const target=value.target;
  if(target!==null&&(!target||!nullableCount(target.width)||!nullableCount(target.height)))throw Error('Invalid render target');
  return {available:value.available,environment:copyTextureReceipt(value.environment),fog:value.fog,
    target:target===null?null:{width:target.width,height:target.height,texture:copyTextureReceipt(target.texture)},
    toneMapping:value.toneMapping,outputColorSpace:value.outputColorSpace,shadowEnabled:value.shadowEnabled,shadowType:value.shadowType};
}

/** Reject malformed observations without retaining any source object references. */
export function copyRenderSubmissionFrame(value:unknown):RenderSubmissionFrame|null {
  try {
    if(!isObject(value))return null;
    const source=value as RenderSubmissionFrame;
    if(!Number.isSafeInteger(source.invalidObservations)||source.invalidObservations<0||
      !Array.isArray(source.topDirectDraws)||source.topDirectDraws.length>3)return null;
    const result=createEmptyRenderSubmissionFrame();result.invalidObservations=source.invalidObservations;
    for(const name of renderSubmissionOperationNames){
      const item=source.operations[name];
      if(!item||!Number.isSafeInteger(item.calls)||item.calls<0||
        !Number.isSafeInteger(item.outsideDirectCalls)||item.outsideDirectCalls<0||item.outsideDirectCalls>item.calls)return null;
      for(const key of ['cpuMs','maxCpuMs','outsideDirectCpuMs'] as const)
        if(!Number.isFinite(item[key])||item[key]<0)return null;
      result.operations[name]={calls:item.calls,cpuMs:item.cpuMs,maxCpuMs:item.maxCpuMs,
        outsideDirectCalls:item.outsideDirectCalls,outsideDirectCpuMs:item.outsideDirectCpuMs};
    }
    for(const row of source.topDirectDraws){
      if(!row||!Number.isFinite(row.cpuMs)||row.cpuMs<0)return null;
      for(const key of ['objectId','parentId','geometryId','materialId'] as const)
        if(row[key]!==null&&(!Number.isSafeInteger(row[key])||row[key]!<0))return null;
      for(const key of ['object','parent','material','materialType'] as const)
        if(typeof row[key]!=='string'||row[key].length>96)return null;
      result.topDirectDraws.push({cpuMs:row.cpuMs,objectId:row.objectId,object:row.object,
        parentId:row.parentId,parent:row.parent,geometryId:row.geometryId,
        materialId:row.materialId,material:row.material,materialType:row.materialType});
    }
    // Older reports had no key receipts. Preserve their timing observations,
    // but never manufacture a receipt for an unobserved native link.
    if(source.programLinks!==undefined){
      if(!Array.isArray(source.programLinks)||source.programLinks.length>renderProgramLinkLimit)return null;
      for(const key of ['linkedDirectDraws','linkedDirectCalls','droppedProgramLinks'] as const){if(!nullableCount(source[key])||source[key]===null)return null;result[key]=source[key];}
      if(source.linkedDirectDraws!==source.programLinks.length+source.droppedProgramLinks||source.linkedDirectCalls<source.linkedDirectDraws)return null;
      for(const row of source.programLinks){
        const labelFrame=createEmptyRenderSubmissionFrame();labelFrame.topDirectDraws=[row];
        const label=copyRenderSubmissionFrame(labelFrame)?.topDirectDraws[0];
        if(!label||!Number.isSafeInteger(row.linkCalls)||row.linkCalls<1||typeof row.completed!=='boolean')return null;
        result.programLinks.push({...label,linkCalls:row.linkCalls,completed:row.completed,before:copyProgramState(row.before),after:copyProgramState(row.after),atLink:copyProgramContext(row.atLink),afterDraw:copyProgramContext(row.afterDraw)});
      }
      if(result.programLinks.reduce((sum,row)=>sum+row.linkCalls,0)>source.linkedDirectCalls)return null;
    }
    return result;
  }catch{return null;}
}

/** Installation itself is opt-in: callers must not invoke this for ordinary
 * gameplay. Once installed, inactive wrappers forward with zero clock calls. */
export function installRenderSubmissionProbe(renderer:object,scene:object,clock:()=>number=()=>performance.now()):RenderSubmissionProbe {
  return new SubmissionProbe(renderer,scene,clock);
}

class SubmissionProbe implements RenderSubmissionProbe {
  private active=false; private disposed=false; private epoch=0; private faults=0;
  private frame=createEmptyRenderSubmissionFrame(); private lastClock:number|undefined;
  private depths=Object.fromEntries(renderSubmissionOperationNames.map(name=>[name,0])) as Record<RenderSubmissionOperationName,number>;
  private activeOperations=0;
  private hooks:InstalledHook[]=[]; private hookCoverage:RenderSubmissionHookCoverage[]=[];
  private context:RenderSubmissionCoverage['context']='missing';
  private clock:()=>number;
  private renderer:object;private directStack:Token[]=[];
  constructor(renderer:object,scene:object,clock:()=>number){
    this.clock=clock;this.renderer=renderer;
    this.install(renderer,'renderBufferDirect','directDraw','renderer.renderBufferDirect');
    this.install(scene,'updateMatrixWorld','matrix','scene.updateMatrixWorld');
    let gl:unknown;
    try{
      const getContext=Reflect.get(renderer,'getContext');
      if(typeof getContext==='function'){
        gl=Reflect.apply(getContext,renderer,[]);
        this.context=isObject(gl)?'available':'missing';
      }
    }catch{this.context='failed';}
    for(const [name,kind] of glHooks)this.install(isObject(gl)?gl:undefined,name,kind,'gl.'+name);
  }
  private invalid(){this.frame.invalidObservations++;this.faults++;}
  private checkpoint(epoch:number):number|undefined {
    let now:unknown;
    try{now=this.clock();}catch{now=undefined;}
    if(!this.active||epoch!==this.epoch)return;
    if(typeof now!=='number'||!Number.isFinite(now)){
      this.invalid();this.lastClock=undefined;return;
    }
    if(this.lastClock!==undefined){
      const delta=now-this.lastClock;
      if(!Number.isFinite(delta)||delta<0)this.invalid();
      // Low bits preserve the original operation order; depth transitions keep
      // same-operation reentry active until its outermost call completes.
      else for(let remaining=this.activeOperations;remaining;remaining&=remaining-1){
        const name=renderSubmissionOperationNames[31-Math.clz32(remaining&-remaining)];
        const stats=this.frame.operations[name],total=stats.cpuMs+delta;
        if(Number.isFinite(total))stats.cpuMs=total;else this.invalid();
        if(name!=='directDraw'&&this.depths.directDraw===0){
          const outside=stats.outsideDirectCpuMs+delta;
          if(Number.isFinite(outside))stats.outsideDirectCpuMs=outside;else this.invalid();
        }
      }
    }
    this.lastClock=now;return now;
  }
  private enter(operation:RenderSubmissionOperationName):Token|undefined {
    const epoch=this.epoch,start=this.checkpoint(epoch);
    if(!this.active||epoch!==this.epoch)return;
    const stats=this.frame.operations[operation];stats.calls++;
    if(operation!=='directDraw'&&this.depths.directDraw===0)stats.outsideDirectCalls++;
    if(this.depths[operation]++===0)this.activeOperations|=operationBits[operation];
    return {epoch,operation,start,faults:this.faults};
  }
  private leave(token:Token,args:unknown[],completed:boolean){
    if(!this.active||token.epoch!==this.epoch)return;
    const end=this.checkpoint(token.epoch);
    if(!this.active||token.epoch!==this.epoch)return;
    if(--this.depths[token.operation]===0)this.activeOperations&=~operationBits[token.operation];
    if(token.direct){
      const index=this.directStack.lastIndexOf(token);if(index>=0)this.directStack.splice(index,1);
      if(token.direct.links){
        this.frame.linkedDirectDraws++;this.frame.linkedDirectCalls+=token.direct.links;
        if(this.frame.programLinks.length>=renderProgramLinkLimit)this.frame.droppedProgramLinks++;
        else{
          const duration=token.start!==undefined&&end!==undefined&&end>=token.start?end-token.start:0;
          const row={...this.drawRow(Number.isFinite(duration)?duration:0,args),linkCalls:token.direct.links,completed,
            before:token.direct.before,after:this.programState(args[3]),atLink:token.direct.atLink!,afterDraw:this.programContext(args[1])};
          if(this.active&&token.epoch===this.epoch)this.frame.programLinks.push(row);
        }
      }
    }
    if(!this.active||token.epoch!==this.epoch)return;
    if(token.start===undefined||end===undefined||token.faults!==this.faults)return;
    const duration=end-token.start;
    if(!Number.isFinite(duration)||duration<0){this.invalid();return;}
    const stats=this.frame.operations[token.operation];stats.maxCpuMs=Math.max(stats.maxCpuMs,duration);
    if(token.operation==='directDraw')this.recordDraw(duration,args);
  }
  private read(value:unknown,key:string):unknown {
    if(!isObject(value))return;
    try{
      const descriptor=Object.getOwnPropertyDescriptor(value,key);
      if(!descriptor)return;
      if('value' in descriptor)return descriptor.value;
      // Labels are optional. Do not execute application accessors merely to
      // describe a slow draw, even when an accessor could return a valid label.
      this.invalid();return;
    }catch{this.invalid();return;}
  }
  private id(value:unknown):number|null{return typeof value==='number'&&Number.isSafeInteger(value)&&value>=0?value:null;}
  private label(value:unknown):string{return typeof value==='string'?value.slice(0,96):'';}
  private drawRow(cpuMs:number,args:unknown[]):RenderDirectDrawRow{
    const object=args[4],material=args[3],geometry=args[2],parent=this.read(object,'parent');
    return {cpuMs,
      objectId:this.id(this.read(object,'id')),object:this.label(this.read(object,'name')),
      parentId:this.id(this.read(parent,'id')),parent:this.label(this.read(parent,'name')),
      geometryId:this.id(this.read(geometry,'id')),materialId:this.id(this.read(material,'id')),
      material:this.label(this.read(material,'name')),materialType:this.label(this.read(material,'type'))};
  }
  private recordDraw(cpuMs:number,args:unknown[]){
    const top=this.frame.topDirectDraws;
    if(top.length===3&&cpuMs<=top[2].cpuMs)return;
    const row=this.drawRow(cpuMs,args);
    if(top.length<3)top.push(row);else top[2]=row;
    top.sort((a,b)=>b.cpuMs-a.cpuMs);
  }
  private metadataFaults=0;
  /** Own data fields only: in particular, Texture.image and
   * WebGLRenderer.outputColorSpace accessors are deliberately not invoked. */
  private data(value:unknown,key:string):unknown {
    if(!isObject(value))return;
    try{const descriptor=Object.getOwnPropertyDescriptor(value,key);if(!descriptor)return;
      if('value' in descriptor)return descriptor.value;
    }catch{/* A hostile metadata object never replaces the native result. */}
    this.metadataFaults++;
  }
  private text(value:unknown):string|null{return typeof value==='string'?value.slice(0,96):null;}
  private texture(value:unknown):TextureReceipt|null {
    if(!isObject(value))return null;
    const source=this.data(value,'source'),image=isObject(source)?this.data(source,'data'):this.data(value,'image');
    return {id:this.id(this.data(value,'id')),mapping:this.id(this.data(value,'mapping')),width:this.id(this.data(image,'width')),height:this.id(this.data(image,'height'))};
  }
  private fog(value:unknown):string|null {
    if(value===null||value===undefined)return null;
    return this.data(value,'isFogExp2')===true?'FogExp2':this.data(value,'isFog')===true?'Fog':'unknown';
  }
  private programState(material:unknown):RenderProgramState {
    try{return this.readProgramState(material);}catch{
      return {available:false,programId:null,cacheKey:null,cacheKeyLength:null,materialVersion:null,preparedVersion:null,lightsStateVersion:null,
        toneMapping:null,outputColorSpace:null,numClippingPlanes:null,numIntersection:null,environment:null,envMap:null,fog:null,
        uniformLightCounts:Object.fromEntries(lightUniformNames.map(name=>[name,null])) as RenderProgramState['uniformLightCounts']};
    }
  }
  private readProgramState(material:unknown):RenderProgramState {
    const faults=this.metadataFaults,cache=this.data(this.renderer,'properties');
    const has=this.data(cache,'has'),get=this.data(cache,'get');let properties:unknown,available=false;
    // These are Three's existing JavaScript WeakMap accessors. has() avoids
    // allocating an empty native-material cache just for observation.
    try{if(isObject(material)&&typeof has==='function'&&typeof get==='function'){
      if(Reflect.apply(has,cache,[material])===true)properties=Reflect.apply(get,cache,[material]);
      available=true;
    }}catch{this.metadataFaults++;}
    const program=this.data(properties,'currentProgram'),key=this.data(program,'cacheKey'),uniforms=this.data(properties,'uniforms');
    const uniformLightCounts={} as RenderProgramState['uniformLightCounts'];
    for(const name of lightUniformNames){const value=this.data(this.data(uniforms,name),'value');uniformLightCounts[name]=Array.isArray(value)?this.id(this.data(value,'length')):null;}
    const result:RenderProgramState={available,programId:this.id(this.data(program,'id')),cacheKey:typeof key==='string'?key.slice(0,renderProgramKeyLimit):null,cacheKeyLength:typeof key==='string'?key.length:null,
      materialVersion:this.id(this.data(material,'version')),preparedVersion:this.id(this.data(properties,'__version')),lightsStateVersion:this.id(this.data(properties,'lightsStateVersion')),
      toneMapping:this.id(this.data(properties,'toneMapping')),outputColorSpace:this.text(this.data(properties,'outputColorSpace')),
      numClippingPlanes:this.id(this.data(properties,'numClippingPlanes')),numIntersection:this.id(this.data(properties,'numIntersection')),
      environment:this.texture(this.data(properties,'environment')),envMap:this.texture(this.data(properties,'envMap')),fog:this.fog(this.data(properties,'fog')),uniformLightCounts};
    result.available&&=faults===this.metadataFaults;return result;
  }
  private programContext(scene:unknown):RenderProgramContext {
    try{return this.readProgramContext(scene);}catch{
      return {available:false,environment:null,fog:null,target:null,toneMapping:null,outputColorSpace:null,shadowEnabled:null,shadowType:null};
    }
  }
  private readProgramContext(scene:unknown):RenderProgramContext {
    const faults=this.metadataFaults,getTarget=this.data(this.renderer,'getRenderTarget'),shadow=this.data(this.renderer,'shadowMap');
    let target:unknown,available=false;
    // getRenderTarget() reads Three's current JS pointer; no WebGL state query.
    try{if(typeof getTarget==='function'){target=Reflect.apply(getTarget,this.renderer,[]);available=target===null||isObject(target);}}
    catch{this.metadataFaults++;}
    const enabled=this.data(shadow,'enabled');
    const textures=this.data(target,'textures');
    const result:RenderProgramContext={available,environment:this.texture(this.data(scene,'environment')),fog:this.fog(this.data(scene,'fog')),
      target:isObject(target)?{texture:this.texture(Array.isArray(textures)?this.data(textures,'0'):this.data(target,'texture')),width:this.id(this.data(target,'width')),height:this.id(this.data(target,'height'))}:null,
      toneMapping:this.id(this.data(this.renderer,'toneMapping')),outputColorSpace:this.text(this.data(this.renderer,'_outputColorSpace')),
      shadowEnabled:typeof enabled==='boolean'?enabled:null,shadowType:this.id(this.data(shadow,'type'))};
    result.available&&=faults===this.metadataFaults;return result;
  }
  private beginDirect(token:Token,args:unknown[]){
    const before=this.programState(args[3]);
    if(!this.active||token.epoch!==this.epoch)return;
    token.direct={args,links:0,before};this.directStack.push(token);
  }
  private linked(){
    const token=this.directStack.at(-1);
    if(!token?.direct||token.epoch!==this.epoch)return;
    if(token.direct.links++===0)token.direct.atLink=this.programContext(token.direct.args[1]);
  }
  private install(target:object|undefined,method:string,kind:RenderSubmissionOperationName,name:string){
    const coverage:RenderSubmissionHookCoverage={name,status:'missing'};this.hookCoverage.push(coverage);
    if(!target){coverage.reason='context-unavailable';return;}
    let own:PropertyDescriptor|undefined,wrapper:Callable|undefined;
    try{
      own=Object.getOwnPropertyDescriptor(target,method);
      let descriptor=own,owner:object|null=target,levels=0;
      // Do not invoke accessors or override nonwritable inherited methods.
      while(!descriptor&&(owner=Object.getPrototypeOf(owner))){
        if(++levels>64){coverage.status='failed';coverage.reason='prototype-chain-too-deep';return;}
        descriptor=Object.getOwnPropertyDescriptor(owner,method);
      }
      if(descriptor&&(!('value' in descriptor)||descriptor.writable===false)){
        coverage.status='failed';coverage.reason='accessor-or-nonwritable';return;
      }
      const original=Reflect.get(target,method);
      if(typeof original!=='function')return;
      const probe=this;
      wrapper=function(this:unknown,...args:unknown[]){
        if(!probe.active||probe.disposed)return Reflect.apply(original,this,args);
        const token=probe.enter(kind);
        if(token&&kind==='directDraw')probe.beginDirect(token,args);
        if(token&&kind==='programLink')probe.linked();
        let completed=false;
        try{const result=Reflect.apply(original,this,args);completed=true;return result;}
        finally{if(token)probe.leave(token,args,completed);}
      };
      Object.defineProperty(target,method,own?{...own,value:wrapper}:{value:wrapper,writable:true,configurable:true,enumerable:false});
      if(Object.getOwnPropertyDescriptor(target,method)?.value!==wrapper)throw Error('Hook unavailable');
      coverage.status='installed';
      this.hooks.push({target,method,own,wrapper,coverage});
    }catch{
      coverage.status='failed';coverage.reason='hook-install-failed';
      if(wrapper)try{
        if(Object.getOwnPropertyDescriptor(target,method)?.value===wrapper){
          if(own)Object.defineProperty(target,method,own);else Reflect.deleteProperty(target,method);
        }
      }catch{/* A hostile/frozen target is reported as failed; original calls are never issued here. */}
    }
  }
  beginFrame(enabled:boolean){
    this.cancelFrame();
    if(!enabled||this.disposed)return;
    this.frame=createEmptyRenderSubmissionFrame();this.faults=0;this.active=true;
  }
  finishFrame():RenderSubmissionFrame|undefined {
    if(!this.active)return;
    if(renderSubmissionOperationNames.some(name=>this.depths[name]>0))this.invalid();
    const result=copyRenderSubmissionFrame(this.frame)??undefined;
    this.cancelFrame();return result;
  }
  cancelFrame(){
    this.active=false;this.epoch++;this.lastClock=undefined;
    this.activeOperations=0;this.directStack=[];
    for(const name of renderSubmissionOperationNames)this.depths[name]=0;
  }
  coverage():RenderSubmissionCoverage {
    const hooks=this.hookCoverage.map(value=>{
      const result={...value};
      if(result.status!=='installed')return result;
      if(this.disposed){result.status='missing';result.reason='probe-disposed';return result;}
      const hook=this.hooks.find(item=>item.coverage===value);
      try{
        if(!hook||Object.getOwnPropertyDescriptor(hook.target,hook.method)?.value!==hook.wrapper){
          result.status='failed';result.reason='hook-binding-changed';
        }
      }catch{result.status='failed';result.reason='hook-ownership-unavailable';}
      return result;
    });
    const installed=hooks.filter(h=>h.status==='installed').length;
    return {installed:!this.disposed&&installed>0,
      status:this.disposed?'disposed':installed===0?'unavailable':installed===this.hookCoverage.length?'complete':'partial',
      context:this.context,hooks,notes:[...notes]};
  }
  dispose(){
    if(this.disposed)return;
    this.cancelFrame();this.disposed=true;
    for(const hook of this.hooks)try{
      if(Object.getOwnPropertyDescriptor(hook.target,hook.method)?.value!==hook.wrapper)continue;
      if(hook.own)Object.defineProperty(hook.target,hook.method,hook.own);
      else if(!Reflect.deleteProperty(hook.target,hook.method))throw Error('Hook removal failed');
    }catch{hook.coverage.status='failed';hook.coverage.reason='hook-restore-failed';}
    this.hooks=[];
  }
}
