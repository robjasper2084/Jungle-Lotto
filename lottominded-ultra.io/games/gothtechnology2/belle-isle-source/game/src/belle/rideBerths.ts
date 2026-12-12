import {BOAT_CLUB,CLUB_BERTHS,clubWorld} from './boatClubPlan.ts';

// Inside the east pier, between the hydroplane and the floating sub dock.
// Angle the bow into the open fairway to clear the two moored submarines.
export const JET_SKI_BERTH={...clubWorld(19.8,29),heading:BOAT_CLUB.heading-.53};
export const RIDE_BERTHS={...CLUB_BERTHS,jetski:JET_SKI_BERTH};
