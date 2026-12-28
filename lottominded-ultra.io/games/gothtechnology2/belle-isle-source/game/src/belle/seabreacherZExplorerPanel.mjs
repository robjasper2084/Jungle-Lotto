import {dockApproach,canLatch,RIVER_DOCK} from './seabreacherZRiverStation.mjs';

const styles=`
#river-pilot .explorer{position:absolute;top:144px;left:max(14px,env(safe-area-inset-left));z-index:35;color:#edfffc;pointer-events:auto;font:600 13px/1.35 system-ui;max-width:calc(100% - 28px);text-align:left;letter-spacing:normal}
#river-pilot .explorer small{letter-spacing:normal}
#river-pilot .explorer [hidden]{display:none!important}
#river-pilot .explorer button{font:inherit;line-height:1.2;cursor:pointer;color:#f6ffff;background:#113842f5;border:1px solid #78bbc0;border-radius:12px;padding:7px 10px;min-height:44px;min-width:44px;touch-action:manipulation}
#river-pilot .explorer button:disabled{opacity:.55;cursor:default}
#river-pilot .explorer button:focus-visible{outline:3px solid #ffce71;outline-offset:2px}
#river-pilot .explorer button[aria-pressed=true],#river-pilot .explorer .primary{background:#76f6da;border-color:#96ffed;color:#062931}
#river-pilot .explorer .exp-toggle{border-radius:24px;padding-inline:15px;background:#062433ef}
#river-pilot .explorer .exp-toggle span{color:#84ffe5}
#river-pilot .exp-panel{box-sizing:border-box;max-width:calc(100vw - 28px);width:268px;margin:6px 0 0;padding:12px;background:#061e29f5;border:1px solid #68b2afaa;border-radius:16px;box-shadow:0 8px 22px #00111433;max-height:calc(100dvh - 452px);overflow:auto;touch-action:pan-y;overscroll-behavior:contain}
#river-pilot .exp-panel *{touch-action:pan-y}
#river-pilot .exp-panel small{font:500 12px/1.4 system-ui;color:#c0d9e2;display:block;margin:3px 0 8px}
#river-pilot .exp-row{display:flex;gap:7px;margin-top:7px;align-items:center}
#river-pilot .exp-row button{flex:1}
#river-pilot .exp-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:5px 14px;margin:10px 0;padding:9px 0;border-block:1px solid #9bc8d344;color:#b2cdd4;font-size:12px;font-variant-numeric:tabular-nums}
#river-pilot .exp-grid b{float:right;color:#efffff}
#river-pilot .exp-grid b.low{color:#ffc382}
#river-pilot .exp-message{font-size:12px;color:#ffd38a}
#river-pilot .exp-message:empty{display:none}
#river-pilot[data-station=inside] :is(.water-views,.river-center,.helm-axes,#r-board,#r-camera,#r-dial,#r-gas,.river-leap,#ride-radio){display:none!important}
#river-pilot[data-station=inside] .helm-bar button:not([data-cmd=surface],.water-home){display:none}
#river-pilot[data-station=inside] .explorer{top:max(14px,env(safe-area-inset-top))}
#river-pilot .exp-return{display:flex;gap:10px;padding:8px;align-items:center;border-radius:14px;background:#071e29ed}
#river-pilot .exp-return small{display:block;max-width:180px;color:#b3d8df}
@media (max-width:760px) and (orientation:portrait){
 #river-pilot .explorer{top:146px;left:10px}
 #river-pilot .explorer .exp-toggle{font-size:11px;max-width:76px;padding:5px 6px;border-radius:13px}
 #river-pilot .exp-panel{margin-top:42px;max-height:calc(100dvh - 452px);width:245px}
 #river-pilot .explorer.exp-open{z-index:39}
 #river-pilot .exp-panel button{font-size:12px}
 #river-pilot .exp-return{font-size:12px}
}
@media (max-height:670px){
 #river-pilot .exp-panel{max-height:calc(100dvh - 218px)}
}
@media (max-height:530px){
 #river-pilot .explorer{top:8px;left:8px}
 #river-pilot .exp-panel{max-height:calc(100dvh - 72px)}
 #river-pilot .explorer.exp-open{z-index:43}
 #river-pilot[data-station=inside] .helm-bar{bottom:14px;left:auto;right:10px}
}`;

