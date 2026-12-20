import {bikeRider,type BikeRider} from '../bikeRiderChoice.ts';

/** Two-to-four-player exploration foundation. Does not start networking or mutate solo saves.
 * Catalog pinned to PR138 source a7b8a5f; all paths are repository paths, NOT fetch URLs.
 * Runtime must resolve/copy approved assets at build time and validate each cloned rig.
 */
export const SOURCE_REVISION = 'a7b8a5f7eeefd093e8a81524736530e7c0f317f9';
export const SOURCE_ROOT = 'lottominded-ultra.io/games/gothtechnology2/';
export const RIDERS = [
  { id: 'DS_Man_01', label: 'Original suited man', blob: 'cdf539c8dcca5df9f32d312351f5fd87b4d095f3' },
  { id: 'DS_Hoodie_Woman_01', label: 'Detroit hoodie woman', blob: '977d93a4a4d5472a6ef3f3571ceaf86b3c0642af' },
  { id: 'DS_Mascot_Suit_01', label: 'Pinstripe mascot', blob: 'c276aca6fc2091c615eef5f9c94f5227b4866e58' },
  { id: 'DS_Mascot_Hoodie_01', label: 'Detroit hoodie mascot', blob: '6185c79842c7d0e170353442c3b08265a64583f9' },
  { id: 'DS_Armored_Rider_01', label: 'Night Sentinel', blob: '619941aed91149fcd7ebfd9446a7fd98a826300d' },
] as const;
export const VEHICLES = [
  { id: 'hoverbike', label: 'Hoverbike · flight', adapter: 'HoverController', profile: null },
  { id: 'jetson', label: 'Jetson ONE · Professional', adapter: 'HoverController', profile: null },
  { id: 'jetson:maverick', label: 'Jetson ONE · Maverick', adapter: 'HoverController', profile: null },
  { id: 'corleo', label: 'CORLEO robot horse · Professional', adapter: 'CorleoController', profile: null },
  { id: 'corleo:maverick', label: 'CORLEO robot horse · Maverick', adapter: 'CorleoController', profile: null },
  {id:'chrysler-red',label:'Chrysler Sport · Ruby Red',adapter:'CarController',profile:null},
  {id:'chrysler-black',label:'Chrysler 2010 300S · Onyx Black',adapter:'CarController',profile:null},
  { id: 'patrol', label: 'Detroit Police Mustang Mach-E GT', adapter: 'CarController', profile: null },
  { id: 'patrol-hover', label: 'Detroit Police Hoverbike', adapter: 'HoverController', profile: null },
  { id: 'cadillac', label: 'Silver Cadillac', adapter: 'CarController', profile: null },
  { id: 'hydraulic-cadillac', label: 'Hydraulic Cadillac', adapter: 'CarController', profile: null },
  { id: 'euc', label: 'Classic electric unicycle', adapter: 'RideCore', profile: null },
  { id: 'euc:city', label: 'City 16', adapter: 'RideCore', profile: 'city' },
  { id: 'euc:tour', label: 'Touring 18', adapter: 'RideCore', profile: 'tour' },
  { id: 'euc:trail', label: 'Trail 16', adapter: 'RideCore', profile: 'trail' },
  { id: 'euc:speed', label: 'Speed 22', adapter: 'RideCore', profile: 'speed' },
] as const;
export const DEFERRED_VEHICLES = ['bicycle', 'ebike:talaria', 'ebike:ultra', 'ebike:sr', 'ebike:varg'] as const;
export type RiderId = typeof RIDERS[number]['id'];
export type VehicleId = typeof VEHICLES[number]['id'];
export type Seat = 0 | 1 | 2 | 3;
export type Binding = 'wasd' | 'arrows' | 'pad:0' | 'pad:1' | 'pad:2' | 'pad:3' | 'touch:0' | 'touch:1' | 'touch:2' | 'touch:3';
export type Mode = 'local' | 'online';
export type Selection = { riderId: RiderId; vehicleId: VehicleId; binding: Binding; bikeRider?: BikeRider };
export type Pair = Selection[];
export const BINDINGS: readonly Binding[] = ['wasd', 'arrows', 'pad:0', 'pad:1', 'pad:2', 'pad:3', 'touch:0', 'touch:1', 'touch:2', 'touch:3'];
const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const seatIndex = (seat: number): Seat => { if (!Number.isInteger(seat) || seat < 0 || seat > 3) throw new Error('Use two to four player slots.'); return seat as Seat; };
export function parseSelection(value: unknown): Selection | undefined {
  if (!isRecord(value)) return;
  const rider = RIDERS.find(r => r.id === value.riderId), vehicle = VEHICLES.find(v => v.id === value.vehicleId);
  if (!rider || !vehicle || !BINDINGS.includes(value.binding as Binding)) return;
  const choice:Selection={riderId:rider.id,vehicleId:vehicle.id,binding:value.binding as Binding};
  if((vehicle.id==='hoverbike'||vehicle.id==='patrol-hover')&&value.bikeRider!==undefined){
    choice.bikeRider=bikeRider(vehicle.id,value.bikeRider);
  }
  return choice;
}
export function defaultSelection(seat:Seat):Selection {return {riderId:RIDERS[[4,2,1,3][seat]].id,vehicleId:'hoverbike',binding:(['wasd','arrows','touch:2','touch:3'] as const)[seat]};}
export function defaultPair(): Pair { return [defaultSelection(0),defaultSelection(1)]; }
export type PlayerManifest = Readonly<{
  version: 1; seat: Seat; entityId: string; riderId: RiderId; vehicleId: VehicleId; binding: Binding; bikeRider?: BikeRider;
  rider: Readonly<{ sourcePath: string; blob: string }>;
  controller: 'RideCore' | 'HoverController' | 'CorleoController' | 'CarController'; physicsProfile: string | null;
  profileSource: string; revision: string; requiresRigValidation: true;
}>;
/** IDs, not arbitrary URLs, cross the lobby/transport boundary. Never share a skeleton instance. */
export function assignPlayer(seat: Seat, value: unknown): PlayerManifest {
  seatIndex(seat); const choice = parseSelection(value);
  if (!choice) throw new Error('Unsupported rider, vehicle or input selection.');
  const rider = RIDERS.find(r => r.id === choice.riderId)!, vehicle = VEHICLES.find(v => v.id === choice.vehicleId)!;
  if(vehicle.id==='hoverbike'||vehicle.id==='patrol-hover')choice.bikeRider??=bikeRider(vehicle.id);
  return Object.freeze({version:1, seat, entityId:'coop-p'+(seat+1), ...choice,
    rider:Object.freeze({sourcePath:SOURCE_ROOT+'swoop-source/public/exports/rigged-heroes/'+rider.id+'.glb', blob:rider.blob}),
    controller:vehicle.adapter, physicsProfile:vehicle.profile,
    profileSource:SOURCE_ROOT+'swoop-source/src/detroit/electricVehicles.ts', revision:SOURCE_REVISION, requiresRigValidation:true});
}
export interface PreferenceStore { getItem(key: string): string | null; setItem(key: string, value: string): void }
export const PREF_KEY = 'belle-coop-loadout-v1';
export function loadPair(store?: PreferenceStore): Pair {
  const fallback = defaultPair();
  try {
    const value: unknown = JSON.parse(store?.getItem(PREF_KEY) ?? 'null');
    if (!isRecord(value) || value.version !== 1 || !Array.isArray(value.players) || value.players.length < 2 || value.players.length > 4) return fallback;
    return value.players.map((p,i)=>{
      // Migrate saved loadouts only. Retired IDs remain invalid in new selections.
      const saved=isRecord(p)&&p.vehicleId==='patrol-mustang'?{...p,vehicleId:'patrol-hover'}:p;
      return parseSelection(saved) ?? defaultSelection(i as Seat);
    });
  } catch { return fallback; }
}
/** Preferences only: never save readiness, room credentials, remote IDs, poses or progress. */
export function savePair(store: PreferenceStore | undefined, pair: Pair): boolean {
  try {
    const players = pair.map(parseSelection); if ((players.length < 2 || players.length > 4) || players.some(p => !p) || !store) return false;
    store.setItem(PREF_KEY, JSON.stringify({version:1, players})); return true;
  } catch { return false; }
}
export type Pad = { index: number; id: string; connected: boolean; mapping: string; axes: readonly number[]; buttons: readonly {pressed: boolean; value: number}[] };
export function setupErrors(pair: Pair, mode: Mode, pads: readonly (Pad | null)[], transportAvailable = false): string[] {
  const errors: string[] = [];
  if (!Array.isArray(pair) || (pair.length < 2 || pair.length > 4) || pair.some(p => !parseSelection(p))) return ['Two to four valid player selections are required.'];
  if (mode !== 'local' && mode !== 'online') return ['Unsupported session mode.'];
  if (mode === 'online') {
    // Remote choices/readiness need authenticated membership and a versioned room handshake.
    if (!transportAvailable) errors.push('Online co-op transport is not connected; local split-screen is not online multiplayer.');
    return errors;
  }
  if (new Set(pair.map(p=>p.binding)).size !== pair.length) errors.push('Each player needs a different keyboard layout or controller.');
  for (const [i, p] of pair.entries()) if (p.binding.startsWith('pad:')) {
    const index = Number(p.binding.slice(4)), pad = pads.find(p => p?.index === index);
    if (!pad?.connected || pad.mapping !== 'standard') errors.push(`Player ${i+1}: connect a standard-mapped controller in slot ${index+1}.`);
  }
  return errors;
}
export class CoopLobbyState {
  private pair: Pair; private revision = 0; private ready: boolean[] = [];
  constructor(pair: Pair = defaultPair()) {
    if (pair.length < 2 || pair.length > 4 || pair.some(p=>!parseSelection(p))) throw new Error('Invalid co-op loadout.'); this.pair = pair.map(p=>({...p})); this.ready = pair.map(()=>false);
  }
  resize(count:number) { if (![2,3,4].includes(count)) throw new Error("Use two to four players."); this.pair=Array.from({length:count},(_,i)=>this.pair[i]??defaultSelection(i as Seat)); this.invalidate(); }
  snapshot() { return {revision:this.revision, players:this.pair.map(p=>({...p})) as Pair, ready:[...this.ready]}; }
  select(seat: Seat, value: unknown) {
    const next = parseSelection(value); if (!next) throw new Error('Invalid player selection.');
    if (seatIndex(seat) >= this.pair.length) throw new Error("Player slot is not active.");
    this.pair[seat] = next; this.revision++; this.ready = this.pair.map(()=>false);
  }
  setReady(seat: Seat, value: boolean, revision: number) {
    if (seatIndex(seat) >= this.pair.length) throw new Error("Player slot is not active."); if (revision !== this.revision || typeof value !== 'boolean') return false;
    this.ready[seat] = value; return true;
  }
  invalidate() { this.ready = this.pair.map(()=>false); this.revision++; }
  manifests() {
    if (!this.ready.every(Boolean)) throw new Error('All players must confirm the current loadout.');
    return this.pair.map((p,i)=>assignPlayer(i as Seat,p));
  }
}
export type InputFrame = { throttle:number; steer:number; hop:boolean; recover:boolean; interact:boolean; brake:boolean; lift?:number;clutch?:number;shift?:number;wingman?:boolean };
const zero = (): InputFrame => ({throttle:0,steer:0,hop:false,recover:false,interact:false,brake:false,wingman:false});
const MAP = {wasd:['KeyW','KeyS','KeyA','KeyD','Space','KeyR','KeyF','ShiftLeft','KeyT'],arrows:['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Enter','Slash','Period','ShiftRight','Numpad0']} as const;
const analog = (value: number) => !Number.isFinite(value) || Math.abs(value) <= .14 ? 0 : Math.sign(value)*Math.min(1,(Math.abs(value)-.14)/.86);
/** Per-player controls. A lost pad NEVER migrates the other pad into its seat. */
export class CoopInput {
  private armed = false; private padIdentity: string | undefined; private previous = zero();
  private taps = {hop:false,recover:false,interact:false};
  readonly binding: Binding;
  constructor(binding: Binding) { if (!BINDINGS.includes(binding)) throw new Error('Unknown binding.'); this.binding=binding; }
  reset() { this.armed=false; this.previous=zero(); this.padIdentity=undefined;this.taps={hop:false,recover:false,interact:false}; }
  keyDown(code:string){
    if(!this.armed||(this.binding!=='wasd'&&this.binding!=='arrows'))return;
    const keys=MAP[this.binding];for(const [i,action]of (['hop','recover','interact'] as const).entries())if(code===keys[i+4]&&!this.previous[action])this.taps[action]=true;
  }
  read(keys: ReadonlySet<string>, pads: readonly (Pad|null)[], blocked = false): InputFrame {
    if (blocked) { this.reset(); return zero(); }
    let raw = zero();
    if (this.binding === 'wasd' || this.binding === 'arrows') {
      const m = MAP[this.binding]; raw={throttle:Number(keys.has(m[0]))-Number(keys.has(m[1])),steer:Number(keys.has(m[3]))-Number(keys.has(m[2])),hop:keys.has(m[4]),recover:keys.has(m[5]),interact:keys.has(m[6]),brake:keys.has(m[7]),wingman:keys.has(m[8])};
    } else if (!this.binding.startsWith('touch:')) {
      const pad = pads.find(p=>p?.index===Number(this.binding.slice(4)));
      if (!pad?.connected || pad.mapping !== 'standard' || pad.axes.length < 2 || !Number.isFinite(pad.axes[0]) || !Number.isFinite(pad.axes[1])) { this.reset(); return zero(); }
      if (this.padIdentity !== pad.id) { this.reset(); this.padIdentity=pad.id; }
      const press=(i:number)=>pad.buttons[i]?.pressed===true;
      const trigger=pad.buttons[7]?.value;
      raw={throttle:(-analog(pad.axes[1])||0),steer:analog(pad.axes[0]),hop:press(0),recover:press(2),interact:press(3),brake:press(1),lift:Number(press(5))-Number(press(4)),clutch:pad.buttons[6]?.value??0,shift:Number(press(15))-Number(press(14)),wingman:press(7)||(typeof trigger==='number'&&Number.isFinite(trigger)&&trigger>.5)};
    }
    if(this.binding==='wasd') raw.lift=Number(keys.has('KeyE'))-Number(keys.has('KeyQ'));
    if(this.binding==='arrows') raw.lift=Number(keys.has('PageUp'))-Number(keys.has('PageDown'));
    if(this.binding==='wasd'){raw.clutch=Number(keys.has('KeyC'));raw.shift=Number(keys.has('BracketRight'))-Number(keys.has('BracketLeft'));}
    if(this.binding==='arrows'){raw.clutch=Number(keys.has('KeyO'));raw.shift=Number(keys.has('Digit0'))-Number(keys.has('Digit9'));}
    const neutral = (this.binding==='wasd'||this.binding==='arrows')
      ? MAP[this.binding].every(code=>!keys.has(code)) && !raw.lift && !raw.clutch && !raw.shift
      : Object.values(raw).every(v=>v===0 || v===false);
    if (!this.armed) { if (neutral) this.armed=true; return zero(); }
    const result={...raw,shift:raw.shift&&raw.shift!==this.previous.shift?raw.shift:0,hop:this.taps.hop||raw.hop&&!this.previous.hop,recover:this.taps.recover||raw.recover&&!this.previous.recover,interact:this.taps.interact||raw.interact&&!this.previous.interact};
    this.taps={hop:false,recover:false,interact:false};
    this.previous=raw; return result;
  }
}
/** Momentary touch/keyboard ownership. Another finger or a stale release cannot
 * cancel or inherit a pilot's hold, and a cleared capture needs a fresh press. */
