import {localPoint,type Face} from './landmarkGeometry.ts';

// The Stott is in the brick batch, Book Tower in the limestone batch. Both
// are plain extrusions in this export. Verify every wall and roof point in
// the display copies before moving either flat deck to its first setback.
const stott=localPoint(-3849.27,1599.12,.5484);
const book=localPoint(-4097.02,1480.64,.00315);
type Point=typeof stott;
function matches(xyz:Float32Array,ids:Uint8Array,start:number,height:number,outline:number[][]){
 const n=outline.length;
 if(xyz.length<3*(start+n*5)||ids.length<start+n*5)return false;
 for(let i=0;i<n*5;i++){
  const base=i<n*2,k=start+i;
  const [x,z]=outline[base?Math.floor(i/2):Math.floor((i-n*2)/3)];
  if(ids[k]!==0||!(Math.abs(xyz[k*3]-x)<.01&&Math.abs(xyz[k*3+1]-(base?2:height))<.01&&Math.abs(xyz[k*3+2]-z)<.01))return false;
 }
 return true;
}

export function addHistoricTowers(brick:Float32Array,stone:Float32Array,brickIds:Uint8Array,stoneIds:Uint8Array,face:Face):boolean{
 if(!matches(brick,brickIds,20,135.1,[
  [-3855.458,1615.398],[-3831.968,1601.049],[-3843.084,1582.837],[-3866.573,1597.197]
 ])||!matches(stone,stoneIds,4818,146.78,[
  [-4114.244,1491.243],[-4114.310,1470.170],[-4103.400,1470.125],[-4079.804,1470.025],
  [-4079.738,1491.154],[-4096.144,1491.209],[-4102.758,1491.209]
 ]))return false;
 brickIds.fill(8,20,40);stoneIds.fill(9,4818,4853);
 for(let i=28;i<40;i++)brick[i*3+1]=82.5;
 for(let i=4832;i<4853;i++)stone[i*3+1]=111;

 function tier(point:Point,id:number,y:number,h:number,w:number,d:number,overhang=false){
  const ring=(level:number)=>[point(-w,level,d),point(w,level,d),point(w,level,-d),point(-w,level,-d)];
  const bottom=ring(y),top=ring(h);
  for(let i=0;i<4;i++){
   const j=(i+1)%4;
   face(id,bottom[i],bottom[j],top[j],top[i]);
  }
  face(id,top[0],top[1],top[2],top[3]);
  if(overhang)face(id,bottom[3],bottom[2],bottom[1],bottom[0]);
 }
 // The Stott narrows above floor 23. The small peaked terra-cotta
 // ornaments project out of the brick at the last two setbacks.
 tier(stott,8,82.5,100,11.99,9.36);
 tier(stott,8,100,114,9.42,9.16);
 tier(stott,8,114,123.5,9.19,6.92);
 tier(stott,8,123.5,134.22,6.68,6.61);

 // Book Tower's stone colonnade and projecting cornices. The copper
 // batten roof rises about 20 in 12, terminating at the existing peak.
 tier(book,11,111,112.9,17.18,10.42);
 tier(book,9,112.9,129.65,16.48,9.74);
 tier(book,11,129.65,131,17.19,10.43,true);
 const left=book(-10.25,146.78,0),right=book(10.25,146.78,0);
 const a=book(-16.84,131,9.46),b=book(16.84,131,9.46),c=book(16.84,131,-9.46),d=book(-16.84,131,-9.46);
 face(12,a,b,right,left);face(12,b,c,right);face(12,c,d,left,right);face(12,d,a,left);

 for(let side=0;side<4;side++){
  const cs=Math.cos(side*Math.PI/2),sn=Math.sin(side*Math.PI/2);
  const turn=(point:Point):Point=>(x,h,z)=>point(x*cs+z*sn,h,z*cs-x*sn);
  const deco=turn(stott),stonework=turn(book);
  // Back faces rest inside the supporting wall. The colonnade meets the
  // cornice at each end, while the Stott's piers taper to individual tips.
  function pier(point:Point,id:number,u:number,depth:number,y:number,h:number,width:number,peak=0){
   const ring=(v:number)=>[point(u-width,v,depth-.08),point(u-width,v,depth+.34),
                          point(u+width,v,depth+.34),point(u+width,v,depth-.08)];
   const bottom=ring(y),top=ring(h);
   for(let i=0;i<3;i++)face(id,bottom[i],bottom[i+1],top[i+1],top[i]);
   if(peak){
    const tip=point(u,peak,depth+.13);
    for(let i=0;i<4;i++)face(id,top[i],top[(i+1)%4],tip);
   }
  }
  const narrow=side%2===1;
  for(const u of [-3.9,-1.3,1.3,3.9])pier(deco,10,u,narrow?6.68:6.61,123.5,134.22,.27,135.1);
  for(const u of (narrow?[-3.9,3.9]:[-6.5,6.5]))pier(deco,10,u,narrow?9.19:6.92,114,123.5,.31,124.45);
  const bays=narrow?4:7;
  for(let i=0;i<=bays;i++)pier(stonework,11,(i-bays*.5)*4.51,narrow?16.48:9.74,112.9,129.65,.39);

  // Gabled dormers with recessed panes on each slope. Dimensions and
  // spacing approximate the restored crown, without an extra mesh or map.
  function dormer(x:number,y:number,z:number,w:number,h:number,run:number,small:boolean){
   const front=small?14:13,trim=small?12:11;
   const outline=(depth:number)=>[stonework(x-w,y,depth),stonework(x+w,y,depth),
    stonework(x+w,y+h,depth),stonework(x,y+h+w*.78,depth),stonework(x-w,y+h,depth)];
   const rim=outline(z),back=outline(z-run);
   face(front,rim[0],rim[1],rim[2],rim[4]);face(trim,rim[4],rim[2],rim[3]);
   for(let i=0;i<5;i++){
    const j=(i+1)%5;
    face(trim,rim[i],back[i],back[j],rim[j]);
   }
  }
  if(narrow){
   dormer(0,131,16.94,1.98,5.3,3.1,false);
   dormer(0,139.5,13.36,.87,1.47,1.19,true);
  }else{
   for(const u of [-9.02,9.02])dormer(u,131,9.59,1.98,6,4.8,false);
   for(const u of [-4.51,4.51])dormer(u,137.4,5.83,.92,1.68,1.76,true);
  }
 }
 return true;
}

