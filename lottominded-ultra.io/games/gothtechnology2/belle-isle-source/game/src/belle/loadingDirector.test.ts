import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chapterSeconds,loadingPlaylist,titles} from './loadingDirector.ts';

const story=[
 'bridge-approach','cadillac','one-wheel','meadow-gate','grove',
 'club-docks','jet-ski','speedboat','city','harbor','launch-dive','perch-patrol','surface-run',
 'sprint','onboard','park-bike','lift-off','bridge-flight','fountain-flight',
 'fountain-jet','jetson','glasshouse','last-light'
];

test('each visit follows the same route from the bridge through the dive, race and flight',()=>{
 for(const query of ['','reel=full','opening=pair','opening=live','']){
  const order=loadingPlaylist(new URLSearchParams(query));
  assert.deepEqual(order,story);
  assert.equal(new Set(order).size,23);
  assert.equal(order.reduce((seconds,id)=>seconds+chapterSeconds(id),0),149);
  order.reverse(); // A caller cannot change the next visit.
 }
});
test('trailer titles mark the turns in the story and leave the action clear',()=>{
 assert.deepEqual(story.filter(id=>Object.hasOwn(titles,id)),[
  'bridge-approach','grove','jet-ski','launch-dive','surface-run','lift-off','last-light'
 ]);
 assert.equal(titles['last-light']?.[1],'Belle Isle');
});
test('short and preserve previews retain their requested first shot',()=>{
 assert.deepEqual(loadingPlaylist(new URLSearchParams('reel=short')),['bridge-approach']);
 assert.deepEqual(loadingPlaylist(new URLSearchParams('loading=preserve&reel=short')),['grove']);
 assert.deepEqual(loadingPlaylist(new URLSearchParams('loading=preserve')),['grove',...story.filter(id=>id!=='grove')]);
});
