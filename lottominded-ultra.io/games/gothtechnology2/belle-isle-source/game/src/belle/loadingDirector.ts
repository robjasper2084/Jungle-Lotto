// The cut is the same on every visit. Uncaptioned shots carry the action
// between title beats without covering the vehicles or wildlife.
const trailer=[
 // Coming to Belle Isle for Hydrofest, with a morning to spare.
 'bridge-approach','cadillac','one-wheel','meadow-gate','grove',
 // Follow the river to the docked Seabreacher. Stay underwater until the climb.
 'club-docks','jet-ski','speedboat','city','harbor','launch-dive','perch-patrol','surface-run',
 // See the race from shore, then from the cockpit.
 'sprint','onboard',
 // Ride the bike over the bridge and fountain. Follow the Jetson to sunset.
 'park-bike','lift-off','bridge-flight','fountain-flight','fountain-jet','jetson','glasshouse','last-light'
] as const;
export type Shot=typeof trailer[number];
const transitions=new Set<Shot>(['meadow-gate','club-docks','park-bike','fountain-jet']);
export function chapterSeconds(shot:Shot){return transitions.has(shot)?4:7;}

export const titles:Partial<Record<Shot,[place:string,line:string]>>={
 'bridge-approach':['MacArthur Bridge · Detroit','We came for Hydrofest.'],
 grove:['Nature Preserve · Morning','The race was hours away.'],
 'jet-ski':['Detroit River','So we took the long way.'],
 'launch-dive':['Aboard the Seabreacher','How deep could we go?'],
 'surface-run':['Back on the river','Just in time for the race.'],
 'lift-off':['After the finish','One last ride before dark.'],
 'last-light':['Swoop   /   Explorer','Belle Isle']
};

export function loadingPlaylist(query:URLSearchParams):Shot[]{
 // Keep the direct nature preview and short preview links available.
 const order:Shot[]=query.get('loading')==='preserve'
  ?['grove',...trailer.filter(id=>id!=='grove')]
  :[...trailer];
 return query.get('reel')==='short'?order.slice(0,1):order;
}
