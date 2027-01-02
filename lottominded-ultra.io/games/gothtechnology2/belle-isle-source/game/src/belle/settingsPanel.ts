import './settingsPanel.css';

const sections=[
 {name:'Display',title:'Graphics & motion',icon:'M3 4h18v13H3zM8 21h8m-4-4v4',notes:[
  ['Frame rate','Try Smooth and 30 FPS if the island stutters or your phone feels hot. For sharper scenery, choose High detail.'],
  ['Clarity','Native aims for one rendered pixel per screen pixel. Automatic can still lower resolution to keep the ride smooth.'],
  ['Textures and edges','Try 16× for roads seen at an angle. Anti-aliasing smooths outlines. Apply reloads the ride when needed.'],
  ['Comfort','Turn on Reduced camera motion for steadier movement. Use Pause in the header to stop the background lights.']]},
 {name:'Controls',title:'Touch & camera',icon:'M7 6h10c2 0 3 2 4 7l1 5-2 1-4-4H8l-4 4-2-1 1-5c1-5 2-7 4-7ZM6 11h4m-2-2v4m7-1h.5m2-2h.5',notes:[
  ['Controller','Connect a standard gamepad by Bluetooth or USB. Press and release a button with the game in focus. Move through menus with the D-pad. Choose with A / Cross and go back with B / Circle.'],
  ['Solo play','Move or steer with the left stick. Look with the right stick and press it to center. Use RT / R2 to accelerate and LT / L2 to brake or reverse. Press the left stick to run or boost.'],
  ['Ride actions','A / Cross jumps, brakes, or toggles flight. B / Circle mounts or exits. X / Square recovers. Y / Triangle changes view. Use the right and left bumpers to rise and descend.'],
  ['Shortcuts','Menu / Options pauses or resumes. View / Create opens tools. D-pad up opens the guide. D-pad down cycles camera views.'],
  ['Two thumbs','Move with your left thumb. Drag open space on the right to look around. Keep buttons clear of both areas.'],
  ['Aim your view','Lower Look sensitivity for finer turns. Use the gyroscope to look by tilting your device. It leaves steering under your thumb.'],
  ['Camera','Tap View or press V to switch between first and third person. Shift + V cycles through more views on supported rides.']]},
 {name:'Sky',title:'Sky & weather',icon:'M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5',notes:[
  ['Set a scene','Tap a time below or drag Time of day. Your choice holds the light there. Jump to offers more times, including golden hour.'],
  ['Make time move','Turn on Time changes while exploring. Pick 10 minutes for a fast day or 60 for a long one. Solo time pauses in menus.'],
  ['Shared sky','The host sets the sky in online rooms. If Detroit Live Earth is on, turn it off to set the clock yourself. The star chart date sets the night sky.']]},
 {name:'Audio',title:'Sound & music',icon:'M3 9h4l5-4v14l-5-4H3ZM16 8q4 4 0 8m3-11q7 7 0 14',notes:[
  ['Listen first','Preview nature sounds plays eight seconds of the island. Set the overall nature level, then adjust birdsong.'],
  ['While driving','Turn down music to hear the engine and warning sounds. Adjust warnings separately to keep alerts clear.']]},
 {name:'Ride',title:'Ride & island',icon:'M4 16H2l1-5 3-6h12l3 6 1 5h-2m-4 0H8M4 11h16M8 16a2 2 0 1 1-4 0 2 2 0 1 1 4 0Zm12 0a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z',notes:[
  ['Roads','Choose Car traffic to change how busy the road feels. Turn it off to practice steering.'],
  ['Find your way','Adjust Map opacity here. Return to Jefferson bridge start moves you back to the start of the route.']]},
 {name:'More',title:'Headset & tools',icon:'M5 10v11m0-18v3M12 3v10m0 4v4M19 3v3m0 4v11M2 6h6v4H2zm7 7h6v4H9zm7-7h6v4h-6z',notes:[
  ['Headset','For VR, open the game in Quest Browser, connect both controllers and start a ride first.'],
  ['Performance','Start a ride recording, close Settings and drive. Return here to stop recording and save the report.']]}
];

function icon(path:string){
 return '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+path+'"/></svg>';
}

// Preserve the actual native inputs, listeners, form state and existing parent.
// Some tools are added by the island, audio and co-op modules after boot.
function position(node:HTMLElement){
 if(node.id==='resolution-status')return 1.5;
 if(node.id==='aa-status')return 4;
 if(node.id==='aa-apply')return 5;
 if(node.id==='cinematic-settings')return 7;
 if(node.id==='weather-settings')return 22;
 if(node.id==='belle-audio')return 31;
 if(node.id==='boat-skin-settings')return 44;
 if(node.id==='restart')return 48;
 if(node.matches('p'))return 49;
 if(node.id==='ride-profile-launcher'||node.id==='ride-profile')return 58;
 if(node.matches('.sky-settings'))return 21;
 if(node.querySelector('#touch'))return 11;
 if(node.matches('.art-direction-settings'))return 24;
 if(node.matches('.belle-audio'))return 33;
 const order:Record<string,number>={quality:1,'resolution-scale':1.25,'texture-filtering':1.75,fps:2,'anti-aliasing':3,motion:6,touch:11,'camera-preset':12,'live-mirrors':13,
  'season-month':23,'nature-sound':32,'car-traffic':41,'patrol-partner':41.5,opacity:42,'boerboel-enabled':43,'settings-vr':51};
 const control=node.querySelector('select[id],input[id],button[id]');
 return order[control?.id??'']??55;
}

