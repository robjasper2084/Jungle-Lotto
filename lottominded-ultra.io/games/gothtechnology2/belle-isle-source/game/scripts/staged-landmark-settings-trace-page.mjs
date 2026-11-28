/** Timing markers only. No rendering, recovery, extension lookup or GL query. */
export function installSettingsPageEvidence({enabled=false,prefix='belle-settings-causal:'}={}){
 if(!enabled||location.hostname!=='127.0.0.1'||location.pathname!=='/'||new URLSearchParams(location.search).get('profile')!=='1')return;
 const markers=[],errors=[],limit=32;let active=false,ended=false,dropped=0;
 const recordError=error=>{if(errors.length<16)errors.push(String(error));else dropped++;};
 function mark(label,detail=null){
  if(ended)return null;
  try{
   if(markers.length>=limit){dropped++;return null;}
   const name=prefix+label;performance.mark(name);const atMs=performance.getEntriesByName(name,'mark').at(-1)?.startTime;
   if(!Number.isFinite(atMs))throw Error('Settings marker time is unavailable');
   const row={label,atMs,detail};markers.push(row);return row;
  }catch(error){recordError(error);return null;}
 }
 const quality=event=>{
  if(active&&!ended&&event.isTrusted&&event.target?.id==='quality')mark('quality-change',{trusted:true,value:event.target.value});
 };
 const lost=event=>{
  if(active&&!ended&&event.isTrusted&&event.target?.id==='game')mark('context-lost',{trusted:true});
 };
 document.addEventListener('change',quality,true);document.addEventListener('webglcontextlost',lost,true);
 const detach=()=>{document.removeEventListener('change',quality,true);document.removeEventListener('webglcontextlost',lost,true);};
 const snapshot=()=>({url:location.href,timeOriginMs:performance.timeOrigin,nowMs:performance.now(),wallTimeMs:Date.now(),
  viewport:{width:innerWidth,height:innerHeight,dpr:devicePixelRatio},active,ended,markers:markers.map(x=>({...x})),errors:[...errors],dropped,
  scope:'Only this actual page settings window; native quality and context-loss events are marked without calling their handlers or changing default behavior.'});
 Object.defineProperty(globalThis,'__belleSettingsCausalEvidence',{configurable:false,value:Object.freeze({
  start(){if(active||ended){recordError('Settings window started more than once');return snapshot();}active=true;mark('window-start');return snapshot();},
  stop(){if(!active||ended)recordError('Settings window ended without exactly one start');else mark('window-end');ended=true;active=false;detach();return snapshot();},
  cancel(){ended=true;active=false;detach();return snapshot();},
  read:snapshot,
 })});
}
