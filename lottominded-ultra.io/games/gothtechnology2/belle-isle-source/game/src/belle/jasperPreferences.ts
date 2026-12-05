/** Jasper settings preserve existing browser choices across sessions. */
export type JasperSetting='voice'|'assist';
export type JasperStore={getItem(key:string):string|null;setItem(key:string,value:string):void};
export const JASPER_SETTING_KEYS={
 voice:{current:'belle-jasper-voice',legacy:'belle-hazard-voice'},
 assist:{current:'belle-jasper-assist',legacy:'belle-jarvs-assist'},
} as const;
const enabled=(value:string)=>!['off','false','0'].includes(value.toLowerCase());
export function readJasperPreference(store:JasperStore,setting:JasperSetting,fallback:boolean):boolean{
 const {current,legacy}=JASPER_SETTING_KEYS[setting];
 try{
  const found=store.getItem(current);
  if(found!==null)return enabled(found);
  const older=store.getItem(legacy);
  if(older!==null){store.setItem(current,older);return enabled(older);}
 }catch{ /* Storage may be disabled. Never interrupt the ride. */ }
 return fallback;
}
export function writeJasperPreference(store:JasperStore,setting:JasperSetting,value:boolean){
 try{store.setItem(JASPER_SETTING_KEYS[setting].current,value?'on':'off');}catch{}
}
