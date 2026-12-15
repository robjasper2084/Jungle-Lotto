import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

const hinges={
 frontRight:[-.88,.87,.97],rearLeft:[.884,.855,-.258],rearRight:[-.884,.855,-.258],
 trunk:[0,1.173,-1.904],roof:[0,1.511,.122]
};
const angles={frontRight:1.03,rearLeft:-1.07,rearRight:1.07,trunk:1.265,roof:.048};
const times={frontRight:.56,rearLeft:.58,rearRight:.58,trunk:.89,roof:1.33};
const names=Object.keys(hinges);
const ease=x=>x*x*(3-2*x);
const mount=(hinge,object)=>{
 object.position.copy(hinge.position).negate();
 hinge.add(object);
};

// The original CC0 cabin is a single vertex-colour mesh. Retain its attributes
// and separate the three door cards from the seats and fixed dashboard. The old
// opaque headliner is replaced by four lined rails around the actual aperture.
const trimCache=new WeakMap();
function divideCabin(mesh){
 let saved=trimCache.get(mesh.geometry);
 if(saved)return saved;
 const source=mesh.geometry,index=source.index.array;
 if(index.length<22435*3)throw Error('300S cabin geometry changed');
 const section=(...ranges)=>{
  const g=new T.BufferGeometry();
  for(const [name,attr] of Object.entries(source.attributes))g.setAttribute(name,attr);
  const parts=ranges.map(([a,b])=>index.slice(a*3,b*3));
  const array=new index.constructor(parts.reduce((size,a)=>size+a.length,0));
  let offset=0;
  for(const part of parts){array.set(part,offset);offset+=part.length;}
  return g.setIndex(new T.BufferAttribute(array,1));
 };
 saved={
  fixed:section([0,17927],[19743,21419],[22435,index.length/3]),
  frontRight:section([17927,18835]),rearRight:section([18835,19743]),rearLeft:section([21419,22327])
 };
 trimCache.set(mesh.geometry,saved);
 return saved;
}

