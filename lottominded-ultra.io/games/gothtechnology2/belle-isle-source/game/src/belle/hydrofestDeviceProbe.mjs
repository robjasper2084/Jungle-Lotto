// Physical-browser diagnostic; never fabricates source or device certification.
export class HydrofestDeviceProbe{
 #report;#start=null;#previous=null;#phase='measuring';
 constructor(meta,s){this.#report={scope:'Isolated Hydrofest development preview; not full-game acceptance',meta,initialClockMs:s.session.clockMs,frames:[],passed:false,errors:[]};}
 get phase(){return this.#phase;}
 get report(){return this.#report;}
 frame(now,s){
  if(this.#phase==='done')return;
  if(!Number.isFinite(now)||this.#previous!==null&&now<this.#previous){this.cancel('Invalid RAF clock');return;}
  if(this.#start===null){this.#start=this.#previous=now;return;}
  if(this.#phase==='measuring'){
   this.#report.frames.push(now-this.#previous);this.#previous=now;
   if(now-this.#start>=90000){
    const frames=this.#report.frames,sorted=frames.slice().sort((a,b)=>a-b),wallMs=now-this.#start,p95Ms=sorted[Math.ceil(sorted.length*.95)-1],stallsAbove250Ms=frames.filter(n=>n>250).length,meanFps=frames.length*1000/wallMs;
    this.#report.performance={wallMs,p95Ms,stallsAbove250Ms,meanFps,clockMs:s.session.clockMs,affectedWakeSamples:s.wake?.affectedSamples??0};
    if(p95Ms>50||stallsAbove250Ms!==0||meanFps<30)this.#report.errors.push('Frame-time or 30 FPS target missed');
    if(s.session.clockMs-this.#report.initialClockMs<85000||s.paused||s.boats.some(b=>b.retired)||!s.wake?.affectedSamples)this.#report.errors.push('Race progress, wake interaction or field integrity failed');
    if(this.#report.errors.length){this.#phase='done';return;}
    this.#phase='classification';
   }
  }
  if(this.#phase==='classification'){
   if(s.session.state==='closed'){this.#report.classification=s.results;this.#report.passed=s.results?.length===6&&s.results.every(r=>r.status==='finished')&&/^([a-f0-9]{40})$/.test(this.#report.meta.sourceSha??'')&&!this.#report.meta.software;if(!this.#report.passed)this.#report.errors.push('Classification, exact source or native renderer evidence failed');this.#phase='done';}
   else if(now-this.#start>155000||s.paused||s.session.state==='aborted')this.cancel('Race did not complete after measurement');
  }
 }
 cancel(reason){if(this.#phase==='done')return;this.#report.errors.push(reason);this.#report.passed=false;this.#phase='done';}
}
