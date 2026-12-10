/** Preserve the most recent menu intent while the existing preparation lock
 * owns the renderer. Schedule only when a user actually requests a control. */
export function createPreparationControlQueue<T>(blocked:()=>boolean,schedule:(run:()=>void)=>void,deliver:(value:T)=>void){
 let pending:T|undefined,scheduled=false;
 function ensureScheduled(){
  if(scheduled||pending===undefined)return;
  scheduled=true;schedule(flush);
 }
 function flush(){
  scheduled=false;
  if(pending===undefined)return;
  if(blocked()){ensureScheduled();return;}
  const value=pending;pending=undefined;deliver(value);
 }
 return {request(value:T){pending=value;ensureScheduled();},cancel(){pending=undefined;}};
}
