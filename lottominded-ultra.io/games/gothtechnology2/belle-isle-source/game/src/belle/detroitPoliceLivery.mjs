import {CanvasTexture,SRGBColorSpace} from 'three';

// One atlas per car. Draw the two door elevations separately so the flag and
// the skyline follow the rear fender while all type reads left to right.
export function policeLivery(kind){
 const suv=kind==='dpd-utility',gt=kind==='dpd-mustang';
 const canvas=document.createElement('canvas');
 canvas.width=1024;canvas.height=768;
 const c=canvas.getContext('2d');
 const white='#fafbfe',ink='#071829',gold='#ffcc66',blue='#154eaa';
 c.fillStyle='#fff';c.fillRect(0,0,1024,768);
 function text(label,x,y,w,size,color,stroke=0,italic=true){
  c.save();c.translate(x,y);
  if(c.getTransform().a<0)c.scale(-1,1);
  if(italic)c.transform(1,0,-.23,1,0,0);
  c.font='900 '+size+'px "Arial Black",Arial,sans-serif';c.textAlign='center';
  c.scale(w/c.measureText(label).width,1);
  if(stroke){
   c.lineJoin='round';c.lineWidth=stroke;c.strokeStyle=ink;c.strokeText(label,0,0);
  }
  c.fillStyle=color;c.fillText(label,0,0);c.restore();
 }
 function seal(x,y,s){
  c.save();c.translate(x,y);c.scale(s,s);
  c.beginPath();c.moveTo(-19,-19);c.lineTo(0,-23);c.lineTo(19,-19);
  c.quadraticCurveTo(19,12,0,21);c.quadraticCurveTo(-19,12,-19,-19);
  c.fillStyle=ink;c.fill();c.strokeStyle=gold;c.lineWidth=3;c.stroke();
  c.fillStyle='#62b2e2';c.beginPath();c.arc(0,-1,10,0,Math.PI*2);c.fill();
  text('★',0,5,15,17,white,0,false);text('DETROIT',0,-13,28,7,gold,0,false);c.restore();
 }
 function flag(){
  c.save();c.translate(217,-8);c.scale(.786,1);
  for(let band=0;band<7;band++){
   c.beginPath();
   for(let x=616;x<1016;x+=4){
    const y=92-46*Math.sin((x-616)*.0104)+Math.sin(x*.034)*4;
    c.lineTo(x,y+band*(3+2*(x-616)/400));
   }
   c.strokeStyle=band%2?white:'#c8233a';c.lineWidth=4;c.stroke();
  }
  c.fillStyle=blue;c.beginPath();c.moveTo(671,67);c.quadraticCurveTo(703,49,755,45);
  c.lineTo(750,61);c.quadraticCurveTo(705,65,665,88);c.fill();
  for(let i=0;i<8;i++)for(let j=0;j<3;j++){
   const x=i*9;c.fillStyle=white;c.fillRect(675+x,68-.50*x+.0028*x*x+j*5,2.7,2.7);
  }
  c.restore();
 }
 function skyline(){
  // Riverfront towers and the Renaissance Center cluster.
  const gradient=c.createLinearGradient(0,75,0,202);
  gradient.addColorStop(0,'#07182e');gradient.addColorStop(.6,'#203249');gradient.addColorStop(1,'#638eb4');
  for(let i=0;i<40;i++){
   const x=302+12*i,h=26+(i*31)%50,y=184-h;
   c.fillStyle=gradient;c.fillRect(x,y,14,h);
   c.fillStyle='#a6b4ba';c.fillRect(x,y,1.5,h);
   for(let j=y+4;j<182;j+=7)c.fillRect(x+4,j,5,1);
  }
  for(const [x,w,h]of [[558,17,91],[623,16,94],[590,23,128],[571,18,103],[610,18,105]]){
   c.fillStyle=gradient;c.fillRect(x,184-h,w,h);c.fillStyle='#c2e6ff';
   c.fillRect(x+3,184-h,2,h);c.fillRect(x,186-h,w,2);
   for(let j=192-h;j<184;j+=4)c.fillRect(x+4,j,w-6,.7);
  }
  c.fillStyle='#142a41';c.fillRect(303,183,462,5);
  c.fillStyle='#e9b561';for(let x=305;x<763;x+=7)c.fillRect(x,184,3,1);
 }
 for(const side of [1,-1]){
  c.save();if(side===-1){c.translate(1024,256);c.scale(-1,1);}
  if(gt){
   c.fillStyle='#19212c';c.fillRect(0,0,1024,222);
   c.fillStyle=white;c.beginPath();c.moveTo(310,0);c.lineTo(700,0);c.lineTo(604,202);c.lineTo(309,202);c.fill();
   for(const [y,h,tint] of [[179,9,'#226ede'],[191,3,'#d2b160'],[197,2,white]]){
    c.fillStyle=tint;c.fillRect(0,y,1024,h);
   }
   c.fillStyle='#226ede';c.beginPath();c.moveTo(591,177);c.lineTo(685,27);
   c.lineTo(729,26);c.lineTo(622,177);c.fill();
   for(let i=0;i<3;i++){
    const x=678+23*i;
    c.fillStyle=i===2?'#d19a3e':white;c.beginPath();c.moveTo(x,88);c.lineTo(x+16,88);c.lineTo(x+50,42);c.lineTo(x+34,42);c.fill();
   }
   seal(265,84,1.09);
   text('DETROIT',428,90,186,25,blue);
   text('POLICE',471,149,287,65,ink);
   text('TRAFFIC   /   ENFORCEMENT',459,167,224,12,blue,0,false);
   text('260517',118,83,74,16,white,0,false);
   text('EMERGENCY',846,65,85,12,gold,0,false);
   text('911',846,94,65,31,white,0,false);
  }else if(suv){
   for(const [y,h]of [[77,5],[86,12],[102,5]]){
    c.fillStyle=blue;c.fillRect(14,y,316,h);c.fillRect(692,y,322,h);
   }
   c.fillStyle=white;c.fillRect(311,55,392,77);
   flag();seal(254,55,.65);
   text('DETROIT',415,70,161,25,ink);
   text('POLICE',501,122,367,65,blue);
   text('Integrity  •  Professionalism  •  Commitment',499,144,313,12,ink);
   text('911',916,47,60,29,ink,0,false);
   text('235026',766,32,64,13,ink,0,false);
  }else{
   const body=c.createLinearGradient(0,53,0,205);
   body.addColorStop(0,'#0750bc');
   body.addColorStop(.56,'#135dc9');
   body.addColorStop(1,'#032a72');
   c.fillStyle=body;c.fillRect(0,0,1024,217);
   const fade=c.createLinearGradient(545,0,951,0);
   fade.addColorStop(0,'#08244900');fade.addColorStop(.7,'#101d32');fade.addColorStop(1,ink);
   c.fillStyle=fade;c.fillRect(545,0,479,201);
   skyline();
   c.fillStyle=white;c.beginPath();c.moveTo(0,42);c.lineTo(176,42);
   c.quadraticCurveTo(58,130,42,230);c.lineTo(0,230);c.fill();
   c.beginPath();c.moveTo(1024,9);c.quadraticCurveTo(914,77,888,139);
   c.lineTo(835,218);c.lineTo(1024,218);c.fill();
   seal(242,82,.68);
   text('DETROIT',402,87,150,22,white,3);
   text('POLICE',505,153,423,78,ink,9);
   text('POLICE',502,148,423,78,white,4);
   text('EMERGENCY',843,57,83,12,gold,0,false);
   text('911',843,86,73,35,white,0,false);
  }
  // Recessed stamped door edges, rubber sill and latch pockets.
  c.lineWidth=1.4;c.strokeStyle='rgba(4,14,26,.62)';
  for(const x of gt?[341,615]:[313,524,734]){
   c.beginPath();c.moveTo(x,8);c.quadraticCurveTo(x+7,102,x-3,141);
   c.lineTo(x-(x===734?37:6),186);c.stroke();
  }
  c.fillStyle='#161d25';c.fillRect(0,suv?177:199,1024,52);
  c.fillStyle='#59616a';c.fillRect(0,suv?179:201,1024,2);
  c.restore();
 }
 // Hood insignia, trunk panel, municipal plate. Leave a white texel area
 // in the lower right for solid vertex colors.
 c.fillStyle=ink;c.fillRect(0,520,507,243);
 if(gt){
  for(const x of [95,375]){
   c.fillStyle='#245aab';c.fillRect(x,520,33,242);
   c.fillStyle=gold;c.fillRect(x-6,520,3,242);
  }
 }
 seal(252,581,2);
 text('DETROIT',253,665,218,43,white);
 text('POLICE',253,731,gt?228:364,gt?66:82,white);
 c.fillStyle=suv?white:ink;c.fillRect(520,520,495,106);
 text(gt?'M U S T A N G':'DETROIT',768,555,gt?251:171,32,suv?ink:white);
 text('POLICE',768,609,302,66,suv?blue:white);
 c.fillStyle='#eef2f9';c.fillRect(524,644,222,111);
 text('MICHIGAN',635,669,127,21,blue,0,false);
 text(gt?'260517':suv?'235026':'230841',635,729,199,66,ink,0,false);
 const texture=new CanvasTexture(canvas);texture.colorSpace=SRGBColorSpace;
 texture.anisotropy=4;texture.name=kind+' • Detroit Police';
 return texture;
}
