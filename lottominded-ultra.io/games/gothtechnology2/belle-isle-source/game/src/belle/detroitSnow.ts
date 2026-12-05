/** Session-local visual snow coverage, not measured snow depth or road friction. */
export function advanceSnowCover(cover:number,seconds:number,temperature:number|null,snowReported:boolean):number{
 const previous=Number.isFinite(cover)?Math.max(0,Math.min(1,cover)):0;
 if(temperature===null||!Number.isFinite(temperature)||!Number.isFinite(seconds))return previous;
 const dt=Math.max(0,Math.min(.1,seconds));
 if(temperature>1)return previous*Math.exp(-Math.LN2*dt*Math.min(8,(temperature-1)/3)/900);
 if(snowReported&&temperature<=1)return 1-(1-previous)*Math.exp(-Math.LN2*dt/600);
 return previous;
}
