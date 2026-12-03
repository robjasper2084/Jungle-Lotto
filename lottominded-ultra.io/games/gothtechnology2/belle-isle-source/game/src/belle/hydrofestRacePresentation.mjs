// Race control uses simulation state, not a wall-clock recording or fabricated results.
export class HydrofestCallouts{
 #previous=null;#lastPositionMs=-Infinity;#current=null;
 reset(){this.#previous=null;this.#lastPositionMs=-Infinity;this.#current=null;}
 get current(){return this.#current;}
 update(s){
  const session=s.session,p=s.player,old=this.#previous,clock=session.clockMs;
  if(session.state==='open'&&(s.paused||clock===0))return null;
  const next={clock,state:session.state,countdown:session.countdownMs,lap:p.laps,status:p.status,penalty:p.extraLaps,position:p.position};
  this.#previous=next;
  let kind=null,message='',urgent=false;
  if(session.state==='aborted'&&old?.state!=='aborted'){kind='red';message='Red flag. The race has been stopped.';urgent=true;}
  else if(session.state==='closed'&&old?.state!=='closed'){
   const winner=s.results?.find(r=>r.position===1&&r.status==='finished');
   kind='finish';message=session.mode==='qualifying'?'Qualifying complete. Check the official qualification results.':session.mode==='final'?(winner?(winner.id==='player'?'Checkered flag. You are the champion!':'Checkered flag. '+winner.id.replace('rival-','Boat ')+' wins the championship.'):'Checkered flag. No classified champion.'):winner?(winner.id==='player'?'Checkered flag. You win this heat!':'Checkered flag. '+winner.id.replace('rival-','Boat ')+' wins this heat.'):'Checkered flag. No classified winner.';urgent=true;
  }else if(session.state!=='open')return null;
  else if(['dnf','dns','dsq'].includes(p.status)&&old?.status!==p.status){kind='retired';message='Race control: player boat has retired or been disqualified.';urgent=true;}
  else if(p.extraLaps>(old?.penalty??0)){kind='penalty';message='Early start penalty. Complete the extra lap.';urgent=true;}
  else if(session.countdownMs===0&&(!old||old.countdown>0)){kind='green';message='Green flag! The hydroplanes are racing.';urgent=true;}
  else if(session.countdownMs>0&&session.countdownMs<=5000&&(!old||old.countdown>5000)){kind='countdown';message='Five seconds or less to the flying start.';}
  else if(p.status==='finished'&&old?.status!=='finished'){kind='player-finish';message='Player boat finished. Awaiting official classification.';urgent=true;}
  else if(p.laps>(old?.lap??0)){kind='lap';message='Lap '+p.laps+' complete. '+Math.max(0,session.targetLaps+p.extraLaps-p.laps)+' laps remaining.';}
  else if(old&&p.status==='active'&&p.position!==old.position&&clock-this.#lastPositionMs>=8000){kind='position';message=p.position===1?'Player boat moves into the lead.':'Player boat is now in position '+p.position+'.';this.#lastPositionMs=clock;}
  if(!kind)return null;
  this.#current=Object.freeze({kind,message,urgent,clockMs:clock});return this.#current;
 }
}
const soundClamp=(x,lo,hi)=>Math.min(hi,Math.max(lo,Number.isFinite(x)?x:0));
export function hydrofestSoundFrame(s,sites=[]){
 const running=!s.paused&&s.session.state==='open';
 const engines=s.boats.slice(0,6).map((boat,i)=>{
  const p=boat.pose,active=running&&!boat.retired&&['waiting','active'].includes(s.session.boats[i]?.status);
  const spool=soundClamp(p.spool,0,1),speed=soundClamp(p.speedMps,0,110);
  return {x:p.x,y:p.y+.7,z:p.z,frequency:95+spool*465,whine:310+spool*1200,gain:active?(.006+.038*spool+.016*speed/110):0};
 });
 const crowd=sites.filter(x=>x.kind==='stand').slice(0,4).map(site=>({x:site.x,y:2.5,z:site.z,gain:running?.028:0}));
 return {running,engines,crowd};
}
