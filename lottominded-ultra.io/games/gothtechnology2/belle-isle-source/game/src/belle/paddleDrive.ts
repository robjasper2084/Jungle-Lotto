import * as T from 'three';
import {Finish} from './paddleModels.ts';

/** Removable through-deck electric drive. Deck shoe, steering column and
 * propeller move independently, with one indexed surface batch per part. */
export function makeKayakDrive(hull:T.Group){
 const base=new Finish(),pod=new Finish(),screw=new Finish();
 const dark=0x121619,rubber=0x202324,carbon=0x313538,edge=0x454746,metal=0xa0a6a3,orange=0xf58229;
 const column=new T.Group(),prop=new T.Group();
 column.name='Kayak drive · azimuth';column.position.set(0,0,.96);
 prop.name='Kayak drive · propeller';prop.position.set(0,-.245,-.106);
 column.add(prop);hull.add(column);
 base.box(dark,[0,.116,.96],[.213,.039,.314],.017);
 base.box(carbon,[0,.143,.96],[.187,.038,.285],.015);
 base.box(rubber,[0,.168,.96],[.139,.027,.218],.011);
 for(const sign of [-1,1]){
  base.box(dark,[sign*.078,.165,.95],[.023,.045,.24],.008);
  for(const z of [.856,1.057]){
   base.tube(metal,[sign*.079,.186,z],[sign*.079,.191,z],.007,12);
   base.tube(dark,[sign*.079,.191,z],[sign*.079,.192,z],.003,6);
  }
 }
 // Folding release tab and the coiled power lead into the starboard rail.
 base.tube(orange,[-.05,.192,.831],[.05,.192,.831],.011,14);
 base.tube(dark,[0,.18,.96],[0,.232,.96],.048,22);
 base.tube(edge,[0,.217,.96],[0,.226,.96],.049,22);
 let last:[number,number,number]=[0,.301,.932];
 for(let i=1;i<=72;i++){
  const f=i/72,a=f*14*Math.PI;
  const next:[number,number,number]=[-.237*f,.301-.157*f+.035*Math.sin(f*Math.PI)+.011*Math.sin(a),.932-.16*f+.011*Math.cos(a)];
  base.tube(dark,last,next,.0048,6);last=next;
 }
 base.box(rubber,[-.235,.13,.78],[.043,.054,.074],.012);
 // Tapered console and a fine seam between the outer cap and gasket.
 pod.tube(edge,[0,-.25,0],[0,.336,0],.019,18);
 pod.box(dark,[0,.34,0],[.081,.062,.176],.026);
 pod.box(edge,[0,.369,0],[.089,.015,.194],.007);
 pod.box(rubber,[0,.384,0],[.09,.031,.196],.015);
 pod.box(carbon,[0,.398,.014],[.058,.006,.112],.002);
 for(const x of [-.014,0,.014])pod.box(x?0x8f9287:orange,[x,.398,-.052],[.008,.004,.014],.001);
 for(const s of [-1,1])pod.box(orange,[s*.044,.382,.03],[.003,.009,.04],.001);
 pod.tube(dark,[0,-.245,-.084],[0,-.245,.086],.043,20);
 pod.tube(edge,[0,-.245,-.072],[0,-.245,-.066],.045,20);
 pod.tube(metal,[0,-.245,-.115],[0,-.245,-.082],.013,16);
 pod.box(dark,[0,-.303,.031],[.014,.073,.072],.006,.26);
 screw.tube(dark,[0,0,-.024],[0,0,.017],.025,18);
 screw.tube(metal,[0,0,-.027],[0,0,-.023],.008,6);
 for(const sign of [-1,1]){
  // Paired, pitched blades with swept tips.
  const foil:[number,number,number,number][][]=[];
  for(let i=0;i<=12;i++){
   const t=i/12,r=.018+t*.075,w=.011+.012*Math.sin(t*Math.PI)-.007*t;
   const row:[number,number,number,number][]=[];
   for(let j=0;j<=12;j++){
    const a=j/12*Math.PI*2,x=Math.cos(a)*w;
    row.push([sign*(x+.021*t*t),sign*r,.003*Math.sin(a)+x*(.75-.42*t),j<6?carbon:rubber]);
   }
   foil.push(row);
  }
  screw.loft(foil,true);
 }
 base.finish(hull,'Drive mount and power cable',.58,.17);
 pod.finish(column,'Electric steering head and lower unit',.38,.26);
 screw.finish(prop,'Swept propeller',.42,.32);
 return {column,prop};
}
