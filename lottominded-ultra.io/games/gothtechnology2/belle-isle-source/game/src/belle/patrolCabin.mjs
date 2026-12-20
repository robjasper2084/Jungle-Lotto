import * as T from 'three';
import {fastback} from './mustangPatrol.mjs';

const rubber=0x13181f,vinyl=0x242c34,leather=0x303943,metal=0x87969e;
const uniform=0x162438,skin=0x955e43;
const steps=n=>Array.from({length:n+1},(_,i)=>i/n);
const signed=(x,e)=>Math.sign(x)*Math.pow(Math.abs(x),e);
const sides=[-1,1];

// One screen texture also supplies the instrument cluster and the smaller
// radio head. Only change pixels when a nearby vehicle's readout changes.
function patrolDisplays(b,suv,base,ev,gt){
 const canvas=document.createElement('canvas');
 canvas.width=512;canvas.height=256;
 const c=canvas.getContext('2d');
 const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;
 map.generateMipmaps=false;map.minFilter=T.LinearFilter;
 function screen(x,y,z,w,h,x0,y0,x1,y1){
  b.grid([0,1],[0,1],(u,v)=>[x+w*(.5-u),y+h*(.5-v),z,(x0+(x1-x0)*u)/512,1-(y0+(y1-y0)*v)/256],0xffffff);
 }
 screen(-.128,base+.02,.432,.302,.19,0,0,320,200);
 screen(.43,base-.042,.611,.315,.133,320,0,512,97);
 screen(.025,base-.159,.237,.17,.051,320,101,512,160);
 const mesh=new T.Mesh(b.finish(),new T.MeshBasicMaterial({map,side:T.DoubleSide,toneMapped:false}));
 mesh.name='Patrol computer, digital instruments and dispatch receiver';
 const text=(label,x,y,size,color='#c5f6ff')=>{
  c.fillStyle=color;c.font='bold '+size+'px Consolas, monospace';c.fillText(label,x,y);
 };
 let lastSpeed=-1,lastRoad='',lastBlock=-1,lastMode='';
 function update(v){
  const mph=Math.round(Math.abs(v.speed)*2.237)||0,road=v.pose?.road??'Belle Isle';
  const mode=v.gear?[v.gear,v.siren===2?'YELP':v.siren?'WAIL':v.lights?'LIGHTS':'PATROL'].join('   '):'PATROL';
  const block=Math.floor((v.s??0)/16);
  if(lastSpeed===mph&&road===lastRoad&&lastBlock===block&&lastMode===mode)return;
  lastMode=mode;
  lastSpeed=mph;lastRoad=road;lastBlock=block;
  c.fillStyle='#071727';c.fillRect(0,0,512,256);
  c.fillStyle='#154477';c.fillRect(0,0,319,33);
  text('DETROIT POLICE',11,23,18);text(gt?'260517':suv?'235026':'313',240,22,15);
  const assignment=gt?'MUSTANG GT   /   TRAFFIC':ev&&v.gear?'MUSTANG MACH-E GT   /   EV':'BELLE ISLE   /   FIELD UNIT';
  text(assignment,13,58,14,'#73a4bb');text(road.toUpperCase(),12,85,20);
  c.fillStyle='#102f45';c.fillRect(12,97,294,89);
  const project=p=>[28+p.x*.076,118+p.z*.041];
  c.beginPath();
  if(v.path){
   for(let i=0;i<v.path.p.length;i+=12)c.lineTo(...project(v.path.p[i]));
   c.closePath();
  }
  c.fillStyle='#205c58';c.fill();c.strokeStyle='#9ae5d0';c.lineWidth=2;c.stroke();
  if(v.pose){
   const [x,y]=project(v.pose);
   c.fillStyle='#ffcb55';c.beginPath();c.arc(x,y,5,0,2*Math.PI);c.fill();
  }
  text(mode,v.gear?174:215,176,15);
  for(const x of [363,471]){
   c.strokeStyle='#91c4f0';c.lineWidth=3;c.beginPath();c.arc(x,47,36,.75*Math.PI,2.25*Math.PI);c.stroke();
   for(let i=0;i<13;i++){
    const t=Math.PI*(.75+i/8);
    c.fillStyle='#f0f4ff';c.fillRect(x+30*Math.cos(t),47+30*Math.sin(t),2,3);
   }
   const theta=Math.PI*(.75+mph/(x===363?60:100));
   c.strokeStyle='#ff8356';c.beginPath();c.moveTo(x,47);c.lineTo(x+25*Math.cos(theta),47+25*Math.sin(theta));c.stroke();
  }
  text(String(mph).padStart(2,'0'),404,v.gear?26:49,23);text('MPH',407,v.gear?40:65,12);
  c.fillStyle='#7ee6df';c.fillRect(322,103,188,55);
  text('DPD   DISPATCH',329,129,20,'#092229');text('RX    BELLE ISLE',329,149,14,'#16424a');
  map.needsUpdate=true;
 }
 return {mesh,update};
}

