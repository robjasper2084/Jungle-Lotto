// Per-pilot controls. Preferences survive a reload, live input never does.
export function helmOptions(d,zone,ring,opts){
 const basin=opts.kind==='basin',lab=d.id==='z-hud',prefix=lab?'z':'r';
 const create=(tag,cls,el=d)=>{const x=document.createElement(tag);x.className=cls;el.append(x);return x};
 const sheet=create('style',''),bar=create('div','helm-bar'),panel=create('dialog','helm-panel');
 sheet.textContent=`
 :is(#r-pad,#z-hud) .helm-bar{position:absolute;bottom:calc(var(--foot, calc(var(--ys) + 3vh)) + var(--ring,var(--pad)) + 14px);left:max(12px,env(safe-area-inset-left));display:flex;gap:6px;pointer-events:auto;z-index:3}
 :is(#r-pad,#z-hud)[data-hand=right] .helm-bar{left:auto;right:max(12px,env(safe-area-inset-right))}
 :is(#r-pad,#z-hud) :is(.helm-bar,.helm-panel,.helm-keys) button{position:static;background:#09222de6;color:#efffff;border:1px solid #9acbd38c;padding:0 11px;height:44px;width:auto;min-width:44px;min-height:44px;margin:0;display:grid;align-items:center;justify-content:center;font:650 12px system-ui;border-radius:24px;touch-action:none;pointer-events:auto;cursor:pointer}
 :is(#r-pad,#z-hud) .helm-bar button.accent,:is(#r-pad,#z-hud) button.held{background:#79f3d9;color:#08212e}
 :is(#r-pad,#z-hud) button:focus-visible{outline:3px solid gold}
 :is(#r-pad,#z-hud) .helm-panel{pointer-events:auto;position:fixed;inset:0;margin:auto;width:min(355px,94vw);height:fit-content;max-height:90dvh;box-sizing:border-box;overflow:auto;border:1px solid #63969f;border-radius:14px;padding:18px;background:#0c2230;color:white;touch-action:pan-y;font:14px/1.4 system-ui;backdrop-filter:none}
 .helm-panel:not([open]){display:none!important}.helm-panel::backdrop{background:transparent;backdrop-filter:none}
 :is(#r-pad,#z-hud) .helm-panel label{display:flex;align-items:center;gap:8px;margin:8px 0;justify-content:space-between;color:#dfeded}
 :is(#r-pad,#z-hud) .helm-panel select{min-height:42px;width:59%;border:1px solid #57848e;border-radius:7px;background:#102e3d;color:white;font:14px system-ui}
 .helm-panel p{font:13px/1.45 system-ui;color:#b1d2d8}
 :is(#r-pad,#z-hud) .helm-panel button{width:100%;background:#76f0db;color:#09202b}
 .helm-keys{position:absolute;left:0;bottom:0;display:none;grid-template-columns:repeat(3,44px);grid-template-rows:repeat(3,44px)}
 #z-hud .helm-keys{bottom:var(--ys);left:var(--xs)}
 [data-hand=right] .helm-keys,#z-hud[data-hand=right] .helm-keys{left:auto;right:var(--rs,0px)}
 :is(#r-pad,#z-hud)[data-stick=buttons] .helm-keys{display:grid}
 :is(#r-pad,#z-hud)[data-stick=buttons] :is(#z-ring,#r-ring){display:none}
 :is(#r-pad,#z-hud)[data-stick=buttons] .helm-bar{bottom:calc(140px + var(--foot,var(--ys)))}
 :is(#r-pad,#z-hud) .helm-keys button{font-size:20px;padding:0}
 #r-pad[data-hand=right] #r-ring,#z-hud[data-hand=right] #z-ring{left:auto;right:2vw}
 #z-hud[data-hand=right] #z-depth{left:8px;right:auto;transform:scaleX(-1)}
 #z-hud[data-hand=right] #z-depth :is(output,span){transform:scaleX(-1)}
 :is(#r-pad,#z-hud) :is(#r-ring,#z-ring,#r-camera,#r-board,#r-gas,#z-camera,#z-context,#z-thrust,.helm-keys){opacity:var(--helmAlpha,1)}

 #z-hud[data-stick] .helm-bar.planes{left:auto;right:max(86px,7vw);bottom:calc(var(--ys) + 2vh + var(--big) + var(--sub) + 6px)}
 #z-hud[data-hand=right] .helm-bar.planes{right:auto;left:max(86px,7vw)}
 @media(max-width:480px){#z-hud[data-stick] .helm-bar.planes{bottom:calc(212px + var(--ys));right:12px}
 #z-hud[data-hand=right] .helm-bar.planes{left:12px;right:auto}}
 @container (max-height:450px) and (min-width:600px){
 #r-pad .helm-bar,#r-pad[data-stick=buttons] .helm-bar{bottom:8px;left:170px;right:auto}
 #r-pad[data-hand=right] .helm-bar{left:auto;right:170px}
 }
 @media(max-width:580px){body.on-boat #r-pad #r-dial{bottom:240px}
 :is(#r-pad,#z-hud) .helm-bar button{padding:0 8px;font-size:11px}}
 `;
 panel.setAttribute('aria-label','Pilot controls');
 panel.innerHTML='<strong>Pilot controls</strong><label>Steering<select name="mode"><option value="float">Floating stick</option><option value="fixed">Fixed stick</option><option value="buttons">Direction buttons</option></select></label><label>Steering hand<select name="hand"><option value="left">Left thumb</option><option value="right">Right thumb</option></select></label><label>Sensitivity<select name="gain"><option value="1">Standard</option><option value="0.72">Fine</option><option value="1.35">Quick</option></select></label><label>Thrust<select name="power"><option value="tap">Tap cruise or hold</option><option value="hold">Hold only</option></select></label><label>Visibility<select name="alpha"><option value="1">Full</option><option value=".75">75%</option><option value=".55">55%</option></select></label><p></p><button type="button">Done</button>';
 panel.querySelector('p').textContent=basin?'Hold Dive or Rise for thrust and pitch together. With thrust on, steer up to dive or down to rise. Surface triggers emergency recovery.':opts.kind==='river'?'Steer up for ahead and down for reverse. Dive / Rise change depth in this same river. W/S thrust, A/D yaw, Q/E heave, I/K pitch, J/L strafe, Z/X roll, B dolphin leap, G emergency surface, V camera, C recenter. Enable Acrobatic Mode for full submerged and aerial rotations. Depth uses the authored game bed, not surveyed navigation data.':opts.kind==='air'?'Steer up to climb and down to descend. Thrust controls speed. Cut cancels cruise.':opts.kind==='crewRiver'?'This room is surface-only. Choose Dive Range together in the crew lobby to dive.':opts.kind==='race'?'Thrust powers the hydroplane. Up and down adjust bow trim. Cut releases cruise.':opts.kind==='speed'?'Up for ahead and down for reverse. Cut releases cruise.':opts.race?'Use Thrust for power. Up and down adjust trim in a race. Cut releases cruise. Turn off autopilot in Setup to drive.':'Up for ahead. Down for reverse. Hold Brake to stop.';
 const fields=Array.from(panel.querySelectorAll('select')),key='belle-helm-1-'+(opts.seat??0),values={},held=new Map();
 function reset(){
  for(const [id,b] of held){if(typeof id==='number'&&b.hasPointerCapture(id))b.releasePointerCapture(id);b.classList.remove('held')}
  held.clear();
 }
 const button=(where,label,cmd,manual=true)=>{
  const b=create('button','',where);b.textContent=label;b.type='button';b.dataset.cmd=cmd;
  if(!manual)return b;
  const hold=id=>{opts.manual?.();held.set(id,b);b.classList.add('held')};
  const end=id=>{held.delete(id);if(!Array.from(held.values()).includes(b))b.classList.remove('held')};
  b.onpointerdown=e=>{if(e.button!==0||!opts.enabled())return;e.preventDefault();e.stopPropagation();b.setPointerCapture(e.pointerId);hold(e.pointerId)};
  b.onpointerup=b.onpointercancel=b.onlostpointercapture=e=>end(e.pointerId);
  b.onkeydown=e=>{if(opts.enabled()&&['Space','Enter'].includes(e.code)){e.preventDefault();hold(cmd)}};
  b.onblur=b.onkeyup=()=>end(cmd);return b;
 };
 const config=button(bar,'Controls','config',false);
 config.onclick=()=>{opts.clear();panel.showModal()};
 panel.onkeydown=e=>e.stopPropagation();panel.querySelector('button').onclick=()=>panel.close();
 panel.onclose=()=>{opts.clear();config.focus({preventScroll:true})};
 if(basin){
  const planes=lab?create('div','helm-bar planes'):bar;
  button(planes,'↓ Dive','dive').classList.add('accent');button(planes,'↑ Rise','rise');
 }else if(opts.kind==='river'){
  bar.style.flexWrap='wrap';bar.style.maxWidth='calc(100% - 24px)';
  button(bar,'↓ Dive','dive').classList.add('accent');button(bar,'↑ Rise','rise');button(bar,'Surface','surface');
  const advanced=button(bar,'6-DOF','axes',false),axes=create('div','helm-axes');
  axes.hidden=true;axes.setAttribute('aria-label','Independent submerged movement');axes.style.cssText='position:absolute;top:clamp(90px,18vh,155px);right:max(12px,env(safe-area-inset-right));display:none;grid-template-columns:repeat(2,minmax(44px,auto));gap:5px;z-index:4;pointer-events:auto;max-width:44vw';
  for(const [label,cmd] of [['Pitch ↓','pitchDown'],['Pitch ↑','pitchUp'],['Strafe ←','strafeLeft'],['Strafe →','strafeRight'],['Roll ←','rollLeft'],['Roll →','rollRight']]){
   const b=button(axes,label,cmd);b.style.cssText='position:static;min-width:44px;min-height:44px;padding:4px;border-radius:12px;background:#09222de6;color:white;border:1px solid #9acbd38c;font:600 11px system-ui;touch-action:none';
  }
  advanced.setAttribute('aria-expanded','false');advanced.onclick=()=>{opts.clear();axes.hidden=!axes.hidden;axes.style.display=axes.hidden?'none':'grid';advanced.setAttribute('aria-expanded',String(!axes.hidden));};
 }else if(opts.kind==='crewRiver'){
  button(bar,'Surface only','surfaceOnly',false).onclick=config.onclick;
 }else button(bar,opts.race?'Cut':'Brake','stop');
 const keys=create('div','helm-keys',zone);
 for(const [label,cmd,area]of [['↑','up','1/2'],['←','left','2/1'],['→','right','2/3'],['↓','down','3/2']]){
  const b=button(keys,label,cmd);b.style.gridArea=area;b.setAttribute('aria-label','Steer '+cmd);
 }
 // Mirror actual responsive anchors, including split-screen overrides.
 const anchors=[zone,...(lab?['thrust','camera','context']:['gas','camera','board']).map(n=>d.querySelector('#'+prefix+'-'+n))];
 const resize=()=>{
  for(const el of anchors){el.style.left='';el.style.right=''}
  if(values.hand==='right'&&d.clientWidth){
   for(const [el,x] of anchors.map(el=>[el,d.clientWidth-el.offsetLeft-el.offsetWidth])){el.style.right='auto';el.style.left=x+'px'}
  }
 };
 const sync=()=>{for(const f of fields)values[f.name]=f.value;
  d.dataset.stick=values.mode;d.dataset.hand=values.hand;d.style.setProperty('--helmAlpha',values.alpha);resize();
 };
 const load=()=>{try{
  const saved=JSON.parse(localStorage.getItem(key)||'{}');
  for(const f of fields)if([...f.options].some(o=>o.value===saved[f.name]))f.value=saved[f.name];
 }catch{}sync()};
 const observer=new ResizeObserver(load);observer.observe(d);load();
 panel.onchange=()=>{opts.clear();sync();try{localStorage.setItem(key,JSON.stringify(values))}catch{}};
 const down=k=>{for(const b of held.values())if(b.dataset.cmd===k)return 1;return 0};
 return {values,panel,bar,reset,load,down,dispose(){reset();observer.disconnect();if(panel.open)panel.close()},
  origin(x,y){if(values.mode==='float')return {x,y};
   const a=ring.getBoundingClientRect();return {x:a.x+a.width/2,y:a.y+a.height/2}
  },
  axis(a){
   return values.mode!=='buttons'?a:{x:(down('right')-down('left'))*Math.min(1,Number(values.gain)),y:down('down')-down('up')};
  }
 };
}
