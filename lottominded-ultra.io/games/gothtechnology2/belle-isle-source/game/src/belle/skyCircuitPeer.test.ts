import test from 'node:test';
import assert from 'node:assert/strict';
import {SkyCircuitPeer,skyCircuitSignal,circuitPacket,CIRCUIT_WIRE_PROTOCOL,CIRCUIT_POSE_BYTES,CIRCUIT_DIRECT_TIMEOUT,type SkyCircuitSignal} from './skyCircuitPeer.ts';
import {DEFAULT_VOICE_ICE} from '../../runtime/ride-core/src/voiceIce.ts';
const id=(n:number)=>'00000000-0000-4000-a000-'+String(n).padStart(12,'0');
const SDP='v=0\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\na=sctp-port:5000\r\n';
const pose=(extra={})=>({kind:'pose',protocol:CIRCUIT_WIRE_PROTOCOL,id:'accepted-course',seq:1,pose:{x:0,y:10,z:2,heading:0,vehicle:'hoverbike',onFoot:false},flight:{speed:20,airborne:true,requestBoost:false,brake:false,throttle:1,collision:false},paused:false,...extra});
class Channel{
 label='sky-circuit-pose-v1';protocol=CIRCUIT_WIRE_PROTOCOL;readyState='connecting';bufferedAmount=0;binaryType='blob';sent:string[]=[];
 onopen:((e:any)=>void)|null=null;onclose:((e:any)=>void)|null=null;onerror:((e:any)=>void)|null=null;onmessage:((e:any)=>void)|null=null;
 send(value:string){this.sent.push(value);}close(){this.readyState='closed';this.onclose?.({});}open(){this.readyState='open';this.onopen?.({});}
}
class Peer{
 config:RTCConfiguration;connectionState='new';signalingState='stable';localDescription:RTCSessionDescriptionInit|null=null;remoteDescription:RTCSessionDescriptionInit|null=null;
 onicecandidate:((e:any)=>void)|null=null;onconnectionstatechange:((e:any)=>void)|null=null;ondatachannel:((e:any)=>void)|null=null;
 channel?:Channel;options?:RTCDataChannelInit;ice:RTCIceCandidateInit[]=[];closed=false;
 constructor(config:RTCConfiguration){this.config=config;}
 createDataChannel(label:string,options:RTCDataChannelInit){this.channel=new Channel();this.channel.label=label;this.options=options;return this.channel as unknown as RTCDataChannel;}
 async createOffer(){return {type:'offer',sdp:SDP} as RTCSessionDescriptionInit;}
 async createAnswer(){return {type:'answer',sdp:SDP} as RTCSessionDescriptionInit;}
 async setLocalDescription(d:RTCSessionDescriptionInit){this.localDescription=d;this.signalingState=d.type==='offer'?'have-local-offer':'stable';}
 async setRemoteDescription(d:RTCSessionDescriptionInit){this.remoteDescription=d;this.signalingState=d.type==='offer'?'have-remote-offer':'stable';}
 async addIceCandidate(c:RTCIceCandidateInit){this.ice.push(c);}
 close(){this.closed=true;this.signalingState='closed';this.connectionState='closed';}
}
function harness(self=id(1)){
 const peers:Peer[]=[],signals:SkyCircuitSignal[]=[],received:{sender:string;data:unknown}[]=[],states:string[]=[];
 const transport=new SkyCircuitPeer(self,{signal:s=>signals.push(s),receive:(sender,data)=>received.push({sender,data}),changed:s=>states.push(s)},config=>{const p=new Peer(config);peers.push(p);return p as unknown as RTCPeerConnection;});
 return {transport,peers,signals,received,states};
}
const flush=async()=>{for(let i=0;i<5;i++)await Promise.resolve();};

test('circuit transport accepts bounded known relay messages but only poses on direct links',()=>{
 for(const kind of ['offer','ready','pose','state','leave','ack'])assert(circuitPacket({...pose(),kind}));
 assert(circuitPacket(pose(),true,'accepted-course'));
 for(const value of [pose({id:'other'}),pose({kind:'state'}),pose({protocol:'other'}),pose({seq:-1}),pose({extra:'x'.repeat(CIRCUIT_POSE_BYTES)})])assert.equal(circuitPacket(value,true,'accepted-course'),undefined);
 const circular:any=pose();circular.extra=circular;assert.equal(circuitPacket(circular),undefined);
});

