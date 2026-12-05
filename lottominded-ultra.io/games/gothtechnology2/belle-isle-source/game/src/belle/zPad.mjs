import {helmOptions} from './helmOptions.mjs';
import {stick,margin,proximity} from './zInput.mjs';
import {css} from './zPadStyle.mjs';
const paths={
 menu:'M3 6h18M3 12h14M3 18h10',battery:'M2 7h17v10H2zM22 10v4M6 10v4m4-4v4m4-4v4',
 net:'M2 9q10-10 20 0M6 13q6-6 12 0M10 17q2-2 4 0M12 20h.1',
 offline:'M3 3l18 18M8 6q9-2 14 4M3 10l1-1M6 14q3-3 6-2M11 18h2',
 cam:'M2 7h5l2-3h6l2 3h5v13H2zM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
 thrust:'M5 12l7-7 7 7M5 19l7-7 7 7',stop:'M5 5h14v14H5z',
 Scan:'M12 3a9 9 0 1 0 9 9M12 7a5 5 0 1 0 5 5M12 12l8-8',
 Observe:'M2 12q10-14 20 0-10 14-20 0M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
 Dock:'M12 7v14M7 10h10M3 14q0 5 9 7 9-2 9-7M14 5a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
 Align:'M3 8V3h5m8 0h5v5m0 8v5h-5m-8 0H3v-5m5-4h8m-4-4v8',
 Release:'M20 12H4l5-5M4 12l5 5',rescue:'M3 19q3-2 6 0t6 0t6 0M12 15V4m-5 5 5-5 5 5',
 Reset:'M4 12a8 8 0 1 1 2 6M4 6v6h6'
};
const svg=name=>'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+paths[name]+'"/></svg>';
export function addPad(d,style,hooks){
 const tools=document.createElement('section');tools.id='z-tools';tools.hidden=true;
 tools.append(...d.children);d.append(tools);d.classList.add('touch-ui');
 const guide=document.createElement('p');
 guide.textContent='With forward thrust, drag up to dive and down to rise. Drag sideways to steer. Tap Thrust for cruise or hold for full power. Release to coast. Pull Thrust down to brake and reverse. Scan reads the local training basin. Use Surface for emergency recovery.';
 tools.prepend(guide);
 const hud=document.createElement('section');hud.id='z-hud';
 hud.innerHTML=`
 <div id="z-quick"><button id="pad-menu" aria-label="Dive lab menu" aria-expanded="false" aria-controls="z-tools">${svg('menu')}<span>Dive lab</span></button>
 <div id="z-power" class="tag">${svg('battery')}<span>100%</span><i></i></div></div>
 <div id="z-speed" class="tag"><div><b>0.0</b><em>m/s</em><strong>CLEAR</strong></div><span><i></i></span></div>
 <button id="pad-rescue" aria-label="Emergency surface">${svg('rescue')}<span>Surface</span></button>
 <div id="z-depth" role="meter" aria-label="Depth in metres" aria-valuemin="0" aria-valuemax="12" aria-valuenow="0"><span>0</span><div><output>0.0 m</output></div><span>12</span></div>
 <div id="z-zone" aria-label="Drag to steer and change depth"><div id="z-ring"><span>DIVE</span><span>RISE</span><b>${svg('Align')}</b></div></div>
 <button class="orb" id="z-thrust" aria-pressed="false">${svg('thrust')}THRUST</button>
 <button class="orb" id="z-context"></button><button class="orb" id="z-camera">${svg('cam')}<span>Cockpit</span></button>
 <div id="z-toast" class="tag" role="status"></div>`;
 d.prepend(hud);style.textContent+=css;
 const get=id=>d.querySelector('#'+id),zone=get('z-zone'),ring=get('z-ring'),gas=get('z-thrust'),menu=get('pad-menu');
 const gauge=get('z-depth'),speed=get('z-speed'),power=get('z-power'),info=get('z-toast'),context=get('z-context'),cam=get('z-camera');
 const ac=new AbortController(),signal=ac.signal;
 const listen=(target,name,fn)=>target.addEventListener(name,fn,{signal});
 const allowed=()=>hooks.allowed?.()!==false;
 const say=(text,ms=3500)=>{info.textContent=text;until=performance.now()+ms};
 let left=null,right=null,origin,radius,at,gasY,reverse=false,latched=false,axis={x:0,y:0},pressed=false,until=0,current,first,visiting;
 let lastAlert='',band,stamp=-100,lastSource='',vibrateAfter=0,lastAction,firstHelp=true;
 const release=(node,id)=>{if(id!=null&&node.hasPointerCapture(id))node.releasePointerCapture(id)};
 function neutral(){
  const id=left;left=null;axis={x:0,y:0};release(zone,id);ring.style.cssText='';ring.querySelector('b').style.transform='';
 }
 function coast(){
  const id=right;right=null;reverse=false;pressed=false;latched=false;release(gas,id);
 }
 const prefs=helmOptions(hud,zone,ring,{kind:'basin',manual:hooks.manual,enabled:()=>allowed()&&tools.hidden&&!current?.emergency,clear:()=>{reset();hooks.neutral();hooks.manual()}});
 if(hooks.river){
  const back=document.createElement('button');back.type='button';back.textContent='River';back.onclick=()=>get('z-exit').click();prefs.bar.append(back);
 }
 function reset(){neutral();coast();prefs.reset();lastAlert='';band=undefined;say('',0)}
 function drawer(show){
  reset();hooks.neutral();tools.hidden=!show;d.classList.toggle('menu-open',show);
  menu.setAttribute('aria-expanded',String(show));menu.setAttribute('aria-label',show?'Close dive lab menu':'Dive lab menu');
  menu.querySelector('span').textContent=show?'Close':'Dive lab';
  if(!show)menu.focus({preventScroll:true});
 }
 menu.onclick=()=>{if(allowed())drawer(tools.hidden)};
 listen(d,'cancel',e=>{if(!tools.hidden){e.preventDefault();drawer(false)}});
 listen(tools,'click',e=>{if(!tools.hidden&&e.target.closest('#tour,#side,#fish-cam,#hf-skins,#z-swap,#door,#z-visit,#z-view,#z-emergency,#z-reset'))drawer(false)});
 listen(window,'resize',reset);
 function move(e){
  if(!allowed()||left!==e.pointerId)return;
  axis=stick(e.clientX-origin.x,e.clientY-origin.y,radius/Number(prefs.values.gain));
  ring.querySelector('b').style.transform='translate3d('+axis.x*radius+'px,'+axis.y*radius+'px,0)';
 }
 listen(zone,'pointerdown',e=>{
  if(!allowed()||prefs.values.mode==='buttons'||e.button!==0||left!==null||!tools.hidden||current?.emergency)return;
  e.preventDefault();hooks.manual();left=e.pointerId;zone.setPointerCapture(left);
  const rect=zone.getBoundingClientRect(),half=ring.offsetWidth/2;
  radius=half*.65;origin=prefs.origin(e.clientX,e.clientY);
  if(prefs.values.mode==='fixed'){move(e);return}
  ring.style.right='auto';
  ring.style.left=Math.max(1,Math.min(rect.width-2*half,e.clientX-rect.left-half))+'px';
  ring.style.top=Math.max(0,Math.min(rect.height-2*half,e.clientY-rect.top-half))+'px';ring.style.bottom='auto';
 });
 listen(zone,'pointermove',move);
 for(const type of ['pointerup','pointercancel','lostpointercapture'])listen(zone,type,e=>{if(left===e.pointerId)neutral()});
 listen(gas,'pointerdown',e=>{
  if(!allowed()||right!==null||e.button!==0||gas.disabled||!tools.hidden)return;
  e.preventDefault();hooks.manual();right=e.pointerId;gas.setPointerCapture(right);at=e.timeStamp;gasY=e.clientY;pressed=!latched;latched=false;
 });
 listen(gas,'pointermove',e=>{
  if(right===e.pointerId&&e.clientY-gasY>24){reverse=true;pressed=true}
 });
 listen(gas,'pointerup',e=>{
  if(right!==e.pointerId)return;
  const r=gas.getBoundingClientRect(),within=Math.hypot(e.clientX-r.left-r.width/2,e.clientY-r.top-r.height/2)<r.width*.6;
  latched=allowed()&&prefs.values.power==='tap'&&!reverse&&pressed&&within&&e.timeStamp-at<330;
  reverse=false;pressed=false;right=null;release(gas,e.pointerId);
 });
 for(const type of ['pointercancel','lostpointercapture'])listen(gas,type,e=>{if(right===e.pointerId)coast()});
 gas.onclick=e=>{if(allowed()&&e.detail===0&&!e.pointerType){hooks.manual();latched=!latched}};
 get('pad-rescue').onclick=()=>{if(!allowed())return;drawer(false);get('z-emergency').click()};
 cam.onclick=()=>{if(!allowed())return;hooks.manual();hooks.camera()};
 function mode(){return visiting?'Return':current.emergency?'Reset':proximity(current,hooks.env).action}
 context.onclick=()=>{
  if(!allowed()||!current)return;hooks.manual();
  const a=mode(),p=current.pose,env=hooks.env;
  if(a==='Reset'){get('z-reset').click();return}
  if(a==='Return'){get('z-visit').click();return}
  if(a==='Dock'||a==='Release'){coast();get('z-dock').click();return}
  if(a==='Observe'){get('z-observe').click();say(current.light==='off'?'Perch nearby · low light':'Observation light off');return}
  const target=env.dock(p),distance=proximity(current,env).range;
  const bearing=Math.atan2(target.x-p.x,target.z-p.z)-p.heading,turn=Math.atan2(Math.sin(bearing),Math.cos(bearing));
  if(a==='Align'){coast();say('Station '+distance.toFixed(1)+' m · stop at 8 m depth, heading 0°',4500);return}
  if(current.light==='off')get('z-observe').click();
  say('Bed '+(env.sample(p.x,p.z).bottomDepth-p.depth).toFixed(1)+' m below · station '+distance.toFixed(1)+' m '+(turn>0?'left ':'right ')+Math.round(Math.abs(turn)*180/Math.PI)+'°');
 };
 function input(i){
  if(!allowed())return i;
  if(i.throttle||i.emergency||i.deadMan)coast();
  const a=prefs.axis(axis);
  if(left!==null||a.x||a.y){i.steer=-a.x;i.dive=-a.y;i.trim=-a.y*.86}
  if(right!==null||latched)i.throttle=reverse?-.68:pressed?1:latched?.68:0;
  const pitch=prefs.down('dive')-prefs.down('rise');
  if(pitch&&!current?.docked&&!current?.emergency&&!i.emergency&&!i.deadMan){
   i.dive=pitch;i.trim=pitch*.86;i.throttle=Math.max(.72,i.throttle);
  }
  return i
 }
 const toggle=document.createElement('label');toggle.innerHTML='<input type="checkbox" checked> Vibration alerts';
 if(typeof navigator.vibrate==='function')tools.append(toggle);
 function pulse(ms,now){
  if(!toggle.firstChild.checked||typeof navigator.vibrate!=='function'||document.hidden||now<vibrateAfter)return;
  vibrateAfter=now+650;try{navigator.vibrate(ms)}catch{}
 }
 function update(s,i,cabin,walk,tour){
  current=s;first=cabin;visiting=walk;
  if(s.collision||s.emergency||s.docked)coast();
  const now=performance.now(),depth=s.pose.depth,alert=margin(s,hooks.env,i.dive,i.steer,i);
  if(!['CLEAR','DOCKED','PITCH','ADD THRUST'].includes(alert)&&alert!==lastAlert)pulse(28,now);
  lastAlert=alert;
  if(band==null)band=Math.floor(depth/3);
  if(depth>=3*(band+1)||depth<band*3-.13){band=Math.floor(depth/3);pulse(14,now)}
  if(now-stamp<70)return;stamp=now;
  if(firstHelp){firstHelp=false;say('Dive 4 m · Hold full Thrust + Rise (W + E) to leap',4600)}
  if(now>until)info.textContent='';
  gas.disabled=!!(s.emergency||s.docked);cam.disabled=walk;
  const phase=reverse?'REVERSE':pressed?'FULL':latched?'COAST':'THRUST';
  if(gas.dataset.name!==phase){gas.dataset.name=phase;gas.innerHTML=svg(latched||reverse?'stop':'thrust')+phase;gas.setAttribute('aria-pressed',String(latched||pressed))}
  cam.querySelector('span').textContent=first?'Chase':'Cockpit';
  const a=mode();if(a!==lastAction){lastAction=a;context.innerHTML=svg(a==='Return'?'Release':a)+a}
  const v=Math.abs(s.speed);
  speed.querySelector('b').textContent=(s.speed<0?'−':'')+v.toFixed(1);
  speed.querySelector('strong').textContent=s.alt?'AIR '+s.alt.toFixed(1)+' m':s.mode==='impact'?'SPLASH':tour&&alert==='CLEAR'?'TOUR':latched&&alert==='CLEAR'?'CRUISE':alert;
  speed.querySelector('i').style.transform='scaleX('+Math.min(v/4,1)+')';
  speed.classList.toggle('warn',!s.alt&&!['CLEAR','DOCKED'].includes(alert));
  power.dataset.fast=String(v>=3&&s.battery>.15);power.querySelector('span').textContent=Math.round(100*s.battery)+'%';
  const n=navigator.onLine?'net':'offline';if(n!==lastSource){lastSource=n;power.querySelector('i').innerHTML=svg(n);power.title=n==='net'?'Device network available':'Offline';power.setAttribute('aria-label',power.title)}
  gauge.setAttribute('aria-valuenow',depth.toFixed(1));
  const pin=gauge.querySelector('output');pin.textContent=depth.toFixed(1)+' m';pin.style.top=Math.min(100,depth/12*100)+'%';
  ring.children[0].textContent=walk?'WALK':'DIVE';ring.children[1].textContent=walk?'BACK':'RISE';
 }
 return {reset,input,update,tools,dispose(){reset();prefs.dispose();ac.abort()},walk:()=>allowed()?({forward:-prefs.axis(axis).y,turn:-prefs.axis(axis).x}):({forward:0,turn:0})};
}
