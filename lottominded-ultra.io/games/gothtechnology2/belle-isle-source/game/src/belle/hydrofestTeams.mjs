// Fictional teams; stable identity is keyed to boat ID, never grid position.
export const HYDRO_TEAMS=Object.freeze([
 {id:'blue-flame',number:8,name:'Blue Flame',color:0x20a2e8,hue:210},
 {id:'motor-city',number:21,name:'Motor City Thunder',color:0xe9b62c,hue:45},
 {id:'crimson',number:33,name:'Crimson River',color:0xd7443e,hue:3},
 {id:'emerald',number:44,name:'Emerald Current',color:0x28ad78,hue:151},
 {id:'violet',number:62,name:'Violet Velocity',color:0xa65cde,hue:277},
 {id:'silver',number:91,name:'Silver Arrow',color:0xc4d1e2,hue:190}
].map(Object.freeze));
export function hydroTeam(id,playerTeam='blue-flame'){
 const player=HYDRO_TEAMS.find(t=>t.id===playerTeam);if(!player)throw RangeError('Unknown player team');
 if(id==='player')return player;
 const match=/^rival-([1-5])$/.exec(id);if(!match)throw RangeError('Unknown boat ID');
 return HYDRO_TEAMS.filter(t=>t!==player)[Number(match[1])-1];
}
// Rotate the blue-flame chroma to a team's hue. Preserve alpha, neutral logos,
// texture shading and non-blue details. No geometry or normal map is altered.
export function recolorHydroPixels(input,teamId){
 const team=HYDRO_TEAMS.find(t=>t.id===teamId);if(!team||!(input instanceof Uint8ClampedArray)||input.length%4)throw RangeError('Invalid livery image');
 const out=new Uint8ClampedArray(input);if(teamId==='blue-flame')return out;
 for(let i=0;i<input.length;i+=4){
  const r=input[i]/255,g=input[i+1]/255,b=input[i+2]/255,hi=Math.max(r,g,b),lo=Math.min(r,g,b),chroma=hi-lo;
  if(chroma<.09||b<r+.035||b<g+.015)continue;
  const hue=60*((r-g)/chroma+4);if(hue<180||hue>265)continue;
  const h=((hue+team.hue-210)%360+360)%360/60,x=chroma*(1-Math.abs(h%2-1));
  const c=h<1?[chroma,x,0]:h<2?[x,chroma,0]:h<3?[0,chroma,x]:h<4?[0,x,chroma]:h<5?[x,0,chroma]:[chroma,0,x];
  const saturation=teamId==='silver'?.23:1;
  for(let j=0;j<3;j++)out[i+j]=255*(lo+c[j]*saturation+chroma*(1-saturation)*.75);
 }
 return out;
}
