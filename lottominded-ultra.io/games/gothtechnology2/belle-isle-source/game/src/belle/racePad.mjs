import {helmOptions} from './helmOptions.mjs';
import {stick} from './zInput.mjs';
import {raceStyle} from './racePadStyle.mjs';
const paths={
 rudder:'M3 12h18M12 3v18m-3-3 3 3 3-3M9 6l3-3 3 3',
 gas:'M5 12l7-7 7 7M5 19l7-7 7 7',cut:'M5 5h14v14H5z',
 camera:'M3 7h4l2-3h6l2 3h4v13H3z M16 13a4 4 0 1 0-8 0 4 4 0 1 0 8 0',
 flag:'M5 21V4l5-1 5 2 5-1v10l-5 1-5-2-5 1',
 shore:'M3 10l9-7 9 7M6 9v11h12V9'
};
const icon=k=>'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+paths[k]+'"/></svg>';
export function createBoatPad({race=false,camera,action,allowed,kind,seat,dive,mainMenu,vibrate=()=>true}){
 const style=document.createElement('style'),d=document.createElement('section');
 style.textContent=raceStyle;document.head.append(style);d.id='r-pad';d.hidden=!race;
 d.classList.toggle('free',!race);d.setAttribute('aria-label','Boat controls');
 d.innerHTML=`
 <div id="r-zone" aria-label="Floating steering stick">
  <div id="r-ring"><span>${race?'BOW ↓':'AHEAD'}</span><span>${race?'BOW ↑':'ASTERN'}</span><i>‹<u></u>›</i><b>${icon('rudder')}</b></div>
 </div>
 <div id="r-dial"><div><span><b>0</b> <small>MPH</small></span><strong>READY</strong></div><i><em></em></i><span id="r-label"></span></div>
 <button type="button" id="r-gas" aria-pressed="false" title="Tap for cruise, hold for full throttle, pull down to slow">${icon('gas')}THRUST</button>
 <button type="button" id="r-camera" aria-label="Switch between cockpit and chase">${icon('camera')}<span>Camera</span></button>
 <button type="button" id="r-board">${icon(race?'flag':'shore')}${race?'Board':'Shore'}</button>`;
 document.body.append(d);
 const $=id=>d.querySelector('#r-'+id),gas=$('gas'),zone=$('zone'),ring=$('ring'),dial=$('dial'),board=$('board');
 const ac=new AbortController(),listen=(el,k,fn)=>el.addEventListener(k,fn,{signal:ac.signal});
 let left=null,right=null,anchor,axis={x:0,y:0},held=false,cruise=false,cut=false,startY,time,last=-1000;
 let warning='',lastBuzz=-1e4;
 function release(id,node){if(id!==null&&node.hasPointerCapture(id))node.releasePointerCapture(id)}
 function neutral(){
  const id=left;left=null;release(id,zone);axis={x:0,y:0};ring.style.cssText='';ring.querySelector('b').style.transform='';
 }
 function coast(){
  const id=right;right=null;held=cruise=cut=false;release(id,gas);
 }
 const reset=()=>{neutral();coast();prefs.reset()};
 const enabled=()=>!d.hidden&&!prefs.panel.open&&allowed()&&!document.hidden;
 const prefs=helmOptions(d,zone,ring,{race,kind,seat,enabled,dive,clear:reset});
 if(mainMenu){
  const home=document.createElement('button');
  home.type='button';home.className='water-home';home.textContent='Main menu';
  home.onclick=()=>{if(!enabled())return;reset();mainMenu();};
  prefs.bar.append(home);
 }
 listen(zone,'pointerdown',e=>{
  if(prefs.values.mode==='buttons'||!enabled()||e.button!==0||left!==null)return;
  e.preventDefault();left=e.pointerId;zone.setPointerCapture(left);
  const b=zone.getBoundingClientRect(),width=ring.offsetWidth;
  anchor={...prefs.origin(e.clientX,e.clientY),r:width*.33};
  if(prefs.values.mode==='fixed'){move(e);return}
  ring.style.right='auto';
  ring.style.left=Math.max(0,Math.min(b.width-width,e.clientX-b.left-width/2))+'px';
  ring.style.top=Math.max(0,Math.min(b.height-width,e.clientY-b.top-width/2))+'px';ring.style.bottom='auto';
 });
 function move(e){
  if(e.pointerId!==left)return;
  axis=stick(e.clientX-anchor.x,e.clientY-anchor.y,anchor.r/Number(prefs.values.gain));
  ring.querySelector('b').style.transform='translate('+axis.x*anchor.r+'px,'+axis.y*anchor.r+'px)';
 }
 listen(zone,'pointermove',move);
 for(const k of ['pointerup','pointercancel','lostpointercapture'])listen(zone,k,e=>{if(left===e.pointerId)neutral()});
 listen(gas,'pointerdown',e=>{
  if(!enabled()||e.button!==0||right!==null)return;
  e.preventDefault();right=e.pointerId;gas.setPointerCapture(right);
  startY=e.clientY;time=e.timeStamp;held=!cruise;cruise=false;
 });
 listen(gas,'pointermove',e=>{if(right===e.pointerId&&e.clientY>startY+24){cut=true;held=false}});
 listen(gas,'pointerup',e=>{
  if(right!==e.pointerId)return;
  const r=gas.getBoundingClientRect(),inside=Math.hypot(e.clientX-r.left-r.width/2,e.clientY-r.top-r.height/2)<r.width*.61;
  const tap=prefs.values.power==='tap'&&enabled()&&inside&&held&&!cut&&e.timeStamp-time<330;
  coast();cruise=tap;
 });
 for(const k of ['pointercancel','lostpointercapture'])listen(gas,k,e=>{if(right===e.pointerId)coast()});
 gas.onclick=e=>{if(e.detail===0&&!e.pointerType&&enabled())cruise=!cruise};
 $('camera').onclick=camera;board.onclick=action;
 for(const event of ['resize','blur','pagehide'])listen(window,event,reset);
 listen(document,'visibilitychange',reset);
 function read(keys,active=true){
  if(prefs.panel.open){reset();return {...keys,throttle:0,brake:!race,trim:0,steer:0}}
  if(!active||!enabled()){reset();return keys}
  axis=prefs.axis(axis);
  const pitch=prefs.down('dive')-prefs.down('rise');
  if(prefs.down('stop')){coast();return {...keys,throttle:0,brake:!race,steer:keys.steer||(race?-axis.x:axis.x),trim:0}}
  if(pitch&&!keys.brake&&kind!=='river')return {...keys,throttle:Math.max(keys.throttle||0,.75),steer:keys.steer||-axis.x,trim:pitch};
  if(keys.brake||keys.throttle)coast();
  if(!race&&axis.y>.10&&cruise)coast();
  const manual=right!==null||cruise;
  const throttle=cut?0:held?1:cruise?.68:!race&&!manual?-axis.y:0;
  return {...keys,brake:keys.brake||(!race&&cut),throttle:keys.throttle||throttle,
    steer:keys.steer||(race?-axis.x:axis.x),trim:keys.trim||(race?-axis.y:0),...(kind==='river'?{dive:keys.dive||pitch,pitch:keys.pitch||prefs.down('pitchDown')-prefs.down('pitchUp')||undefined,side:keys.side||prefs.down('strafeRight')-prefs.down('strafeLeft'),roll:keys.roll||prefs.down('rollRight')-prefs.down('rollLeft'),emergency:keys.emergency||!!prefs.down('surface')}: {})};
 }
 function paint({speed,max,title,info,danger,auto,first}){
  const now=performance.now(),warn=danger?title:'';
  if(warn&&warn!==warning&&now-lastBuzz>900&&enabled()&&vibrate()&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
   navigator.vibrate?.(24);lastBuzz=now;
  }
  warning=warn;
  if(now-last<78)return;last=now;
  gas.disabled=!enabled();zone.style.opacity=gas.disabled?'.55':'1';
  const name=auto?'AUTO':cut?(race?'CUT':'BRAKE'):held?'FULL':cruise?'COAST':'THRUST';
  if(gas.dataset.name!==name){gas.dataset.name=name;gas.innerHTML=icon(cruise||cut?'cut':'gas')+name}
  gas.setAttribute('aria-pressed',String(held||cruise));
  d.classList.toggle('warn',!!danger);dial.querySelector('b').textContent=Math.round(speed*2.236936);
  dial.querySelector('em').style.transform='scaleX('+Math.min(1,Math.abs(speed)/max)+')';
  dial.querySelector('strong').textContent=title;$('label').textContent=info;
  if(race)$('camera').querySelector('span').textContent=first?'Chase':'Cockpit';
 }
 return {read,paint,reset,d,board,prefs,dispose(){reset();prefs.dispose();ac.abort();style.remove();d.remove()}};
}
export function racePad(bank){
 const $=id=>document.getElementById(id),shot=$('shot'),auto=$('auto');
 let run=false;
 document.body.classList.add('racing');
 const feedback=document.createElement('label');feedback.innerHTML='<input type="checkbox" checked> Vibration alerts';
 if(navigator.vibrate)$('garage').append(feedback);
 const pad=createBoatPad({race:true,
  allowed:()=>(bank?.active||run&&!auto.checked)&&!$('garage').open&&shot.value!=='6',
  vibrate:()=>feedback.querySelector('input').checked,
  camera:()=>{if(bank?.active){bank.toggle();return}shot.value=shot.value==='1'?'0':'1';shot.dispatchEvent(new Event('change'))},
  action:()=>{const open=document.body.classList.toggle('race-board');pad.board.setAttribute('aria-pressed',String(open));$('view').focus({preventScroll:true})}
 });
 return {reset:pad.reset,read:pad.read,update(s,count){
  const p=s.player,t=p.telemetry,x=s.session,closed=x.state!=='open'||['dns','dnf','finished'].includes(p.status);
  const driving=bank?.active;
  if(pad.d.dataset.road!==String(driving)){
   pad.reset();pad.d.dataset.road=String(driving);
   pad.d.querySelectorAll('#r-ring span').forEach((n,i)=>n.textContent=(driving?['AHEAD','REVERSE']:['BOW ↓','BOW ↑'])[i])
  }
  if(driving){
   pad.paint({speed:bank.pose?.speed||0,max:28,title:'SHORE · '+(bank.gear||'D'),info:'Riverbank Rd · Boat '+(closed?'finished':s.paused?'paused':'on auto')+' · R resets car',first:bank.first});return
  }
  run=!closed&&!s.paused;
  if(!run||auto.checked||shot.value==='6')pad.reset();
  const hazard=t.incident?'INCIDENT':t.blowoverRisk>.32?'BOW HIGH':t.temperatureLoad>.91?'HEAT':t.wash>.6?'WAKE':'';
  const title=closed?(x.state==='aborted'?'RED FLAG':p.status.toUpperCase()):s.paused?(x.clockMs?'PAUSED':'READY'):shot.value==='6'?'REPLAY':
    x.countdownMs>0?'START '+Math.ceil(x.countdownMs/1000)+'s':hazard|| (t.service?'PIT':auto.checked?'AUTO':'GREEN');
  const info='P'+p.position+'/'+p.fieldSize+'   ·   L'+Math.min(p.laps+1,x.targetLaps)+'/'+x.targetLaps+
    '   ·   G'+(p.nextGate+1)+'/'+count+(p.extraLaps?'  +'+p.extraLaps:'');
  pad.paint({speed:t.groundSpeedMps,max:90,title,info,danger:!!hazard||x.state==='aborted',auto:auto.checked,first:shot.value==='1'});
 }};
}
