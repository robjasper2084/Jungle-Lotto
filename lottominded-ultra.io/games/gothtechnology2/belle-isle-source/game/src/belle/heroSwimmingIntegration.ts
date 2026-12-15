import * as T from 'three';
import type {RideCore} from '../../runtime/ride-core/src/ridecore.ts';
import type {ParkTerrain} from './terrain.ts';
import {getDisplayedWater} from './displayedWater.ts';
import {HeroSwimmingController,HERO_WATER_LIMITS,type HeroSwimAction,type HeroSwimInput} from './heroSwimming.ts';
import {createHeroSwimmingNavigation} from './heroSwimmingNavigation.ts';
import {HeroSwimmingView,type HeroSwimmingRig} from './heroSwimmingView.ts';

type Hooks={allowed:()=>boolean;visible:()=>boolean;reduced:()=>boolean;focus:()=>void;openSeabreacher?:()=>void};
/** Construct only behind VITE_BELLE_WILDLIFE_PREVIEW. Ordinary game input owns
 * this facade; no window mutation hooks or GPS display coordinates are used. */
export function createHeroSwimming(scene:T.Scene,terrain:ParkTerrain,core:RideCore,hero:HeroSwimmingRig,hooks:Hooks){
 const surface=getDisplayedWater(scene);if(!surface)throw Error('Hero swimming requires the displayed water authority');
 const navigation=createHeroSwimmingNavigation(terrain,surface),swim=new HeroSwimmingController(navigation.environment,navigation.entries),view=new HeroSwimmingView(scene,hero);
 const panel=document.createElement('section'),message=document.createElement('p'),controls=document.createElement('div');
 panel.id='hero-swimming';panel.setAttribute('aria-label','Swimming controls');panel.hidden=true;
 panel.style.cssText='position:fixed;z-index:38;left:50%;bottom:max(18px,env(safe-area-inset-bottom));transform:translateX(-50%);width:min(520px,calc(100vw - 28px));box-sizing:border-box;padding:10px 12px;border:1px solid #82bdb880;border-radius:12px;background:#082528ed;color:#edf7ee;font:13px/1.4 system-ui;box-shadow:0 4px 18px #00171455;';
 message.id='hero-swimming-status';message.setAttribute('role','status');message.setAttribute('aria-live','polite');message.style.cssText='margin:0 0 8px;';controls.style.cssText='display:flex;flex-wrap:wrap;gap:6px;';
 const buttons=new Map<HeroSwimAction,HTMLButtonElement>();
 const actions:[HeroSwimAction,string][]=[['swim','Swim from beach · U'],['tread','Tread water · U'],['dive','Dive · C'],['surface','Surface · Space'],['exit','Return to shore · E/R']];
 for(const [action,label]of actions){const b=document.createElement('button');b.type='button';b.dataset.heroSwim=action;b.textContent=label;b.style.cssText='min-height:44px;min-width:44px;padding:6px 10px;border:1px solid #91bbb1;border-radius:7px;background:#143e40;color:inherit;font:inherit;';b.addEventListener('click',()=>command(action));buttons.set(action,b);controls.append(b);}
 const seabreacher=document.createElement('button');seabreacher.type='button';seabreacher.dataset.heroSwim='seabreacher';seabreacher.textContent='Inspect Sea Creature';seabreacher.setAttribute('aria-label','Open the Sea Creature inspection while keeping this swimming position');seabreacher.style.cssText=buttons.get('swim')!.style.cssText;seabreacher.hidden=true;seabreacher.onclick=()=>{if(swim.active&&hooks.allowed()&&hooks.openSeabreacher){swim.clear();elapsed=0;hooks.openSeabreacher();}};controls.append(seabreacher);
 panel.append(message,controls);document.body.append(panel);let elapsed=0,nextUi=0,disposed=false,handoffRejected=false;
 function command(action:HeroSwimAction){if(disposed||handoffRejected||!hooks.allowed())return false;const ok=swim.command(action,core.current);message.textContent=swim.reason;refresh(true);hooks.focus();return ok;}
 function refresh(force=false){
  if(!force&&performance.now()<nextUi)return;nextUi=performance.now()+250;
  const visible=hooks.visible()&&(swim.active||core.current.footMode===2&&swim.canEnter(core.current));panel.hidden=!visible;if(!visible)return;
  const enabled=hooks.allowed()&&!handoffRejected;panel.dataset.mode=swim.mode;panel.dataset.active=String(swim.active);
  seabreacher.hidden=!swim.active||!hooks.openSeabreacher;seabreacher.disabled=!enabled;
  buttons.get('swim')!.hidden=swim.active;buttons.get('tread')!.hidden=!swim.active;
  for(const [action,b]of buttons)b.disabled=!enabled||(action!=='swim'&&!swim.active)||(action==='dive'&&swim.surface-swim.floor<HERO_WATER_LIMITS.diveDepth);
  const caption=swim.active?swim.reason||({land:'Walk toward the water.',wading:'Shallow water · continue forward to swim.',swimming:'Swimming · W/S move, A/D turn.',treading:'Treading water · W/S move, A/D turn.',diving:'Underwater · Space to surface.',surfacing:'Rising to the surface.'}[swim.mode]):'Graded beach entry · swim, tread, dive, and return to shore.';
  if(message.textContent!==caption)message.textContent=caption;
 }
 return{
  get active(){return swim.active;},get eyeHeight(){return swim.active?swim.eyeHeight:HERO_WATER_LIMITS.eye;},
  get underwater(){return swim.active&&swim.depth>swim.eyeHeight;},
  cameraFloor(x:number,z:number){return navigation.environment.sample(x,z,core.current.y)?.floor??null;},
  command,
  update(seconds:number,input:HeroSwimInput,running=true){
   if(disposed)return false;const prior=swim.active,mayRun=running&&hooks.allowed();elapsed=mayRun?Math.min(.1,Math.max(0,seconds)):0;
   if(handoffRejected){elapsed=0;refresh();return true;}
   const movement=swim.update(core.current,seconds,input,mayRun,hooks.reduced());
   if(movement&&!core.acceptOnFootLocomotion(movement)){swim.clear();swim.active=true;handoffRejected=true;elapsed=0;swim.reason='Movement stopped at a contact boundary. Use Guide to return to a beach.';}
   refresh();return prior||swim.active||!!movement;
  },
  present(){if(!disposed){view.setViewportHeight(typeof innerHeight==='number'?innerHeight:1080);view.apply(swim,elapsed,hooks.reduced());}},
  key(e:KeyboardEvent){
   if(disposed||!hooks.allowed()||(e.target as HTMLElement|null)?.closest('input,select,textarea,[contenteditable=true],button,a,summary'))return false;
   if(e.repeat){if(swim.active&&['KeyU','KeyC','Space','KeyE','KeyR','KeyF'].includes(e.code)){e.preventDefault();return true;}return false;}
   if(swim.active&&e.code==='KeyF'){e.preventDefault();swim.reason='Return to shore before picking up the wheel.';refresh(true);return true;}
   const action:HeroSwimAction|null=e.code==='KeyU'?(swim.active?'tread':'swim'):swim.active&&e.code==='KeyC'?'dive':swim.active&&e.code==='Space'?'surface':swim.active&&(e.code==='KeyE'||e.code==='KeyR')?'exit':null;
   if(!action)return false;if(!swim.active&&!swim.canEnter(core.current))return false;e.preventDefault();command(action);return true;
  },
  clear(){swim.clear();elapsed=0;refresh(true);},reset(){swim.reset();handoffRejected=false;elapsed=0;refresh(true);},
  snapshot(){return{...swim.snapshot(),entryCount:navigation.entries.length,handoffRejected};},
  dispose(){if(disposed)return;disposed=true;panel.remove();view.dispose();}
 };
}
