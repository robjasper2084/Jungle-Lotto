// Championship uses the original qualifying/heat/final state machine. The
// map-fitted preview cannot reproduce the real 130 mph qualification pace.
// Retain the historical-inspired default in HydrofestWeekend; explicitly
// select a simulation-only threshold for this uncalibrated playable course.
import {HydrofestWeekend} from './hydrofestRace.mjs';
import {HydrofestPreviewRace} from './hydrofestPreviewRace.mjs';
export const PREVIEW_WEEKEND_RULES=Object.freeze({minQualifyingMph:100,preliminaryRounds:4,heatLaps:3,finalLaps:5,finalSize:6,gateCount:8,courseMiles:2.72,greenAtMs:10000,timeLimitMs:900000});
export class HydrofestPreviewWeekend{
 #weekend;#race;#options;#settled=false;#eliminated=false;#startingGrid=null;#completedSession=null;
 constructor(options={}){
  const opponents=options.opponents??5;
  if(!Number.isInteger(opponents)||opponents<1||opponents>5)throw RangeError('Invalid championship field');
  this.#options={...options,opponents,wakeDrill:false};
  const ids=['player',...Array.from({length:opponents},(_,i)=>'rival-'+(i+1))];
  this.#weekend=new HydrofestWeekend(ids,PREVIEW_WEEKEND_RULES);this.#begin();
 }
 #begin(){
  const state=this.#weekend.snapshot(),session=this.#weekend.begin();
  const grid=session.snapshot().boats.map(b=>b.id);
  if(state.phase==='final')this.#startingGrid=grid.slice();
  this.#race=new HydrofestPreviewRace({...this.#options,laps:3,session});this.#settled=false;
 }
 get race(){return this.#race;}
 get course(){return this.#race.course;}
 get wakes(){return this.#race.wakes;}
 get paused(){return this.#race.paused;}
 setPaused(value){if(!this.#settled)this.#race.setPaused(value);}
 #settle(){
  const s=this.#race.snapshot();if(this.#settled||s.session.state==='open')return;
  this.#completedSession={mode:s.session.mode,round:this.#weekend.snapshot().round,state:s.session.state};
  const next=this.#weekend.settle();this.#settled=true;
  if(s.session.mode==='qualifying'&&s.session.state==='closed')this.#eliminated=!s.results.some(r=>r.id==='player'&&r.eligible)||next.phase==='insufficient-field';
  if(next.phase==='final'&&!next.finalSeeds.includes('player'))this.#eliminated=true;
 }
 get canNext(){return this.#settled&&!this.#eliminated&&['qualifying','heat','final'].includes(this.#weekend.snapshot().phase);}
 next(){if(!this.canNext)throw Error('No next championship session');this.#begin();return this.snapshot();}
 snapshot(){const s=this.#race.snapshot(),w=this.#weekend.snapshot();return {...s,weekend:{...w,playerEliminated:this.#eliminated,canNext:this.canNext,completedSession:this.#completedSession?{...this.#completedSession}:null,startingGrid:this.#startingGrid?.slice()??null,minQualifyingMph:PREVIEW_WEEKEND_RULES.minQualifyingMph,previewRules:true}};}
 advance(dt,control,autopilot){this.#race.advance(dt,control,autopilot);this.#settle();return this.snapshot();}
 abort(){this.#race.abort();this.#settle();return this.snapshot();}
}
