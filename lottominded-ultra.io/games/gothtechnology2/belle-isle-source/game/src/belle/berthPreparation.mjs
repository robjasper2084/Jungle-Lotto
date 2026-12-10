/** Retain the authored display radius for both gameplay and loading views. */
export function withinBerthRange(layout,x,z){
 return Math.hypot(x-layout.center[0],z-layout.center[1])<265;
}

/** The existing world and the loading view share one construction promise.
 * The caller owns visibility, placement and the original authored craft. */
export function loadBerthSlot(slot,ready,install){
 if(slot.group)return Promise.resolve(slot.group);
 if(slot.loading)return slot.loading;
 slot.tried=true;
 const task=ready().then(install);
 slot.loading=task;
 const clear=()=>{if(slot.loading===task)slot.loading=undefined;};
 void task.then(clear,clear);
 return task;
}
