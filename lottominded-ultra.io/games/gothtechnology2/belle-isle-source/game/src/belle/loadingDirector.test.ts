import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chapterSeconds,loadingStory,stories} from './loadingDirector.ts';

const story=[
 'bridge-approach','first-frame','chrysler','motorcade','bridge-convoy',
 'one-wheel','meadow-gate','deer-camera','grove',
 'club-docks','cast-off','jet-ski','speedboat','wake-pack',
 'city','harbor','river-escort','launch-dive','twin-dive','perch-patrol','river-depths','surface-run','surfacing',
 'race-camera','sprint','onboard','photo-finish',
 'park-bike','lift-off','bridge-flight','fountain-flight','three-wheel','caddy-camera','hydraulics','fountain-turn',
 'fountain-jet','formation','bridge-chase','jetson','glasshouse','island-bank','homebound','last-frame','last-light'
];

test('the first visit follows the race-day route from bridge through dive, race and flight',()=>{
 for(const query of ['','reel=full','opening=pair','opening=live','']){
  const {order}=loadingStory(new URLSearchParams(query));
  assert.deepEqual(order,story);
  assert.equal(new Set(order).size,44);
  assert.equal(order.reduce((seconds,id)=>seconds+chapterSeconds(id),0),278);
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
   ['harbor','river-escort','launch-dive','twin-dive','perch-patrol','river-depths','surface-run']);
  assert.deepEqual(order.slice(-3),['homebound','last-frame','last-light']);
  assert.equal(order[order.indexOf('surface-run')+1],'surfacing');
  assert.equal(order[order.indexOf('first-frame')-1],'bridge-approach');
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
