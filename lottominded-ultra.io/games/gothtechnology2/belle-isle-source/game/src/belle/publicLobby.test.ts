import test from 'node:test';
import assert from 'node:assert/strict';
import type {RealtimeClient} from '@supabase/realtime-js';
import {BELLE_PROTOCOL} from './onlineProtocol.ts';
import {PublicLobbyPresence,publicLobbyAdvertisement,publicLobbyList,PUBLIC_LOBBY_TTL,PUBLIC_LOBBY_TOPIC} from './publicLobby.ts';
const id=(n:number)=>'00000000-0000-4000-a000-'+String(n).padStart(12,'0');
const member=(n:number)=>({id:id(n),name:'Explorer '+n,joined:n,protocol:BELLE_PROTOCOL,voice:false,circuit:1});
const listing=(extra={})=>({version:1,visibility:'public',code:'a'.repeat(32),title:'Sky Circuit crew',hostId:id(1),updatedAt:Date.now(),members:[member(1),member(2)],...extra});

test('public room count is derived from unique validated members, never a claimed counter',()=>{
 const rows=publicLobbyList([listing({count:999,capacity:99})]);assert.equal(rows.length,1);assert.equal(rows[0].count,2);assert.equal(rows[0].capacity,4);
 assert.equal(publicLobbyAdvertisement(listing({members:[member(1),member(1)]})),undefined);
 assert.equal(publicLobbyAdvertisement(listing({hostId:id(2)})),undefined);
 assert.equal(publicLobbyAdvertisement(listing({members:[member(1),{...member(2),protocol:'unknown'}]})),undefined);
});
test('private invites, expired entries, malformed metadata and stale room duplicates are filtered',()=>{
 const now=Date.now();
 for(const extra of [{visibility:'private'},{code:'private-invite-url'},{updatedAt:now-PUBLIC_LOBBY_TTL-1},{updatedAt:now+60001},{updatedAt:Infinity},{members:[]},{title:''},{members:Array.from({length:5},(_,i)=>member(i+1))}])assert.equal(publicLobbyAdvertisement(listing(extra),now),undefined);
 const rows=publicLobbyList([listing({updatedAt:now-10,title:'Older'}),listing({updatedAt:now,title:'Latest'})],now);assert.equal(rows.length,1);assert.equal(rows[0].title,'Latest');
 assert.equal(publicLobbyAdvertisement(listing({title:'<Crew>\u202e'}))?.title,'Crew');
});
test('discovery bounds the number of visible rooms and expires records without a leave event',()=>{
 const now=Date.now(),values=Array.from({length:100},(_,i)=>listing({code:i.toString(16).padStart(32,'0'),updatedAt:now}));
 assert.equal(publicLobbyList(values,now).length,32);assert.equal(publicLobbyList(values,now+PUBLIC_LOBBY_TTL+1).length,0);
});

class Channel{
 events=new Map<string,()=>void>();state:(value:string)=>void=()=>{};tracked:unknown[]=[];untracked=0;presence:Record<string,any[]>={};
 on(_type:string,filter:{event:string},cb:()=>void){this.events.set(filter.event,cb);return this;}
 subscribe(cb:(value:string)=>void){this.state=cb;return this;}
 presenceState(){return this.presence;}
 async track(value:unknown){this.tracked.push(value);return 'ok';}
 async untrack(){this.untracked++;return 'ok';}
}
function client(){const channel=new Channel(),removed:unknown[]=[],topics:string[]=[];return {channel,removed,topics,client:{channel:(topic:string)=>{topics.push(topic);return channel;},removeChannel:async(c:unknown)=>{removed.push(c);return 'ok';}} as unknown as RealtimeClient};}

test('opening the public browser is passive; only explicit public owner data is tracked',async()=>{
 const h=client(),rows:unknown[]=[];const directory=new PublicLobbyPresence(h.client,id(1),{rooms:r=>rows.push(r)});h.channel.state('SUBSCRIBED');
 assert.deepEqual(h.topics,[PUBLIC_LOBBY_TOPIC]);assert.equal(h.channel.tracked.length,0);
 directory.setAdvertisement(listing({visibility:'private'}) as any);assert.equal(h.channel.tracked.length,0);
 directory.setAdvertisement(listing({hostId:id(2),members:[member(2)]}) as any);assert.equal(h.channel.tracked.length,0,'a spectator cannot advertise another owner');
 directory.setAdvertisement(listing() as any);assert.equal(h.channel.tracked.length,1);assert.equal((h.channel.tracked[0] as any).visibility,'public');
 directory.setAdvertisement(null);assert(h.channel.untracked>0);
 await directory.close();assert.equal(h.removed.length,1);
});
test('directory reconnect and close discard stale callbacks and clean the subscription once',async()=>{
 const h=client(),rows:any[]=[];const directory=new PublicLobbyPresence(h.client,id(1),{rooms:r=>rows.push(r)});h.channel.presence={owner:[listing()]};h.channel.state('SUBSCRIBED');assert.equal(rows.at(-1).length,1);
 h.channel.state('CHANNEL_ERROR');assert.deepEqual(rows.at(-1),[]);directory.setAdvertisement(listing() as any);assert.equal(h.channel.tracked.length,0);
 h.channel.state('SUBSCRIBED');assert.equal(h.channel.tracked.length,1);await directory.close();const count=rows.length;
 h.channel.state('SUBSCRIBED');h.channel.events.get('sync')?.();assert.equal(rows.length,count);await directory.close();assert.equal(h.removed.length,1);
});