export class CoopHoldControl {
  private pointer:number|null=null;
  private key:string|null=null;
  get held(){return this.pointer!==null||this.key!==null;}
  get pointerId(){return this.pointer;}
  pressPointer(id:number,button=0){
    if(button!==0||!Number.isSafeInteger(id)||id<0||this.held)return false;
    this.pointer=id;return true;
  }
  releasePointer(id:number){if(this.pointer!==id)return false;this.pointer=null;return true;}
  pressKey(code:string,repeat=false){
    if(!['Space','Enter'].includes(code)||repeat||this.held)return false;
    this.key=code;return true;
  }
  releaseKey(code:string){if(this.key!==code)return false;this.key=null;return true;}
  reset(){this.pointer=this.key=null;}
}
export function coopWingmanSupported(players:readonly Pick<PlayerManifest,'controller'>[]){
  return players.length===2&&players.every(p=>p.controller==='HoverController');
}
type CoopCameraPose=Readonly<{x:number;y:number;z:number;headingY:number}>;
type CameraOffset={x:number;y:number;z:number};
/** Presentation-only framing. The last bounded offsets ease away when teammates
 * separate; a far-away recovery never drags a camera across the island. */
export class CoopTeamCamera {
  private blend=0;
  private offsets:[CameraOffset,CameraOffset]=[{x:0,y:0,z:0},{x:0,y:0,z:0}];
  private heading=0;
  private distance=0;
  private seeded=false;
  reset(){this.blend=this.distance=this.heading=0;this.seeded=false;this.offsets=[{x:0,y:0,z:0},{x:0,y:0,z:0}];}
  advance(seconds:number,enabled:boolean,poses:readonly CoopCameraPose[],reducedMotion=false){
    const dt=Number.isFinite(seconds)?Math.min(.1,Math.max(0,seconds)):0,alpha=1-Math.exp(-5*dt);
    let target=0;
    if(enabled&&!reducedMotion&&poses.length===2&&poses.every(p=>[p.x,p.y,p.z,p.headingY].every(Number.isFinite))){
      const [a,b]=poses,dx=b.x-a.x,dy=b.y-a.y,dz=b.z-a.z,distance=Math.hypot(dx,dy,dz);
      if(distance<=60){
        target=1;this.distance=distance;this.offsets=[{x:dx/2,y:dy/2,z:dz/2},{x:-dx/2,y:-dy/2,z:-dz/2}];
        const x=Math.sin(a.headingY)+Math.sin(b.headingY),z=Math.cos(a.headingY)+Math.cos(b.headingY);
        const heading=Math.hypot(x,z)<.0001?a.headingY:Math.atan2(x,z);
        this.heading=!this.seeded||reducedMotion?heading:this.heading+Math.atan2(Math.sin(heading-this.heading),Math.cos(heading-this.heading))*alpha;
        this.seeded=true;
      }
    }
    this.blend=reducedMotion?target:this.blend+(target-this.blend)*alpha;
    if(this.blend<.0001)this.blend=0;
    return {blend:this.blend,heading:this.heading,distance:this.distance,offsets:this.offsets.map(p=>({...p}))};
  }
}
/** Fit both pilots in the narrower view angle, retaining a border around them. */
export function coopTeamCameraDistance(separation:number,aspect:number){
  const distance=Number.isFinite(separation)?Math.max(0,Math.min(60,separation)):0;
  const ratio=Number.isFinite(aspect)?Math.max(.2,Math.min(5,aspect)):1;
  const halfFov=Math.min(Math.PI*31/180,Math.atan(Math.tan(Math.PI*31/180)*ratio));
  return Math.max(4.5,(distance/2+2.2)/Math.sin(halfFov*.85));
}
export type Spawn = {x:number;y:number;z:number;heading:number};
export type Ground = (x:number,z:number)=>{height:number;land:boolean;blocked:boolean};
/** Bounded footprint probes. Throws rather than spawning over water or in a wall. */
export function findPairSpawns(anchor: Spawn, ground: Ground, radii: readonly number[] = [.75,.75],fits:(spawn:Spawn,seat:number)=>boolean=()=>true): Spawn[] {
  if (![anchor.x,anchor.y,anchor.z,anchor.heading].every(Number.isFinite) || (radii.length<1||radii.length>4) || radii.some(r=>!Number.isFinite(r)||r<=0||r>5)) throw new Error('Invalid spawn request.');
  const found: Spawn[]=[];
  for (let seat=0;seat<radii.length;seat++) {
    const radius=radii[seat]; let picked: Spawn|undefined;
    for(let ring=0;ring<8&&!picked;ring++) for(let direction=0;direction<16&&!picked;direction++) {
      const angle=anchor.heading+Math.PI/2+direction*Math.PI/8, distance=ring===0?0:2+ring*2;
      const x=anchor.x+Math.sin(angle)*distance,z=anchor.z+Math.cos(angle)*distance;
      if(found.some((p,i)=>Math.hypot(x-p.x,z-p.z)<radius+radii[i]+.8))continue;
      const center=ground(x,z); if(!center.land||center.blocked||!Number.isFinite(center.height))continue;
      let safe=true;
      for(let i=0;i<8;i++){const a=i*Math.PI/4,p=ground(x+Math.sin(a)*radius,z+Math.cos(a)*radius);if(!p.land||p.blocked||!Number.isFinite(p.height)||Math.abs(p.height-center.height)>.45){safe=false;break;}}
      const candidate={x,y:center.height,z,heading:anchor.heading};
      if(safe&&fits(candidate,seat))picked=candidate;
    }
    if(!picked)throw new Error(`No safe non-overlapping spawn for Player ${seat+1}.`);
    found.push(picked);
  }
  return found;
}
export type Rect = {x:number;y:number;width:number;height:number};
/** Pixel-perfect CSS view rectangles; renderer adapter converts top-left y to GL y. */
export type SplitLayout='horizontal'|'vertical';
export const LAYOUT_KEY='belle-coop-layout-v1';
export function loadLayout(store?:PreferenceStore):SplitLayout {try{return store?.getItem(LAYOUT_KEY)==='vertical'?'vertical':'horizontal';}catch{return 'horizontal';}}
export function coopViewports(width:number,height:number,count=2,layout:SplitLayout='horizontal'): Rect[] {
 if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<4||height<4||![2,3,4].includes(count))throw new Error('Invalid viewport size.');
 const w=Math.floor(width/2),h=Math.floor(height/2);
 if(count===2)return layout==='vertical'?[{x:0,y:0,width:w,height},{x:w,y:0,width:width-w,height}]:[{x:0,y:0,width,height:h},{x:0,y:h,width,height:height-h}];
 if(count===3)return layout==='vertical'?[{x:0,y:0,width:w,height},{x:w,y:0,width:width-w,height:h},{x:w,y:h,width:width-w,height:height-h}]:[{x:0,y:0,width,height:h},{x:0,y:h,width:w,height:height-h},{x:w,y:h,width:width-w,height:height-h}];
 return [{x:0,y:0,width:w,height:h},{x:w,y:0,width:width-w,height:h},{x:0,y:h,width:w,height:height-h},{x:w,y:h,width:width-w,height:height-h}];
}
export function glViewport(rect:Rect,totalHeight:number): Rect { return {...rect,y:totalHeight-rect.y-rect.height}; }
export type PreparedActor = { /** Unique per-player controller/view identity. */ identity: object; validate:()=>boolean; dispose:()=>void };
/** Prepare OFF-SCENE; caller alone commits the pair into the shared scene.
 * Both actors must validate. Timeout/cancel/failure disposes all completed and late actors.
 * Never adds an animation loop, plays sound, or exposes half of a successful spawn.
 */
