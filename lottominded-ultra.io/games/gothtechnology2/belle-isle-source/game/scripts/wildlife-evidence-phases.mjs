export const BIRD_PHASE_TIMEOUT_MS=45_000;
const phases=Object.freeze({perch:{target:'perched',opposite:'flying'},flight:{target:'flying',opposite:'perched'}});

/** Register this receipt in the report before awaiting the observation. */
export function createBirdPhaseReceipt(phase){
 if(!Object.hasOwn(phases,phase))throw new TypeError('Unknown native bird phase: '+phase);
 return {version:1,phase,timeoutMs:BIRD_PHASE_TIMEOUT_MS,status:'pending',waitingFor:'opposite',
  startedAtMs:null,deadlineAtMs:null,finishedAtMs:null,polls:0,seed:null,initial:null,last:null,
  firstOpposite:null,lastOpposite:null,acquired:null,error:null};
}

function counts(state){
 const birds=state?.birds;
 if(!birds||!['visible','perched','flying'].every(key=>Number.isInteger(birds[key])&&birds[key]>=0)||birds.visible!==birds.perched+birds.flying)
  throw new TypeError('Native bird observation requires consistent visible/perched/flying counts');
 return birds;
}

/** Observe one natural transition through the existing validated waitState.
 * Its single 45-second poll retains the harness's normal cadence and deadline.
 * No scene controls, phase/wing estimates, sleeps, resets or capture retries.
 * For flight only, seed with the immediately preceding successful perch
 * capture's actual `after` snapshot. A mixed phase cannot arm an observation.
 */
export async function observeFreshBirdPhase(receipt,{waitState,seed,now=()=>performance.now()}={}){
 if(!receipt||!Object.hasOwn(phases,receipt.phase)||receipt.status!=='pending'||receipt.startedAtMs!==null)
  throw new TypeError('A fresh registered bird phase receipt is required');
 if(typeof waitState!=='function')throw new TypeError('The existing waitState poll is required');
 const {target,opposite}=phases[receipt.phase];let accepted,observationError;
 const timestamp=()=>{const value=now();if(!Number.isFinite(value))throw new TypeError('Observation clock must be finite');return value;};
 const arm=observation=>{
  const birds=counts(observation.state);
  if(birds.visible>0&&birds[opposite]>0&&birds[target]===0){
   receipt.firstOpposite??=observation;receipt.lastOpposite=observation;receipt.waitingFor='target';
  }
 };
 try{
  receipt.startedAtMs=timestamp();receipt.deadlineAtMs=receipt.startedAtMs+BIRD_PHASE_TIMEOUT_MS;receipt.status='observing';
  if(seed!==undefined){
   if(receipt.phase!=='flight')throw new TypeError('Only flight can use the preceding perch capture as its seed');
   // Registration time is not the seed's original observation time.
   receipt.seed={source:'preceding-capture-after',registeredAtMs:receipt.startedAtMs,state:structuredClone(seed)};arm(receipt.seed);
  }
  const remaining=Math.max(0,receipt.deadlineAtMs-timestamp());
  if(remaining===0)throw new Error('Native bird phase observation deadline elapsed before polling');
  await waitState('First visible native bird '+receipt.phase+' after the opposite phase',state=>{
   if(observationError)throw observationError;
   try{
    const observedAtMs=timestamp(),observation={source:'poll',observedAtMs,state:structuredClone(state)};
    receipt.polls++;receipt.initial??=observation;receipt.last=observation;
    const birds=counts(state);
    // A late callback cannot turn an expired observation into a success.
    if(observedAtMs>=receipt.deadlineAtMs)return false;
    if(receipt.firstOpposite&&birds.visible>0&&birds[target]>0){receipt.acquired=observation;accepted=state;return true;}
    arm(observation);return false;
   }catch(error){observationError=error;throw error;}
  },remaining);
  if(observationError)throw observationError;
  if(!receipt.acquired||accepted===undefined)throw new Error('Bird phase poll ended without observing the natural transition');
  if(timestamp()>=receipt.deadlineAtMs)throw new Error('Native bird phase observation completed after its deadline');
  receipt.status='acquired';return accepted;
 }catch(error){
  receipt.status=timestamp()>=receipt.deadlineAtMs?'timed-out':'failed';receipt.error=String((observationError??error)?.stack??observationError??error);throw observationError??error;
 }finally{receipt.finishedAtMs=timestamp();}
}
