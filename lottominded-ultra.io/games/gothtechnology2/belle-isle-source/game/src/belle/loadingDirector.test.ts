import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chapterSeconds,loadingStory,stories} from './loadingDirector.ts';
import {narration,reelSound} from './reelScore.ts';

test('Jasper speaks only during the montage, the fish encounter and the final photograph',()=>{
 const cues=['shutter-rush','river-life','last-frame'] as const;
 assert.deepEqual(Object.keys(narration),cues);
 const voice=new Int16Array(Math.round(16.4*24000)).fill(2800);
 let end=0;
 for(const shot of cues){
  const [from,to,at]=narration[shot]!;
  assert.equal(from,end);
  assert.ok(at>=0&&at+to-from<=chapterSeconds(shot));
  const bed=reelSound(shot),mix=reelSound(shot,voice);
  assert.equal(mix.rate,24000);
  for(const channel of ['left','right'] as const){
   const samples=mix[channel],background=bed[channel];
   const start:number=Math.round(at*mix.rate);
   const finish:number=start+Math.round((to-from)*mix.rate);
   assert.equal(samples.length,Math.round((chapterSeconds(shot)+.24)*mix.rate));
   assert.ok(samples.every(x=>Number.isFinite(x)&&Math.abs(x)<=1));
   assert.deepEqual(samples.subarray(0,start),background.subarray(0,start));
   assert.ok(samples.subarray(start,finish).some((x,i)=>Math.abs(x-background[start+i])>.08));
   assert.deepEqual(samples.subarray(finish),background.subarray(finish));
  }
  end=to;
 }
 assert.equal(Math.round(end*24000),voice.length);
});

const story=[
 'bridge-approach','shutter-rush','chrysler','motorcade','first-frame','bridge-convoy',
 'one-wheel','meadow-gate','deer-camera','grove',
 'club-docks','cast-off','jet-ski','speedboat','wake-pack',
 'city','harbor','river-escort','launch-dive','twin-dive','perch-patrol','river-life','river-depths','surface-run','surfacing',
 'race-camera','sprint','onboard','photo-finish',
 'park-bike','lift-off','bridge-flight','fountain-flight','three-wheel','caddy-camera','hydraulics','fountain-turn',
 'fountain-jet','formation','bridge-chase','jetson','glasshouse','island-bank','homebound','last-frame','last-light'
];

test('the first visit follows the race-day route from bridge through dive, race and flight',()=>{
 for(const query of ['','reel=full','opening=pair','opening=live','']){
  const {order}=loadingStory(new URLSearchParams(query));
  assert.deepEqual(order,story);
  assert.equal(new Set(order).size,46);
  assert.equal(order.reduce((seconds,id)=>seconds+chapterSeconds(id),0),301);
  order.reverse(); // A caller cannot change the next visit.
 }
});
test('visits cycle through complete stories with distinct openers and captions',()=>{
 let previous='';
 const openings=[],lines=new Set();
 for(let i=0;i<8;i++){
  const {id,order,titles,rotate}=loadingStory(new URLSearchParams('opening=pair'),previous);
  assert.ok(rotate);
  assert.notEqual(id,previous);
  openings.push(order[0]);
  lines.add(titles[order[0]]?.[1]);
  assert.deepEqual([...order].sort(),[...story].sort());
  assert.deepEqual(order.slice(order.indexOf('harbor'),order.indexOf('surface-run')+1),
   ['harbor','river-escort','launch-dive','twin-dive','perch-patrol','river-life','river-depths','surface-run']);
  assert.deepEqual(order.slice(-3),['homebound','last-frame','last-light']);
  assert.equal(order[1],'shutter-rush');
  assert.equal(order[order.indexOf('surface-run')+1],'surfacing');
  assert.equal(order[order.indexOf('first-frame')-1],'motorcade');
  assert.equal(order[order.indexOf('deer-camera')+1],'grove');
  assert.equal(order[order.indexOf('race-camera')+1],'sprint');
  assert.equal(order[order.indexOf('caddy-camera')+1],'hydraulics');
  for(const camera of ['first-frame','deer-camera','race-camera','caddy-camera','last-frame']){
   assert.ok(!Object.hasOwn(titles,camera),'Leave the viewfinder clear of captions');
  }
  assert.equal(order[order.indexOf('fountain-flight')+1],'three-wheel');
  assert.equal(order[order.indexOf('fountain-jet')+1],'formation');
  assert.equal(order[order.indexOf('formation')+1],'bridge-chase');
  assert.ok(order.includes('chrysler'));
  assert.ok(!order.some(shot=>String(shot)==='cadillac'));
  assert.deepEqual(loadingStory(new URLSearchParams('story='+id)).order,order);
  previous=id;
 }
 assert.deepEqual(openings,['bridge-approach','one-wheel','city','park-bike','bridge-approach','one-wheel','city','park-bike']);
 assert.equal(lines.size,4);
 assert.equal(stories.length,4);
 assert.equal(loadingStory(new URLSearchParams(),'retired-id').order[0],'bridge-approach');
});
test('trailer titles mark the turns in the story and leave the action clear',()=>{
 const {titles}=loadingStory(new URLSearchParams());
 assert.deepEqual(story.filter(id=>Object.hasOwn(titles,id)),[
  'bridge-approach','motorcade','grove','cast-off','harbor','surface-run','photo-finish','bridge-flight','three-wheel','homebound','last-light'
 ]);
 assert.equal(titles['last-light']?.[1],'Belle Isle');
});
test('short and preserve previews retain their requested first shot',()=>{
 const loadingPlaylist=(query:URLSearchParams)=>loadingStory(query,'race-day').order;
 assert.deepEqual(loadingPlaylist(new URLSearchParams('reel=short')),['bridge-approach']);
 assert.deepEqual(loadingPlaylist(new URLSearchParams('loading=preserve&reel=short')),['grove']);
 assert.deepEqual(loadingPlaylist(new URLSearchParams('loading=preserve')),['grove',...story.filter(id=>id!=='grove')]);
});