export function explorerPanel(dialog,exp,h,reset,acrobatics){
 const node=document.createElement('section');
 node.className='explorer';node.setAttribute('aria-label','Deep Explorer');
 node.innerHTML=`<style>${styles}</style>
  <button type="button" class="exp-toggle" aria-controls="exp-panel" aria-expanded="false" aria-keyshortcuts="H">Explorer <span>+</span></button>
  <div class="exp-panel" id="exp-panel" hidden>
    <strong>Boat Club Observatory</strong>
    <small class="exp-range"></small>
    <div class="exp-row"><button class="primary" data-exp="dock">Guide to dock</button><button data-exp="enter" hidden>Enter habitat</button></div>
    <p class="exp-message" role="status"></p>
    <div class="exp-grid">${['Power','Hull','O₂','CO₂','Fore','Aft'].map(label=>'<div>'+label+' <b></b></div>').join('')}</div>
    <div class="exp-row"><button data-exp="observe" aria-pressed="false">Lights</button><button data-exp="hover" aria-pressed="false">Hold depth</button></div>
    <div class="exp-row"><button data-exp="down">Bow ↓</button><button data-exp="level">Level</button><button data-exp="up">Bow ↑</button></div>
    <small class="exp-tip"></small>
  </div>
  <div class="exp-return" hidden><div>Boat Club Observatory<small>Walk and turn with the stick or W/S and A/D.</small></div><button class="primary" data-exp="return">Return aboard</button></div>`;
 dialog.append(node);
 const find=s=>node.querySelector(s),button=id=>find('[data-exp="'+id+'"]');
 const toggle=find('.exp-toggle'),panel=find('.exp-panel'),inside=find('.exp-return'),fields=node.querySelectorAll('.exp-grid b');
 const range=find('.exp-range'),tip=find('.exp-tip'),message=find('.exp-message'),icon=toggle.querySelector('span');
 const dock=button('dock'),enter=button('enter'),hover=button('hover'),observe=button('observe');
 const show=open=>{
  panel.hidden=!open;toggle.setAttribute('aria-expanded',String(open));node.classList.toggle('exp-open',open);
  paint(h.snapshot());
 };
 toggle.onclick=()=>show(panel.hidden);
 dock.onclick=()=>{
  reset();exp.request(h.snapshot());
  if(exp.guide&&matchMedia('(max-width: 760px), (max-height: 530px)').matches)show(false);
  else paint(h.snapshot());
 };
 enter.onclick=()=>{reset();exp.visit(h.snapshot());paint(h.snapshot());if(exp.walk)button('return').focus({preventScroll:true});};
 button('return').onclick=()=>{reset();exp.visit(h.snapshot());show(true);enter.focus({preventScroll:true});};
 observe.onclick=()=>{exp.observe=!exp.observe;paint(h.snapshot());};
 hover.onclick=()=>{exp.hover=exp.hover===null?h.pose.depth:null;paint(h.snapshot());};
 for(const [name,step] of [['down',1],['level',0],['up',-1]]){
  button(name).onclick=()=>{exp.trim=step?Math.max(-1,Math.min(1,exp.trim+step*.25)):0;paint(h.snapshot());};
 }
 const label=(el,value)=>{if(el.textContent!==value)el.textContent=value;};
 function paint(s){
  const visiting=!!exp.walk;
  const state=visiting?'inside':s.docked?'docked':exp.guide?'guiding':s.emergency?'emergency':'free';
  if(dialog.dataset.station!==state)dialog.dataset.station=state;
  inside.hidden=!visiting;toggle.hidden=visiting;
  if(visiting){panel.hidden=true;toggle.setAttribute('aria-expanded','false');node.classList.remove('exp-open');return;}
  label(icon,panel.hidden?(s.docked?'Docked':exp.guide?'Guiding':s.emergency?'SOS':'+'):'−');
  if(panel.hidden)return;
  const a=dockApproach(s.pose),turn=Math.round(a.headingError*180/Math.PI);
  const heading=Math.abs(turn)<3?'Ahead':Math.abs(turn)+'° '+(turn>0?'left':'right');
  label(range,!exp.available?'Site unavailable in this water profile':s.docked?'Dock secured · Recharging and refreshing air':
   a.dist.toFixed(1)+' m · '+heading+' · '+RIVER_DOCK.depth+' m deep');
  enter.hidden=!s.docked;
  dock.disabled=!exp.available||!!s.emergency||!!s.alt||!!s.recovery||(!s.docked&&!exp.guide&&(a.dist>80||!!s.stunt));
  label(dock,s.docked?'Undock':exp.guide?'Cancel guide':canLatch(s)?'Dock':'Guide to dock');
  const locked=!!(s.emergency||s.docked||exp.guide||s.alt||s.recovery||acrobatics());
  for(const el of [hover,button('down'),button('level'),button('up')])el.disabled=locked;
  observe.disabled=!!s.emergency;
  observe.setAttribute('aria-pressed',String(exp.observe));
  label(observe,exp.observe?s.fishDetected?'Lights · Dim':'Lights · On':'Lights');
  hover.setAttribute('aria-pressed',String(exp.hover!==null));
  label(hover,exp.hover===null?'Hold depth':exp.hover.toFixed(1)+' m hold');
  const trim=exp.trim?'Bow '+(exp.trim>0?'down ':'up ')+Math.round(Math.abs(exp.trim)*100)+'%':'Level';
  label(button('level'),exp.trim?'Reset':'Level');
  label(tip,exp.guide?'Steer to take over. The guide stops at obstacles.':s.docked?'Enter the observation dome or release the dock.':
   acrobatics()?'Switch off Acrobatic Mode to use trim and depth hold.':
   trim+' · '+(exp.observe&&s.fishDetected?'Fish nearby. Lamps dimmed.':'Lights dim near fish.'));
  label(message,s.emergency?(s.distress&&s.mode==='emergency-hold'?'Ascent blocked':s.mode==='emergency-surface'?'Surface recovery':'Emergency ascent'):
   exp.message||(a.dist>80?'Approach within 80 m for guidance.':''));
  [s.battery,s.hullIntegrity,s.oxygen,s.co2,s.foreBallast,s.aftBallast].forEach((value,i)=>{
   label(fields[i],Math.round(100*value)+'%');fields[i].classList.toggle('low',i<3?value<=.25:i===3&&value>=.7);
  });
 }
 let last=-Infinity,prior='';
 return {
  returnAboard(){button('return').click();},
  toggle(){if(!exp.walk)show(panel.hidden);},
  update(s,clock){
   const state=String(s.docked)+s.emergency+exp.guide+!!exp.walk;
   if(state!==prior||clock-last>=.15||clock<last){paint(s);last=clock;prior=state;}
  },
  dispose(){node.remove();}
 };
}
