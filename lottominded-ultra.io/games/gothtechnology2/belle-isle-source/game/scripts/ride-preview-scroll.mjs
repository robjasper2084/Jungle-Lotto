/** The chooser is a nested scroller. Native wheel delivery can lag behind
 * the input promise while a newly visible vehicle is being prepared. */
export async function scrollToRide(page,vehicle){
 const radio=page.locator('input[value="'+vehicle+'"]');
 let target;
 const maxWaits=12;
 for(let waits=0;waits<=maxWaits;waits++){
  const bounds=await radio.evaluate(input=>{
   const card=input.closest('label').getBoundingClientRect();
   const panel=document.querySelector('.cinema-ride-picker');
   const {left,right,top,bottom}=panel.getBoundingClientRect();
   return {left,right,top,bottom,center:(card.top+card.bottom)/2,
    offset:panel.scrollTop,limit:panel.scrollHeight-panel.clientHeight};
  });
  const {left,right,top,bottom,center,offset,limit}=bounds;
  // Do not queue more wheel events or accept an intermediate position
  // while the previous scroll is still reaching its destination.
  const settled=target===undefined||Math.abs(offset-Math.min(target,limit))<=1;
  if(settled&&center>top+15&&center<bottom-15)return;
  // Read the final delivery without extending the original wait budget.
  if(waits===maxWaits)break;
  if(settled){
   const middle=(top+bottom)/2;
   const delta=Math.max(-180,Math.min(180,Math.round(center-middle)));
   target=Math.max(0,Math.min(limit,offset+delta));
   await page.mouse.move((left+right)/2,middle);
   await page.mouse.wheel(0,delta);
  }
  await page.waitForTimeout(80);
 }
 throw Error('Native scrolling did not reveal '+vehicle);
}