export function patrolCabin(b,screenBatch,suv,base,H,batch,ev=false,gt=false){
 const trim=batch?.(),wheel=batch?.(),driver=batch?.(),face=batch?.(),limbs=[];
 const {box,grid,rail}=b;
 function pad(x,y,z,w,h,d,color,exponent=.42,tilt=0,n=12){
  grid(steps(n),steps(8),(a,t)=>{
   const f=Math.sin(t*Math.PI)**exponent,v=signed(Math.cos(t*Math.PI),exponent);
   return [x+w*f*signed(Math.cos(a*2*Math.PI),exponent),y+h*v,
    z+d*f*signed(Math.sin(a*2*Math.PI),exponent)+v*tilt];
  },color);
 }
 const seatY=base-(suv?.437:.515),head=H-(gt?.25:suv?.268:.219);
 box(0,.351,-.35,gt?1.77:1.637,gt?.116:.103,gt?2.73:2.52,rubber);
 box(0,base-.326,gt?.859:.946,gt?1.74:1.651,.62,.114,rubber);
 box(0,base-.16,-1.412,1.72,.266,.24,rubber);
 for(const s of sides){
  const x=s*.43;
  pad(x,seatY,.086,.278,.09,.286,leather);
  if(gt)for(const side of sides){
   pad(x+side*.235,seatY+.042,.073,.053,.096,.254,rubber);
   rail([[x+side*.205,seatY+.086,.314],[x+side*.205,seatY+.131,-.126],[x+side*.196,seatY+.496,-.139]],.006,0x2e72cb);
  }
  pad(x,seatY+.28,-.2,.251,.30,.07,leather,.48,-.065);
  for(const i of sides){
   pad(x+i*.209,seatY+.282,-.143,.055,.285,.075,vinyl,.68,-.067);
   box(x+i*.077,head-.136,-.279,.014,.183,.014,metal);
  }
  pad(x,head-.035,-.281,.15,.122,.079,vinyl);
  pad(x,head-(gt?.116:.051),-1.243,.143,.098,.071,vinyl);
  // Split the lining at each model's B-pillar. The armrest and latch
  // move with the front panel, while the rear quarter stays fixed.
  const moving=trim&&s>0;
  const strip=(x,y,z,w,h,d,tint)=>{
   if(!moving)return box(x,y,z,w,h,d,tint);
   const jamb=gt?fastback.jamb:-.07,rear=z-d*.5,front=gt?fastback.hinge:z+d*.5;
   box(x,y,(rear+jamb)*.5,w,h,jamb-rear,tint);
   trim.box(x,y,(jamb+front)*.5,w,h,front-jamb,tint);
  };
  if(gt){
   strip(s*.829,base-.29,-.245,.083,.575,2.375,vinyl);
   strip(s*.824,base-.07,-.225,.123,.045,2.227,rubber);
  }else{
   strip(s*.816,base-.294,-.247,.077,.53,2.247,vinyl);
   strip(s*.804,base-.09,-.225,.093,.045,2.227,rubber);
  }
  strip(s*.805,base-.091,-.225,.039,.009,2.227,metal);
  if(moving)b.route(trim);
  box(s*.787,base-.216,.094,.058,.042,.348,leather);
  box(s*.798,base-.137,.235,.041,.025,.115,metal);
  b.route();
 }
 pad(0,seatY,-.991,.78,.087,.267,vinyl);
 pad(0,seatY+.262,-1.24,.766,.271,.097,leather,.44,-.061);
 // Front console, air vents, knee panels and the rugged mobile terminal.
 pad(0,base-.157,.866,.836,.181,.205,vinyl);
 pad(.43,base-.007,.72,.221,.097,.089,rubber);
 box(.43,base-.042,.64,.348,.16,.054,rubber);
 pad(-.475,base-.244,.705,.236,.111,.057,leather);
 box(-.475,base-.168,.64,.126,.023,.024,metal);
 box(-.475,base-.097,.656,.424,.012,.011,metal);
 box(-.468,base-.069,.657,.44,.032,.021,rubber);
 for(let i=0;i<3;i++)box(-.45-i*.033,base-.068,.642,.021,.003,.003,metal);
 for(const x of [-.723,-.174,.177,.725]){
  box(x,base-.104,.665,.098,.097,.019,rubber);
  for(let i=-2;i<=2;i++)box(x,base-.104+i*.014,.654,.085,.005,.005,metal);
 }
 box(0,seatY+.047,.29,.357,.234,.69,vinyl);
 pad(0,seatY+.17,-.018,.161,.056,.159,rubber);
 box(-.128,base-.118,.499,.051,.301,.064,rubber);
 box(-.128,base+.02,.453,.339,.216,.039,rubber);
 box(-.123,base-.104,.362,.319,.024,.135,vinyl);
 for(let j=0;j<4;j++)for(let i=0;i<12;i++)box(-.258+i*.024,base-.088,.313+j*.027,.02,.012,.019,rubber);
 box(.025,base-.212,.272,.278,.201,.062,rubber);
 for(const x of [-.09,.14])pad(x,base-.159,.236,.016,.016,.013,metal,1);
 for(let i=0;i<6;i++){
  box(.122-i*.039,base-.214,.239,.031,.024,.014,leather);
  box(.122-i*.039,base-.213,.231,.021,.007,.005,i<2?0x338ed5:0xe97a4d);
 }
 for(const x of [-.07,.025,.12]){
  pad(x,base-.272,.233,.031,.031,.018,metal,1);
  pad(x,base-.272,.224,.027,.027,.017,vinyl,1);
  box(x,base-.255,.207,.004,.009,.003,0x89dff2);
 }
 pad(.213,base-.172,.542,.036,.063,.027,rubber);
 for(let j=0;j<4;j++)box(.213,base-.156+j*.009,.514,.048,.003,.005,metal);
 rail([[.213,base-.224,.542],[.211,base-.319,.433],[.171,base-.299,.289],[.156,base-.221,.255]],.006,rubber);
 // Steering wheel with a tilted hub, spokes and column stalks.
 const hubY=base-.061;
 b.route(wheel);
 grid(steps(32),steps(7),(u,v)=>{
  const a=u*2*Math.PI,t=v*2*Math.PI,r=.18+.018*Math.cos(t);
  return [.43+r*Math.cos(a),hubY+r*Math.sin(a),.483+.018*Math.sin(t)+.055*Math.sin(a)];
 },rubber);
 pad(.43,hubY,.476,.09,.069,.048,vinyl);
 box(.43,hubY,.489,.344,.035,.032,vinyl);
 pad(.43,hubY,.425,.04,.017,.009,metal,1);
 for(const s of sides){
  box(.43+s*.122,hubY,.469,.059,.039,.014,metal);
  for(let i=-1;i<=1;i++)box(.43+s*.122+i*.015,hubY,.456,.011,.026,.014,rubber);
 }
 rail([[.43,hubY,.48],[.43,hubY-.17,.425]],.022,metal);
 b.route();
 rail([[.427,hubY,.492],[.427,hubY-.045,.738]],.046,vinyl);
 box(.43,hubY,.598,.425,.017,.018,vinyl);
 const mirrorZ=gt?.287:.43,mirrorY=H-(gt?.178:.138);
 box(0,mirrorY,mirrorZ,.221,.062,.03,rubber);
 box(0,mirrorY,mirrorZ-.019,.205,.05,.009,metal);
 box(0,mirrorY+.051,mirrorZ+.016,.017,.085,.017,vinyl);
 if(batch){
  rail([[0,mirrorY+.062,mirrorZ+.016],[0,H-.067,gt?.073:.238]],.011,rubber);
  box(0,base-.054,gt?.813:1.02,gt?1.76:1.651,.109,gt?.16:.235,rubber);
  for(const s of sides)box(s*(gt?.864:.814),base-.121,gt?.854:.969,gt?.104:.076,.188,gt?.096:.141,vinyl);
 }
 // Driver sits behind the rim with elbows bent and hands at 9 and 3.
 b.route(driver);
 pad(.43,seatY+.323,.018,.224,.305,.14,uniform,.73,.044);
 b.route(face);
 pad(.43,head-.139,.051,.072,.094,.072,skin,1);
 pad(.43,head,.063,.103,.139,.119,skin,.91,0,16);
 pad(.43,head+.065,.032,.109,.092,.116,0x241b1b,.84);
 pad(.43,head+.115,.052,.116,.06,.123,uniform,.6);
 pad(.43,head+.081,.191,.117,.013,.092,uniform,.8);
 pad(.43,head-.021,.176,.019,.034,.025,skin,1);
 pad(.43,head+.123,.176,.019,.021,.005,0xe4c677,1);
 box(.43,head+.012,.178,.058,.009,.009,rubber);
 for(const s of sides){
  b.route(driver);
  const hip=.43+s*.113;
  pad(hip,seatY+.155,.227,.112,.097,.276,uniform,.72);
  rail([[hip,seatY+.159,.421],[hip,.445,.636]],.09,uniform);
  pad(hip,.45,.682,.085,.061,.137,rubber);
  b.route(face);
  pad(.43+.101*s,head-.014,.05,.016,.033,.021,skin,1);
  pad(.43+.049*s,head+.012,.171,.045,.022,.01,0x10151b,.61);
  const shoulder=[.43+s*.192,head-.214,.033],elbow=[.43+s*.257,hubY-.132,.207],hand=[.43+s*.175,hubY+.02,.477];
  const upper=batch?.(),lower=batch?.();
  if(batch)limbs.push({s,upper,lower,shoulder,elbow,hand});
  b.route(upper);
  rail([shoulder,elbow],.071,uniform);pad(...shoulder,.075,.08,.076,uniform,.85);
  pad(shoulder[0]+s*.072,shoulder[1],shoulder[2],.007,.049,.039,0xc1a04e,.74);
  pad(shoulder[0]+s*.077,shoulder[1],shoulder[2],.006,.04,.031,0x203962,.79);
  b.route(lower);
  pad(...elbow,.072,.07,.069,uniform,.95);rail([elbow,hand],.046,skin);
  b.route(wheel);
  pad(...hand,.041,.06,.046,skin,.85);
  for(let i=-1;i<=2;i++)pad(hand[0]-s*.019,hand[1]+i*.021,hand[2]+.029,.036,.011,.017,skin,1,0,8);
 }
 b.route(driver);
 rail([[.645,head-.17,.09],[.24,seatY+.103,.155]],.024,0x0b121a);
 const shell=new T.Mesh(b.finish(),new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.65}));
 shell.name='Patrol cabin • driver, seating, dashboard and console';
 const screens=patrolDisplays(screenBatch,suv,base,ev,gt);
 if(!batch)return {shell,...screens};
 const part=(source,name,origin=new T.Vector3())=>{
  const g=source.finish().translate(-origin.x,-origin.y,-origin.z);
  const piece=new T.Mesh(g,shell.material);piece.position.copy(origin);piece.name=name;
  shell.add(piece);return piece;
 };
 const hub=new T.Vector3(.43,hubY,.483),axis=new T.Vector3(0,-.055,.18).normalize();
 const rim=part(wheel,'Patrol steering wheel and hands',hub);
 const officer=part(driver,'Patrol driver');
 const headMesh=part(face,'Patrol head',new T.Vector3(.43,head-.137,.044));
 const arms=limbs.map(({s,upper,lower,shoulder,elbow,hand})=>{
  const a=new T.Vector3(...shoulder),b=new T.Vector3(...elbow),c=new T.Vector3(...hand);
  const top=part(upper,'Sleeve '+s,a),bottom=part(lower,'Forearm '+s,b);
  const u=b.clone().sub(a).normalize(),v=c.clone().sub(b).normalize();
  const length=a.distanceTo(b),fore=b.distanceTo(c),grip=c.sub(hub);
  const wrist=new T.Vector3(),along=new T.Vector3(),pole=new T.Vector3(),dir=new T.Vector3();
  return ()=>{
   // The two rigid segments meet the grip rotating with the wheel.
   wrist.copy(grip).applyQuaternion(rim.quaternion).add(hub);
   const span=along.subVectors(wrist,a).length();along.normalize();
   const reach=(length*length+span*span-fore*fore)/(2*span);
   // Leave room for the dispatch unit inboard and the door pull outboard.
   pole.set(gt?.49*s:s>0?.25:-.02,-1,-.24);pole.addScaledVector(along,-pole.dot(along)).normalize();
   bottom.position.copy(a).addScaledVector(along,reach).addScaledVector(pole,Math.sqrt(Math.max(0,length*length-reach*reach)));
   top.quaternion.setFromUnitVectors(u,dir.subVectors(bottom.position,a).normalize());
   bottom.quaternion.setFromUnitVectors(v,dir.subVectors(wrist,bottom.position).normalize());
  };
 });
 return {shell,trim:part(trim,'Driver door lining'),mesh:screens.mesh,
  interior(driverView){headMesh.visible=officer.visible=!driverView;},
  update(v){
   screens.update(v);
   rim.quaternion.setFromAxisAngle(axis,-v.steering*2.1);
   headMesh.rotation.y=v.steering*.65;
   for(const pose of arms)pose();
  }
 };
}
