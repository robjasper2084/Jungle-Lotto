// Keep both patrols on their assigned circuits. Only the GT's throttle
// changes. The same traffic speed and spacing limits apply to every mode.
const response={whisper:1.35,engage:2.1,unbridle:3.05};
export function setGTMode(fleet,choice){
 const unit=fleet.find(v=>v.patrol&&v.kind==='dpd-mach-e');
 if(!unit)return;
 const [mode,rating]=choice.split('-');
 unit.driveMode=Object.hasOwn(response,mode)?mode:'engage';
 unit.powerHp=rating==='400'?400:480;
 unit.acceleration=response[unit.driveMode]*unit.powerHp/480;
}
