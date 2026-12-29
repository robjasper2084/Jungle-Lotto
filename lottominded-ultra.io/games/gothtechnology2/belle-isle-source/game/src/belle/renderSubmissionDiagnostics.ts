/** Opt-in CPU observations around existing renderer calls. No GPU queries,
 * synchronization, uploads or rendering decisions are added by this observer. */
export const renderSubmissionOperationNames = [
  'matrix', 'directDraw', 'bufferData', 'bufferSubData', 'textureUpload',
  'programCompile', 'programLink', 'programStatus', 'programUse', 'draw',
] as const;
export type RenderSubmissionOperationName = typeof renderSubmissionOperationNames[number];
const directDrawIndex=renderSubmissionOperationNames.indexOf('directDraw');

export interface RenderSubmissionOperation {
  calls:number; cpuMs:number; maxCpuMs:number;
  outsideDirectCalls:number; outsideDirectCpuMs:number;
}
// The historical programStatus aggregate is retained byte-for-byte in shape.
export const shaderQueryNames=['linkStatus','compileStatus','parallelCompletion','uniformReflection','attributeReflection','otherQueries'] as const;
export type ShaderQueryName=typeof shaderQueryNames[number];
type ShaderQueryStats=Record<ShaderQueryName,RenderSubmissionOperation>;
const queryBits=Object.fromEntries(shaderQueryNames.map((name,i)=>[name,1<<i])) as Record<ShaderQueryName,number>;
function shaderQuery(method:string,args:unknown[]):ShaderQueryName{
 // WebGL's numeric enums avoid additional GL access or status queries.
 if(method==='getProgramParameter'){
  switch(args[1]){
   case 0x8b82:return 'linkStatus';
   case 0x91b1:return 'parallelCompletion';
   case 0x8b86:case 0x8a36:return 'uniformReflection';
   case 0x8b89:return 'attributeReflection';
   default:return 'otherQueries';
  }
 }
 if(method==='getShaderParameter')return args[1]===0x8b81?'compileStatus':args[1]===0x91b1?'parallelCompletion':'otherQueries';
 if(method==='getAttribLocation'||method==='getActiveAttrib')return 'attributeReflection';
 if(method==='getUniformLocation'||method==='getActiveUniform'||method==='getUniformBlockIndex'||method==='getActiveUniformBlockParameter'||method==='getUniformIndices'||method==='getActiveUniforms')return 'uniformReflection';
 return 'otherQueries';
}
export interface RenderDirectDrawRow {
  cpuMs:number;
  objectId:number|null; object:string; parentId:number|null; parent:string;
  geometryId:number|null; materialId:number|null; material:string; materialType:string;
}
export interface RenderSubmissionFrame {
  operations:Record<RenderSubmissionOperationName,RenderSubmissionOperation>;
  shaderQueries?:ShaderQueryStats;
  invalidObservations:number;
  topDirectDraws:RenderDirectDrawRow[];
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
type InstalledHook = {target:object; method:string; own:PropertyDescriptor|undefined; wrapper:Callable; coverage:RenderSubmissionHookCoverage};
const isObject=(value:unknown):value is object=>value!==null&&(typeof value==='object'||typeof value==='function');
const operation=():RenderSubmissionOperation=>({calls:0,cpuMs:0,maxCpuMs:0,outsideDirectCalls:0,outsideDirectCpuMs:0});

export function createEmptyRenderSubmissionFrame():RenderSubmissionFrame {
  const operations={} as Record<RenderSubmissionOperationName,RenderSubmissionOperation>;
  for(const name of renderSubmissionOperationNames)operations[name]=operation();
  return {operations,invalidObservations:0,topDirectDraws:[]};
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
    // Reports recorded before the split have no detail field. Keep those
    // records readable without inventing zero-cost shader observations.
    if(source.shaderQueries!==undefined){
      const queries={} as ShaderQueryStats;
      for(const name of shaderQueryNames){
        const item=source.shaderQueries[name];
        if(!item||!Number.isSafeInteger(item.calls)||item.calls<0||!Number.isSafeInteger(item.outsideDirectCalls)||item.outsideDirectCalls<0||item.outsideDirectCalls>item.calls)return null;
        for(const key of ['cpuMs','maxCpuMs','outsideDirectCpuMs'] as const)if(!Number.isFinite(item[key])||item[key]<0)return null;
        queries[name]={calls:item.calls,cpuMs:item.cpuMs,maxCpuMs:item.maxCpuMs,outsideDirectCalls:item.outsideDirectCalls,outsideDirectCpuMs:item.outsideDirectCpuMs};
      }
      result.shaderQueries=queries;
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
  // Hook indices and active bits share the operation order. Keep reading the
  // live named counters so nested instrumentation observes every update.
  private depths=Array<number>(renderSubmissionOperationNames.length).fill(0);
  private activeOperations=0;
  private activeQueries=0;
  private queryDepths=Object.fromEntries(shaderQueryNames.map(name=>[name,0])) as Record<ShaderQueryName,number>;
  private hooks:InstalledHook[]=[]; private hookCoverage:RenderSubmissionHookCoverage[]=[];
  private context:RenderSubmissionCoverage['context']='missing';
  private clock:()=>number;
  constructor(renderer:object,scene:object,clock:()=>number){
    this.clock=clock;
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
      // Coarse clocks often return the same tick across several nested calls.
      // Keep sampling every boundary, but skip adding zero to every active scope.
      // Still sample every call on coarse clocks. A repeated tick adds no elapsed time.
      if(delta===0){this.lastClock=now;return now;}
      if(!Number.isFinite(delta)||delta<0)this.invalid();
      // Low bits preserve the original operation order; depth transitions keep
      // same-operation reentry active until its outermost call completes.
      else for(let remaining=this.activeOperations;remaining;remaining&=remaining-1){
        const name=renderSubmissionOperationNames[31-Math.clz32(remaining&-remaining)];
        const stats=this.frame.operations[name],total=stats.cpuMs+delta;
        if(Number.isFinite(total))stats.cpuMs=total;else this.invalid();
        if(name!=='directDraw'&&this.depths[directDrawIndex]===0){
          const outside=stats.outsideDirectCpuMs+delta;
          if(Number.isFinite(outside))stats.outsideDirectCpuMs=outside;else this.invalid();
        }
      }
      if(Number.isFinite(delta)&&delta>=0&&this.activeQueries){
        for(let remaining=this.activeQueries;remaining;remaining&=remaining-1){
          const name=shaderQueryNames[31-Math.clz32(remaining&-remaining)],stats=this.frame.shaderQueries![name],total=stats.cpuMs+delta;
          if(Number.isFinite(total))stats.cpuMs=total;else this.invalid();
          if(this.depths[directDrawIndex]===0){const outside=stats.outsideDirectCpuMs+delta;if(Number.isFinite(outside))stats.outsideDirectCpuMs=outside;else this.invalid();}
        }
      }
    }
    this.lastClock=now;return now;
  }
  private enter(epoch:number,index:number,kind:RenderSubmissionOperationName,query?:ShaderQueryName):number|undefined {
    const start=this.checkpoint(epoch);
    if(!this.active||epoch!==this.epoch)return;
    const stats=this.frame.operations[kind];stats.calls++;
    if(index!==directDrawIndex&&this.depths[directDrawIndex]===0)stats.outsideDirectCalls++;
    if(this.depths[index]++===0)this.activeOperations|=(1<<index);
    if(query){
      this.frame.shaderQueries??=Object.fromEntries(shaderQueryNames.map(name=>[name,{calls:0,cpuMs:0,maxCpuMs:0,outsideDirectCalls:0,outsideDirectCpuMs:0}])) as ShaderQueryStats;
      const detail=this.frame.shaderQueries[query];detail.calls++;if(this.depths[directDrawIndex]===0)detail.outsideDirectCalls++;
      if(this.queryDepths[query]++===0)this.activeQueries|=queryBits[query];
    }
    return start;
  }
  private leave(epoch:number,index:number,kind:RenderSubmissionOperationName,start:number|undefined,
    faults:number,query:ShaderQueryName|undefined,args:unknown[]){
    if(!this.active||epoch!==this.epoch)return;
    const end=this.checkpoint(epoch);
    if(!this.active||epoch!==this.epoch)return;
    if(--this.depths[index]===0)this.activeOperations&=~(1<<index);
    if(query&&--this.queryDepths[query]===0)this.activeQueries&=~queryBits[query];
    if(start===undefined||end===undefined||faults!==this.faults)return;
    const duration=end-start;
    if(!Number.isFinite(duration)||duration<0){this.invalid();return;}
    const stats=this.frame.operations[kind];stats.maxCpuMs=Math.max(stats.maxCpuMs,duration);
    if(query){const detail=this.frame.shaderQueries![query];detail.maxCpuMs=Math.max(detail.maxCpuMs,duration);}
    if(index===directDrawIndex)this.recordDraw(duration,args);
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
  private recordDraw(cpuMs:number,args:unknown[]){
    const top=this.frame.topDirectDraws;
    if(top.length===3&&cpuMs<=top[2].cpuMs)return;
    const object=args[4],material=args[3],geometry=args[2],parent=this.read(object,'parent');
    const row:RenderDirectDrawRow={cpuMs,
      objectId:this.id(this.read(object,'id')),object:this.label(this.read(object,'name')),
      parentId:this.id(this.read(parent,'id')),parent:this.label(this.read(parent,'name')),
      geometryId:this.id(this.read(geometry,'id')),materialId:this.id(this.read(material,'id')),
      material:this.label(this.read(material,'name')),materialType:this.label(this.read(material,'type'))};
    if(top.length<3)top.push(row);else top[2]=row;
    top.sort((a,b)=>b.cpuMs-a.cpuMs);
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
      const probe=this,index=renderSubmissionOperationNames.indexOf(kind);
      wrapper=function(this:unknown,...args:unknown[]){
        if(!probe.active||probe.disposed)return Reflect.apply(original,this,args);
        const query=kind==='programStatus'?shaderQuery(method,args):undefined;
        const epoch=probe.epoch,start=probe.enter(epoch,index,kind,query),faults=probe.faults;
        try{return Reflect.apply(original,this,args);}
        finally{probe.leave(epoch,index,kind,start,faults,query,args);}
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
    if(this.depths.some(depth=>depth>0))this.invalid();
    const result=copyRenderSubmissionFrame(this.frame)??undefined;
    this.cancelFrame();return result;
  }
  cancelFrame(){
    this.active=false;this.epoch++;this.lastClock=undefined;
    this.activeOperations=0;this.activeQueries=0;
    this.depths.fill(0);
    for(const name of shaderQueryNames)this.queryDepths[name]=0;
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
