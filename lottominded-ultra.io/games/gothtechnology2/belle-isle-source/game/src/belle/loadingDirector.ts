// Each cut follows the photographer through the same complete shoots.
// Keep the viewfinder, the action it captures and the resulting photo together.
const crossing=['bridge-approach','chrysler','motorcade','first-frame','bridge-convoy'] as const;
const preserve=['one-wheel','meadow-gate','deer-camera','grove'] as const;
const boats=['club-docks','cast-off','jet-ski','speedboat','wake-pack'] as const;
const dive=['city','harbor','river-escort','launch-dive','twin-dive','perch-patrol','river-life','river-depths','surface-run','surfacing'] as const;
const race=['race-camera','sprint','onboard','photo-finish'] as const;
const bike=['park-bike','lift-off','bridge-flight','fountain-flight','three-wheel','caddy-camera','hydraulics','fountain-turn'] as const;
const jet=['fountain-jet','formation','bridge-chase','jetson','glasshouse','island-bank','homebound','last-frame','last-light'] as const;
const raceDay=[...crossing,...preserve,...boats,...dive,...race,...bike,...jet] as const;
export type Shot=typeof raceDay[number]|'shutter-rush';
// Give each route its own establishing shot before the preview of the day's action.
function cut(shots:readonly Shot[]):Shot[]{return [shots[0],'shutter-rush',...shots.slice(1)];}
const locationChanges=new Set<Shot>([crossing[0],preserve[0],boats[0],dive[0],race[0],bike[0],jet[0]]);
export function changesLocation(shot:Shot){return locationChanges.has(shot);}
const transitions=new Set<Shot>(['meadow-gate','club-docks','park-bike','fountain-jet']);
const sixSecondShots=new Set<Shot>([
 'first-frame','motorcade','bridge-convoy','deer-camera','cast-off','wake-pack',
 'river-escort','twin-dive','river-depths','surfacing','race-camera','photo-finish',
 'caddy-camera','hydraulics','fountain-turn','island-bank','homebound','last-frame'
]);
export function chapterSeconds(shot:Shot){
 if(shot==='shutter-rush')return 9;
 if(shot==='river-life')return 14;
 return transitions.has(shot)?4:sixSecondShots.has(shot)?6:7;
}

type Cards=Partial<Record<Shot,[place:string,line:string]>>;
type Story={id:string;cut:readonly Shot[];titles:Cards};
const endCard:Cards={'last-light':['Swoop   /   Explorer','Belle Isle']};
export const stories:readonly Story[]=[
 {
  id:'race-day',cut:cut(raceDay),
  titles:{
   'bridge-approach':['Race Day · MacArthur Bridge','I came to photograph Hydrofest.'],
   motorcade:['On the bridge','I heard them before I saw them.'],
   grove:['Nature Preserve','I almost missed the fawn.'],
   'cast-off':['Detroit Boat Club','Then I heard the engines.'],
   harbor:['Aboard the Sea Creature','The sub crew had a spare seat.'],
   'surface-run':['Back to daylight','Just in time for the start.'],
   'photo-finish':['Hydrofest','I had to replay the finish.'],
   'bridge-flight':['After the race','The pilots had one more run.'],
   'three-wheel':['Scott Fountain','I waited for the wheels to lift.'],
   homebound:['Back at the bridge','One chance to get them all.'],
   ...endCard
  }
 },{
  id:'wild-tracks',cut:cut([...preserve,...crossing,...boats,...dive,...race,...bike,...jet]),
  titles:{
   'one-wheel':['Wild Tracks · Belle Isle','I came looking for a white buck.'],
   grove:['At the meadow gate','He had company.'],
   'bridge-approach':['MacArthur Bridge','A different herd was coming.'],
   'cast-off':['Detroit Boat Club','I followed them to the river.'],
   harbor:['Below the docks','What would I find down there?'],
   'perch-patrol':['On the riverbed','A perch swam right up to the lens.'],
   surfacing:['Detroit River','Two pilots led me back to the race.'],
   'park-bike':['On the island','Time to follow the pilots.'],
   'three-wheel':['Scott Fountain','Even the cars could fly.'],
   homebound:['Last light','I waited for them at the water.'],
   ...endCard
  }
 },{
  id:'below-detroit',cut:cut([...dive,...boats,...race,...crossing,...preserve,...bike,...jet]),
  titles:{
   city:['Below Detroit · The river','I wanted a view from below the boats.'],
   harbor:['Sea Creature · First dive','The crew handed me a dive camera.'],
   'perch-patrol':['Under the racecourse','My first subject found me.'],
   surfacing:['MacArthur Bridge','I followed the wakes back.'],
   'wake-pack':['Along the course','I switched to video.'],
   'photo-finish':['Hydrofest','I still needed the drivers.'],
   'bridge-approach':['On the bridge','I caught them on the bridge.'],
   grove:['Nature Preserve','A quiet minute between shoots.'],
   'lift-off':['Over Belle Isle','Now for the view from above.'],
   homebound:['Detroit River','I saved one frame for the crew.'],
   ...endCard
  }
 },{
  id:'sky-circuit',cut:cut([...bike,...crossing,...race,...boats,...dive,...preserve,...jet]),
  titles:{
   'park-bike':['Sky Circuit · Belle Isle','I was filming the island pilots.'],
   'fountain-flight':['Scott Fountain','A flash of red caught my eye.'],
   'bridge-approach':['MacArthur Bridge','I raced ahead to set up.'],
   'bridge-convoy':['Along the river','The pilots had picked up a tail.'],
   'photo-finish':['Hydrofest','I wanted a closer look.'],
   'cast-off':['Detroit Boat Club','The chase boat took me out.'],
   'launch-dive':['Aboard the Sea Creature','Could I film them from below?'],
   'one-wheel':['Back on land','A detour while the pilots refueled.'],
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