test('signaling is application data only, bounded and cannot replace ICE configuration',()=>{
 const base={version:1,id:'accepted-course',to:id(2)};
 assert(skyCircuitSignal({...base,hello:true}));assert(skyCircuitSignal({...base,description:{type:'offer',sdp:SDP}}));
 for(const sdp of ['m=audio 9 UDP/TLS/RTP/SAVPF 111\r\n',SDP+'m=video 9 RTP/AVP 96\r\n',SDP+'m=application 9 UDP/DTLS/SCTP x\r\n','x'.repeat(16001)])assert.equal(skyCircuitSignal({...base,description:{type:'offer',sdp}}),undefined);
 const candidate={candidate:'candidate:1 1 UDP 1 192.0.2.1 8000 typ host',sdpMid:'0',sdpMLineIndex:0};
 assert.deepEqual(skyCircuitSignal({...base,candidate,iceServers:[{urls:'https://example.invalid'}]}),{...base,candidate});
 for(const extra of [{candidate:'x'.repeat(2049)},{sdpMLineIndex:-1},{sdpMid:'x'.repeat(33)},{usernameFragment:'x'.repeat(257)}])assert.equal(skyCircuitSignal({...base,candidate:{...candidate,...extra}}),undefined);
 assert.equal(skyCircuitSignal({...base,hello:true,candidate}),undefined);
 assert.equal(skyCircuitSignal({...base,to:'stranger',hello:true}),undefined);
});

test('no peer is created before explicit acceptance of exactly two valid room IDs',async()=>{
 const h=harness();assert.equal(h.peers.length,0);assert.equal(h.transport.connection,'relay');
 for(const ids of [[id(1)],[id(2),id(3)],[id(1),id(1)],[id(1),'bad'],[id(1),id(2),id(3)]])assert.equal(h.transport.start('accepted-course',ids),false);
 assert.equal(h.peers.length,0);assert(h.transport.start('accepted-course',[id(1),id(2)]));await flush();
 assert.equal(h.peers.length,1);assert.deepEqual(h.peers[0].config.iceServers,DEFAULT_VOICE_ICE);assert.deepEqual(h.peers[0].options,{ordered:false,maxRetransmits:0,protocol:CIRCUIT_WIRE_PROTOCOL});
 assert.equal(h.transport.connection,'connecting');h.transport.stop();assert(h.peers[0].closed);assert.equal(h.transport.connection,'relay');
});

test('direct messages derive the sender from the accepted peer and reject cross-session/control data',async()=>{
 const h=harness();h.transport.start('accepted-course',[id(1),id(2)]);await flush();const channel=h.peers[0].channel!;channel.open();assert.equal(h.transport.connection,'direct');
 assert(h.transport.sendPose(pose()));assert.equal(h.transport.sendPose(pose({kind:'state'})),false);
 channel.onmessage?.({data:JSON.stringify({version:1,id:'accepted-course',data:{...pose(),sender:id(3)}})});
 assert.equal(h.received.length,1);assert.equal(h.received[0].sender,id(2));
 for(const packet of [{version:1,id:'wrong',data:pose()},{version:1,id:'accepted-course',data:pose({kind:'state'})},{version:1,id:'accepted-course',data:pose({id:'wrong'})}])channel.onmessage?.({data:JSON.stringify(packet)});
 channel.onmessage?.({data:'x'.repeat(9000)});channel.onmessage?.({data:new ArrayBuffer(20)});assert.equal(h.received.length,1);
 channel.bufferedAmount=65537;assert.equal(h.transport.sendPose(pose()),false,'backpressure falls back to the room relay');
 h.transport.stop();assert.equal(channel.readyState,'closed');assert.equal(channel.onmessage,null);
});

