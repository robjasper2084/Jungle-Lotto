// DNR Belle Isle General Management Plan: 47 ft fluted shaft, 11 ft at
// its base tapering to 8 ft at its capital. The GLB stores horizontal scale
// baked into three separate nodes, including an off-centre bronze door.
export const livingstone={x:3903.6484,z:-24.88994,baseY:3,capitalY:16.65,baseRadius:11*.3048/2,capitalRadius:8*.3048/2};
export function livingstoneWidthAt(y:number){
  const t=Math.max(0,Math.min(1,(y-livingstone.baseY)/(livingstone.capitalY-livingstone.baseY)));
  return (livingstone.baseRadius*(1-t)+livingstone.capitalRadius*t)/(.84*(1-t)+.706*t);
}
