import * as T from 'three';
import type {DisplayedWaterSurface,WaterPose} from './displayedWater.ts';
import {WaterWakeGrid} from './waterContactGeometry.ts';
import type {Vessel} from './riverTrafficPlan.ts';

/** Resolve trim in the water-contact frame. Scale the response by actual
 * displacement speed and hull length, without moving the waterline centre. */
export class RiverBoatMotion {
 pitch=0;
 roll=0;
 readonly speed:number;
 readonly power:number;
 readonly bowLead:number;
 readonly bowLength:number;
 readonly bowBreadth:number;
 private readonly phase:number;
 private readonly rate:number;
 private readonly heave:number;
 private readonly vessel:Vessel;
 constructor(vessel:Vessel){
  this.vessel=vessel;
  const {length,width,phase,anchored}=vessel;
  const speed=this.speed=anchored?0:Math.abs(vessel.speed);
  const froude=speed/Math.sqrt(9.81*length);
  this.power=1-Math.exp(-froude*(1.25+Math.min(3,speed)*4.4));
  this.phase=phase*Math.PI*2;
  this.rate=.61+2.4/Math.sqrt(length);
  this.heave=this.power*Math.min(.082,.018+width*.004);
  this.bowLead=Math.max(.52,width*.08);
  this.bowLength=this.bowLead+length*.43;
  this.bowBreadth=width*1.95;
 }
 update(contact:WaterPose,clock:number,still:boolean){
  this.pitch=contact.pitch;this.roll=contact.roll;
  if(still||!this.power)return;
  const t=clock*this.rate+this.phase;
  // An outboard rises slightly under way. The much longer cargo hulls
  // take several seconds to return and barely shift at the mast.
  this.pitch-=this.heave*(.32+.68*Math.sin(t))/(this.vessel.length*.5);
  this.roll+=this.heave*(.42*Math.sin(t*.73+.6)+.16*Math.sin(t*1.33))/this.vessel.width;
 }
}

/** Two independent patches on the displayed water's exact triangulation.
 * Pack them into one draw, keeping the large, empty gap under a ship out of
 * the fragment shader. A tag separates overlapping oblique grid bounds. */
export class RiverFoamGrid {
 readonly geometry=new T.BufferGeometry();
 private readonly patches:WaterWakeGrid[];
 private readonly position:T.BufferAttribute;
 private readonly index:T.BufferAttribute;
 private version=-1;
 private sternCount=-1;
 private bowCount=-1;
 private sternColumns=-1;
 private bowColumns=-1;
 private readonly motion:RiverBoatMotion;
 private readonly trail:number;
 private readonly breadth:number;
 constructor(motion:RiverBoatMotion,trail:number,breadth:number,adaptive:boolean){
  this.motion=motion;this.trail=trail;this.breadth=breadth;
  const stern=new WaterWakeGrid(trail,breadth,adaptive);
  const bow=new WaterWakeGrid(motion.bowLength,motion.bowBreadth,adaptive);
  this.patches=[stern,bow];
  const count=stern.capacity+bow.capacity;
  this.position=new T.BufferAttribute(new Float32Array(count*3),3).setUsage(T.DynamicDrawUsage);
  this.index=new T.BufferAttribute(new Uint32Array(count*6),1).setUsage(T.DynamicDrawUsage);
  this.geometry.setAttribute('position',this.position);
  this.geometry.setAttribute('forePatch',new T.BufferAttribute(new Uint8Array(count).fill(1,0,4).fill(1,stern.capacity+4),1));
  this.geometry.setIndex(this.index);this.geometry.setDrawRange(0,0);
 }
 update(sternX:number,sternZ:number,bowX:number,bowZ:number,heading:number,surface:DisplayedWaterSurface){
  const [stern,bow]=this.patches;
  stern.update(sternX,sternZ,heading,this.trail,this.breadth,surface);
  bow.update(bowX,bowZ,heading,this.motion.bowLength,this.motion.bowBreadth,surface);
  // Either patch may move without changing its triangle indices.
  const version=(stern.geometry.attributes.position as T.BufferAttribute).version+
   (bow.geometry.attributes.position as T.BufferAttribute).version;
  if(this.version===version)return;
  this.version=version;
  // WaterWakeGrid emits rectangular grids in row order. The second index
  // is the row stride (also 2 on a flat quad). Both counts and strides
  // determine the entire packed index buffer, independent of translation.
  const sn=stern.geometry.drawRange.count,bn=bow.geometry.drawRange.count;
  const sc=stern.geometry.index!.getX(1),bc=bow.geometry.index!.getX(1);
  const rebuild=sn!==this.sternCount||bn!==this.bowCount||sc!==this.sternColumns||bc!==this.bowColumns;
  // Each patch always has at least four vertices. Keep the first four
  // bow vertices next to the stern so two flat quads use one 96-byte
  // upload. This is a fixed permutation, including unused storage.
  // Triangle order, positions and the per-vertex bow tag stay together.
  const si=stern.geometry.index!.array,bi=bow.geometry.index!.array;
  const sp=stern.geometry.attributes.position.array,bp=bow.geometry.attributes.position.array;
  const sternEnd=(si[sn-1]+1)*3,bowEnd=(bi[bn-1]+1)*3;
  const target=this.position.array,offset=stern.capacity;
  target.set(bp.subarray(0,12),0);
  target.set(sp.subarray(0,sternEnd),12);
  this.position.clearUpdateRanges();
  this.position.addUpdateRange(0,sternEnd+12);
  if(bowEnd>12){
   const start=(offset+4)*3;
   target.set(bp.subarray(12,bowEnd),start);
   this.position.addUpdateRange(start,bowEnd-12);
  }
  const count=sn+bn;
  if(rebuild){
   const out=this.index.array;
   for(let i=0;i<sn;i++)out[i]=si[i]+4;
   for(let i=0;i<bn;i++)out[sn+i]=bi[i]<4?bi[i]:bi[i]+offset;
  }
  this.position.needsUpdate=true;
  if(rebuild){
   this.sternCount=sn;this.bowCount=bn;this.sternColumns=sc;this.bowColumns=bc;
   this.index.clearUpdateRanges();this.index.addUpdateRange(0,count);this.index.needsUpdate=true;
   this.geometry.setDrawRange(0,count);
  }
 }
 dispose(){for(const patch of this.patches)patch.geometry.dispose();this.geometry.dispose();}
}

// Positive distance runs aft from the stem. Follow the fine entrance of
// the bow and let both crests peel away, disperse and trail down the sides.
export const bowFoamGLSL=`
float bowWash(float distanceAft,float transverse,float lengthM,float beam,float flow,float clock){
 float u=distanceAft/lengthM;
 float pressure=smoothstep(-.25,.25,distanceAft/max(.4,.08*beam))*(1.-smoothstep(.16,.42,u));
 float slip=(distanceAft-clock*flow*.91)/max(.24,beam*.10);
 float curls=sin(1.7*slip+transverse*1.4)+.56*sin(3.8*slip-transverse*2.2+clock);
 float beamAtBow=.51*(1.-exp(-max(0.,u)*14.));
 float crest=beam*(beamAtBow+max(0.,u)*.65)+.12;
 float width=max(.13,.038*beam)*(1.+4.*max(0.,u));
 float band=abs(abs(transverse)-crest+.24*width*curls)/width;
 float froth=1.-smoothstep(.12,1.65,band);
 float lace=.73+.16*sin(5.4*slip+4.*transverse+curls)+.085*curls;
 return clamp(pressure*froth*lace,0.,1.);
}`;
