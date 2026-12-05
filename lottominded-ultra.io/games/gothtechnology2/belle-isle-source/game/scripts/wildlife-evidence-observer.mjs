/** Serialize with page.addInitScript. Observe trusted input and top-level
 * window focus without changing the application or its animation clock. */
export function installWildlifeInputObserver(){
 if(Object.hasOwn(window,'__belleWildlifeInput'))return;
 const receipt={wDown:0,wUp:0,untrustedMovement:0,blurs:0};
 const movement=(event,key)=>{
  if(event.code!=='KeyW')return;
  if(event.isTrusted)receipt[key]++;else receipt.untrustedMovement++;
 };
 window.addEventListener('keydown',event=>movement(event,'wDown'),true);
 window.addEventListener('keyup',event=>movement(event,'wUp'),true);
 // Element blur is normal when a user operates a dialog. It is not a loss of
 // foreground window focus, and must not be counted through event capture.
 window.addEventListener('blur',event=>{if(event.target===window)receipt.blurs++;});
 Object.defineProperty(window,'__belleWildlifeInput',{get:()=>({...receipt}),configurable:false});
}
