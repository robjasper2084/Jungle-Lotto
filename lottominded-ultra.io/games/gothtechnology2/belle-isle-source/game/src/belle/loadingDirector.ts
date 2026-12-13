// Keep each journey continuous within a story, especially the dive and takeoff.
const preserve=['one-wheel','meadow-gate','grove'] as const;
const boats=['club-docks','jet-ski','speedboat'] as const;
const dive=['city','harbor','launch-dive','perch-patrol','surface-run'] as const;
const race=['sprint','onboard'] as const;
const bike=['park-bike','lift-off','bridge-flight','fountain-flight','three-wheel'] as const;
const jet=['fountain-jet','formation','bridge-chase','jetson','glasshouse','last-light'] as const;
const raceDay=['bridge-approach','chrysler',...preserve,...boats,...dive,...race,...bike,...jet] as const;
export type Shot=typeof raceDay[number];
const transitions=new Set<Shot>(['meadow-gate','club-docks','park-bike','fountain-jet']);
export function chapterSeconds(shot:Shot){return transitions.has(shot)?4:7;}

type Cards=Partial<Record<Shot,[place:string,line:string]>>;
type Story={id:string;cut:readonly Shot[];titles:Cards};
const endCard:Cards={'last-light':['Swoop   /   Explorer','Belle Isle']};
export const stories:readonly Story[]=[
 {
  id:'race-day',cut:raceDay,
  titles:{
   'bridge-approach':['Race Day · MacArthur Bridge','We came for Hydrofest.'],
   grove:['Nature Preserve · Morning','The race was hours away.'],
   'jet-ski':['Detroit River','So we took the long way.'],
   'launch-dive':['Aboard the Seabreacher','How deep could we go?'],
   'surface-run':['Back on the river','Just in time for the race.'],
   'lift-off':['After the finish','One last ride before dark.'],
   ...endCard
  }
 },{
  id:'wild-tracks',cut:[...preserve,...dive,...boats,...race,'bridge-approach','chrysler',...bike,...jet],
  titles:{
   'one-wheel':['Wild Tracks · Belle Isle','We followed a trail of hoofprints.'],
   grove:['At the meadow gate','There was the white buck.'],
   city:['Detroit River','What lived below the waves?'],
   'perch-patrol':['Over the riverbed','A flash of gold gave it away.'],
   'jet-ski':['Back at the docks','We followed a different trail.'],
   sprint:['Hydrofest','It led straight to the race.'],
   'bridge-flight':['Above MacArthur Bridge','Every wake left a trail.'],
   ...endCard
  }
 },{
  id:'below-detroit',cut:[...dive,...boats,'bridge-approach',...race,'chrysler',...preserve,...bike,...jet],
  titles:{
   city:['Below Detroit · The river','We watched the skyline disappear.'],
   'launch-dive':['Seabreacher · First dive','Down we went.'],
   'perch-patrol':['Below the boats','A perch kept us company.'],
   'surface-run':['On the way up','Daylight broke through.'],
   sprint:['Hydrofest','Above us, the race was on.'],
   grove:['The preserve','The engines faded behind us.'],
   'lift-off':['Before sunset','One more view of Detroit.'],
   ...endCard
  }
 },{
  id:'sky-circuit',cut:[...bike,'bridge-approach',...race,...boats,...dive,'chrysler',...preserve,...jet],
  titles:{
   'park-bike':['Sky Circuit · Belle Isle','We had a race to find.'],
   'bridge-flight':['Over the river','We spotted a wake.'],
   sprint:['Detroit Hydrofest','There was our racer.'],
   'jet-ski':['Off the docks','Could we keep up?'],
   'launch-dive':['Seabreacher','We tried a shortcut.'],
   grove:['The long way back','A quiet stop before takeoff.'],
   jetson:['Jetson ONE','We flew home over the river.'],
   ...endCard
  }
 }
];

export function loadingStory(query:URLSearchParams,previous='',tablet=false){
 const pinned=stories.find(story=>story.id===query.get('story'));
 const preserveFirst=query.get('loading')==='preserve',short=query.get('reel')==='short';
 const rotate=!pinned&&!preserveFirst&&!short;
 const next=(stories.findIndex(story=>story.id===previous)+1)%stories.length;
 const story=rotate?stories[next]:pinned??stories[0];
 const order:Shot[]=preserveFirst?['grove',...story.cut.filter(id=>id!=='grove')]:[...story.cut];
 // Keep selected stories and full reels intact. The automatic iPad opening
 // uses the first two chapters before yielding the device to graphics setup.
 const automaticTabletReel=tablet&&rotate&&!query.has('reel');
 return {id:story.id,titles:story.titles,order:short?order.slice(0,1):automaticTabletReel?order.slice(0,2):order,rotate};
}
