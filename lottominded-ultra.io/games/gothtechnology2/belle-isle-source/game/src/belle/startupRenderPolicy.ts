/** Reduce competing WebGL work ONLY while a genuine ready island remains
 * behind the chooser or a painted, paused flyover on a software renderer. No fake
 * frames, input, GPU completion, loading state, or pause during active riding. */
export function pauseSoftwareStartupScene(
 software:boolean,firstFrameReady:boolean,activeRide:boolean,pickerOpen:boolean,vrActive:boolean,pausedViewPainted:boolean
):boolean{
 return software&&firstFrameReady&&!activeRide&&!vrActive&&(pickerOpen||pausedViewPainted);
}

/** Retain the ready title during all asynchronous software selector work.
 * Native rendering, the first ready frame, VR and active rides are unchanged. */
export function holdSoftwareRidePreparation(software:boolean,firstFrameReady:boolean,activeRide:boolean,starting:boolean,vrActive:boolean):boolean{
 return software&&firstFrameReady&&!activeRide&&starting&&!vrActive;
}
