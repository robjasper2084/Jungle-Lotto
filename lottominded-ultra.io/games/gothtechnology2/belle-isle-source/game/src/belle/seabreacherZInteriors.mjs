import * as T from 'three';
const standard=(color)=>new T.MeshStandardMaterial({color,metalness:.3,roughness:.6});
const glow=(color)=>new T.MeshBasicMaterial({color});
function part(parent,name,geometry,material,x,y,z){const m=new T.Mesh(geometry,material);m.name=name;m.position.set(x,y,z);parent.add(m);return m;}
export function createZCockpit(camera){
 const root=new T.Group();root.name='Detroit Rise cockpit';camera.add(root);root.visible=false;
 const shell=standard(0x263840),frame=standard(0x627b84),screen=glow(0x102e34),teal=glow(0x45e0c3),amber=glow(0xffa14e);
 const grips=[];
 const lining=standard(0x152027);
 part(root,'Footwell',new T.BoxGeometry(1.26,.05,1.22),lining,0,-.56,-.49);
 part(root,'Console base',new T.BoxGeometry(1.25,.32,.07),shell,0,-.43,-.97);
 for(const sign of [-1,1]){
  part(root,'Cabin sidewall',new T.BoxGeometry(.065,.4,1.12),shell,sign*.59,-.363,-.48);
  part(root,'Stainless sill',new T.BoxGeometry(.07,.014,1.12),frame,sign*.59,-.16,-.48);
 }
 const hoop=part(root,'Canopy hoop',new T.TorusGeometry(.49,.024,8,42,Math.PI),frame,0,.43,-.90);
 hoop.scale.y=.59;
 part(root,'Dashboard',new T.BoxGeometry(1.15,.22,.25),shell,0,-.38,-.85);
 for(const side of [-1,1]){
  const rail=part(root,'Canopy frame '+side,new T.BoxGeometry(.04,.78,.07),frame,side*.54,.04,-.90);rail.rotation.z=side*.13;
  const grip=part(root,'Control handle '+side,new T.CylinderGeometry(.035,.038,.18,12),frame,side*.29,-.28,-.63);grip.rotation.x=.32;grips.push([grip,side]);
  part(grip,'Rubber sleeve',new T.CylinderGeometry(.037,.038,.125,16),lining,0,.015,0);
  part(grip,'Thumb cap',new T.SphereGeometry(.027,14,8),shell,0,.088,0);
  part(grip,'Trim button',new T.CylinderGeometry(.013,.013,.008,14),side<0?amber:teal,0,.11,0);
  part(grip,'Column',new T.CylinderGeometry(.015,.016,.25,16),frame,0,-.21,0);
 }
 const nose=part(root,'Silver foredeck',new T.SphereGeometry(1,32,18),standard(0x65808a),0,-.53,-1.4);
 nose.scale.set(.6,.21,.63);nose.rotation.x=-.12;
 const hood=part(root,'Instrument cowl',new T.SphereGeometry(1,32,18),lining,0,-.324,-.85);
 hood.scale.set(.54,.19,.10);
 const panel=part(root,'JASPER instrument panel',new T.BoxGeometry(.60,.19,.025),screen,0,-.29,-.714);panel.rotation.x=-.12;
 const indicators=[];
 for(let i=0;i<6;i++){
  const x=-.24+i*.096;
  part(root,'Instrument track '+i,new T.BoxGeometry(.065,.10,.009),shell,x,-.285,-.687);
  const bar=part(root,'Instrument gauge '+i,new T.BoxGeometry(.048,.09,.012),teal,x,-.285,-.677);
  indicators.push(bar);
 }
 const warning=part(root,'Emergency indicator',new T.BoxGeometry(.12,.021,.012),amber,0,-.17,-.70);warning.visible=false;
 let last=-Infinity,screenTex,ctx;
 if(typeof document!=='undefined'){
  const screen=document.createElement('canvas');screen.width=1024;screen.height=320;
  ctx=screen.getContext('2d');screenTex=new T.CanvasTexture(screen);screenTex.colorSpace=T.SRGBColorSpace;
  part(root,'Pilot display',new T.PlaneGeometry(.55,.172),new T.MeshBasicMaterial({map:screenTex,toneMapped:false}),0,-.256,-.65);
 }
 function display(s){
  for(const [grip,side]of grips){
   grip.rotation.x=.22+(s.plane||0)*.27+(s.drive||0)*.12+side*(s.helm||0)*.17;
   grip.rotation.z=(s.helm||0)*.22;
  }
  if(!ctx||performance.now()-last<65)return;
  last=performance.now();
  ctx.fillStyle='#071c26';ctx.fillRect(0,0,1024,320);ctx.textAlign='center';ctx.textBaseline='middle';
  function label(x,y,str,size,col='#d3eef3'){
   ctx.font='600 '+size+'px system-ui';ctx.fillStyle=col;ctx.fillText(str,x,y)
  }
  function gauge(x,name,value,limit){
   const max=1.55*Math.PI,start=.725*Math.PI;
   for(let i=0;i<38;i++){
    ctx.beginPath();ctx.lineWidth=12;ctx.strokeStyle=i/38<=value/limit?'#65ffdf':'#31525e';
    ctx.arc(x,159,118,start+max*i/38,start+max*(i+.77)/38);ctx.stroke();
   }
   label(x,157,value.toFixed(1),71);label(x,215,name,24,'#74ffdf');
  }
  gauge(165,'KNOTS',Math.abs(s.speed||0)*1.94384,8);gauge(859,'DEPTH · M',s.pose.depth,12);
  label(512,48,'EXPLORER   /   SILVER',29,'#84cde0');
  const degrees=(Math.round(180-s.pose.heading*180/Math.PI)%360+360)%360;
  label(512,131,('00'+degrees).slice(-3)+'°',67);
  label(512,200,Math.round(101.325+9.81*s.pose.depth)+' kPa   ·   '+(s.roll*57.296||0).toFixed(1)+'° roll',26);
  label(512,274,'CHG '+Math.round(100*s.battery)+'%   /   HULL '+Math.round(100*s.hullIntegrity)+'%',27,'#72ffda');
  screenTex.needsUpdate=true;
 }
 return {root,dispose(){screenTex?.dispose();root.removeFromParent();root.traverse(o=>{o.geometry?.dispose();o.material?.dispose()})},update(s,visible){
  root.visible=visible;if(!visible)return;display(s);
  const values=[s.depthLimit>0?s.pose.depth/s.depthLimit:0,s.foreBallast,s.aftBallast,s.battery,s.oxygen,1-s.co2];
  for(let i=0;i<indicators.length;i++){const v=Math.max(0,Math.min(1,Number.isFinite(values[i])?values[i]:0));indicators[i].scale.y=Math.max(.001,v);indicators[i].position.y=-.33+.045*v;}
  warning.visible=!!s.emergency;
 }};
}
export function furnishZHabitat(root){
 const dome=root.getObjectByName('Transparent observation dome');if(dome)dome.material.side=T.DoubleSide;
 const floor=standard(0x697b80),frame=standard(0x2a4247),teal=glow(0x69d7c4);
 part(root,'Interior walking floor',new T.CylinderGeometry(1.88,1.88,.035,32),floor,0,.305,0);
 for(const side of [-1,1]){
  part(root,'Observation bench '+side,new T.BoxGeometry(.40,.36,1.30),frame,side*1.48,.51,0);
  const console=part(root,'Ecology instrument '+side,new T.BoxGeometry(.28,.48,.56),frame,side*1.47,.72,-.88);
  part(root,'Ecology display '+side,new T.BoxGeometry(.012,.20,.39),teal,side*1.32,.86,-.88);
 }
 const ribGeometry=new T.TorusGeometry(2.07,.022,6,48,Math.PI);
 for(const angle of [0,Math.PI/2]){
  const rib=part(root,'Canopy support rib',ribGeometry,frame,0,.30,0);rib.scale.y=.83;rib.rotation.y=angle;
 }
 part(root,'Rear station transfer console',new T.BoxGeometry(.52,.48,.16),frame,0,.60,-1.58);
 part(root,'Station status display',new T.BoxGeometry(.38,.15,.014),teal,0,.73,-1.49);
}
