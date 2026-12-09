/** Bounded manual-only observations of the existing shared-geometry guards.
 * Timings are synchronous wall time, include observation overhead, and never
 * establish GPU work, redundant validation, or a removable mutation boundary.
 */
export type SharedValidationPhase='color'|'shadow';
export type SharedValidationRange=Readonly<{start:number;count:number}>|null;
type SpanName='validation'|'firstRange'|'secondRange';
type Span={calls:number;wallMs:number;maxWallMs:number;invalidDurations:number;throws:number};
type RangeResult={calls:number;value:SharedValidationRange|undefined;throws:number};
type Totals={attempts:number;directThrows:number;validationPasses:number;validationFailures:number;
 validationPassedWithoutSecondRange:number;pairedRanges:number;equalRanges:number;differentRanges:number;
 invalidFirstRanges:number;invalidSecondRanges:number;ambiguousRangeAttempts:number;interruptedAttempts:number;
 validation:Span;firstRange:Span;secondRange:Span;failureReasons:Record<string,number>};
type EntryRow={entryId:number;color:Totals;shadow:Totals};
export type SharedValidationToken={epoch:number;association:number;entryId:number;phase:SharedValidationPhase;
 ended:boolean;reason:string|null|undefined;validation:Span;firstRange:Span;secondRange:Span;first:RangeResult;second:RangeResult};
const knownReasons=new Set(['object-callback-changed','source-identity-changed','custom-depth-material','material-changed',
 'geometry-layout-changed','attribute-changed','object-bounds-changed','inherited-object-bounds','source-bounds-changed',
 'custom-source-bounds','object-descriptor-changed','unsupported-draw-range','validation-error']);
const span=():Span=>({calls:0,wallMs:0,maxWallMs:0,invalidDurations:0,throws:0});
const totals=():Totals=>({attempts:0,directThrows:0,validationPasses:0,validationFailures:0,validationPassedWithoutSecondRange:0,
 pairedRanges:0,equalRanges:0,differentRanges:0,invalidFirstRanges:0,invalidSecondRanges:0,ambiguousRangeAttempts:0,interruptedAttempts:0,
 validation:span(),firstRange:span(),secondRange:span(),failureReasons:{}});
const copyTotals=(value:Totals):Totals=>({...value,validation:{...value.validation},firstRange:{...value.firstRange},secondRange:{...value.secondRange},failureReasons:{...value.failureReasons}});
export const SHARED_VALIDATION_NOTE='Explicit manual eligible-render-window observation only. Entry IDs belong to this observer, not GPU resources. Validation wall time INCLUDES the first range measurement; do not sum those inclusive spans. The second range follows the live material/group/geometry checks and is not removed. Equal range results do not prove those intervening checks are immutable or redundant. Timings include observation overhead and clock quantization; they are not GPU execution, frame delivery, or an uninstrumented speedup. Pauses retain totals while breaking in-flight association. Bounded entry rows can be truncated; aggregate totals still include those completed observations.';
export type SharedGeometryValidationReport=Readonly<{
 version:1;diagnosticOnly:true;captureStarted:boolean;running:boolean;complete:boolean;scope:string;entryLimit:number;pendingLimit:number;
 observerErrors:number;invalidObservations:number;droppedAttempts:number;lateCompletions:number;uniqueEntries:number;truncatedEntries:number;
 color:Totals;shadow:Totals;entries:readonly EntryRow[];note:string;
}>;

/** The gate is the existing NatureRenderProbe.active flag. No extra per-frame
 * callback is installed, and no source/material/GL object is inspected here.
 */
