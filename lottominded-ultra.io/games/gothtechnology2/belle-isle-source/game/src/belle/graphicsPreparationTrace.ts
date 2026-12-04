/** Opt-in preparation receipts. These describe CPU control flow, not GPU
 * completion, memory use, frame timing, or successful graphics recovery. */
export type GraphicsPreparationEvent={
 sequence:number;
 operation:number;
 stage:string;
 generation:number;
 phase:'begin'|'end'|'error';
 atMs:number|null;
 error?:string;
};
export type GraphicsPreparationSnapshot={
 version:1;
 enabled:boolean;
 limit:128;
 totalEvents:number;
 droppedEvents:number;
 truncated:boolean;
 events:GraphicsPreparationEvent[];
};

export function createGraphicsPreparationTrace(enabled:boolean,now:()=>number=()=>performance.now()){
 const limit=128 as const,events:GraphicsPreparationEvent[]=[];
 let totalEvents=0,operation=0;
 const record=(id:number,stage:string,generation:number,phase:GraphicsPreparationEvent['phase'],error?:unknown)=>{
  let atMs:number|null=null;
  try{const value=now();if(Number.isFinite(value)&&value>=0)atMs=value;}catch{/* Diagnostics cannot replace an owner failure. */}
  const row:GraphicsPreparationEvent={sequence:++totalEvents,operation:id,stage,generation,phase,atMs};
  if(phase==='error'){
   try{row.error=String(error instanceof Error?error.message:error).slice(0,500);}
   catch{row.error='[Unprintable error]';}
  }
  if(events.length===limit)events.shift();
  events.push(row);
 };
 return{
  async run<T>(stage:string,generation:number,work:()=>T|PromiseLike<T>):Promise<T>{
   if(!enabled)return work();
   const id=++operation,label=stage.slice(0,120);
   record(id,label,generation,'begin');
   try{const result=await work();record(id,label,generation,'end');return result;}
   catch(error){record(id,label,generation,'error',error);throw error;}
  },
  read():GraphicsPreparationSnapshot{
   const droppedEvents=Math.max(0,totalEvents-limit);
   return{version:1,enabled,limit,totalEvents,droppedEvents,truncated:droppedEvents>0,events:events.map(row=>({...row}))};
  },
 };
}