test('late acceptance recovers a previously missed offer without creating peers for strangers',async()=>{
 const host=harness(id(1)),guest=harness(id(2));host.transport.start('accepted-course',[id(1),id(2)]);await flush();
 const missed=host.signals.find(s=>s.description)!;assert.equal(guest.transport.receiveSignal(id(1),missed),false,'not yet accepted');
 guest.transport.start('accepted-course',[id(1),id(2)]);const hello=guest.signals.find(s=>s.hello)!;
 assert(host.transport.receiveSignal(id(2),hello));await flush();const offer=host.signals.filter(s=>s.description).at(-1)!;
 assert(guest.transport.receiveSignal(id(1),offer));await guest.transport.settled();const answer=guest.signals.find(s=>s.description?.type==='answer')!;assert(answer);
 assert(host.transport.receiveSignal(id(2),answer));await host.transport.settled();assert.equal(host.peers[0].remoteDescription?.type,'answer');
 assert.equal(host.transport.receiveSignal(id(3),hello),false);assert.equal(host.transport.receiveSignal(id(2),{...hello,id:'another-course'}),false);
 host.transport.stop();guest.transport.stop();
});

test('ICE before an offer is bounded, queued, and applied only to the accepted data peer',async()=>{
 const h=harness(id(2));h.transport.start('accepted-course',[id(1),id(2)]);
 const signal={version:1,id:'accepted-course',to:id(2),candidate:{candidate:'candidate:1 1 UDP 1 192.0.2.1 8000 typ host',sdpMid:'0',sdpMLineIndex:0}};
 assert(h.transport.receiveSignal(id(1),signal));await h.transport.settled();assert.equal(h.peers[0].ice.length,0);
 assert(h.transport.receiveSignal(id(1),{version:1,id:'accepted-course',to:id(2),description:{type:'offer',sdp:SDP}}));await h.transport.settled();assert.equal(h.peers[0].ice.length,1);
 h.transport.stop();assert.equal(h.transport.receiveSignal(id(1),signal),false);assert.equal(h.transport.sendPose(pose()),false);
});

test('failure falls back to relay and an accepted late peer has a bounded retry budget',async()=>{
 const h=harness();h.transport.start('accepted-course',[id(1),id(2)]);await flush();
 for(let i=0;i<3;i++){
  const peer=h.peers[i];peer.connectionState='failed';peer.onconnectionstatechange?.({});assert(peer.closed);assert.equal(h.transport.connection,'relay');
  h.transport.receiveSignal(id(2),{version:1,id:'accepted-course',to:id(1),hello:true});await flush();
 }
 assert.equal(h.peers.length,3);assert.equal(h.transport.connection,'relay');h.transport.stop();
});

test('a silently stalled open channel returns the next pose to relay after bounded inbound silence',async t=>{
 let now=100;t.mock.method(performance,'now',()=>now);
 const h=harness();h.transport.start('accepted-course',[id(1),id(2)]);await flush();const peer=h.peers[0],channel=peer.channel!;channel.open();
 now=10000;assert(h.transport.sendPose(pose()),'waiting before active pose traffic does not consume the initial grace period');
 now+=CIRCUIT_DIRECT_TIMEOUT*.8;
 const incoming={version:1,id:'accepted-course',data:pose({seq:2})};channel.onmessage?.({data:JSON.stringify(incoming)});
 assert.equal(h.received.length,1);now+=CIRCUIT_DIRECT_TIMEOUT*.3;assert(h.transport.sendPose(pose({seq:3})),'fresh accepted traffic extends direct health');
 now+=CIRCUIT_DIRECT_TIMEOUT*.4;channel.onmessage?.({data:JSON.stringify(incoming)});assert.equal(h.received.length,1,'duplicate poses cannot keep a stale route alive');
 now+=CIRCUIT_DIRECT_TIMEOUT*.4;
 assert.equal(channel.readyState,'open','simulate silent loss without any browser disconnect event');
 assert.equal(h.transport.sendPose(pose({seq:4})),false,'onlineRooms can immediately send this same pose over its room relay');
 assert.equal(h.transport.connection,'relay');assert(peer.closed);assert.equal(channel.readyState,'closed');assert.equal(channel.onmessage,null);h.transport.stop();
});

test('changing accepted circuit closes the previous connection and rejects its queued signaling',async()=>{
 const h=harness();h.transport.start('accepted-course',[id(1),id(2)]);await flush();const old=h.peers[0];
 assert(h.transport.start('next-course',[id(1),id(3)]));await flush();assert(old.closed);assert.equal(old.onicecandidate,null);assert.equal(old.channel?.readyState,'closed');
 assert.equal(h.transport.receiveSignal(id(2),{version:1,id:'accepted-course',to:id(1),hello:true}),false);assert.equal(h.transport.sendPose(pose()),false);h.transport.stop();
});
