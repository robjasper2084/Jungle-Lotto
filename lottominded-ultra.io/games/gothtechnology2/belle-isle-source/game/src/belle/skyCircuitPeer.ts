import {DEFAULT_VOICE_ICE} from '../../runtime/ride-core/src/voiceIce.ts';

export const CIRCUIT_WIRE_PROTOCOL='belle-sky-circuit-v1';
export const CIRCUIT_POSE_BYTES=8192;
export const CIRCUIT_DIRECT_TIMEOUT=1000;
const SIGNAL_BYTES=16000,BUFFER_LIMIT=65536;
const identity=(v:unknown):v is string=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,96}$/.test(v);
const memberId=(v:unknown):v is string=>typeof v==='string'&&/^[-a-f0-9]{36}$/.test(v);
const object=(v:unknown):v is Record<string,any>=>!!v&&typeof v==='object'&&!Array.isArray(v);
function boundedJSON(value:unknown,maximum:number){try{const text=JSON.stringify(value);return typeof text==='string'&&text.length<=maximum&&new TextEncoder().encode(text).length<=maximum?text:undefined;}catch{return;}}

/** Transport bounds only. The race coordinator validates every gameplay field. */
export function circuitPacket(value:unknown,poseOnly=false,sessionId?:string):Record<string,any>|undefined{
 if(!object(value)||value.protocol!==CIRCUIT_WIRE_PROTOCOL||!identity(value.id)||sessionId!==undefined&&value.id!==sessionId||!['offer','ready','pose','state','leave','ack'].includes(value.kind)||poseOnly&&value.kind!=='pose')return;
 if(value.kind!=='offer'&&(!Number.isSafeInteger(value.seq)||value.seq<0))return;
 return boundedJSON(value,poseOnly?CIRCUIT_POSE_BYTES:SIGNAL_BYTES)?value:undefined;
}
export type SkyCircuitSignal={version:1;id:string;to:string;hello?:true;description?:RTCSessionDescriptionInit;candidate?:RTCIceCandidateInit};
export function skyCircuitSignal(value:unknown):SkyCircuitSignal|undefined{
 if(!object(value)||value.version!==1||!identity(value.id)||!memberId(value.to)||!boundedJSON(value,SIGNAL_BYTES))return;
 if(Number(value.hello===true)+Number(value.description!==undefined)+Number(value.candidate!==undefined)!==1)return;
 const base={version:1 as const,id:value.id,to:value.to};
 if(value.hello===true)return {...base,hello:true};
 if(value.description){
  const {type,sdp}=value.description;
  if(!['offer','answer'].includes(type)||typeof sdp!=='string'||sdp.length>12000||!/^m=application /m.test(sdp)||(sdp.match(/^m=/gm)?.length??0)!==1)return;
  return {...base,description:{type,sdp}};
 }
 const c=value.candidate;
 if(!object(c)||typeof c.candidate!=='string'||c.candidate.length>2048||c.sdpMid!=null&&(typeof c.sdpMid!=='string'||c.sdpMid.length>32)||c.sdpMLineIndex!=null&&(!Number.isInteger(c.sdpMLineIndex)||c.sdpMLineIndex<0||c.sdpMLineIndex>3)||c.usernameFragment!=null&&(typeof c.usernameFragment!=='string'||c.usernameFragment.length>256))return;
 return {...base,candidate:{candidate:c.candidate,sdpMid:c.sdpMid,sdpMLineIndex:c.sdpMLineIndex,...(c.usernameFragment==null?{}:{usernameFragment:c.usernameFragment})}};
}
export type CircuitConnection='direct'|'relay'|'connecting';
type Hooks={signal:(message:SkyCircuitSignal)=>void;receive:(sender:string,message:unknown)=>void;changed?:(state:CircuitConnection)=>void};
type PeerFactory=(configuration:RTCConfiguration)=>RTCPeerConnection;

/** Data-only transport for an explicitly accepted two-player circuit. Control and
 * race state remain on the room relay. This class never requests microphone media. */