export const historicVertex=`
if(citySite>7.5&&citySite<14.5){
 bool artDeco=citySite==8.||citySite==10.;
 vec2 origin=artDeco?vec2(-3849.27,1599.12):vec2(-4097.02,1480.64);
 vec2 r=artDeco?vec2(.853360,.521323):vec2(.999995,.00315);
 mat2 axes=mat2(r,vec2(-r.y,r.x));
 vec2 pos=axes*(cityWorld.xz-origin),n=axes*cityNormal.xz;
 bool side=abs(n.x)>abs(n.y);
 float u=side?pos.y:pos.x;
 // Center even numbers of bays along the original shaft and narrow ends.
 if(citySite==8.&&abs(side?pos.x:pos.y)>(side?13.:10.))u+=1.3;
 if(citySite==9.&&side)u+=2.255;
 return vec3(citySite,u,side?pos.x:pos.y);
}`;

export const historicGrid=`
if(site==8.||site==9.){
 float pitch=site==8.?2.6:4.51;
 facade=vec2(cityLandmark.y*2.5/pitch+1.25,cityWorld.y-2.);
 storey=site==8.?3.5:3.84;
 cityBrick=site==8.?1.:0.;
}`;

export const historicSurface=`
if(site>=8.&&site<=14.){
 float h=cityWorld.y;
 float u=cityLandmark.y;
 float fx=1.-smoothstep(.19,.74,span.x);
 float fy=1.-smoothstep(.22,.76,span.y);
 if(site==8.||site==9.){
  bool deco=site==8.;
  float archTop=deco?(h>123.51?131.7:h>114.01?122.3:h>100.01?113.:h>82.51?99.:81.5):129.;
  float arch=1.-smoothstep(.4,2.4,abs(archTop-h));
  float x=abs(p.x-.5),y=abs(p.y-.5);
  float bay=deco?.275:.345;
  float insetBay=mix(2.*bay,1.-smoothstep(bay-.03,bay+.03,x),fx);
  float head=1.-smoothstep(.94,1.06,length(vec2(x/bay,max(0.,h-archTop+1.)*.95)));
  float opening=mix(.68,1.-smoothstep(.31,.38,y),fy);
  opening=mix(opening,head,arch*fy*fx);
  float frame=1.-smoothstep(.01,.037,x);
  float grille=mix(1.,1.-frame*(deco?.26:.68),fx);
  float terra=deco?smoothstep(archTop-.45,archTop+.65,h):0.;
  float belt=deco?0.:1.-smoothstep(.52,.92,abs(h-90.24));
  vec3 masonry=deco?mix(vec3(.134,.052,.034),vec3(.35,.119,.049),smoothstep(7.,9.,h)):vec3(.47,.41,.33);
  masonry=mix(masonry,vec3(.63,.53,.39),max(terra,belt));
  masonry=(masonry+texel*.09)*(.91+.09*belts);
  masonry*=1.-insetBay*(deco?.55:.42)*(1.-terra);
  float aperture=insetBay*opening*grille*(1.-max(belt,terra));
  vec3 paneTint=(deco?vec3(.025,.044,.059):vec3(.019,.066,.063))+texel*.05;
  vec3 finish=mix(masonry,paneTint*(.58+.5*sheen+.39*variation),aperture);
  diffuseColor.rgb=mix(vec3(.106,.116,.118),finish,wall)*shadowLine;
  siteWindows=aperture*wall;
  float wash=deco?.17*smoothstep(82.,132.,h)+.19*terra:.12*smoothstep(88.,111.,h)+.24*smoothstep(114.,129.,h);
  siteGlow=vec3(1.,.59,.275)*wash*(1.-aperture)*wall;
 }else if(site==10.||site==11.){
  float pale=site==10.?max(smoothstep(130.8,132.2,h),1.-smoothstep(.5,1.3,abs(h-123.1))):1.;
  vec3 trim=mix(vec3(.414,.156,.068),vec3(.62,.555,.47),pale);
  float fluting=1.-.19*fx*fy*(.5+.5*cos(u*21.));
  diffuseColor.rgb=trim*lightSide*fluting;
  siteGlow=vec3(.38,.235,.119)*(.36+.64*pale)*mix(.17,1.,wall)*fluting;
 }else if(site==12.){
  float seam=1.-smoothstep(.024,.087,abs(fract(u/.73)-.5));
  vec3 patina=vec3(.042,.225,.169)+vec3(.03,.14,.128)*sheen;
  diffuseColor.rgb=patina*(.87+.13*belts)*(1.-.41*seam*fx*fx);
  siteGlow=vec3(.009,.065,.058)*(.56+.44*lightSide);
 }else{
  float aperture=site==14.?1.:1.-smoothstep(1.07,1.22,length(vec2(mod(u+2.255,4.51)-2.255,max(h-135.,0.))));
  diffuseColor.rgb=mix(vec3(.578,.49,.397),vec3(.021,.056,.067),aperture);
  siteGlow=mix(vec3(.42,.26,.126),vec3(.008,.033,.047),aperture);
 }
}`;
