/** Calendar for the existing Detroit civil-hour controls. No device location is read. */
export const STAR_TIME_ZONE='America/Detroit';
const DAY=86400000,HOUR=3600000;
const formatter=new Intl.DateTimeFormat('en-CA',{timeZone:STAR_TIME_ZONE,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
function parts(utcMs:number){
 const result:Record<string,string>={};for(const p of formatter.formatToParts(utcMs))result[p.type]=p.value;
 return result;
}
export function validStarDate(value:unknown):value is string{
 if(typeof value!=='string'||!/^(?:20\d{2}|2100)-\d{2}-\d{2}$/.test(value))return false;
 const time=Date.parse(value+'T00:00:00Z');return Number.isFinite(time)&&new Date(time).toISOString().slice(0,10)===value;
}
export function detroitToday(utcMs=Date.now()):string{
 const p=parts(utcMs);return `${p.year}-${p.month}-${p.day}`;
}
export function shiftStarDate(date:string,days:number):string{
 if(!validStarDate(date)||!Number.isInteger(days))throw new RangeError('Invalid star calendar date.');
 return new Date(Date.parse(date+'T00:00:00Z')+days*DAY).toISOString().slice(0,10);
}
function utcOffset(utcMs:number){
 const p=parts(utcMs);
 return Date.UTC(+p.year,+p.month-1,+p.day,+p.hour,+p.minute,+p.second)-Math.floor(utcMs/1000)*1000;
}
type CivilDay={wall:number;start:number;end:number;before:number;after:number;transition:number;localAfter:number};
const cache=new Map<string,CivilDay>();
function civilDay(date:string):CivilDay{
 if(!validStarDate(date))throw new RangeError('Star chart date must be a real date in 2000–2100.');
 const cached=cache.get(date);if(cached)return cached;
 const wall=Date.parse(date+'T00:00:00Z'),before=utcOffset(wall),start=wall-before,after=utcOffset(start+20*HOUR),end=wall+DAY-after;
 let transition=Infinity,localAfter=24;
 if(before!==after){
  // Detroit transitions inside this day. Resolve from the installed IANA rules,
  // once per date, rather than assuming the browser's timezone or a fixed EST.
  let low=start,high=end;while(high-low>1000){const mid=Math.floor((low+high)/2000)*1000;if(utcOffset(mid)===before)low=mid;else high=mid;}
  transition=high;localAfter=Math.max(transition+before-wall,transition+after-wall)/HOUR;
 }
 const day={wall,start,end,before,after,transition,localAfter};if(cache.size>=8)cache.delete(cache.keys().next().value!);cache.set(date,day);return day;
}
/** Repeated autumn hour selects its earlier occurrence; missing spring hour
 * moves forward by the gap, matching Temporal's "compatible" interpretation.
 */
export function detroitCivilToUtc(date:string,hour:number):number{
 if(!Number.isFinite(hour)||hour<0||hour>=24)throw new RangeError('Invalid Detroit hour.');
 const d=civilDay(date),offset=hour>=d.localAfter?d.after:d.before;
 return d.wall+hour*HOUR-offset;
}

/** Validate an optional shared UTC instant, including the repeated autumn hour. */
export function matchesStarInstant(utcMs:unknown,date:string,hour:number):utcMs is number{
 if(typeof utcMs!=='number'||!Number.isFinite(utcMs)||!validStarDate(date)||!Number.isFinite(hour)||hour<0||hour>=24)return false;
 const d=civilDay(date);if(utcMs<d.start||utcMs>=d.end)return false;
 const offset=utcMs>=d.transition?d.after:d.before;
 return Math.abs((utcMs+offset-d.wall)/HOUR-hour)<1e-6;
}

/** Advances a real instant, so accelerated play crosses 23/25-hour days without
 * reversing stars or losing the calendar date. Pausing supplies zero elapsed time.
 */
export class StarCalendar{
 date:string;hour:number;utcMs:number;
 constructor(date:string,hour:number,utcMs?:number){this.date=date;this.hour=hour;this.utcMs=matchesStarInstant(utcMs,date,hour)?utcMs:detroitCivilToUtc(date,hour);this.refresh();}
 set(date:string,hour:number,utcMs?:number){this.date=date;this.hour=hour;this.utcMs=matchesStarInstant(utcMs,date,hour)?utcMs:detroitCivilToUtc(date,hour);this.refresh();}
 tick(seconds:number,settings:{cycle:boolean;dayMinutes:number},running:boolean){
  // Derive elapsed time directly. A modulo difference between rounded civil
  // hours can turn a negative floating-point epsilon into a whole extra day.
  if(running&&settings.cycle&&Number.isFinite(seconds)&&Number.isFinite(settings.dayMinutes)&&settings.dayMinutes>0)this.advance(Math.max(0,Math.min(.1,seconds))*DAY/(settings.dayMinutes*60));
 }
 advance(milliseconds:number){if(Number.isFinite(milliseconds)&&milliseconds!==0){this.utcMs=Math.max(civilDay('2000-01-01').start,Math.min(civilDay('2100-12-31').end-1,this.utcMs+milliseconds));this.refresh();}}
 private refresh(){
  let d=civilDay(this.date);
  while(this.utcMs>=d.end){this.date=shiftStarDate(this.date,1);d=civilDay(this.date);}
  while(this.utcMs<d.start){this.date=shiftStarDate(this.date,-1);d=civilDay(this.date);}
  const offset=this.utcMs>=d.transition?d.after:d.before;this.hour=(this.utcMs+offset-d.wall)/HOUR;
 }
}