export class SkyCircuitPeer{
 private readonly self:string;private readonly hooks:Hooks;private readonly factory?:PeerFactory;
 private session='';private remote='';private pc?:RTCPeerConnection;private data?:RTCDataChannel;
 private epoch=0;private attempts=0;private making=false;private queue=Promise.resolve();private queued=0;
 private ice:RTCIceCandidateInit[]=[];private lastRemote='';private retry?:ReturnType<typeof setInterval>;private timeout?:ReturnType<typeof setTimeout>;
 private packetWindow=0;private packets=0;private signalWindow=0;private signals=0;
 private firstDirectSend:number|null=null;private lastDirectReceipt:number|null=null;private lastDirectSequence=-1;
 constructor(self:string,hooks:Hooks,factory?:PeerFactory){this.self=self;this.hooks=hooks;this.factory=factory??(typeof RTCPeerConnection==='function'?configuration=>new RTCPeerConnection(configuration):undefined);}
 get connection():CircuitConnection{return this.data?.readyState==='open'?'direct':this.pc?'connecting':'relay';}
 get sessionId(){return this.session;}
 start(sessionId:string,participantIds:readonly string[]){
  if(!identity(sessionId)||participantIds.length!==2||participantIds.some(id=>!memberId(id))||new Set(participantIds).size!==2||!participantIds.includes(this.self))return false;
  const remote=participantIds.find(id=>id!==this.self)!;
  if(this.session===sessionId&&this.remote===remote&&this.pc)return true;
  this.stop();this.session=sessionId;this.remote=remote;this.openPeer();return true;
 }
 private notify(){this.hooks.changed?.(this.connection);}
 private emit(data:Omit<SkyCircuitSignal,'version'|'id'|'to'>){if(this.session&&this.remote)this.hooks.signal({version:1,id:this.session,to:this.remote,...data});}
 private openPeer(){
  if(!this.factory||!this.session||this.pc||this.attempts>=3){this.notify();return;}
  let pc:RTCPeerConnection;try{pc=this.factory({iceServers:DEFAULT_VOICE_ICE});}catch{this.notify();return;}
  this.pc=pc;this.attempts++;this.ice=[];this.lastRemote='';const epoch=this.epoch,current=()=>this.pc===pc&&this.epoch===epoch;
  pc.onicecandidate=e=>{if(current()&&e.candidate)this.emit({candidate:e.candidate.toJSON()});};
  pc.onconnectionstatechange=()=>{if(!current())return;if(['failed','closed','disconnected'].includes(pc.connectionState))this.dropPeer();else this.notify();};
  pc.ondatachannel=e=>{if(!current()||e.channel.label!=='sky-circuit-pose-v1'||e.channel.protocol!==CIRCUIT_WIRE_PROTOCOL||this.data){e.channel.close();return;}this.attach(e.channel,pc);};
  if(this.self<this.remote){try{this.attach(pc.createDataChannel('sky-circuit-pose-v1',{ordered:false,maxRetransmits:0,protocol:CIRCUIT_WIRE_PROTOCOL}),pc);}catch{this.dropPeer();return;}void this.offer(pc);}
  this.emit({hello:true});
  // A slower teammate can finish GPU preparation after the first offer. Hello
  // retries and resending that offer avoid treating preparation delay as failure.
  this.retry=setInterval(()=>{if(!current())return;this.emit({hello:true});if(this.self<this.remote)void this.offer(pc);},1000);
  this.timeout=setTimeout(()=>{if(current()&&this.connection!=='direct')this.dropPeer();},12000);this.notify();
 }
 private async offer(pc:RTCPeerConnection){
  if(this.pc!==pc||this.self>this.remote||this.making)return;
  if(pc.localDescription?.type==='offer'){this.emit({description:{type:'offer',sdp:pc.localDescription.sdp}});return;}
  if(pc.remoteDescription||pc.signalingState!=='stable')return;
  this.making=true;try{const description=await pc.createOffer();if(this.pc!==pc)return;await pc.setLocalDescription(description);if(this.pc===pc&&pc.localDescription)this.emit({description:{type:pc.localDescription.type,sdp:pc.localDescription.sdp}});}catch{if(this.pc===pc)this.dropPeer();}finally{if(this.pc===pc)this.making=false;}
 }
 private attach(channel:RTCDataChannel,pc:RTCPeerConnection){
  this.data=channel;channel.binaryType='arraybuffer';
  channel.onopen=()=>{if(this.pc!==pc||this.data!==channel)return;clearInterval(this.retry);clearTimeout(this.timeout);this.retry=this.timeout=undefined;this.notify();};
  channel.onclose=channel.onerror=()=>{if(this.pc===pc&&this.data===channel)this.dropPeer();};
  channel.onmessage=e=>{
   if(this.pc!==pc||this.data!==channel||typeof e.data!=='string'||e.data.length>CIRCUIT_POSE_BYTES+256||new TextEncoder().encode(e.data).length>CIRCUIT_POSE_BYTES+256)return;
   const now=performance.now();if(now-this.packetWindow>=1000){this.packetWindow=now;this.packets=0;}if(++this.packets>60)return;
   try{const packet=JSON.parse(e.data);if(!object(packet)||packet.version!==1||packet.id!==this.session)return;const value=circuitPacket(packet.data,true,this.session);
    if(value&&value.seq>this.lastDirectSequence){this.lastDirectSequence=value.seq;this.lastDirectReceipt=now;this.hooks.receive(this.remote,value);}
   }catch{}
  };
 }
 sendPose(value:unknown){
  const data=circuitPacket(value,true,this.session),channel=this.data;
  if(!this.session||!data||channel?.readyState!=='open'||channel.bufferedAmount>BUFFER_LIMIT)return false;
  const now=performance.now();
  // SCTP can still report "open" while a route silently drops packets. Start
  // the grace period with active pose traffic, not GPU preparation/countdown.
  this.firstDirectSend??=now;
  if(now-Math.max(this.firstDirectSend,this.lastDirectReceipt??this.firstDirectSend)>CIRCUIT_DIRECT_TIMEOUT){this.dropPeer();return false;}
  const text=boundedJSON({version:1,id:this.session,data},CIRCUIT_POSE_BYTES+256);if(!text)return false;
  try{channel.send(text);return true;}catch{this.dropPeer();return false;}
 }
 receiveSignal(sender:string,value:unknown){
  const signal=skyCircuitSignal(value);if(!signal||!this.session||sender!==this.remote||signal.to!==this.self||signal.id!==this.session)return false;
  const now=performance.now();if(now-this.signalWindow>=1000){this.signalWindow=now;this.signals=0;}if(++this.signals>48)return false;
  // Only a peer in the already accepted plan can restart an expired connection.
  if(signal.hello){if(!this.pc)this.openPeer();if(this.pc&&this.self<this.remote)void this.offer(this.pc);return true;}
  const pc=this.pc;if(!pc||this.queued>=16)return false;
  if(signal.description&&(signal.description.type==='offer'?this.self<this.remote:this.self>this.remote))return false;
  this.queued++;
  this.queue=this.queue.then(async()=>{
   if(this.pc!==pc)return;
   if(signal.description){
    const description=signal.description,key=description.type+':'+description.sdp;
    if(key!==this.lastRemote){await pc.setRemoteDescription(description);if(this.pc!==pc)return;this.lastRemote=key;for(const candidate of this.ice.splice(0))await pc.addIceCandidate(candidate);}
    if(description.type==='offer'){
     if(pc.localDescription?.type!=='answer'){const answer=await pc.createAnswer();if(this.pc!==pc)return;await pc.setLocalDescription(answer);}
     if(this.pc===pc&&pc.localDescription)this.emit({description:{type:pc.localDescription.type,sdp:pc.localDescription.sdp}});
    }
   }else if(signal.candidate){if(!pc.remoteDescription){if(this.ice.length<32)this.ice.push(signal.candidate);}else await pc.addIceCandidate(signal.candidate);}
  }).catch(()=>{if(this.pc===pc)this.dropPeer();}).finally(()=>{if(this.pc===pc)this.queued=Math.max(0,this.queued-1);});return true;
 }
 /** Useful for deterministic transport tests, without exposing or replacing state. */
 settled(){return this.queue;}
 private dropPeer(){
  clearInterval(this.retry);clearTimeout(this.timeout);this.retry=this.timeout=undefined;
  const pc=this.pc,channel=this.data;this.pc=undefined;this.data=undefined;this.ice=[];this.lastRemote='';this.making=false;this.queue=Promise.resolve();this.queued=0;
  this.firstDirectSend=this.lastDirectReceipt=null;this.lastDirectSequence=-1;
  if(channel){channel.onopen=channel.onmessage=channel.onclose=channel.onerror=null;try{channel.close();}catch{}}
  if(pc){pc.onicecandidate=pc.onconnectionstatechange=pc.ondatachannel=null;try{pc.close();}catch{}}
  this.notify();
 }
 stop(){this.epoch++;this.session=this.remote='';this.attempts=0;this.dropPeer();this.queue=Promise.resolve();this.queued=0;this.packetWindow=this.signalWindow=0;this.packets=this.signals=0;}
}
