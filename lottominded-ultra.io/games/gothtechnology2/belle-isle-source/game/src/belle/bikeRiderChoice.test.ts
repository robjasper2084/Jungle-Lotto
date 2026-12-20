import test from 'node:test';
import assert from 'node:assert/strict';
import {bikeRider} from './bikeRiderChoice.ts';
import {normalizeRideChoice,startupRideChoice} from './rideChoice.ts';

test('517 defaults to a police officer for current, retired and malformed rider preferences',()=>{
 for(const vehicle of ['patrol-hover','patrol-mustang']){
  for(const value of [undefined,null,'unknown','professional',0,{},['hero']]){
   assert.equal(bikeRider(vehicle,value),'officer');
   assert.deepEqual(normalizeRideChoice({vehicle,bikeRider:value,camera:'fpp'}),{vehicle:'patrol-hover',bikeRider:'officer',camera:'fpp'});
  }
 }
 assert.equal(bikeRider('hoverbike'),'hero');
 assert.equal(normalizeRideChoice({vehicle:'hoverbike',bikeRider:'unknown'}).bikeRider,'hero');
});

test('both bikes accept each rider independently of camera and Jetson pilot',()=>{
 for(const vehicle of ['hoverbike','patrol-hover'])for(const rider of ['officer','hi-vis','hero']){
  const selected={vehicle,bikeRider:rider,camera:'tpp'};
  assert.deepEqual(normalizeRideChoice({...selected,pilot:'professional'}),selected);
 }
 for(const vehicle of ['jetson','corleo','onewheel','patrol','cadillac']){
  assert.equal(normalizeRideChoice({vehicle,bikeRider:'officer'}).bikeRider,undefined);
 }
});

test('a patrol default cannot change the civilian rider on a new visit',()=>{
 const selected={vehicle:'hoverbike',bikeRider:'hi-vis',camera:'fpp'};
 assert.deepEqual(startupRideChoice(selected),selected);
 assert.deepEqual(startupRideChoice({...selected,vehicle:'patrol-hover'}),{vehicle:'hoverbike',camera:'fpp'});
});
