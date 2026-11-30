export const kidsComplex={x:1475,z:777,floor:2.04,towerOffsets:[-3,3],deck:2.05,slideLength:6.8};
export const playscapeSign={x:1431.5,z:810};
export const playscapePavilion={x:1431,z:800};
export function kidsRowSolids(){
  const boxes:{site:string;min:number[];max:number[]}[]=[];
  function box(x:number,z:number,w:number,d:number,lo:number,hi:number){
    boxes.push({site:'107202881',min:[x-w/2,lo,z-d/2],max:[x+w/2,hi,z+d/2]});
  }
  const {x,z,floor,deck,towerOffsets,slideLength}=kidsComplex;
  for(const t of towerOffsets){
    box(x+t,z,2.7,2.7,floor+deck-.14,floor+deck+1.07);
    for(const dx of [-1.2,1.2])for(const dz of [-1.2,1.2])box(x+t+dx,z+dz,.15,.15,floor,floor+5.1);
    box(x+t,z,3.75,3.75,floor+4.8,floor+6.05);
  }
  box(x,z,3.8,1.45,floor+deck-.22,floor+deck+.93);
  for(let i=0;i<7;i++){
    const t=(i+.5)/7;
    const y=floor+.24+(deck-.24)*(1-t*t*(3-2*t));
    box(x+3+.8*Math.sin(t*Math.PI),z+1.2+t*slideLength,1.2,slideLength/7,y-.27,y+.28);
    box(x-3,z+1.1+t*2.8,2.05,.48,floor,floor+deck*(1-t)+.25);
  }
  for(const dx of [-2.45,2.45])for(const dz of [-1.8,1.8])box(playscapePavilion.x+dx,playscapePavilion.z+dz,.31,.31,floor,floor+2.95);
  box(playscapePavilion.x,playscapePavilion.z,5.7,4.8,floor+2.85,floor+4.35);
  for(const dx of [-1.55,1.55])box(playscapeSign.x+dx,playscapeSign.z,.13,.13,floor,floor+2.35);
  box(playscapeSign.x,playscapeSign.z,3.1,.14,floor+1,floor+2.1);
  return boxes;
}
