import * as T from 'three';
import {course,fresh,advance,progress} from './timing.mjs';
export function markers(scene){
 const n=96,root=new T.Group();root.name='Hydrofest river gates';
 scene.add(root);
 const m=new T.InstancedMesh(new T.CylinderGeometry(.68,.96,1.65,12),new T.MeshStandardMaterial({roughness:.38}),n*2);
 root.add(m);
 for(let i=0;i<n;i++)for(let j=0;j<2;j++){
  const {x,z}=course.coursePoint(course.lengthM*i/n,j?64:-64),k=i*2+j;
  m.setMatrixAt(k,new T.Matrix4().makeTranslation(x,.32,z));m.setColorAt(k,new T.Color(j?0xffbd22:0xe43a21))
 }
 const banners=course.gates.map((g,i)=>{
  const c=document.createElement('canvas');c.width=256;c.height=76;
  const ctx=c.getContext('2d');ctx.fillStyle='#08242ccc';ctx.fillRect(0,0,256,76);ctx.fillStyle='#fff';
  ctx.font='bold 36px system-ui';ctx.textAlign='center';ctx.fillText(i?'GATE '+(i+1):'START',128,52);
  const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;
  const o=new T.Sprite(new T.SpriteMaterial({map,depthWrite:false,toneMapped:false}));
  o.position.set((g.a.x+g.b.x)*.5,9,(g.a.z+g.b.z)*.5);
  o.scale.set(23,6.8,1);root.add(o);return o;
 });
 return next=>banners.forEach((o,i)=>{o.visible=i===next});
}
export function installLaps(scene,ride,pad){
 const draw=markers(scene);
 let track,prior,clock=0;
 const key=()=>'explore-river-lap-1-'+ride.sim.kind;
 function reset(){
  let best=0;try{best=Number(localStorage.getItem(key()))||0}catch{}
  track=fresh(best);prior=null;clock=0;draw(0);
 }
 const grid=document.createElement('button');grid.textContent='River lap';grid.id='river-grid';
 pad.prefs.bar.append(grid);
 const start=()=>{
  if(!ride.riding)return;
  const p=course.coursePoint(-35);ride.clear();ride.sim.reset(p.x,p.z,p.heading);reset()
 };
 grid.onclick=start;reset();
 return {reset,start,update(dt){
  const p=ride.sim.pose;
  if(prior){
   const next=advance(track,prior,p,clock,clock+dt);
   if(next.best!==track.best)try{localStorage.setItem(key(),String(next.best))}catch{}
   track=next;
  }
  clock+=dt;prior={x:p.x,z:p.z};draw(track.next);
  grid.textContent=track.started!=null||track.miss?'Restart lap':'River lap';
  return track.started!=null||track.miss||course.sweepAllowed(p,p)?progress(track,clock):'';
 }};
}