// One mesh per finish and parent. The speaker deck is culled as a group
// when the lid is shut, including all of the cone and amplifier details.
function fittings(root,lid,roof){
 const made=[],byParent=new Map();
 const finish=(color,metalness=0,roughness=.46,emissive=0)=>{
  const m=new T.MeshStandardMaterial({color,metalness,roughness,emissive,side:T.DoubleSide});
  made.push(m);return m;
 };
 const felt=finish(0x15151a,0,.85),leather=finish(0x28282e,.02,.58);
 const metal=finish(0x9aa4ab,.77,.26),graphite=finish(0x3a3c42,.38,.36);
 const blue=finish(0x88deff,.18,.24,0x258ecc),line=finish(0x101217,.25,.37);
 const tan=finish(0x564f49,.0,.85);
 function add(parent,material,g,x=0,y=0,z=0){
  if(!byParent.has(parent))byParent.set(parent,new Map());
  const groups=byParent.get(parent);
  if(!groups.has(material))groups.set(material,[]);
  g.translate(x,y,z);
  groups.get(material).push(g);
 }
 const box=(parent,m,x,y,z,w,h,d)=>add(parent,m,new T.BoxGeometry(w,h,d),x,y,z);
 const circle=(parent,m,x,y,z,r,h,back=r)=>add(parent,m,new T.CylinderGeometry(r,back,h,48).rotateX(Math.PI*.5),x,y,z);
 const ring=(parent,m,x,y,z,r,t)=>add(parent,m,new T.TorusGeometry(r,t,8,56),x,y,z);
 // Rails replace the opaque liner. The four sides of the well follow the
 // roof crown, using the boundary vertices shared with the sliding panel.
 box(root,tan,0,1.441,-.7695,1.079,.032,.585);
 box(root,tan,0,1.441,.206,1.079,.032,.168);
 for(const s of [-1,1]){
  box(root,tan,s*.476,1.441,-.1775,.128,.032,.599);
  box(root,line,s*.417,1.456,-.1775,.015,.058,.607);
  box(root,metal,s*.395,1.448,-.175,.009,.012,.617);
 }
 const attr=roof.attributes.position,edges=new Map();
 for(const index of new Set(roof.index.array)){
  if(roof.attributes.normal.getY(index)<0)continue;
  const p=new T.Vector3().fromBufferAttribute(attr,index);
  const key=Math.abs(Math.abs(p.x)-.412)<1e-5?(p.x>0?'right':'left'):null;
  const end=Math.abs(p.z-.122)<1e-5?'front':Math.abs(p.z+.477)<1e-5?'rear':null;
  for(const side of [key,end])if(side){
   if(!edges.has(side))edges.set(side,new Map());
   edges.get(side).set((side===end?p.x:p.z).toFixed(5),p);
  }
 }
 for(const values of edges.values()){
  const path=[...values].sort(([a],[b])=>Number(a)-Number(b)).map(pair=>pair[1]);
  for(let i=1;i<path.length;i++){
   const a=path[i-1],b=path[i],delta=b.clone().sub(a),mid=a.clone().lerp(b,.5);
   if(delta.length()<1e-5)continue;
   const seal=new T.CylinderGeometry(.008,.008,delta.length()+.002,8);
   seal.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),delta.normalize()));
   add(root,line,seal,mid.x,mid.y+.002,mid.z);
   const across=Math.abs(a.x-b.x)>.00001;
   box(root,line,mid.x,(mid.y+1.43)/2,mid.z,across?Math.abs(a.x-b.x)+.001:.01,
       Math.max(.008,mid.y-1.43),across?.01:Math.abs(a.z-b.z)+.001);
  }
 }
 const deck=new T.Group();deck.name='300S · twin subwoofer installation';root.add(deck);
 const rack=new T.Group();rack.name='300S · amplifier and woofers';
 rack.rotation.set(-.54,Math.PI,0,'YXZ');rack.position.set(0,.91,-2.158);deck.add(rack);
 box(deck,felt,0,.70,-2.146,1.34,.063,.533);
 box(deck,felt,0,.89,-1.906,1.34,.436,.044);
 box(deck,line,0,.77,-2.37,1.305,.035,.073);
 for(const s of [-1,1])box(deck,felt,s*.656,.90,-2.132,.032,.382,.493);
 box(rack,leather,0,0,-.075,1.279,.396,.147);
 box(rack,graphite,0,0,.001,1.224,.368,.009);
 box(rack,blue,0,.184,.008,1.207,.006,.007);
 for(const s of [-1,1]){
  const x=.384*s;
  circle(rack,line,x,0,.016,.179,.024);
  ring(rack,metal,x,0,.032,.17,.007);
  ring(rack,blue,x,0,.037,.157,.0038);
  ring(rack,felt,x,0,.042,.14,.016);
  circle(rack,graphite,x,0,.031,.128,.032,.061);
  circle(rack,line,x,0,.047,.067,.024,.08);
  ring(rack,metal,x,0,.056,.058,.003);
  box(rack,metal,x,0,.061,.08,.009,.005);
  for(let i=0;i<8;i++)circle(rack,metal,x+.164*Math.cos(i*Math.PI/4),.164*Math.sin(i*Math.PI/4),.042,.0037,.006);
 }
 box(rack,line,0,0,.033,.33,.277,.063);
 for(const s of [-1,1]){
  box(rack,metal,.158*s,0,.067,.012,.262,.018);
  for(let j=0;j<5;j++)circle(rack,j===0?blue:metal,s*(.022+j*.023),-.098,.07,.006,.012);
 }
 for(let j=-8;j<=8;j++)box(rack,graphite,j*.016,.029,.071,.009,.167,.018);
 box(rack,metal,0,.031,.083,.17,.051,.009);
 box(rack,blue,0,.031,.09,.128,.007,.005);
 // The carpeted underside, interior lamp and latch lift with the deck lid.
 box(lid,felt,0,-.077,-.248,1.188,.033,.38);
 box(lid,blue,0,-.10,-.247,.51,.012,.012);
 for(const side of [-1,1]){
  box(lid,graphite,.577*side,-.08,-.247,.029,.038,.425);
  box(lid,metal,.557*side,-.114,-.079,.032,.137,.034);
 }
 for(const [parent,groups]of byParent)for(const [mat,items]of groups){
  const geometry=mergeGeometries(items,false);
  const mesh=new T.Mesh(geometry,mat);parent.add(mesh);made.push(geometry);
  mesh.name=parent.name+' · trim';
  for(const g of items)g.dispose();
 }
 const audioAnchor=new T.Object3D();audioAnchor.name='300S trunk audio';audioAnchor.position.set(0,.922,-2.22);root.add(audioAnchor);
 return{audioAnchor,deck,dispose(){for(const obj of made)obj.dispose()}};
}

