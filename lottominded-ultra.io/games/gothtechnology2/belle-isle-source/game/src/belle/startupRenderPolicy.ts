/** Reduce competing WebGL work ONLY while a genuine ready island remains
 * behind the chooser or a painted, paused flyover on a software renderer. No fake
 * frames, input, GPU completion, loading state, or pause during active riding. */
export function pauseSoftwareStartupScene(
 software:boolean,firstFrameReady:boolean,activeRide:boolean,pickerOpen:boolean,vrActive:boolean,pausedViewPainted:boolean
):boolean{
 return software&&firstFrameReady&&!activeRide&&!vrActive&&(pickerOpen||pausedViewPainted);
}
