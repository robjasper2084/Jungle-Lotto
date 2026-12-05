// Shared rendered-wave authority for the isolated training basin.
import {wakeStrength} from './seabreacherZOptics.mjs';
export const Z_WAVE_GLSL=String.raw`
uniform float zTime;
uniform vec2 zVessel;
uniform vec2 zForward;
uniform float zWake;
float zHeight(vec2 p){
 float h=sin(dot(p,vec2(.48,.34))-zTime*1.3)*.075+sin(dot(p,vec2(-.31,.63))-zTime*1.06)*.045+sin(dot(p,vec2(.14,-.19))-zTime*.66)*.08;
 vec2 d=p-zVessel;float aft=-dot(d,zForward);float side=dot(d,vec2(zForward.y,-zForward.x));
 float trail=smoothstep(0.,1.5,aft)*(1.-smoothstep(2.,14.,aft));
 float edge=exp(-pow((abs(side)-aft*.27)/.8,2.));
 return h+sin(aft*3.-zTime*5.)*edge*trail*zWake;
}
`;
const smooth=(a,b,v)=>{const t=Math.max(0,Math.min(1,(v-a)/(b-a)));return t*t*(3-2*t);};
export function zSurfaceState(time,snapshot){
 const p=snapshot?.pose;
 return {time:Number.isFinite(time)?time:0,vessel:{x:p?.x??0,z:p?.z??0},forward:{x:Math.sin(p?.heading??0),z:Math.cos(p?.heading??0)},wake:p?wakeStrength(snapshot.speed,p.depth):0};
}
export function zWaveHeight(x,z,state){
 const time=state.time,dX=x-state.vessel.x,dZ=z-state.vessel.z,aft=-(dX*state.forward.x+dZ*state.forward.z),side=dX*state.forward.z-dZ*state.forward.x;
 const trail=smooth(0,1.5,aft)*(1-smooth(2,14,aft)),edge=Math.exp(-(((Math.abs(side)-aft*.27)/.8)**2));
 return Math.sin(x*.48+z*.34-time*1.3)*.075+Math.sin(x*-.31+z*.63-time*1.06)*.045+Math.sin(x*.14-z*.19-time*.66)*.08+Math.sin(aft*3-time*5)*edge*trail*state.wake;
}
export function zSurfaceGrid(bounds){
 const width=bounds.maxX-bounds.minX,length=bounds.maxZ-bounds.minZ;
 if(![width,length,bounds.minX,bounds.minZ].every(Number.isFinite)||width<=0||length<=0)throw Error('Invalid wave grid');
 return {width,length,segmentsX:Math.min(144,Math.max(12,Math.ceil(width/.5))),segmentsZ:Math.min(144,Math.max(12,Math.ceil(length/.5))),centerX:(bounds.minX+bounds.maxX)/2,centerZ:(bounds.minZ+bounds.maxZ)/2};
}
/** Exact geometric height/normal of the displaced PlaneGeometry triangle,
 * including its Float32 vertex coordinates and b-d diagonal. The shader's
 * smooth optical normal is separate from this physical geometric normal. */
export function createZSurfaceSampler(bounds){
 const grid=zSurfaceGrid(bounds),xs=Array.from({length:grid.segmentsX+1},(_,i)=>grid.centerX+Math.fround(i*grid.width/grid.segmentsX-grid.width/2)),zs=Array.from({length:grid.segmentsZ+1},(_,i)=>grid.centerZ+Math.fround(i*grid.length/grid.segmentsZ-grid.length/2));
 const cell=(values,v,count)=>{let i=Math.max(0,Math.min(count-1,Math.floor((v-values[0])/(values.at(-1)-values[0])*count)));while(i>0&&v<values[i])i--;while(i<count-1&&v>values[i+1])i++;return i;};
 return (x,z,state)=>{
  if(![x,z,state?.time].every(Number.isFinite)||x<xs[0]||x>xs.at(-1)||z<zs[0]||z>zs.at(-1))return null;
  const ix=cell(xs,x,grid.segmentsX),iz=cell(zs,z,grid.segmentsZ),x0=xs[ix],x1=xs[ix+1],z0=zs[iz],z1=zs[iz+1],fx=(x-x0)/(x1-x0),fz=(z-z0)/(z1-z0);
  const h00=zWaveHeight(x0,z0,state),h10=zWaveHeight(x1,z0,state),h01=zWaveHeight(x0,z1,state),h11=zWaveHeight(x1,z1,state),first=fx+fz<=1;
  const dx=(first?h10-h00:h11-h01)/(x1-x0),dz=(first?h01-h00:h11-h10)/(z1-z0),length=Math.hypot(dx,1,dz);
  const height=first?h00+fx*(h10-h00)+fz*(h01-h00):h11+(1-fx)*(h01-h11)+(1-fz)*(h10-h11);
  return {kind:'authored-training-wave-mesh',height,normal:{x:-dx/length,y:1/length,z:-dz/length},cell:{x:ix,z:iz,triangle:first?0:1},time:state.time};
 };
}
