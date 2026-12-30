type MenuPad={held:number;pressed:number;steer:number;throttle:number};
const A=1,B=2,START=1<<9,UP=1<<12,DOWN=1<<13,LEFT=1<<14,RIGHT=1<<15;
const controls='button,summary,select,input[type=button],input[type=radio],input[type=checkbox],input[type=range]';
const blocked='[hidden],[inert],[aria-hidden=true],[aria-disabled=true],a,[href],[role=link],form,[formaction],[data-url],[data-external],[data-payment],[data-checkout],[data-purchase]';

function direction(pad:MenuPad,previous:number){
 const buttons=(pad.held|pad.pressed)&(UP|DOWN|LEFT|RIGHT);
 if(buttons)return buttons&UP?UP:buttons&DOWN?DOWN:buttons&LEFT?LEFT:RIGHT;
 const {steer,throttle}=pad;
 const threshold=previous ? .35 : .55;
 if(!Number.isFinite(steer)||!Number.isFinite(throttle)||Math.max(Math.abs(steer),Math.abs(throttle))<threshold)return 0;
 return Math.abs(steer)>Math.abs(throttle)?(steer>0?RIGHT:LEFT):(throttle>0?UP:DOWN);
}

function editing(node:HTMLElement|null){
 return node&&(node.isContentEditable||node.matches('textarea,[role=textbox]')||
  (node.localName==='input'&&!node.matches(controls)&&!(node as HTMLInputElement).readOnly));
}

// The vehicle and rider cards deliberately use a transparent, focusable
// radio. Scroll the visible card, but keep focus on the real native control.
function face(node:HTMLElement){
 return node.matches('input[type=radio]')&&node.closest('.ride-setup')?node.closest('label')??node:node;
}
function available(node:HTMLElement){
 if(!node.isConnected||node.matches(':disabled')||node.closest(blocked)||!node.getClientRects().length)return false;
 if(node.localName==='select'&&(node as HTMLSelectElement).multiple)return false;
 if(node.localName==='button'){
  const button=node as HTMLButtonElement;
  if(button.form||/\b(buy|purchase|checkout|payment|pay|donate)\b/i.test([node.id,node.getAttribute('aria-label'),node.textContent].join(' ')))return false;
 }
 const display=face(node);
 // Controls hidden by a closed details element are not navigation targets.
 const closed=node.closest('details');
 if(closed&&!closed.open&&closed.querySelector('summary')!==node)return false;
 if(display.checkVisibility)return display.checkVisibility({checkOpacity:true,checkVisibilityCSS:true});
 const style=node.ownerDocument.defaultView?.getComputedStyle(display);
 return style?.visibility==='visible'&&style.opacity!=='0';
}

// The setting listeners live on the original controls, including the
// chooser's delegated change handler. Keep native ranges and option values.
function adjust(node:HTMLElement,step:number){
 if(node.localName==='select'){
  const select=node as HTMLSelectElement;
  let i=select.selectedIndex;
  for(;;){
   i+=step;
   const option=select.options[i];
   if(!option)return;
   if(!option.matches(':disabled')&&!option.closest('[hidden],optgroup[disabled]'))break;
  }
  select.selectedIndex=i;
 }else{
  const slider=node as HTMLInputElement,before=slider.value;
  if(slider.step==='any')slider.valueAsNumber+=step*(Number(slider.max||100)-Number(slider.min||0))/100;
  else if(step>0)slider.stepUp();
  else slider.stepDown();
  if(slider.value===before)return;
 }
 node.dispatchEvent(new Event('input',{bubbles:true}));
 node.dispatchEvent(new Event('change',{bubbles:true}));
}

/** Navigate the UI already owned by the current menu or topmost dialog.
 * Movement repeats. Activation and Back require a fresh press. */
export class GamepadMenu{
 private root?:HTMLElement;
 private marked?:HTMLElement;
 private direction=0;
 private repeatAt=0;

