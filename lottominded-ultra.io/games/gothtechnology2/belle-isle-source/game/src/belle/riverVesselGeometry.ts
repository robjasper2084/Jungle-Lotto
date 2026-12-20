import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import type {VesselKind} from './riverTrafficPlan.ts';
import {maritimeFlagGeometry,maritimeStayGeometry} from './maritimePresentation.ts';

/** Class-informed, fictional Great Lakes fleet. Metres, +Y up, +Z bow.
 * Continuous hull UVs share one mesh with the deck, wheelhouse and rigging. */
const PALETTE={
 freighter:{hull:0x473b38,under:0x733e32,boot:0x282e2d,cap:0x7e4940,house:0xdcd8c8,glass:0x253f48,deck:0x62665f,metal:0x818a88,detail:0x2d3535,accent:0xbc6b35},
 tanker:{hull:0x314950,under:0x763f36,boot:0x293231,cap:0x486369,house:0xe0e1d7,glass:0x29434e,deck:0x737d72,metal:0xa3aaa5,detail:0x323a37,accent:0xc97936},
 excursion:{hull:0xe4dfca,under:0x6d3831,boot:0x28363b,cap:0x9e3b32,house:0xeee9da,glass:0x334b55,deck:0x8c8170,metal:0xb2b1a6,detail:0x353e40,accent:0xba4133},
 fishing:{hull:0xaab7b8,under:0x54686d,boot:0x333c3f,cap:0x526c78,house:0xe3e4d9,glass:0x3a5260,deck:0x747c75,metal:0x9da7a5,detail:0x333a3c,accent:0x4f7188}
} as const;
type Point=readonly[number,number];
const merchantOutline:readonly Point[]=[[-.33,-.50],[.33,-.50],[.45,-.44],[.5,-.31],[.5,.17],[.47,.30],[.36,.40],[.18,.47],[0,.5],[-.18,.47],[-.36,.40],[-.47,.30],[-.5,.17],[-.5,-.31],[-.45,-.44]];
const leisureOutline:readonly Point[]=[[-.36,-.50],[.36,-.50],[.46,-.37],[.5,-.17],[.49,.12],[.43,.27],[.30,.38],[.15,.46],[0,.5],[-.15,.46],[-.30,.38],[-.43,.27],[-.49,.12],[-.5,-.17],[-.46,-.37]];
type Band={y:number;beam:number;length:number};
export const RIVER_DETAIL_VERTEX_LIMIT:Readonly<Record<VesselKind,number>>=Object.freeze({freighter:11000,tanker:11000,excursion:10500,fishing:2500});
export type RiverHullDetails={kind:VesselKind;vertices:number;features:string[];hullBands:number;glazingPanels:number;deckFittings:number};
export function buildDetailedRiverHull(kind:VesselKind,length:number,width:number,weatherEnabled:boolean){
 const small=kind==='fishing',passenger=kind==='excursion',industrial=!small&&!passenger,deck=small?.75:passenger?2.2:4.2,paint=PALETTE[kind];
 const pieces:T.BufferGeometry[]=[],features:string[]=[];let glazingPanels=0,deckFittings=0;
 const put=(g:T.BufferGeometry,color:number,role:number,skin=false,glass=false)=>{
  if(g.index){const source=g;g=g.toNonIndexed();source.dispose();}
  const p=g.getAttribute('position'),count=p.count,colors=new Float32Array(count*4),linear=new T.Color(color);
  // Alpha is discrete coverage for real bridge windows within one opaque
  // batch. Use a cool reflected horizon at the top of the glazing.
  let low=Infinity,high=-Infinity;
  if(role===2)for(let i=0;i<count;i++){low=Math.min(low,p.getY(i));high=Math.max(high,p.getY(i));}
  for(let i=0;i<count;i++){
   const light=role===2?.58+2.30*(p.getY(i)-low)/Math.max(.01,high-low):1;
   colors[4*i]=linear.r*light;colors[4*i+1]=linear.g*light;colors[4*i+2]=linear.b*light;colors[4*i+3]=glass?.38:1;
  }
  g.setAttribute('color',new T.BufferAttribute(colors,4));
  const coating=new Float32Array(count);
  if(skin)coating.fill(1,6); // First two triangles close the transom.
  g.setAttribute('riverPaint',new T.BufferAttribute(coating,1));
  if(weatherEnabled){g.setAttribute('marineSurface',new T.BufferAttribute(new Float32Array(count).fill(role),1));if(!g.hasAttribute('marineFlex'))g.setAttribute('marineFlex',new T.BufferAttribute(new Float32Array(count*3),3));}
  pieces.push(g);
 };
 const box=(x:number,y:number,z:number,w:number,h:number,l:number,color:number,role=1,rx=0,ry=0,rz=0)=>{
  // Narrow stanchions terminate in the rail and deck. Leave their two
  // buried caps out of the batch to spend those vertices on deck gear.
  const g=w<.16&&l<.16&&h>.14?new T.CylinderGeometry(w*.64,w*.64,h,4,1,true).rotateY(Math.PI/4):new T.BoxGeometry(w,h,l);if(rx)g.rotateX(rx);if(ry)g.rotateY(ry);if(rz)g.rotateZ(rz);g.translate(x,y,z);put(g,color,role);
 };
 const cylinder=(x:number,y:number,z:number,top:number,bottom:number,h:number,color:number,role=4,sides=8,rx=0,rz=0)=>{
  const g=new T.CylinderGeometry(top,bottom,h,sides,1);if(rx)g.rotateX(rx);if(rz)g.rotateZ(rz);g.translate(x,y,z);put(g,color,role);
 };
 // Curved loft instead of an extruded slab. Every ring has a closed transom,
 // fine bow, continuous taper and explicitly colored waterline/boot bands.
 const outline:Point[]=[];
 // Round the shoulders near the bow and the two quarters at the stern.
 // Retain the extreme stations so neither the wake nor beam changes.
 const stations=industrial?merchantOutline:leisureOutline;
 for(let i=0;i<stations.length;i++){
  const a=stations[i],b=stations[(i+1)%stations.length];
  outline.push(a);
  if(i===0||Math.max(a[1],b[1])<(small?.38:.29)&&(small||Math.min(a[1],b[1])>-.42))continue;
  const x=(a[0]+b[0])*.5;
  outline.push([x+Math.sign(x)*.008,(a[1]+b[1])*.5]);
 }
 const bands:Band[]=[{y:small?-.95:-1.55,beam:small?.39:.64,length:.88},{y:small?-.26:-.55,beam:.87,length:.97},
  {y:small?.055:.11,beam:small?.90:.954,length:.997},{y:small?.12:.38,beam:small?.92:.97,length:1},
  {y:deck-(small?.075:.30),beam:1,length:1},{y:deck,beam:.995,length:1}];
 const bandColors=[paint.under,paint.under,paint.boot,paint.hull,paint.cap];
 const point=(b:Band,i:number):[number,number,number]=>{
  const [x,z]=outline[i],sheer=b.y>=deck-(small?.075:.30)?Math.max(0,z-.29)*(small?.42:1.7):0;
  return[x*width*b.beam,b.y+sheer,z*length*b.length];
 };
 // Compute continuous surface normals over the complete indexed loft; then
 // split triangles into existing color/role buffers without smoothing seams.
 const positions:number[]=[],indices:number[]=[];
 const n=outline.length;
 for(const band of bands)for(let i=0;i<n;i++)positions.push(...point(band,i));
 for(let k=0;k<bands.length-1;k++)for(let i=0;i<n;i++){const j=(i+1)%n,a=k*n+i,b=k*n+j,c=(k+1)*n+i,d=(k+1)*n+j;indices.push(a,c,d,a,d,b);}
 const smooth=new T.BufferGeometry();smooth.setAttribute('position',new T.Float32BufferAttribute(positions,3));smooth.setIndex(indices);smooth.computeVertexNormals();
 const normals=smooth.getAttribute('normal');
 for(let k=0;k<bands.length-1;k++){
  const pos:number[]=[],nor:number[]=[],uv:number[]=[];
  for(let i=k*n*6;i<(k+1)*n*6;i++){const q=indices[i];pos.push(positions[q*3],positions[q*3+1],positions[q*3+2]);nor.push(normals.getX(q),normals.getY(q),normals.getZ(q));uv.push(outline[q%n][1]+.5,Math.floor(q/n)===3?0:Math.floor(q/n)>3?1:0);}
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('normal',new T.Float32BufferAttribute(nor,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));put(g,bandColors[k],0,k===3);
 }
 smooth.dispose();
 function cap(b:Band,upper:boolean){
  const pos:number[]=[],uv:number[]=[];
  for(let i=0;i<n;i++){
   const a=point(b,i),c=point(b,(i+1)%n),center:[number,number,number]=[0,b.y,0];
   for(const q of upper?[center,c,a]:[center,a,c]){pos.push(...q);uv.push(q[0]/width+.5,q[2]/length+.5);}
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.computeVertexNormals();put(g,upper?paint.deck:paint.under,upper?3:0);
 }
 cap(bands[0],false);cap(bands[bands.length-1],true);features.push('lofted-bow-transom','waterline-boot-stripe','closed-deck');
 
 // A quad per inset pane instead of six mostly hidden faces. Face the
 // outward normal along +Z on the bridge front and ±X along the corridors.
 const pane=(x:number,y:number,z:number,w:number,h:number,side=0,clear=false)=>{
  const g=new T.PlaneGeometry(w,h);
  g.rotateY(side*Math.PI/2);g.translate(x,y,z);
  put(g,paint.glass,2,false,clear);glazingPanels++;
 };
 const brace=(x:number,y0:number,z0:number,y1:number,z1:number,w:number,color:number)=>{
  box(x,(y0+y1)/2,(z0+z1)/2,w,w,Math.hypot(z1-z0,y1-y0),color,4,-Math.atan2(y1-y0,z1-z0));
 };
 const rail=(y:number,z:number,l:number,w:number,spacing:number,thickness:number)=>{
  const count=Math.max(2,Math.ceil(l/spacing)),postHeight=small?.66:.95;
  for(const side of [-1,1]){
   box(side*w/2,y,z,thickness,thickness,l,paint.metal,4);
   if(!small)box(side*w/2,y-postHeight*.46,z,thickness*.72,thickness*.72,l,paint.metal,4);
   for(let i=0;i<=count;i++)box(side*w/2,y-postHeight/2,z-l/2+l*i/count,thickness*.76,postHeight,thickness*.76,paint.metal,4);
  }
 };
 // Encode flat trim in disjoint UV ranges. The material draws the sill,
 // reflection band, and round life rings without coplanar interior faces.
 const trimUV=(g:T.BufferGeometry,offset:number)=>{
  const uv=g.getAttribute('uv');
  for(let i=0;i<uv.count;i++)uv.setX(i,offset+uv.getX(i));
  return g;
 };
 const tintedPane=(x:number,y:number,z:number,w:number,h:number,yaw:number)=>{
  const g=trimUV(new T.PlaneGeometry(w,h),128);
  g.rotateY(yaw);g.translate(x,y,z);put(g,paint.glass,2);
 };
 const sideWindows=(x:number,y:number,z:number,l:number,count:number,h:number)=>{
  for(let i=0;i<count;i++){const at=z-l/2+(i+.5)*l/count;
   for(const side of [-1,1]){tintedPane(side*x,y,at,l/count*.79,h,side*Math.PI/2);glazingPanels++;}}
 };
 const faceWindows=(y:number,z:number,w:number,count:number,h:number)=>{
  for(let i=0;i<count;i++){tintedPane(-w/2+(i+.5)*w/count,y,z,w/count*.81,h,0);glazingPanels++;}
 };
 // Follow the hull stations so the boot stripe, draft scale, ports and
 // waterline wear follow the actual taper at the ends of the vessel.
 const sideAt=(z:number)=>{
  for(let i=1;i<outline.length-1;i++){
   const a=outline[i],b=outline[i+1];if(z<a[1]||z>b[1]||b[1]<=a[1])continue;
   return a[0]+(b[0]-a[0])*(z-a[1])/(b[1]-a[1]);
  }
  return .5;
 };
 // A hollow wheelhouse with wraparound glazing, mullions, a chart
 // console, helm seat and radar. Fore and side windows reveal the interior.
 const bridge=(z:number,y:number,w:number,d:number,h:number,n:number)=>{
  const sill=h*.36,crown=h*.12,open=h-sill-crown,level=y+sill+open/2;
  box(0,y+sill/2,z,w,sill,d,paint.house);
  box(0,y+h-crown/2,z,w,crown,d,paint.house);
  box(0,level,z-d*.5+.07,w,open,.14,paint.detail);
  box(0,y+h+.04,z,w+.28,.10,d+.32,paint.cap);
  for(let i=0;i<=n;i++){
   const x=w*(i/n-.5);
   box(x,level,z+d/2,.12,open,.14,paint.house);
   if(i<n)pane(x+w/(2*n),level,z+d/2,w/n-.11,open,0,true);
  }
  for(const side of [-1,1]){
   const m=n===7?4:3;
   for(let i=0;i<m;i++){
    const zz=z+d*(i/m-.5);
    box(side*w/2,level,zz,.12,open,.14,paint.house);
    pane(side*w/2,level,zz+d/(2*m),d/m-.12,open,side,true);
   }
  }
  const front=z+d/2;
  box(0,y+sill+.065,front-.57,w*.81,.14,.88,paint.detail,4);
  for(const x of [-.22,0,.22])box(x*w,y+sill+.23,front-.50,w*.115,.32,.13,0x4c8790,2,-.32);
  box(0,y+sill+.18,front-1.46,.57,.36,.54,paint.deck,7);
  box(0,y+sill+.42,front-1.73,.55,.65,.11,paint.detail,7,-.12);
  features.push('glazed-wheelhouse','helm-console');
 };
 const ribbon=(a:number,b:number,y:number,h:number,c:number,role=4)=>{
  const list=outline.filter(([x,z])=>x>0&&z>a&&z<b).map(q=>q[1]);
  const stations=[a,...list,b];
  for(const sign of [-1,1]){
   const v:number[]=[],uv:number[]=[];
   for(let i=1;i<stations.length;i++){
    const x=stations[i-1],z=stations[i];
    for(const [p,t] of (sign===1?[[x,0],[x,1],[z,1],[x,0],[z,1],[z,0]]:[[x,0],[z,1],[x,1],[x,0],[z,0],[z,1]])){
     v.push(sign*(width*sideAt(p)+.016),y+t*h,length*p);uv.push(p+.5,t);
    }
   }
   const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(v,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
   g.computeVertexNormals();put(g,c,role);
  }
 };
 if(!small)ribbon(-.45,.43,deck-.59,.13,passenger?0x163453:0xb69c72);
 if(!small){
  ribbon(-.45,.43,deck-.75,.055,passenger?0xc34330:0x222e32);
  for(const base of [-.28,.155])for(let i=0;i<(industrial?9:4);i++)
   ribbon(base,base+(i%2?.20:.38)/length,.69+i*(industrial?.259:.19),.065,0xe7e0c7);
 }
 if(industrial){
  // Enclosed orange lifeboats, davits, bridge sun visors and pilot-boarding rails.
  for(const side of [-1,1]){
   const x=side*width*.409,z=-length*.224;
   box(x,deck+1.44,z,.88,.26,6.2,paint.detail,4);
   for(const d of [-2,2]){
    box(x,deck+2.06,z+d,.13,3.36,.14,paint.metal,4);
    box(x,deck+3.77,z+d,1.72,.15,.14,paint.house);
   }
   const skiff=new T.CapsuleGeometry(.88,3.9,2,8);
   skiff.rotateX(Math.PI/2);skiff.scale(1,.75,1);skiff.translate(x,deck+2.25,z);put(skiff,0xe56521,0);
   box(x+side*.725,deck+2.32,z,.23,.24,2.75,paint.glass,2);
   box(side*width*.435,deck+8.36,-length*.32+1,.87,.135,length*.107,paint.metal,4);
   for(const offset of [-.13,.13]){
    box(side*width*.50,deck-1.36,length*offset,.095,.84,.36,paint.detail,4);
   }
  }
  for(const y of [deck+3.64,deck+7.02]){
   const w=width*(y<deck+4?.73:.69);
   box(0,y,-length*.32,w+.5,.22,length*(y<deck+4?.13:.112),paint.metal,4);
  }
  const front=-length*.32+1+length*.0525;
  box(0,deck+10.04,front, width*.89,.13,.94,paint.metal,4);
  box(0,deck+8.41,front,width*.90,.1,1.21,paint.house);
  cylinder(0,deck+14.6,-length*.32+3,1.14,1.14,.32,paint.house,4,12);
  box(0,deck+15.05,-length*.32+3,4.9,.26,.34,paint.house);
  features.push('enclosed-lifeboats','radar-scanner','draft-marks');
 }else if(passenger){
  for(let i=0;i<3;i++){
   const y=deck+i*2.8;
   for(const side of [-1,1]){
    box(side*width*(i===2?.437:.477),y+.08,-1,.095,.19,length*.766,0x203a4b,4);
    box(side*width*.311,y+2.16,-3,.18,.125,length*.655,0x895341,4);
    for(const p of [-.252,.04,.237]){
     const ring=trimUV(new T.PlaneGeometry(.802,.802),130);ring.rotateY(side*Math.PI/2);
     ring.translate(side*width*(i===2?.418:.454),y+.799,length*p);
     put(ring,0xe45522,0);
    }
   }
  }
  for(const side of [-1,1])for(let i=0;i<9;i++){
   const port=trimUV(new T.PlaneGeometry(.490,.490),132);port.rotateY(side*Math.PI/2);
   const z=(i-4)*.059;port.translate(side*(sideAt(z)*width+.04),1.13,z*length);put(port,paint.glass,2);
  }
  features.push('life-rings','portholes','promenade-trim');
 }else{
  for(const side of [-1,1]){
   // The hull hides the inner half of each fender. Fit the outer
   // sleeve to its own station and color its cap in the material.
   for(const pos of [-.3,.17]){
    const x=side*width*sideAt(pos);
    const fender=new T.CylinderGeometry(.057,.077,.406,3,1,true,side>0?0:Math.PI,Math.PI);
    fender.translate(x,.637,pos*length);put(trimUV(fender,134),0xece4ce,4);
   }
   const stay=new T.PlaneGeometry(.095,.51).rotateY(side*Math.PI/2);
   stay.translate(side*width*.295,deck+.41,-length*.31);put(stay,paint.metal,4);
  }
  features.push('mooring-fenders','outboard-band');
 }
 features.push('painted-sheer-stripes');
 if(industrial){
  const cabinZ=-length*.32,bridgeW=width*.87,bridgeL=length*.105;
  box(0,deck+2.1,cabinZ,width*.73,4.2,length*.125,paint.house);
  box(0,deck+6.1,cabinZ-.5,width*.69,3.8,length*.108,paint.house);
  bridge(cabinZ+1,deck+7.95,bridgeW,bridgeL,2.55,7);
  box(0,deck+10.7,cabinZ+1,width*.97,.25,length*.125,paint.house);
  for(const level of [4.12,7.88]){
   box(0,deck+level,cabinZ,width*(level<5?.79:.78),.16,length*.134,paint.metal,4);
   faceWindows(deck+level-1.45,cabinZ+length*(level<5?.0625:.054)+(level<5?.034:-.47),width*.59,6,.86);
  }
  for(const side of [-1,1]){
   const x=side*width*.408;
   box(x,deck+4.18,cabinZ-3,1.95,.25,5.6,paint.detail,4);
   const launch=new T.CylinderGeometry(.94,.73,4.6,7,1).rotateX(Math.PI/2).scale(1,.68,1);
   put(launch.translate(x,deck+4.95,cabinZ-3),0xf47b28,0);
   for(const end of [-1,1])box(x,deck+5.62,cabinZ-3+end*2.55,.17,3,.18,paint.house);
  }
  // Band the funnel and fit a raised exhaust lip and radar above the bridge.
  cylinder(0,deck+15.3,cabinZ-4,1.50,1.52,.73,paint.house,1);
  cylinder(0,deck+16.92,cabinZ-4,1.28,1.28,.30,paint.detail,4);
  box(0,deck+18.15,cabinZ+3,4.8,.27,.45,paint.house);
  box(0,deck+17.91,cabinZ+3,.82,.54,.77,paint.detail,4);
  for(const level of [2.6,6.15])sideWindows((level<4?width*.73:width*.69)/2+.035,deck+level,cabinZ,length*.09,5,.85);
  // Keep the legacy highest mast and its exact cross-ray location.
  box(0,deck+16,cabinZ+3,.25,10,.25,paint.metal,4);
  box(0,deck+20,cabinZ+3,7,.2,.2,paint.metal,4);
  cylinder(0,deck+13.6,cabinZ-4,1.42,1.55,5.2,paint.accent,0,8);
  cylinder(0,deck+16.5,cabinZ-4,1.48,1.48,.60,paint.detail,4,8);
  box(0,deck+2.4,length*.31,.13,4.8,.13,paint.metal,4);
  rail(deck+.95,-length*.03,length*.70,width*.84,5.2,.10);
  // Mooring bollards, forward capstan and recessed-looking dark hawse fixtures.
  for(const side of [-1,1]){
   for(const z of [-length*.39,length*.33,length*.41]){box(side*width*.32,deck+.11,z,.80,.22,.82,paint.detail,4);cylinder(side*width*.32,deck+.49,z,.23,.29,.65,paint.metal);deckFittings+=2;}
   box(side*width*.29,deck-.48,length*.425,.14,.65,1.55,paint.detail,4);deckFittings++;
  }
  cylinder(0,deck+.46,length*.39,.70,.86,.90,paint.metal);deckFittings++;
  if(kind==='freighter'){
   const start=-length*.16,end=length*.33,count=Math.round((end-start)/13);
   for(let i=0;i<count;i++){const span=(end-start)/count,z=start+(i+.5)*span;
    box(0,deck+.27,z,width*.76,.48,span*.86,paint.metal,3);
    box(0,deck+.57,z,width*.70,.15,span*.78,paint.deck,3);
    for(const side of [-1,1])box(side*width*.22,deck+.67,z,.10,.07,span*.72,paint.detail,4);
    box(0,deck+.67,z,width*.69,.065,.15,paint.metal,4);deckFittings+=5;
   }
   // Great Lakes self-unloader, stowed along the centreline. The
   // counterweight and pivot rise aft of the first set of hatch covers.
   const aft=-length*.206,tip=length*.245;
   cylinder(0,deck+2.12,aft,2.1,2.55,4.25,paint.metal,4);
   box(0,deck+5.25,aft,4,2.36,6.5,paint.cap,0);
   box(0,deck+5.5,aft-3.3,3.2,1.8,1.8,paint.detail,4);
   box(0,deck+5.16,(tip+aft)/2,2.32,.24,tip-aft,paint.detail,4);
   box(0,deck+4.28,tip,2.58,2.92,2.6,paint.metal,4);
   for(const side of [-1,1]){
    const x=side*1.16;
    box(x,deck+7.15,(tip+aft)/2,.23,.20,tip-aft,paint.metal,4);
    for(let i=0;i<14;i++){
     const dy=i%2?5.2:7.15;
     brace(x,deck+dy,aft+(tip-aft)*i/14,deck+12.35-dy,aft+(tip-aft)*(i+1)/14,.17,paint.metal);
    }
    brace(x,deck+6,aft-2,deck+12.7,aft+1,.32,paint.cap);
    brace(x,deck+12.7,aft+1,deck+7.2,tip-4,.078,paint.detail);
   }
   features.push('cargo-hatch-coamings','cargo-hatch-seams','self-unloader-boom');
  }else{
   // Petroleum tanker cargo is carried within its hull, not in toy-like
   // exposed horizontal tank cylinders. Pipe runs sit on a low cargo deck.
   const span=length*.52,centre=length*.08;
   box(0,deck+.23,centre,width*.69,.42,span,paint.deck,3);
   for(const side of [-1,1]){
    const x=side*width*.19;
    cylinder(x,deck+.96,centre,.19,.19,span*.92,paint.metal,4,8,Math.PI/2);
    cylinder(side*width*.28,deck+.74,centre,.105,.105,span*.88,paint.accent,0,6,Math.PI/2);
    for(let i=0;i<5;i++){const z=centre+(i-2)*span*.18;
     box(x,deck+.52,z,.48,.55,.40,paint.detail,4);
     cylinder(x,deck+1.25,z,.19,.22,.60,paint.metal,4,6);
     cylinder(x,deck+1.60,z,.30,.30,.11,paint.accent,0,8);deckFittings+=3;
    }
   }
   for(const z of [centre-span*.31,centre,centre+span*.31]){
    cylinder(0,deck+1.10,z,.19,.19,width*.38,paint.metal,4,8,0,Math.PI/2);deckFittings++;
   }
   box(0,deck+.62,centre,1.15,.17,span*.89,paint.metal,3);
   // Cargo hose crane, block and two standpipes flank the manifold.
   const crane=-length*.195;
   cylinder(0,deck+3,crane,.83,1.05,6,paint.house,1);
   box(0,deck+6.4,crane,1.93,1.48,3.5,paint.accent,0);
   brace(0,deck+6.6,crane,deck+9.6,crane+14,.92,paint.accent);
   brace(0,deck+6,crane,deck+7.55,crane+7,.26,paint.metal);
   box(0,deck+8.15,crane+13.8,.10,2.4,.10,paint.detail,4);
   box(0,deck+6.88,crane+13.8,.38,.51,.38,paint.accent,0);
   for(const x of [-1.3,1.3]){
    cylinder(x,deck+3.2,length*.23,.16,.16,6.25,paint.metal,4,6);
    cylinder(x,deck+6.35,length*.23,.37,.29,.35,paint.cap,0,6);
   }
   features.push('hose-crane','flush-cargo-deck','cargo-pipes','valve-manifolds','central-catwalk');
  }
  features.push('stepped-aft-superstructure','individual-bridge-windows','mooring-fittings','vented-funnel');
 }else if(passenger){
  // Taper each promenade round the foredeck. Keep the warm deck
  // surface distinct from the painted red edge and the white soffit.
  const promenade=(y:number,w:number,roof=false)=>{
   const profile:Point[]=[[.34,-.386],[.46,-.367],[.5,-.30],[.5,.255],[.444,.314],[.30,.365],[.15,.39],[0,.395]];
   const points=profile.concat(profile.slice(0,-1).reverse().map(([x,z]):Point=>[-x,z]));
   const plan=new T.Shape(points.map(([x,z])=>new T.Vector2(x*w,-z*length)));
   const g=new T.ExtrudeGeometry(plan,{depth:roof?.31:.24,bevelEnabled:false});
   g.rotateX(-Math.PI/2).translate(0,y,-1);
   put(g,paint.cap,0);
   const normals=g.getAttribute('normal'),colors=g.getAttribute('color');
   const top=new T.Color(roof?paint.house:0x99745a),ceiling=new T.Color(paint.house);
   for(let i=0;i<colors.count;i++){
    const ny=normals.getY(i);if(Math.abs(ny)<.9)continue;
    const shade=ny>0?top:ceiling;
    colors.setXYZ(i,shade.r,shade.g,shade.b);
   }
  };
  for(let level=0;level<3;level++){
   const y=deck+level*2.8,z=-1,outer=width*(level===2?.87:.95),cabinW=width*.61,cabinL=length*.67;
   promenade(y,outer);
   box(0,y+1.32,-3,cabinW,2.22,cabinL,paint.house);
   sideWindows(cabinW/2+.035,y+1.4,-3,cabinL*.96,12,1.28);
   faceWindows(y+1.38,-3+cabinL/2+.035,cabinW*.91,5,1.25);
   for(const side of [-1,1])for(let i=0;i<7;i++)box(side*outer*.46,y+1.38,z+(i-3)*length*.103,.14,2.51,.14,paint.house);
   rail(y+1.19,z-length*.034,length*.614,outer*.94,5.2,.075);
   for(const side of [-1,1]){
    const dx=side*.18*outer,dz=.089*length;
    box(side*outer*.38,y+1.19,z+.3175*length,.074,.074,Math.hypot(dx,dz),paint.metal,4,0,-Math.atan2(dx,dz));
    box(side*outer*.29,y+.713,z+.362*length,.068,.95,.068,paint.metal,4);
    // Life rings face out from stanchions on the two lower decks.
    if(level<2){
     const ring=new T.RingGeometry(.269,.435,12);
     ring.rotateY(side*Math.PI/2).translate(side*(outer*.47+.07),y+.81,z+length*.103);
     put(ring,0xff5e16,0);deckFittings++;
    }
   }
   box(0,y+1.19,z+.362*length,outer*.58,.074,.074,paint.metal,4);
  }
  promenade(deck+8.34,width*.98,true);
  bridge(length*.24,deck+8.66,5.5,5.8,1.98,5);
  // Slatted benches line the promenade. Twin funnels lean aft.
  for(const side of [-1,1])for(let i=0;i<4;i++){
   box(side*width*.381,deck+6.04,1+4.6*i,.55,.40,2.55,paint.deck,3);
   box(side*width*.362,deck+6.48,1+4.6*i,.12,.53,2.55,paint.deck,3);
  }
  // Two bounded rescue launches on the upper deck, stowed on cradle supports.
  for(const side of [-1,1]){
   box(side*width*.31,deck+6.5,-length*.13,1.35,.35,4.3,paint.metal,4);
   const rescue=new T.CapsuleGeometry(.65,3.2,3,8);rescue.rotateX(Math.PI/2);rescue.scale(1,.54,1);rescue.translate(side*width*.31,deck+7.0,-length*.13);put(rescue,paint.accent,0);deckFittings+=2;
  }
  for(const z of [-8,2.3]){
   cylinder(0,deck+11.12,z,1.18,1.35,5.15,paint.accent,0,12,-.16);
   cylinder(0,deck+13.89,z-.45,1.22,1.22,.82,paint.detail,4,12,-.16);
   cylinder(0,deck+13.14,z-.328,1.23,1.24,.36,paint.house,1,12,-.16);
  }
  box(0,deck+11,length*.36,.15,8,.15,paint.metal,4);
  box(0,deck+12,length*.36,4,.12,.12,paint.metal,4);
  box(0,deck+13,-length*.29,.14,9,.14,paint.metal,4);
  features.push('curved-promenades','lifebuoys','three-passenger-decks','individual-saloon-windows','deck-supports','rescue-launches','raked-funnel');
 }else{
  // Small open fishing craft: low console, tinted raked screen, padded seats,
  // rub rail, stern motor and rods, rather than a rectangular cabin block.
  box(0,deck+.255,-length*.22,width*.67,.51,.70,paint.deck,3);
  box(0,deck+.58,-length*.22,width*.66,.15,.65,paint.detail,7);
  box(0,deck+.82,-length*.26,width*.66,.50,.085,paint.detail,7,-.19);
  box(0,deck+.33,-.65,.44,.64,.44,paint.metal,4);
  box(0,deck+.715,-.65,.64,.13,.49,paint.detail,7);
  box(0,deck+.875,-.896,.64,.33,.10,paint.cap,7,-.12);
  box(0,deck+.43,.20,width*.46,.83,.86,paint.house);
  const shield=new T.BoxGeometry(width*.49,.58,.055).rotateX(-.16).translate(0,deck+.99,.44);
  put(shield,paint.glass,2,false,true);glazingPanels++;
  box(0,deck+.84,-.11,.81,.10,.24,paint.detail,4);
  box(0,deck+.915,-.11,.44,.12,.075,paint.glass,2);
  for(const side of [-1,1]){
   const x=side*width*.45;
   box(x,deck+.24,-.36,.04,.04,length*.51,paint.metal,4);
   for(const z of [-.275,0,.185])box(x,deck+.108,z*length,.032,.26,.032,paint.metal,4);
  }
  box(0,deck+1.27,.40,width*.52,.055,.06,paint.metal,4);
  for(const side of [-1,1]){
   box(side*width*.25,deck+1.00,.40,.045,.61,.045,paint.metal,4,-.16);
   box(side*width*.43,deck-.06,-length*.09,.09,.10,length*.69,paint.detail,7);
   box(side*width*.26,deck+.21,length*.18,.31,.38,.49,paint.deck,3);
   box(side*width*.26,deck+.44,length*.18,.32,.12,.48,paint.detail,7);
   cylinder(side*.6,1.4,-1.8,.018,.028,2,paint.metal,4,5,-.5,side*.5);
  }
  const motor=trimUV(new T.BoxGeometry(.54,.63,.36),136);
  motor.translate(0,.735,-length*.49);put(motor,paint.detail,7);
  box(0,.19,-length*.52,.18,.66,.28,paint.metal,4);
  box(0,-.17,-length*.52,.20,.12,.36,paint.metal,4);
  box(0,deck+1.9,.1,.035,1.6,.035,paint.metal,4);
  // The legacy navigation anchor at 2.7m above deck remains attached to a
  // real mast; a light canopy frame is retained inside the previous envelope.
  box(0,deck+1.80,.10,width*.66,.09,1.65,paint.house);
  for(const side of [-1,1])box(side*width*.31,deck+1.30,.10,.045,1.05,.045,paint.metal,4);
  features.push('helm-chair','curved-small-craft-hull','raked-windshield','padded-seating','outboard-motor','rod-holders');
 }
 const mastZ=industrial?-length*.32+3:passenger?-length*.29:.1,mastY=industrial?deck+21:passenger?deck+17.5:deck+2.7;
 if(weatherEnabled){
  const flag=maritimeFlagGeometry(small?.5:2.1,small?.24:.85);flag.translate(0,mastY-.3,mastZ);put(flag,paint.accent,6);
  for(const side of [-1,1])put(maritimeStayGeometry(new T.Vector3(side*width*.28,deck+.7,mastZ-width*.23),new T.Vector3(0,mastY-.5,mastZ),small?.009:.022,small?.015:.035),paint.metal,4);
 }
 const geometry=mergeGeometries(pieces);for(const piece of pieces)piece.dispose();
 if(!geometry)throw Error('River vessel geometry merge failed');
 geometry.computeBoundingBox();geometry.computeBoundingSphere();
 const details:RiverHullDetails={kind,vertices:geometry.getAttribute('position').count,features,hullBands:bands.length-1,glazingPanels,deckFittings};
 return {geometry,details};
}
