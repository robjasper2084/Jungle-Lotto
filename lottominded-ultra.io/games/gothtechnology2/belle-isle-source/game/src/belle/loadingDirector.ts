// Each cut follows the photographer through the same complete shoots.
// Keep the viewfinder, the action it captures and the resulting photo together.
const crossing=['bridge-approach','chrysler','motorcade','first-frame','bridge-convoy'] as const;
const preserve=['one-wheel','meadow-gate','deer-camera','grove'] as const;
const waterfront=['pier-call','club-docks','harbor','cast-off','jet-ski','speedboat','wake-pack','bridge-chase'] as const;
const dive=['river-escort','launch-dive','twin-dive','river-depths','perch-patrol','river-life','surface-run','surfacing'] as const;
const race=['starting-line','race-camera','sprint','onboard','tower-run','photo-finish','skyward'] as const;
const flight=['lift-off','bridge-flight','jetson','glasshouse','island-bank','last-light'] as const;
const fountain=['fountain-flight','three-wheel','caddy-camera','hydraulics','fountain-turn','fountain-jet','formation'] as const;
const dusk=['homebound','golden-hour','rendezvous','last-frame','night-crossing','bridge-lights'] as const;
const river=[...waterfront,...dive,...race] as const;
const afternoon=['park-bike',...flight,...fountain,...dusk] as const;
const raceDay=[...crossing,...preserve,'city',...river,...afternoon] as const;
export type Shot=typeof raceDay[number]|'shutter-rush';
// Establish the assignment, preview the day, then follow it through to nightfall.
function cut(shots:readonly Shot[]):Shot[]{return [shots[0],'shutter-rush',...shots.slice(1)];}
const locationChanges=new Set<Shot>([crossing[0],preserve[0],'city','park-bike','launch-dive','homebound','night-crossing']);
export function changesLocation(shot:Shot){return locationChanges.has(shot);}
const transitions=new Set<Shot>(['meadow-gate','club-docks','park-bike','fountain-jet','pier-call','starting-line','skyward','rendezvous']);
const sixSecondShots=new Set<Shot>([
 'first-frame','motorcade','bridge-convoy','deer-camera','cast-off','wake-pack',
 'river-escort','twin-dive','river-depths','surfacing','race-camera','photo-finish',
 'caddy-camera','hydraulics','fountain-turn','island-bank','homebound','last-frame','night-crossing'
]);
export function chapterSeconds(shot:Shot){
 if(shot==='shutter-rush')return 9;
 if(shot==='river-life')return 14;
 if(shot==='tower-run'||shot==='golden-hour')return 5;
 return transitions.has(shot)?4:sixSecondShots.has(shot)?6:7;
}

type Cards=Partial<Record<Shot,[place:string,line:string]>>;
type Story={id:string;cut:readonly Shot[];titles:Cards};
const endCard:Cards={'bridge-lights':['Swoop   /   Explorer','Belle Isle']};
export const stories:readonly Story[]=[
 {
  id:'race-day',cut:cut(raceDay),
  titles:{
   'bridge-approach':['Race Day · MacArthur Bridge','I came for one shot.'],
   motorcade:['On assignment','Two pilots and a boat in one frame.'],
   grove:['Nature Preserve','The fawn was a bonus.'],
   'pier-call':['Detroit River','My ride was at the docks.'],
   'cast-off':['Detroit Boat Club','We had an hour before the start.'],
   'launch-dive':['Under the course','I took the camera down.'],
   'surface-run':['Back to daylight','Then I heard the engines.'],
   'photo-finish':['Hydrofest','They split just past the finish.'],
   'bridge-flight':['Above Belle Isle','I followed them inland.'],
   'three-wheel':['Scott Fountain','Even the Cadillac got airborne.'],
   homebound:['MacArthur Bridge','One more pass before dark.'],
   ...endCard
  }
 },{
  id:'wild-tracks',cut:cut([...preserve,...crossing,'city',...river,...afternoon]),
  titles:{
   'one-wheel':['Wild Tracks · Belle Isle','I came looking for a white buck.'],
   grove:['At the meadow gate','He had company.'],
   'bridge-approach':['MacArthur Bridge','A different herd was coming.'],
   'cast-off':['Detroit Boat Club','I followed them to the river.'],
   'launch-dive':['Below the docks','What would I find down there?'],
   'perch-patrol':['On the riverbed','A perch swam right up to the lens.'],
   surfacing:['Detroit River','Two pilots led me back to the race.'],
   'park-bike':['On the island','Time to follow the pilots.'],
   'three-wheel':['Scott Fountain','Even the cars could fly.'],
   homebound:['Last light','I waited for them at the water.'],
   ...endCard
  }
 },{
  id:'below-detroit',cut:cut(['city',...crossing,...preserve,...river,...afternoon]),
  titles:{
   city:['Below Detroit · The river','I wanted to film beneath the race.'],
   'bridge-approach':['MacArthur Bridge','The crew was crossing over.'],
   grove:['Nature Preserve','One last shot on dry land.'],
   harbor:['Detroit Boat Club','The crew handed me a dive camera.'],
   'perch-patrol':['Under the racecourse','My first subject found me.'],
   surfacing:['MacArthur Bridge','I followed the wakes back.'],
   'photo-finish':['Hydrofest','That was the view from the water.'],
   'lift-off':['Over Belle Isle','Now for the view from above.'],
   homebound:['Detroit River','I saved one frame for the crew.'],
   ...endCard
  }
 },{
  id:'sky-circuit',cut:cut(['park-bike',...crossing,...preserve,'city',...river,...flight,...fountain,...dusk]),
  titles:{
   'park-bike':['Sky Circuit · Belle Isle','I was filming the island pilots.'],
   'bridge-approach':['MacArthur Bridge','I raced ahead to set up.'],
   'one-wheel':['On the island','A detour while the pilots refueled.'],
   'cast-off':['Detroit Boat Club','The chase boat took me out.'],
   'launch-dive':['Aboard the Sea Creature','Could I film them from below?'],
   'photo-finish':['Hydrofest','I wanted a closer look.'],
   'fountain-flight':['Scott Fountain','A flash of red caught my eye.'],
   formation:['Over the island','I called for one last flyby.'],
   homebound:['The final pass','This time I knew where to stand.'],
   ...endCard
  }
 }
];

export function loadingStory(query:URLSearchParams,previous=''){
 const pinned=stories.find(story=>story.id===query.get('story'));
 const preserveFirst=query.get('loading')==='preserve',short=query.get('reel')==='short';
 const rotate=!pinned&&!preserveFirst&&!short;
 const next=(stories.findIndex(story=>story.id===previous)+1)%stories.length;
 const story=rotate?stories[next]:pinned??stories[0];
 const order:Shot[]=preserveFirst?['grove',...story.cut.filter(id=>id!=='grove')]:[...story.cut];
 return {id:story.id,titles:story.titles,order:short?order.slice(0,1):order,rotate};
}
