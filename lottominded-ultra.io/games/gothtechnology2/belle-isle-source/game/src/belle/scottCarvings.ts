import * as T from 'three';
import type {scottLayout} from './fountainLayout.ts';

type XYZ=[number,number,number];

/** Original low-relief carving around the shipped Scott lion heads, upper
 * bowl and drum. All the stone joins the existing opaque cascade draw. */
export function scottCarvings(p:ReturnType<typeof scottLayout>){
 const pieces:T.BufferGeometry[]=[];
 let yaw=0;
 function place(g:T.BufferGeometry){
  g.rotateY(yaw);g.scale(p.scale,1,p.scale);g.translate(p.x,2.12,p.z);pieces.push(g);
 }
 function oval(x:number,y:number,z:number,sx:number,sy:number,sz:number,lean=0){
  const small=Math.max(sx,sy,sz)<.15;
  const g=new T.SphereGeometry(1,small?8:10,small?4:7).scale(sx,sy,sz);
  g.rotateZ(lean);place(g.translate(x,y,z));
 }
 function ribbon(points:XYZ[],r:number){
  const path=new T.CatmullRomCurve3(points.map(pt=>new T.Vector3(...pt)));
  place(new T.TubeGeometry(path,5,r,5,false));
 }
 for(let side=0;side<4;side++){
  yaw=side*Math.PI/2;
  // The mouth remains open on the authored jet centerline, z=10.35.
  for(const sign of [-1,1]){
   oval(sign*.235,2.985,10.26,.15,.08,.10,sign*.14);
   ribbon([[sign*.08,3.10,10.27],[sign*.25,3.17,10.26],[sign*.41,3.08,10.16]],.055);
   oval(sign*.20,2.79,10.43,.225,.115,.11);
   for(let toe=0;toe<3;toe++)oval(sign*.40+(toe-1)*.13,1.91,10.61,.08,.10,.11);
   for(let curl=0;curl<5;curl++){
    const h=2.53+curl*.16,x=sign*(.48+.08*Math.sin(curl*.8));
    ribbon([[x*.73,h+.12,10.12],[x,h+.04,9.99],[x*1.09,h-.14,9.76],[x*.94,h-.28,9.62]],.091);
   }
   oval(sign*.43,3.43,9.87,.13,.16,.1,-sign*.25);
  }
  oval(0,2.94,10.46,.145,.085,.10);
  // Kneeling figures and scallop shells beneath the lip of the upper bowl.
  oval(0,6.19,1.63,.36,.47,.34);
  oval(0,6.61,1.79,.33,.43,.26,-.16);
  oval(.12,7.04,1.86,.225,.255,.215,-.18);
  oval(.13,7.18,1.79,.237,.15,.209);
  for(const s of [-1,1]){
   ribbon([[s*.24,6.78,1.79],[s*.41,6.53,1.92],[s*.35,6.38,2.08],[s*.14,6.28,2.21]],.103);
   ribbon([[s*.22,6.20,1.70],[s*.38,5.98,1.96],[s*.24,5.79,2.08]],.133);
  }
  const fan=new T.SphereGeometry(1,16,8,0,Math.PI*2,0,Math.PI/2);
  fan.scale(.46,.16,.31);place(fan.translate(0,6.04,2.04));
 }
 for(let i=0;i<64;i++){
  yaw=i*Math.PI/32;
  oval(0,8.16,3.37,.084,.079,.045,.36);
 }
 return pieces;
}