export function installSettingsPanel(dialog:HTMLDialogElement){
 let initialized=false;
 const onOpen=()=>{
  if(!dialog.open)return;
  if(!initialized){
   initialized=true;
   buildPanel(dialog);
  }
 };
 // Wait until first use. A closed menu never starts a backdrop request.
 new MutationObserver(onOpen).observe(dialog,{attributes:true,attributeFilter:['open']});
 onOpen();
}

function buildPanel(dialog:HTMLDialogElement){
 const heading=dialog.querySelector('h2')!;
 heading.textContent='Settings';
 heading.id='tune-title';
 dialog.setAttribute('aria-labelledby',heading.id);
 dialog.classList.add('tune');
 const banner=document.createElement('div');
 banner.className='tune-bar';
 banner.innerHTML='<div class="tune-hero"><div class="tune-art" aria-hidden="true"><i></i><i></i><i></i></div>'+
  '<div class="tune-brand" aria-hidden="true"><small>Belle Isle</small><strong>Settings</strong></div>'+
  '<div class="tune-tools"><button type="button" class="tune-pause" aria-label="Pause background lights"></button>'+
  '<button type="button" class="tune-help" aria-expanded="false" aria-controls="tune-guide">'+icon('M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0Zm-12-3a3 3 0 1 1 4.5 2.6Q12 12.4 12 14m0 2.8v.2')+'Help</button></div></div>'+
  '<nav aria-label="Settings sections">'+sections.map((s,i)=>'<button type="button" aria-controls="tune-'+i+'">'+icon(s.icon)+s.name+'</button>').join('')+'</nav>'+
  '<aside id="tune-guide" hidden aria-label="Settings help"></aside>';
 const tools=banner.querySelector('.tune-tools')!;
 const close=dialog.querySelector<HTMLButtonElement>('[data-close="settings"]')!;
 close.innerHTML=icon('M5 5l14 14M19 5 5 19');
 close.setAttribute('aria-label','Close');
 close.title='Close settings';
 tools.append(close);
 dialog.prepend(heading,banner);
 const tabs=[...banner.querySelectorAll('nav button')];
 const anchors=sections.map((s,i)=>{
  const h=document.createElement('h3');
  h.className='tune-section';h.tabIndex=-1;h.id='tune-'+i;
  h.textContent=s.title;
  return h;
 });
 const help=banner.querySelector<HTMLButtonElement>('.tune-help')!;
 const guide=banner.querySelector<HTMLElement>('aside')!;
 const pause=banner.querySelector<HTMLButtonElement>('.tune-pause')!;
 const motion=dialog.querySelector<HTMLInputElement>('#motion')!;
 const limited=matchMedia('(prefers-reduced-motion: reduce)');
 let paused=false,current=-1;
 const updateMotion=()=>{
  pause.hidden=motion.checked||limited.matches;
  banner.classList.toggle('is-still',paused||pause.hidden);
  pause.innerHTML=icon(paused?'M6 4v16l13-8Z':'M8 5v14m8-14v14');
  pause.title=(paused?'Play':'Pause')+' background lights';
  pause.setAttribute('aria-label',pause.title);
 };
 pause.onclick=()=>{paused=!paused;updateMotion();};
 motion.addEventListener('change',updateMotion);
 limited.addEventListener('change',updateMotion);
 updateMotion();
 const hideGuide=()=>{guide.hidden=true;help.setAttribute('aria-expanded','false');};
 const activate=(i:number)=>{
  if(current===i)return;
  current=i;
  tabs.forEach((button,n)=>n===i?button.setAttribute('aria-current','location'):button.removeAttribute('aria-current'));
  guide.innerHTML='<strong>'+sections[i].title+'</strong>'+sections[i].notes.map(([title,tip])=>'<p><b>'+title+'</b> '+tip+'</p>').join('');
 };
 help.onclick=()=>{
  if(!guide.hidden){hideGuide();return;}
  guide.hidden=false;guide.scrollTop=0;help.setAttribute('aria-expanded','true');
 };
 dialog.addEventListener('cancel',e=>{if(!guide.hidden){e.preventDefault();hideGuide();help.focus();}});
 dialog.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&!guide.hidden){
   e.preventDefault();e.stopPropagation();hideGuide();help.focus({preventScroll:true});
  }
 },true);
 dialog.addEventListener('click',e=>{if(!guide.hidden&&e.target instanceof Node&&!guide.contains(e.target)&&!help.contains(e.target))hideGuide();});
 dialog.addEventListener('close',hideGuide);
 const base=()=>banner.getBoundingClientRect().bottom;
 const updateSection=()=>{
  if(!dialog.open)return;
  const line=base()+24;
  let index=0;
  anchors.forEach((a,i)=>{if(a.getBoundingClientRect().top<=line)index=i;});
  if(dialog.scrollHeight-dialog.clientHeight-dialog.scrollTop<2)index=anchors.length-1;
  activate(index);
 };
 const arrange=()=>{
  observer.disconnect();
  const content=[...dialog.children].filter((el):el is HTMLElement=>el instanceof HTMLElement&&el!==banner&&el!==heading&&!anchors.includes(el as HTMLHeadingElement));
  const ordered=content.map(node=>({node,rank:position(node)}));
  anchors.forEach((node,i)=>ordered.push({node,rank:i*10}));
  // Place only out-of-order nodes. Never recreate a control on interaction.
  let cursor:Element=banner;
  for(const {node} of ordered.sort((a,b)=>a.rank-b.rank)){
   if(cursor.nextElementSibling!==node)cursor.after(node);
   cursor=node;
  }
  observer.observe(dialog,{childList:true});
  updateSection();
 };
 const observer=new MutationObserver(arrange);
 arrange();
 tabs.forEach((button,i)=>button.addEventListener('click',()=>{
  hideGuide();
  dialog.scrollTop+=anchors[i].getBoundingClientRect().top-base();
  activate(i);
  anchors[i].focus({preventScroll:true});
 }));
 dialog.addEventListener('scroll',updateSection,{passive:true});
 new ResizeObserver(updateSection).observe(banner);
 dialog.scrollTop=0;
 activate(0);
 // Route quick picks through the existing time control and its room permissions.
 const sky=dialog.querySelector<HTMLElement>('.sky-settings')!;
 const preset=sky.querySelector<HTMLSelectElement>('#sky-preset')!;
 const hour=sky.querySelector<HTMLInputElement>('#sky-hour')!;
 const cycle=sky.querySelector<HTMLInputElement>('#sky-cycle')!;
 const times=document.createElement('div');
 times.className='tune-times';
 times.setAttribute('role','group');times.setAttribute('aria-label','Quick time of day');
 const shortcuts=['6.2','12','17.8','22'];
 const paths=['M3 18h18M6 15a6 6 0 0 1 12 0M12 3v3m-8 2 2 2m14-2-2 2',sections[2].icon,
  'M3 16h18M7 13a5 5 0 0 1 10 0M6 20h12M12 3v2M4 7l1 1m15-1-1 1','M20 15A9 9 0 0 1 9 4a9 9 0 1 0 11 11ZM17 3v6m-3-3h6'];
 const picks=shortcuts.map((value,i)=>{
  const b=document.createElement('button');b.type='button';
  b.innerHTML=icon(paths[i]);b.append(preset.querySelector<HTMLOptionElement>('option[value="'+value+'"]')!.text);
  b.onclick=()=>{
   if(preset.matches(':disabled')||!preset.onchange)return;
   preset.value=value;
   preset.dispatchEvent(new Event('change',{bubbles:true}));
  };
  times.append(b);return b;
 });
 const tip=document.createElement('p');tip.id='tune-time-tip';
 sky.querySelector('legend')!.after(times,tip);
 hour.setAttribute('aria-describedby',tip.id);
 const sync=()=>{
  const live=!!sky.querySelector('#detroit-live-earth:checked');
  const locked=preset.matches(':disabled')||!preset.onchange||live;
  picks.forEach((b,i)=>{
   if(b.disabled!==locked)b.disabled=locked;
   b.setAttribute('aria-pressed',String(!locked&&!cycle.checked&&Math.abs(Number(hour.value)-Number(shortcuts[i]))<.025));
  });
  tip.textContent=live?'Turn off Detroit Live Earth below to pick a time.':preset.matches(':disabled')?'The room host controls the sky.':!preset.onchange?'Time controls unlock when the island loads.':
   cycle.checked?'Time is moving. Choose a scene or drag the clock to hold the light.':'Time is held. Turn on “Time changes while exploring” to restart the day.';
 };
 sky.addEventListener('change',sync);hour.addEventListener('input',sync);
 dialog.querySelector('#belle-sunset')?.addEventListener('click',()=>queueMicrotask(sync));
 new MutationObserver(sync).observe(sky,{subtree:true,attributes:true,attributeFilter:['disabled'],childList:false});
 new MutationObserver(sync).observe(dialog,{attributes:true,attributeFilter:['open']});
 const welcome=document.querySelector('#welcome');
 if(welcome)new MutationObserver(sync).observe(welcome,{attributes:true,attributeFilter:['data-state']});
 sync();
}