export function chryslerBody(root,parts,material,cabin){
 const liner=cabin.getObjectByName('CabinTrim'),trim=divideCabin(liner);
 liner.geometry=trim.fixed;
 const glass=cabin.getObjectByName('CabinGlass').material;
 const roofGlass=new T.MeshPhysicalMaterial({color:0x0d1d24,metalness:.22,roughness:.09,
   clearcoat:.81,transparent:true,opacity:.77,side:T.DoubleSide,depthWrite:false});
 const panels={},windows=[];
 for(const [name,index]of Object.entries({frontRight:4,rearLeft:6,rearRight:8,trunk:10,roof:11})){
  const pivot=new T.Group();pivot.name='300S · '+name;pivot.position.fromArray(hinges[name]);root.add(pivot);
  panels[name]={pivot,open:false,progress:0};
  const outer=new T.Mesh(parts[index],name==='roof'?roofGlass:material);
  outer.name='300S '+name+' skin';mount(pivot,outer);
  if(index<10){
   const pane=new T.Mesh(parts[index+1],glass);
   pane.name=name+' glass';mount(pivot,pane);windows.push(pane);
   const card=new T.Mesh(trim[name],liner.material);
   card.name=name+' inner door';mount(pivot,card);
  }
 }
 const equipment=fittings(root,panels.trunk.pivot,parts[11]);
 function pose(){
  for(const key of names){
   const {pivot,progress}=panels[key],value=ease(progress);
   if(key==='roof'){
    const lift=ease(Math.min(1,progress/.29)),travel=ease(Math.max(0,(progress-.23)/.77));
    pivot.rotation.x=angles.roof*lift;
    pivot.position.y=hinges.roof[1]+lift*.074;
    pivot.position.z=hinges.roof[2]-travel*.634;
   }else if(key==='trunk')pivot.rotation.x=angles.trunk*value;
   else pivot.rotation.y=angles[key]*value;
  }
  equipment.deck.visible=panels.trunk.progress>.003;
 }
 function setOpen(key,open){
  panels[key].open=open;
  return {accepted:true,opening:open};
 }
 function closeAll(roof=true){for(const k of names)if(roof||k!=='roof')setOpen(k,false)}
 function state(key){
  const {open,progress,pivot}=panels[key];
  return {open,progress,angle:key==='trunk'||key==='roof'?pivot.rotation.x:pivot.rotation.y};
 }
 pose();
 return {
  audioAnchor:equipment.audioAnchor,controls:panels,
  get trunkProgress(){return panels.trunk.progress},
  get held(){return names.some(k=>k!=='roof'&&(panels[k].open||panels[k].progress>0))},
  toggle(key){return setOpen(key,!panels[key].open)},setOpen,closeAll,
  reset(){closeAll();for(const k of names)panels[k].progress=0;pose()},
  snapshot(){return {trunk:state('trunk'),rearLeft:state('rearLeft'),rearRight:state('rearRight'),
    frontRight:state('frontRight'),roof:state('roof'),held:this.held}},
  interior(on){for(const pane of windows)pane.visible=!on},
  update(dt,reduced){
   let changed=false;
   for(const k of names){
    const p=panels[k],target=Number(p.open);
    if(p.progress===target)continue;
    const step=Math.max(0,dt)/times[k];
    p.progress=reduced?target:T.MathUtils.clamp(p.progress+(p.open?step:-step),0,1);
    changed=true;
   }
   if(changed)pose();
  },
  present(values){
   ['trunk','rearLeft','rearRight'].forEach((key,i)=>{
    panels[key].progress=T.MathUtils.clamp(values[i],0,1);panels[key].open=values[i]>.5;
   });pose();
  },
  dispose(){equipment.dispose();roofGlass.dispose()}
 };
}

