export const chapterSeconds=7;

// The cut is the same on every visit. Uncaptioned shots carry the action
// between title beats without covering the vehicles or wildlife.
const trailer=[
 'bridge-approach','cadillac','one-wheel','grove',
 'harbor','launch-dive','city','perch-patrol','surface-run',
 'jet-ski','speedboat','sprint','onboard',
 'lift-off','jetson','bridge-flight','fountain-flight','glasshouse','last-light'
] as const;
export type Shot=typeof trailer[number];

export const titles:Partial<Record<Shot,[place:string,line:string]>>={
 'bridge-approach':['Detroit, Michigan','MacArthur Bridge'],
 grove:['Nature Preserve','Before the crowds'],
 'launch-dive':['Detroit River','Below the surface'],
 'surface-run':['Belle Isle Boat Club','Back into daylight'],
 sprint:['Detroit Hydrofest','Race day'],
 'lift-off':['Belle Isle','Taking flight'],
 'last-light':['Swoop   /   Explorer','Belle Isle']
};

export function loadingPlaylist(query:URLSearchParams):Shot[]{
 // Keep the direct nature preview and short preview links available.
 const order:Shot[]=query.get('loading')==='preserve'
  ?['grove',...trailer.filter(id=>id!=='grove')]
  :[...trailer];
 return query.get('reel')==='short'?order.slice(0,1):order;
}