export async function preparePair<A extends PreparedActor>(manifests: readonly PlayerManifest[],
  load:(manifest:PlayerManifest,signal:AbortSignal)=>Promise<A>, signal:AbortSignal,
  timeoutMs=20000): Promise<readonly A[]> {
  if(!Number.isFinite(timeoutMs)||timeoutMs<1||timeoutMs>60000)throw new Error('Invalid prepare timeout.');
  if(manifests.length<2||manifests.length>4||manifests.some((m,i)=>m.seat!==i))throw new Error('Invalid player manifest pair.');
  const ctl=new AbortController(), loaded:A[]=[], disposed=new Set<PreparedActor>();
  const dispose=(actor:PreparedActor)=>{if(!disposed.has(actor)){disposed.add(actor);try{actor.dispose();}catch{/* Continue cleaning other actors. */}}};
  const cancel=()=>ctl.abort(signal.reason??new Error('Co-op preparation cancelled.'));
  signal.addEventListener('abort',cancel,{once:true}); if(signal.aborted)cancel();
  const timer=setTimeout(()=>ctl.abort(new Error('Co-op assets exceeded the preparation deadline.')),timeoutMs);
  let rejectAbort:(reason:unknown)=>void=()=>{};
  const aborted=new Promise<never>((_,reject)=>{rejectAbort=reject;});
  void aborted.catch(()=>{}); // Pre-aborted callers must not leave an unobserved rejection.
  const abort=()=>rejectAbort(ctl.signal.reason??new Error('Co-op preparation cancelled.'));
  ctl.signal.addEventListener('abort',abort,{once:true});if(ctl.signal.aborted)abort();
  try {
    if(ctl.signal.aborted)throw ctl.signal.reason;
    const canonical=manifests.map((m,i)=>assignPlayer(i as Seat,m));
    const pair=await Promise.race([Promise.all(canonical.map(async manifest=>{
      const actor=await load(manifest,ctl.signal);
      if(ctl.signal.aborted){dispose(actor);throw ctl.signal.reason;}
      loaded.push(actor);if(!actor.validate())throw new Error(`Player ${manifest.seat+1} rig or mount validation failed.`);
      return actor;
    })),aborted]);
    if(new Set(pair).size!==pair.length||new Set(pair.map(a=>a.identity)).size!==pair.length)throw new Error('Players cannot share a mutable actor or skeleton.');
    return pair;
  } catch(error) { ctl.abort(error); for(const actor of loaded)dispose(actor); throw error;
  } finally { clearTimeout(timer);signal.removeEventListener('abort',cancel);ctl.signal.removeEventListener('abort',abort); }
}
