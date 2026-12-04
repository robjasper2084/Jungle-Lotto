import {secureRandomUuid} from './secureRandomUuid.ts';
import {RealtimeClient,type RealtimeChannel} from '@supabase/realtime-js';
import {ONLINE_CONFIG} from '../../runtime/elmwood-source/src/detroit/onlineConfig.ts';
import {VoiceChat} from '../../runtime/ride-core/src/voiceChat.ts';
import {voiceChannel,voiceSignal,voiceRecipient,type VoiceMember} from '../../runtime/ride-core/src/voiceProtocol.ts';
import {RoomChatPanel,RoomCommunications,ChatRateGate,cleanChatText} from '../../runtime/ride-core/src/roomChat.ts';
import {parseRoomInvitation,roomInvitationLink} from '../../runtime/ride-core/src/roomInvitation.ts';
import {BELLE_PROTOCOL,MAX_EXPLORERS,PLAYER_COLORS,cleanName,explorerRoster,ExplorerBuffer,networkSky,type Explorer,type ExplorerFrame} from './onlineProtocol.ts';
import {SkyCircuitPeer,circuitPacket,type CircuitConnection} from './skyCircuitPeer.ts';
import {PublicLobbyPresence,lobbyTitle,type PublicLobby} from './publicLobby.ts';
import {parseSkyEnvironment,type SkyEnvironment} from './skyEnvironment.ts';
import type {SkySettings} from './skyModel.ts';
import './onlineRooms.css';
type Hooks={race?:(sender:string,message:unknown)=>void;raceOpen?:()=>void;circuit?:(sender:string,message:unknown)=>void;environment?:()=>SkyEnvironment;syncEnvironment?:(environment:SkyEnvironment)=>void;localEnvironment?:()=>void;clear:()=>void;ride:()=>void;sky:()=>SkySettings;syncSky:(s:SkySettings)=>void;localSky:()=>void;skyHost:(host:boolean)=>void;follow:(p:ExplorerFrame['pose'])=>void};
export class BelleOnlineRooms{
 readonly dialog=document.createElement('dialog');readonly self=secureRandomUuid();
 readonly voice=new VoiceChat();readonly chat:RoomChatPanel;readonly comms:RoomCommunications;
 readonly buffers=new Map<string,ExplorerBuffer>();members:Explorer[]=[];
 private readonly circuitPeer:SkyCircuitPeer;
 private publicRoom=false;private publicTitle='';private publicCreate=document.createElement('button');private publicName=document.createElement('input');
 private lobbyBrowser=document.createElement('details');private lobbyList=document.createElement('ul');private lobbyStatus=document.createElement('p');
 private discovery?:PublicLobbyPresence;private discoveryClient?:RealtimeClient;private discoveryOwnClient=false;private discoveryEpoch=0;private discoveryConnected=false;
 private client?:RealtimeClient;private channel?:RealtimeChannel;private code='';private generation=0;private joined=0;private connectedAt=0;private connected=false;private connecting=false;private clockSeq=0;private lastClock=-1;private owner='';private seq=0;private name=document.createElement('input');private invitation=document.createElement('input');private codeInput=document.createElement('input');private status=document.createElement('p');private roster=document.createElement('ul');private create=document.createElement('button');private join=document.createElement('button');private leaveButton=document.createElement('button');private share=document.createElement('div');private play=document.createElement('button');private badge=document.createElement('button');private messageGate=new ChatRateGate();private voiceState:Explorer['voice']=false;private voiceStates=new Map<string,Explorer['voice']>();private latest?:ExplorerFrame;private latestAt=0;private lastSky=0;private timer:ReturnType<typeof setInterval>;
 constructor(private hooks:Hooks){
  this.circuitPeer=new SkyCircuitPeer(this.self,{signal:message=>this.send('sky-circuit-signal',message),receive:(sender,message)=>{if(this.connected&&this.members.some(m=>m.id===sender))this.hooks.circuit?.(sender,message);},changed:state=>{this.badge.dataset.circuit=state;}});
  this.dialog.id='online-room';this.dialog.setAttribute('aria-labelledby','online-title');
  this.dialog.innerHTML='<button type="button" class="close" aria-label="Close multiplayer lobby">Close</button><small>EXPLORE TOGETHER</small><h2 id="online-title">An island to share.</h2><p>Up to four explorers. Ride, walk and visit landmarks together from separate devices.</p>';
  this.dialog.querySelector('button')!.onclick=()=>this.close();this.dialog.addEventListener('close',()=>{this.hooks.clear();this.comms.place();});this.dialog.addEventListener('keydown',e=>e.stopPropagation());
  const label=document.createElement('label');label.textContent='Your name';this.name.maxLength=24;this.name.setAttribute('autocomplete','nickname');this.name.value='Explorer';try{this.name.value=cleanName(localStorage.getItem('belle-explorer-name'))||'Explorer';}catch{}label.append(this.name);
  const entry=document.createElement('div');entry.className='room-entry';this.create.textContent='Create private room';this.create.className='room-primary';this.create.onclick=()=>void this.connect(secureRandomUuid().replaceAll('-',''));const joinLabel=document.createElement('label');joinLabel.textContent='Invitation link or room code';this.codeInput.placeholder='Paste your friend’s invitation';this.codeInput.autocomplete='off';this.codeInput.spellcheck=false;joinLabel.append(this.codeInput);this.join.textContent='Join room';this.join.onclick=()=>{const invite=parseRoomInvitation(this.codeInput.value,32);if(!invite){this.status.textContent='Paste a Belle Isle invitation or its 32-character room code.';return;}void this.connect(invite.code);};
  this.publicCreate.textContent='Create public room';this.publicCreate.onclick=()=>void this.connect(secureRandomUuid().replaceAll('-',''),true,this.publicName.value);
  const publicLabel=document.createElement('label');publicLabel.textContent='Public room name';this.publicName.maxLength=48;this.publicName.placeholder='Belle Isle flight crew';publicLabel.append(this.publicName);entry.append(this.create,this.publicCreate,publicLabel,joinLabel,this.join);
  const browseTitle=document.createElement('summary');browseTitle.textContent='Browse public rooms';this.lobbyBrowser.className='room-browser';this.lobbyStatus.role='status';this.lobbyStatus.textContent='Open the browser to find public rooms.';this.lobbyList.setAttribute('aria-label','Public Belle Isle rooms');
  const refreshRooms=document.createElement('button');refreshRooms.textContent='Refresh rooms';refreshRooms.onclick=()=>{this.ensureDiscovery();this.discovery?.refresh();};
  const visibilityNote=document.createElement('p');visibilityNote.className='room-note';visibilityNote.textContent='Private rooms use invitation links. Public rooms appear in this list.';
  this.lobbyBrowser.append(browseTitle,visibilityNote,refreshRooms,this.lobbyStatus,this.lobbyList);this.lobbyBrowser.addEventListener('toggle',()=>{if(this.lobbyBrowser.open)this.ensureDiscovery();});
  this.share.className='room-share';this.invitation.readOnly=true;this.invitation.setAttribute('aria-label','Room invitation');const copy=document.createElement('button');copy.textContent='Copy invite';copy.onclick=async()=>{try{await navigator.clipboard.writeText(this.invitation.value);this.status.textContent='Invitation copied. Open it on another device, then choose Join room.';}catch{this.invitation.focus();this.invitation.select();this.status.textContent='Select and copy the invitation above.';}};const codeCopy=document.createElement('button');codeCopy.textContent='Copy room code';codeCopy.onclick=async()=>{try{await navigator.clipboard.writeText(this.code);this.status.textContent='Room code copied.';}catch{this.invitation.value=this.code;this.invitation.focus();this.invitation.select();}};this.share.append(this.invitation,copy,codeCopy);
  this.status.role='status';this.roster.setAttribute('aria-label','Explorers in this room');this.play.textContent='Explore together';this.play.className='room-primary';this.play.onclick=()=>{this.close();this.hooks.ride();};this.leaveButton.textContent='Leave room';this.leaveButton.onclick=()=>void this.leave();
  const note=document.createElement('p');note.className='room-note';note.textContent='Share invitations only with people you want to join. Microphone starts off. Use Open mic for hands-free talking or Push to talk. The host controls time and clouds in Settings.';
  const localNotice=document.createElement('p');localNotice.className='room-note';localNotice.textContent=['localhost','127.0.0.1'].includes(location.hostname)?'Local preview: this link works on this computer. For another device, both players need the published HTTPS game and the same room code.':'';this.dialog.append(label,entry,this.lobbyBrowser,this.share,this.status,this.roster,this.play,this.leaveButton,note,localNotice);document.body.append(this.dialog);
  this.chat=new RoomChatPanel(message=>{if(!this.connected||!this.messageGate.allow(this.self,performance.now()))return;const text=cleanChatText(message);if(!text)return;const data={id:secureRandomUuid(),player:this.self,name:cleanName(this.name.value),text,at:Date.now()};this.chat.receive(data);this.send('chat',data);},()=>hooks.clear(),()=>this.connected);
  this.comms=new RoomCommunications(this.chat,this.voice,()=>hooks.clear());this.comms.root.classList.add('belle-comms');
  this.voice.root.querySelector('select[aria-label="Voice channel"]')?.setAttribute('aria-label','Voice channel');
  this.badge.id='room-status';this.badge.hidden=true;this.badge.onclick=()=>this.open();document.body.append(this.badge);
  for(const id of ['friends-open','welcome-friends']){const button=document.getElementById(id) as HTMLButtonElement;button.disabled=false;button.onclick=()=>this.open();}
  const raceButton=document.createElement('button');raceButton.textContent='Race with this room';raceButton.onclick=()=>{this.close();this.hooks.raceOpen?.();};this.dialog.append(raceButton);
  this.timer=setInterval(()=>this.publish(),100);window.addEventListener('pagehide',()=>{void this.leave();});
  const invite=parseRoomInvitation(location.href,32);if(invite){this.codeInput.value=invite.code;this.status.textContent='Your invitation is ready. Choose your name, then Join room.';this.open();}this.refresh();
 }
 get inputBlocked(){return this.comms.inputBlocked;}
 get isHost(){return this.connected&&this.owner===this.self;}
 get online(){return this.connected;}
 /** Includes joins and reconnecting channels, when .online can temporarily be false. */
 get sessionActive(){return this.connected||this.connecting||!!this.channel;}
 get hostId(){return this.owner;}
 get circuitConnection():CircuitConnection{return this.circuitPeer.connection;}
 sendCircuit(data:unknown){const packet=circuitPacket(data);if(!packet)return false;if(packet.kind==='pose'&&this.circuitPeer.sendPose(packet))return true;this.send('sky-circuit',packet);return this.connected;}
 startCircuitPeers(sessionId:string,participantIds:readonly string[]){if(!this.connected||participantIds.some(id=>!this.members.some(m=>m.id===id&&m.circuit===1)))return false;return this.circuitPeer.start(sessionId,participantIds);}
 stopCircuitPeers(){this.circuitPeer.stop();}
 sendRace(data:unknown){this.send('race',data);}
 openPublicBrowser(){this.open();this.lobbyBrowser.open=true;this.ensureDiscovery();}
 open(){this.hooks.clear();this.comms.place(this.dialog);if(!this.dialog.open)this.dialog.showModal();}
 private close(){this.dialog.close();this.hooks.clear();document.getElementById('game')?.focus();}
 private own():Explorer{return{id:this.self,name:cleanName(this.name.value)||'Explorer',joined:this.joined,protocol:BELLE_PROTOCOL,voice:this.voiceState,circuit:1};}
 private track(){if(this.connected)void this.channel?.track(this.own());}
 private send(event:string,data:unknown){if(this.connected&&this.channel)void this.channel.send({type:'broadcast',event,payload:{protocol:BELLE_PROTOCOL,room:this.code,sender:this.self,data}}).catch(()=>{});}
 private valid(e:any){return e?.protocol===BELLE_PROTOCOL&&e.room===this.code&&e.sender!==this.self&&this.members.some(m=>m.id===e.sender);}
 private async connect(code:string,publicRoom=false,title=''){
  if(this.connecting)return;this.connecting=true;const departing=this.leave(false,true),generation=this.generation;await departing;if(generation!==this.generation)return;this.code=code;this.publicRoom=publicRoom;this.publicTitle=lobbyTitle(title)||lobbyTitle((cleanName(this.name.value)||'Explorer')+'’s island');this.joined=Date.now();this.connectedAt=this.joined;this.status.textContent='Connecting to Belle Isle…';this.refresh();
  try{this.client=new RealtimeClient(ONLINE_CONFIG.url+'/realtime/v1',{params:{apikey:ONLINE_CONFIG.key},heartbeatIntervalMs:10000});const channel=this.channel=this.client.channel('belle-isle:explorers:'+code,{config:{broadcast:{ack:true,self:false},presence:{key:this.self},private:false}});const current=()=>generation===this.generation&&this.channel===channel;
   channel.on('presence',{event:'sync'},()=>{if(current())this.presence();});
   channel.on('broadcast',{event:'pose'},({payload:e})=>{if(!current()||!this.valid(e))return;let b=this.buffers.get(e.sender);if(!b)this.buffers.set(e.sender,b=new ExplorerBuffer());b.push(e.data,performance.now());});
   channel.on('broadcast',{event:'race'},({payload:e})=>{if(current()&&this.valid(e))this.hooks.race?.(e.sender,e.data);});
   channel.on('broadcast',{event:'sky-circuit'},({payload:e})=>{if(current()&&this.valid(e)){const packet=circuitPacket(e.data);if(packet)this.hooks.circuit?.(e.sender,packet);}});
   channel.on('broadcast',{event:'sky-circuit-signal'},({payload:e})=>{if(current()&&this.valid(e))this.circuitPeer.receiveSignal(e.sender,e.data);});
   channel.on('broadcast',{event:'sky'},({payload:e})=>{if(!current()||!this.valid(e)||e.sender!==this.owner||!Number.isSafeInteger(e.data?.seq)||e.data.seq<=this.lastClock)return;const environment=e.data.environment===undefined?null:parseSkyEnvironment(e.data.environment);if(e.data.environment!==undefined&&!environment)return;const sky=environment?.settings??networkSky(e.data.settings);if(!sky)return;this.lastClock=e.data.seq;if(environment&&this.hooks.syncEnvironment)this.hooks.syncEnvironment(environment);else this.hooks.syncSky(sky);});
   channel.on('broadcast',{event:'chat'},({payload:e})=>{if(!current()||!this.valid(e)||e.data?.player!==e.sender||!this.messageGate.allow(e.sender,performance.now()))return;this.chat.receive({...e.data,name:this.members.find(m=>m.id===e.sender)!.name});});
   channel.on('broadcast',{event:'voice'},({payload:e})=>{if(current()&&this.valid(e))this.receiveVoice(e.sender,e.data);});
   channel.subscribe(state=>{if(!current())return;this.connecting=false;const wasConnected=this.connected;this.connected=state==='SUBSCRIBED';if(this.connected){this.voice.bind(this.self,{state:(enabled,voice)=>{this.voiceState=enabled?voice:false;this.voiceStates.set(this.self,this.voiceState);this.track();this.send('voice',{state:this.voiceState});this.updateVoice();},signal:signal=>this.send('voice',{signal})});this.track();this.status.textContent=this.publicRoom?'Connected to a public room. Other explorers can find it in the room browser.':'Connected to an invitation room. Share the invitation to bring your friends.';this.invitation.value=roomInvitationLink(location.href,code);history.replaceState(null,'',this.invitation.value);if(this.publicRoom||this.lobbyBrowser.open)this.ensureDiscovery();try{localStorage.setItem('belle-explorer-name',cleanName(this.name.value));}catch{}}
    else{if(wasConnected)this.voice.disconnect();this.stopCircuitPeers();this.discovery?.setAdvertisement(null);this.buffers.clear();this.members=[];this.hooks.localEnvironment?.();this.hooks.skyHost(true);this.status.textContent='Connection interrupted. Reconnecting… You can keep exploring solo.';}this.refresh();});
  }catch(error){if(generation!==this.generation)return;this.connecting=this.connected=false;this.stopCircuitPeers();const client=this.client,channel=this.channel;this.client=undefined;this.channel=undefined;await this.closeDiscovery();if(client&&channel)await client.removeChannel(channel).catch(()=>{});client?.disconnect();this.status.textContent='Could not connect. Check the internet connection and try again.';this.refresh();console.warn('Belle Isle room connection',error);}
 }
 private presence(){
  const next=explorerRoster(Object.values(this.channel?.presenceState()??{}).flat());
  if(next.length===MAX_EXPLORERS&&!next.some(m=>m.id===this.self)){void this.leave().then(()=>{this.status.textContent='This room is full. Create another room for up to four explorers.';});return;}
  const owner=next[0]?.id??'';if(owner!==this.owner){this.stopCircuitPeers();this.owner=owner;this.lastClock=-1;this.lastSky=0;if(owner===this.self)this.hooks.localEnvironment?.();}
  if(this.members.some(m=>!next.some(n=>n.id===m.id)))this.stopCircuitPeers();
  this.members=next;const ids=new Set(next.map(m=>m.id));for(const id of this.buffers.keys())if(!ids.has(id))this.buffers.delete(id);for(const id of this.voiceStates.keys())if(!ids.has(id))this.voiceStates.delete(id);for(const m of next)this.voiceStates.set(m.id,m.voice);this.hooks.skyHost(this.isHost||!this.connected);this.updateVoice();this.advertisePublicRoom();this.refresh();
 }
 private voiceMembers():VoiceMember[]{return this.members.flatMap(m=>{const channel=this.voiceStates.get(m.id);return channel?[{id:m.id,name:m.name,channel}]:[];});}
 private updateVoice(){this.voice.setMembers(this.voiceMembers());}
 private receiveVoice(from:string,data:any){
  if(data&&('state'in data)&&(data.state===false||voiceChannel(data.state))){const previous=this.voiceStates.get(from);this.voiceStates.set(from,data.state);this.updateVoice();if(previous!==data.state&&data.state&&this.voiceState)this.send('voice',{state:this.voiceState});}
  else{const signal=voiceSignal(data?.signal);if(signal?.to!==this.self||!voiceRecipient(from,signal,this.voiceMembers()))return;this.voice.receive(from,signal);}
 }
 private ensureDiscovery(){
  if(this.discovery)return;
  const epoch=++this.discoveryEpoch;this.discoveryConnected=false;this.lobbyStatus.textContent='Finding public rooms…';
  try{
   const client=this.discoveryClient=this.client??new RealtimeClient(ONLINE_CONFIG.url+'/realtime/v1',{params:{apikey:ONLINE_CONFIG.key},heartbeatIntervalMs:10000});this.discoveryOwnClient=client!==this.client;
   this.discovery=new PublicLobbyPresence(client,this.self,{rooms:rooms=>{if(epoch===this.discoveryEpoch)this.renderPublicRooms(rooms);},status:connected=>{if(epoch!==this.discoveryEpoch)return;this.discoveryConnected=connected;if(!connected)this.lobbyStatus.textContent='Public room browser is reconnecting. Private invitations still work.';}});
   this.advertisePublicRoom();
  }catch{if(this.discoveryOwnClient)this.discoveryClient?.disconnect();this.discovery=undefined;this.discoveryClient=undefined;this.discoveryOwnClient=false;this.lobbyStatus.textContent='Public rooms could not be loaded. Refresh to try again.';}
 }
 private advertisePublicRoom(){
  this.discovery?.setAdvertisement(this.connected&&this.publicRoom&&this.isHost&&this.members.length?{version:1,visibility:'public',code:this.code,title:this.publicTitle,hostId:this.self,updatedAt:Date.now(),members:this.members}:null);
 }
 private renderPublicRooms(rooms:readonly PublicLobby[]){
  if(this.discoveryConnected)this.lobbyStatus.textContent=rooms.length?'Choose a room to join. Player counts come from its current room presence.':'No public rooms are listed right now. You can create one.';
  this.lobbyList.replaceChildren(...rooms.map(room=>{const row=document.createElement('li'),description=document.createElement('span'),title=document.createElement('strong'),count=document.createElement('small'),join=document.createElement('button');title.textContent=room.title;count.textContent=room.count+'/'+room.capacity+' players · '+room.members[0].name;description.append(title,count);join.textContent=this.connected&&this.code===room.code?'Current room':room.count>=room.capacity?'Full':'Join';join.disabled=this.connecting||room.count>=room.capacity||this.connected&&this.code===room.code;join.setAttribute('aria-label','Join '+room.title);join.onclick=()=>void this.connect(room.code,true,room.title);row.append(description,join);return row;}));
 }
 private async closeDiscovery(){
  this.discoveryEpoch++;this.discoveryConnected=false;const discovery=this.discovery,client=this.discoveryClient,owned=this.discoveryOwnClient;this.discovery=undefined;this.discoveryClient=undefined;this.discoveryOwnClient=false;this.lobbyList.replaceChildren();this.lobbyStatus.textContent='Refresh to find public rooms.';
  if(discovery)await discovery.close().catch(()=>{});if(owned)client?.disconnect();
 }
 update(frame:Omit<ExplorerFrame,'seq'>){this.latest={...frame,seq:0,pose:{...frame.pose}};this.latestAt=performance.now();}
 private publish(){if(!this.connected)return;const now=performance.now();if(this.latest)this.send('pose',{...this.latest,seq:++this.seq,active:this.latest.active&&!document.hidden&&now-this.latestAt<1000});if(this.isHost&&now-this.lastSky>1000){this.lastSky=now;const environment=this.hooks.environment?parseSkyEnvironment(this.hooks.environment()):null;this.send('sky',{seq:++this.clockSeq,settings:this.hooks.sky(),...(environment?{environment}:{})});}const seconds=Math.floor((Date.now()-this.connectedAt)/1000);if(this.badge.dataset.second===String(seconds))return;this.badge.dataset.second=String(seconds);this.badge.textContent='Friends '+this.members.length+'/'+MAX_EXPLORERS+' · '+Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');}
 private refresh(){this.create.disabled=this.publicCreate.disabled=this.join.disabled=this.connecting;this.create.hidden=this.publicCreate.hidden=this.join.hidden=this.connected;this.codeInput.parentElement!.hidden=this.connected;this.publicName.parentElement!.hidden=this.connected;this.name.disabled=this.connected||this.connecting;this.share.hidden=!this.connected;this.play.hidden=this.leaveButton.hidden=!this.connected;this.badge.hidden=!this.connected;this.comms.show(this.connected);this.roster.replaceChildren(...this.members.map((m,i)=>{const li=document.createElement('li');li.style.setProperty('--player-color',PLAYER_COLORS[i]);const text=document.createElement('span');text.textContent=m.name+(m.id===this.self?' · You':'')+(m.id===this.owner?' · Sky host':'');li.append(text);if(m.id!==this.self){const meet=document.createElement('button');meet.textContent='Meet rider';meet.onclick=()=>{const p=this.buffers.get(m.id)?.sample(performance.now());if(p){this.hooks.follow(p.pose);this.close();this.hooks.ride();}else this.status.textContent='This rider is loading or away. Try again when they are exploring.';};li.append(meet);}return li;}));}
 async leave(removeInvite=true,keepConnecting=false){this.stopCircuitPeers();this.voice.disconnect();this.generation++;this.connected=false;this.connecting=keepConnecting;this.publicRoom=false;this.publicTitle='';this.voiceState=false;this.voiceStates.clear();this.buffers.clear();this.members=[];this.owner='';this.lastClock=-1;this.latest=undefined;this.chat.clear();this.messageGate.clear();this.hooks.clear();this.hooks.localSky();this.hooks.localEnvironment?.();this.hooks.skyHost(true);this.status.textContent='Solo exploration · multiplayer and microphone are off.';const client=this.client,channel=this.channel;this.client=undefined;this.channel=undefined;this.refresh();if(removeInvite){const u=new URL(location.href);if(u.hash.includes('room=')){u.hash='';history.replaceState(null,'',u);}}await this.closeDiscovery();if(client&&channel)await client.removeChannel(channel);client?.disconnect();}
}
