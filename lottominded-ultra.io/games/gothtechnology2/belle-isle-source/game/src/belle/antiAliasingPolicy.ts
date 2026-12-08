/** Hardware MSAA is selected at WebGL context creation, not switched per frame. */
export type AntiAliasingMode='automatic'|'on'|'off';
export interface AntiAliasingDevice {
 coarsePointer:boolean;
 deviceMemoryGB?:number;
 logicalCores?:number;
}
/** Legacy graphics saves have no AA field; preserve the previous desktop default. */
export function readAntiAliasingMode(value:unknown):AntiAliasingMode {
 return value==='on'||value==='off'?value:'automatic';
}
/** Auto avoids the MSAA framebuffer cost on touch or clearly low-power hardware.
 * On and Off are user overrides. No shader pass or per-frame allocation is added. */
export function enableHardwareAntialiasing(mode:AntiAliasingMode,device:AntiAliasingDevice):boolean {
 if(mode==='on')return true;
 if(mode==='off')return false;
 if(device.coarsePointer)return false;
 const memory=device.deviceMemoryGB,cores=device.logicalCores;
 if(typeof memory==='number'&&Number.isFinite(memory)&&memory>0&&memory<=2)return false;
 if(typeof cores==='number'&&Number.isFinite(cores)&&cores>0&&cores<=2)return false;
 return true;
}

/** iPadOS may advertise a desktop Mac identity and a fine primary pointer
 * when a trackpad is connected. Keep platform identity separate from AA policy. */
export function isIPadDevice(device:{userAgent:string;platform:string;maxTouchPoints:number}):boolean {
 return device.maxTouchPoints>1&&(/iPad/i.test(device.userAgent)||device.platform==='MacIntel');
}
type AAContext=Pick<WebGL2RenderingContext,'getContextAttributes'|'getParameter'|'isContextLost'|'drawingBufferWidth'|'drawingBufferHeight'|'DRAW_FRAMEBUFFER_BINDING'|'SAMPLE_BUFFERS'|'SAMPLES'|'MAX_SAMPLES'>;
type AAReceiptDevice={ipad:boolean;primaryCoarseAtStartup:boolean;primaryCoarse:boolean;anyCoarse:boolean;maxTouchPoints:number};
/** Read only at the report boundaries, outside eligible rendering. Never
 * bind a framebuffer, finish the GPU, drain errors or infer a default sample
 * count from a currently bound offscreen target. */
export function captureAntiAliasing(gl:AAContext,mode:AntiAliasingMode,requested:boolean,device:AAReceiptDevice){
 const base={version:1,mode,requested,device:{...device},automaticPointerMismatch:mode==='automatic'&&device.ipad&&!device.primaryCoarseAtStartup};
 let actual:boolean|null=null,sampleBuffers:number|null=null,samples:number|null=null,maxSamples:number|null=null;
 let width:number|null=null,height:number|null=null,defaultFramebuffer:boolean|null=null,status='unavailable';
 const count=(value:unknown):number|null=>typeof value==='number'&&Number.isSafeInteger(value)&&value>=0?value:null;
 try{
  if(gl.isContextLost())status='context-lost';
  else{
   actual=gl.getContextAttributes()?.antialias??null;
   width=count(gl.drawingBufferWidth);height=count(gl.drawingBufferHeight);
   maxSamples=count(gl.getParameter(gl.MAX_SAMPLES));
   defaultFramebuffer=gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING)===null;
   if(defaultFramebuffer){
    sampleBuffers=count(gl.getParameter(gl.SAMPLE_BUFFERS));samples=count(gl.getParameter(gl.SAMPLES));
    status=actual!==null&&sampleBuffers!==null&&samples!==null?'default-framebuffer':'unavailable';
   }else status='offscreen-bound';
   if(gl.isContextLost()){actual=sampleBuffers=samples=maxSamples=width=height=defaultFramebuffer=null;status='context-lost';}
  }
 }catch{status='query-failed';sampleBuffers=samples=null;}
 return {...base,actual,sampleBuffers,samples,maxSamples,defaultFramebuffer,drawingBuffer:{width,height},status};
}