export class SharedGeometryValidationProbe {
 private running=false;private epoch=0;private association=0;
 private ids=new WeakMap<object,number>();private uniqueEntries=0;private rows=new Map<number,EntryRow>();
 private pending=new Set<SharedValidationToken>();
 private color=totals();private shadow=totals();
 private observerErrors=0;private invalidObservations=0;private droppedAttempts=0;private lateCompletions=0;
 private readonly entryLimit:number;private readonly pendingLimit=32;
 private readonly gate:Readonly<{active:boolean}>;private readonly clock:()=>number;
 constructor(gate:Readonly<{active:boolean}>,clock:()=>number=()=>performance.now(),entryLimit=256){
  this.gate=gate;this.clock=clock;
  this.entryLimit=Number.isSafeInteger(entryLimit)&&entryLimit>=0?Math.min(entryLimit,4096):256;
 }
 get active(){return this.running&&this.gate.active;}
 startCapture(){
  this.running=false;this.epoch++;this.association++;this.pending.clear();this.ids=new WeakMap();this.rows.clear();this.uniqueEntries=0;
  this.color=totals();this.shadow=totals();this.observerErrors=this.invalidObservations=this.droppedAttempts=this.lateCompletions=0;
  this.running=true;
 }
 breakAssociation(){
  for(const token of this.pending){this.aggregate(token,false,true);token.ended=true;}
  this.pending.clear();this.association++;
 }
 stopCapture(){
  this.breakAssociation();this.running=false;const report=this.read();
  for(const total of [report.color,report.shadow,...report.entries.flatMap(row=>[row.color,row.shadow])]){
   Object.freeze(total.validation);Object.freeze(total.firstRange);Object.freeze(total.secondRange);Object.freeze(total.failureReasons);Object.freeze(total);
  }
  for(const row of report.entries)Object.freeze(row);Object.freeze(report.entries);return Object.freeze(report);
 }
 noteObserverError(){this.observerErrors++;}
 entryId(entry:object){return this.ids.get(entry)??null;}
 beginAttempt(entry:object,phase:SharedValidationPhase):SharedValidationToken|null{
  if(!this.active)return null;
  if(this.pending.size>=this.pendingLimit){this.droppedAttempts++;return null;}
  let entryId=this.ids.get(entry);
  if(entryId===undefined){entryId=++this.uniqueEntries;this.ids.set(entry,entryId);if(this.rows.size<this.entryLimit)this.rows.set(entryId,{entryId,color:totals(),shadow:totals()});}
  const token:SharedValidationToken={epoch:this.epoch,association:this.association,entryId,phase,ended:false,reason:undefined,
   validation:span(),firstRange:span(),secondRange:span(),first:{calls:0,value:undefined,throws:0},second:{calls:0,value:undefined,throws:0}};
  this.pending.add(token);return token;
 }
 private live(token:SharedValidationToken){return !token.ended&&token.epoch===this.epoch&&token.association===this.association&&this.pending.has(token);}
 private now():number|null{
  try{const value=this.clock();if(Number.isFinite(value))return value;this.invalidObservations++;}
  catch{this.observerErrors++;}
  return null;
 }
 private measure<R>(token:SharedValidationToken,name:SpanName,action:()=>R):R{
  if(!this.live(token))return action();
  const value=token[name];value.calls++;const began=this.now();let threw=false;
  try{return action();}
  catch(error){threw=true;throw error;}
  finally{
   if(this.live(token)){
    const ended=this.now();if(threw)value.throws++;
    if(began!==null&&ended!==null&&ended>=began&&Number.isFinite(value.wallMs+ended-began)){
     const elapsed=ended-began;value.wallMs+=elapsed;value.maxWallMs=Math.max(value.maxWallMs,elapsed);
    }else{value.invalidDurations++;this.invalidObservations++;}
   }
  }
 }
 validate(token:SharedValidationToken,action:()=>string|null):string|null{
  return this.measure(token,'validation',()=>{
   try{const reason=action();if(this.live(token)){token.reason=reason;if(reason!==null&&!knownReasons.has(reason))this.invalidObservations++;}return reason;}
   catch(error){if(this.live(token))token.reason='validation-error';throw error;}
  });
 }
 range(token:SharedValidationToken,which:'first'|'second',action:()=>SharedValidationRange):SharedValidationRange{
  return this.measure(token,which==='first'?'firstRange':'secondRange',()=>{
   const result=token[which];if(this.live(token))result.calls++;
   try{const value=action();if(this.live(token)&&result.calls===1)result.value=value===null?null:{start:value.start,count:value.count};return value;}
   catch(error){if(this.live(token))result.throws++;throw error;}
  });
 }
 finishAttempt(token:SharedValidationToken,directThrew:boolean){
  if(!this.live(token)){if(this.running&&token.epoch===this.epoch&&!token.ended)this.lateCompletions++;return;}
  this.aggregate(token,directThrew,false);token.ended=true;this.pending.delete(token);
 }
 private aggregate(token:SharedValidationToken,directThrew:boolean,interrupted:boolean){
  const destinations=[token.phase==='color'?this.color:this.shadow];
  const row=this.rows.get(token.entryId);if(row)destinations.push(row[token.phase]);
  for(const total of destinations){
   total.attempts++;if(directThrew)total.directThrows++;if(interrupted)total.interruptedAttempts++;
   for(const name of ['validation','firstRange','secondRange'] as const){
    const from=token[name],to=total[name];to.calls+=from.calls;
    if(Number.isFinite(to.wallMs+from.wallMs))to.wallMs+=from.wallMs;else{to.invalidDurations++;this.invalidObservations++;}
    to.maxWallMs=Math.max(to.maxWallMs,from.maxWallMs);to.invalidDurations+=from.invalidDurations;to.throws+=from.throws;
   }
   if(token.reason===null){total.validationPasses++;if(token.second.calls===0)total.validationPassedWithoutSecondRange++;}
   else if(token.reason!==undefined){total.validationFailures++;const reason=knownReasons.has(token.reason)?token.reason:'unrecognized-validation-reason';total.failureReasons[reason]=(total.failureReasons[reason]??0)+1;}
   if(token.first.value===null)total.invalidFirstRanges++;
   if(token.second.value===null)total.invalidSecondRanges++;
   if(token.first.calls>1||token.second.calls>1)total.ambiguousRangeAttempts++;
   if(!interrupted&&token.first.calls===1&&token.second.calls===1&&token.first.throws===0&&token.second.throws===0&&token.first.value&&token.second.value){
    total.pairedRanges++;if(Object.is(token.first.value.start,token.second.value.start)&&Object.is(token.first.value.count,token.second.value.count))total.equalRanges++;else total.differentRanges++;
   }
  }
 }
 read():SharedGeometryValidationReport{
  return {version:1,diagnosticOnly:true,captureStarted:this.epoch>0,running:this.running,complete:this.epoch>0&&this.observerErrors===0&&this.invalidObservations===0&&this.droppedAttempts===0&&this.lateCompletions===0&&this.pending.size===0&&[this.color,this.shadow].every(total=>total.interruptedAttempts===0&&total.ambiguousRangeAttempts===0&&total.validation.calls===total.attempts&&total.validationPasses+total.validationFailures===total.attempts),
   scope:'Existing manual eligible world-render calls; cumulative within one explicit capture, including unsuccessful validation and direct calls that throw.',
   entryLimit:this.entryLimit,pendingLimit:this.pendingLimit,observerErrors:this.observerErrors,invalidObservations:this.invalidObservations,droppedAttempts:this.droppedAttempts,
   lateCompletions:this.lateCompletions,uniqueEntries:this.uniqueEntries,truncatedEntries:Math.max(0,this.uniqueEntries-this.rows.size),
   color:copyTotals(this.color),shadow:copyTotals(this.shadow),entries:[...this.rows.values()].map(row=>({entryId:row.entryId,color:copyTotals(row.color),shadow:copyTotals(row.shadow)})),note:SHARED_VALIDATION_NOTE};
 }
}

/** An observation failure cannot replace ordinary profile or rendering work. */
export function observeSharedValidation<T>(probe:SharedGeometryValidationProbe|undefined,action:(probe:SharedGeometryValidationProbe)=>T):T|undefined{
 if(!probe)return;try{return action(probe);}catch{try{probe.noteObserverError();}catch{}return;}
}

/** Manual-only fault boundary. Observer failures may not skip/repeat a source
 * read, change its return, swallow its throw, or make it a validation failure.
 */
export function observeSharedValidationAction<R>(probe:SharedGeometryValidationProbe,observe:(action:()=>R)=>unknown,action:()=>R):R{
 let invoked=false,threw=false,value:R,error:unknown;
 const invalid=()=>{try{probe.noteObserverError();}catch{}};
 const once=()=>{
  if(invoked){invalid();if(threw)throw error;return value;}
  invoked=true;try{return value=action();}catch(original){threw=true;error=original;throw original;}
 };
 try{const observed=observe(once);if(invoked&&(threw||!Object.is(observed,value!)))invalid();}catch(observed){if(!threw||observed!==error)invalid();}
 if(!invoked){invalid();once();}
 if(threw)throw error;
 return value!;
}
