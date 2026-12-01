import type {RealtimeClient,RealtimeChannel} from '@supabase/realtime-js';
import {BELLE_PROTOCOL,MAX_EXPLORERS,explorerRoster,type Explorer} from './onlineProtocol.ts';

export const PUBLIC_LOBBY_TOPIC='belle-isle:public-lobbies:v1';
export const PUBLIC_LOBBY_TTL=45000;
export type PublicLobbyAdvertisement={version:1;visibility:'public';code:string;title:string;hostId:string;updatedAt:number;members:Explorer[]};
export type PublicLobby=PublicLobbyAdvertisement&{count:number;capacity:typeof MAX_EXPLORERS};
export function lobbyTitle(value:unknown){return typeof value==='string'?value.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069<>]/g,'').trim().slice(0,48):'';}
/** Public records contain a validated presence roster, never a claimed player count.
 * Private room codes and invitations are not a supported advertisement format. */
export function publicLobbyAdvertisement(value:unknown,now=Date.now()):PublicLobbyAdvertisement|undefined{
 if(!value||typeof value!=='object'||!Number.isFinite(now))return;
 const v=value as Record<string,any>;
 if(v.version!==1||v.visibility!=='public'||typeof v.code!=='string'||!/^[a-f0-9]{32}$/.test(v.code)||!lobbyTitle(v.title)||typeof v.hostId!=='string'||!Number.isSafeInteger(v.updatedAt)||v.updatedAt>now+60000||now-v.updatedAt>PUBLIC_LOBBY_TTL||!Array.isArray(v.members)||v.members.length<1||v.members.length>MAX_EXPLORERS)return;
 const members=explorerRoster(v.members);if(members.length!==v.members.length||members[0]?.id!==v.hostId||members.some(m=>m.protocol!==BELLE_PROTOCOL))return;
 return {version:1,visibility:'public',code:v.code,title:lobbyTitle(v.title),hostId:v.hostId,updatedAt:v.updatedAt,members};
}
export function publicLobbyList(values:readonly unknown[],now=Date.now()):PublicLobby[]{
 const rooms=new Map<string,PublicLobbyAdvertisement>();
 for(const value of values.slice(0,256)){const room=publicLobbyAdvertisement(value,now);if(!room)continue;const old=rooms.get(room.code);if(!old||old.updatedAt<room.updatedAt)rooms.set(room.code,room);}
 return [...rooms.values()].sort((a,b)=>b.updatedAt-a.updatedAt||a.code.localeCompare(b.code)).slice(0,32).map(room=>({...room,count:room.members.length,capacity:MAX_EXPLORERS}));
}
type Hooks={rooms:(rooms:PublicLobby[])=>void;status?:(connected:boolean)=>void};
/** One ephemeral presence subscription. Merely opening the browser never advertises
 * a room; only the explicit public-room owner may set an advertisement. */
export class PublicLobbyPresence{
 private readonly client:RealtimeClient;private readonly channel:RealtimeChannel;private readonly hooks:Hooks;private readonly self:string;
 private active=true;private connected=false;private advertisement:PublicLobbyAdvertisement|null=null;private timer:ReturnType<typeof setInterval>;
 constructor(client:RealtimeClient,self:string,hooks:Hooks){
  this.client=client;this.hooks=hooks;this.self=self;
  const channel=this.channel=client.channel(PUBLIC_LOBBY_TOPIC,{config:{broadcast:{ack:false,self:false},presence:{key:self},private:false}});
  channel.on('presence',{event:'sync'},()=>this.refresh());
  channel.subscribe(state=>{if(!this.active)return;this.connected=state==='SUBSCRIBED';hooks.status?.(this.connected);if(this.connected){this.publish();this.refresh();}else hooks.rooms([]);});
  this.timer=setInterval(()=>{this.publish();this.refresh();},10000);
 }
 setAdvertisement(value:PublicLobbyAdvertisement|null){
  const advertisement=value?publicLobbyAdvertisement(value):undefined;this.advertisement=advertisement?.hostId===this.self?advertisement:null;
  if(!this.active||!this.connected)return;
  if(this.advertisement)this.publish();else void this.channel.untrack().catch(()=>{});
 }
 private publish(){if(this.active&&this.connected&&this.advertisement)void this.channel.track({...this.advertisement,updatedAt:Date.now()}).catch(()=>{});}
 refresh(){
  if(!this.active||!this.connected)return;
  const values:unknown[]=[];
  for(const entries of Object.values(this.channel.presenceState())){for(const entry of entries.slice(0,4)){values.push(entry);if(values.length>=256)break;}if(values.length>=256)break;}
  this.hooks.rooms(publicLobbyList(values));
 }
 async close(){if(!this.active)return;this.active=false;this.connected=false;this.advertisement=null;clearInterval(this.timer);this.hooks.rooms([]);await this.client.removeChannel(this.channel);}
}