 private clearFocus(){
  this.marked?.removeAttribute('data-gamepad-focus');this.marked=undefined;
 }
 reset(){
  this.clearFocus();this.root=undefined;this.direction=this.repeatAt=0;
 }
 private focus(node:HTMLElement){
  this.clearFocus();
  node.focus({preventScroll:true});
  if(node.ownerDocument.activeElement!==node)return false;
  this.marked=node;node.setAttribute('data-gamepad-focus','');
  face(node).scrollIntoView({block:'nearest',inline:'nearest'});
  return true;
 }
 update(pad:MenuPad,now:number,root:HTMLElement,back:()=>void):void{
  if(this.root!==root){this.reset();this.root=root;}
  const doc=root.ownerDocument,active=doc.activeElement as HTMLElement|null;
  if(this.marked&&active!==this.marked)this.clearFocus();
  const press=pad.pressed&(A|B|START),move=direction(pad,this.direction);
  if(!move)this.direction=0;
  if(!press){
   if(!move)return;
   const repeat=move===this.direction&&!(pad.pressed&move);
   if(repeat&&now<this.repeatAt)return;
   this.repeatAt=now+(repeat?110:360);this.direction=move;
  }
  // Idle frames and the initial repeat delay perform no DOM searches or layout.
  if(doc.hidden||!root.isConnected||root.closest(blocked)||editing(active)||root.dataset.state==='leaving')return;
  const dialog=root.closest('dialog'),focusedDialog=active?.closest('dialog[open]');
  if(dialog){
   if(!dialog.open||focusedDialog&&focusedDialog!==dialog)return;
  }else if(doc.querySelector('dialog[open]'))return;
  const welcome=root.id==='welcome',panel=welcome?root.querySelector<HTMLElement>('#startup-controls-panel'):null;
  const scope=panel&&!panel.hidden?panel:welcome?root.querySelector<HTMLElement>('.cinema-ride-picker[open],#river-events[open]')??root:root;
  const items=Array.from(scope.querySelectorAll<HTMLElement>(controls)).filter(n=>n.closest('dialog')===dialog&&available(n));
  const current=active&&items.includes(active)?active:null;
  const click=(node:HTMLElement|undefined)=>{
   if(!node||!this.focus(node)||!scope.contains(node)||!available(node))return;
   node.click();
   if(doc.activeElement!==node)this.clearFocus();
  };
  if(press&(B|START)){
   if(scope===panel){click(items.find(n=>n.id==='startup-controls-close'));return;}
   if(welcome&&root.matches('.scenic')){click(items.find(n=>n.id==='startup-scenery'));return;}
   if(scope.matches('.cinema-ride-picker[open],#river-events[open]')){
    const done=press&B?undefined:items.find(n=>n.matches('.ride-picker-done'));
    click(done??items.find(n=>n.localName==='summary'));return;
   }
   if(press&B||!welcome){this.reset();back();return;}
  }
  if(!items.length)return;
  if(press){
   const landing=!active||active===doc.body||active===root||active.id==='game';
   if(welcome&&scope===root&&(landing||press&START)){
    click(items.find(n=>n.id==='start')??items.find(n=>n.id==='skip-scenes')??
     items.find(n=>n.closest('.cinema-ride-picker')&&n.localName==='summary')??items.find(n=>n.id==='startup-scenery'));
   }else if(!current)this.focus(items[0]);
   else if(current.matches('select,input[type=range]'))adjust(current,1);
   else click(current);
   return;
  }
  const step=move===UP||move===LEFT?-1:1;
  if((move===LEFT||move===RIGHT)&&current?.matches('select,input[type=range]')){
   adjust(current,step);return;
  }
  let index=current?items.indexOf(current):(step>0?-1:0);
  // Settings tabs scroll to a focusable section heading. Continue there.
  if(!current&&active?.matches('.tune-section')&&scope.contains(active)){
   const next=items.findIndex(n=>active.compareDocumentPosition(n)&Node.DOCUMENT_POSITION_FOLLOWING);
   index=(next<0?items.length:next)-(step>0?1:0);
  }
  this.focus(items[(index+step+items.length)%items.length]);
 }
}
