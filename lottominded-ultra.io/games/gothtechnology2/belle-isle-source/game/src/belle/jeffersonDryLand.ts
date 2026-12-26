/** Surveyed dry rectangles in map metres, ordered west to east. Each
 * entry is [west X, north Z, south Z]. The next west edge is the east
 * edge. The stepped envelope follows both sides of Jefferson, including
 * the western extension and the ramps at the bridge. Deliberately leave
 * the river channel between this strip and the island untouched.
 *
 * The 48–155 m section meets the exact mainland bank in riverPatch.
 * The eastern end passes NORTH of the island, with water in between.
 * The road buffer and dry-land coverage are verified against the source
 * polygons in detroitRiverLanding.test.ts. */
export const JEFFERSON_DRY:readonly (readonly [number,number,number])[]=[
 [-3545,1890,2060],[-3400,1810,2000],[-3250,1720,1910],[-3100,1630,1830],
 [-2950,1550,1760],[-2800,1460,1690],[-2650,1380,1530],[-2500,1300,1440],
 [-2363,1230,1341],[-2250,1140,1290],[-2100,1060,1210],[-1950,970,1120],
 [-1800,880,1030],[-1650,790,940],[-1500,710,860],[-1350,620,770],
 [-1200,530,680],[-1050,440,600],[-900,360,510],[-750,-20,420],
 [-600,40,330],[-450,90,250],[-300,0,160],[-155,-60,90],
 [-50,-120,205],[48,-200,117],[155,-280,-90],[260,-370,-200],
 [360,-460,-290],[460,-540,-380]
];
export const JEFFERSON_END=600;
