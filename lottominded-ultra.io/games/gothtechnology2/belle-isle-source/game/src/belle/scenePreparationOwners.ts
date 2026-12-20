/** Scoped ownership for asynchronous preparation of shared scene state.
 * Releasing a completed, cancelled or failed owner cannot release another owner. */
export class ScenePreparationOwners {
 private readonly owners=new Set<symbol>();
 private readonly publish:(busy:boolean)=>void;
 constructor(publish:(busy:boolean)=>void){this.publish=publish;}
 get busy(){return this.owners.size>0;}
 acquire(){
  const token=Symbol('scene preparation');
  const first=!this.busy;
  this.owners.add(token);
  if(first)this.publish(true);
  return ()=>{
   if(!this.owners.delete(token))return;
   if(!this.busy)this.publish(false);
  };
 }
}
