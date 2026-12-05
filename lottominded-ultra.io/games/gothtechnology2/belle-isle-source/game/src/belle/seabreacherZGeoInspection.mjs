// Read-only, source-derived camera for inspecting surveyed floor geometry.
// This is a visual diagnostic. It never authorizes a vessel or real navigation.
import {validateReviewGrid,surveyCellDepth} from './seabreacherZGeography.mjs';
export function chooseSurveyInspection(pack,mask){
 const {cols,rows,cellSize:s,originX:x,originZ:z}=validateReviewGrid(pack);
 if(typeof mask?.isCovered!=='function'||cols<3||rows<3)return null;
 let best=null;
 for(let row=1;row<rows-1;row++)for(let col=1;col<cols-1;col++){
  const ids=[];let min=Infinity,max=0,valid=true;
  for(let dr=-1;dr<=1;dr++)for(let dc=-1;dc<=1;dc++){
   const i=(row+dr)*cols+col+dc,d=mask.isCovered(i)?surveyCellDepth(pack.cells[i]):null;
   if(d===null||d<2){valid=false;continue;}
   ids.push(i);min=Math.min(min,d);max=Math.max(max,d);
  }
  if(!valid||ids.length!==9)continue;
  const relief=max-min,centreDist=Math.hypot(col+.5-cols/2,row+.5-rows/2);
  if(best&&(relief<best.relief-1e-7||(Math.abs(relief-best.relief)<=1e-7&&centreDist>=best.centreDist)))continue;
  const px=x+(col+.5)*s,pz=z+(row+.5)*s,eyeDepth=Math.min(1.5,min*.35);
  best={cell:row*cols+col,ids,minimumDepth:min,relief,centreDist,
   position:{x:px,y:-eyeDepth,z:pz-s*.65},
   target:{x:px+s*.2,y:-min+.20,z:pz+s*.65}};
 }
 return best?{...best,reviewOnly:true}:null;
}
