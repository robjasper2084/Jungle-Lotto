import * as T from 'three';
import {WakeHistory} from './boatEffectsState.ts';
import {getDisplayedWater,type DisplayedWaterSurface} from './displayedWater.ts';
import {WaterContactStrip} from './waterContactGeometry.ts';
import {attachDetroitRiverFoam} from './detroitRiverBedFoam.ts';
import {DETROIT_RIVER_REALISM_ENABLED,getDetroitRiverEnvironment} from './detroitRiverEnvironment.ts';
import type {BoatController} from './boatController.ts';

import {aerationGLSL} from './wakeFoam.ts';

/** One transparent draw with fixed buffers. Its clipped faces match the
 * displayed water triangles, including flat Smooth and inland water. */
export class BoatWake{
 readonly history=new WakeHistory();
 private strip=new WaterContactStrip();private material:T.ShaderMaterial;private mesh:T.Mesh;private surface?:DisplayedWaterSurface;
 private lastGeometryKey='';
 private corners=Array.from({length:4},()=>[0,0,0,0,0] as [number,number,number,number,number]);
 private scene:T.Scene;
 private current?:T.Vector2;
 constructor(scene:T.Scene,realism=DETROIT_RIVER_REALISM_ENABLED){
  this.scene=scene;
  this.material=new T.ShaderMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,uniforms:{time:{value:0},light:{value:1}},
   vertexShader:'attribute float opacity;varying vec2 vUv;varying float vAlpha;void main(){vUv=uv;vAlpha=opacity;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
   fragmentShader:`uniform float time;uniform float light;varying vec2 vUv;varying float vAlpha;
    void main(){float x=abs(vUv.x*2.-1.);float ripple=sin(vUv.y*5.+sin(vUv.x*24.)-time*.8)*.5+.5;
    float crest=exp(-pow((x-.78)*9.,2.));float churn=(1.-smoothstep(.0,.65,x))*.24;
    float foam=(crest+churn)*(.45+.55*ripple)*(1.-smoothstep(.88,1.,x));gl_FragColor=vec4(vec3(.79,.93,.96)*light,foam*vAlpha*.48);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
   }`});
  if(realism){
   this.current=getDetroitRiverEnvironment(scene).current;
   this.material.uniforms.subWake={value:false};
   this.material.fragmentShader=aerationGLSL+`uniform bool subWake;
    uniform float time;uniform float light;varying vec2 vUv;varying float vAlpha;
    void main(){
     float across=vUv.x*2.-1.;
     vec4 wash=wakeFoam(across,vUv.y*(subWake?1.6:.92),time,vAlpha);
     float crest=wash.y,churn=wash.z,ripple=wash.w;
     gl_FragColor=vec4(vec3(.79,.93,.96)*light,min(.96,wash.x*vAlpha));
     #include <tonemapping_fragment>
     #include <colorspace_fragment>
    }`;
  }
  attachDetroitRiverFoam(scene,this.material,'vec3(.79,.93,.96)*light',
   'smoothstep(.1,.64,vAlpha)*max(.42*crest,churn*3.6)*(.6+.4*ripple)','light',realism);
  this.mesh=new T.Mesh(this.strip.geometry,this.material);this.mesh.name='Persistent hull wake';this.mesh.frustumCulled=false;this.mesh.visible=false;scene.add(this.mesh);
 }
 break(){this.history.break();}
 /** The river pilot and the hydroplane are mutually exclusive. Share the
  * existing contact strip, but never join a new surface run to an old one. */
 private subDirection=0;
 private boatDirection=0;
 updateSub(dt:number,pose:{x:number;z:number;heading:number;depth:number},speed:number,altitude:number,light:number,reduced:boolean,load=0,yawRate=0){
  const surface=getDisplayedWater(this.scene);
  if(!surface)return;
  const {x,z,heading,depth}=pose;
  const direction=!reduced&&altitude===0&&depth<.55&&Math.abs(speed)>1.5?Math.sign(speed):0;
  if(direction!==this.subDirection){this.break();this.subDirection=direction;}
  this.history.advance(dt);
  if(direction){
   if(this.current)this.material.uniforms.subWake.value=true;
   const h=heading+(direction<0?Math.PI:0);
   const contact=1-T.MathUtils.smoothstep(depth,.1,.55);
   const power=Math.min(1,Math.abs(speed)/8),fan=Math.min(1,.68*power+.55*load);
   this.history.add(x-Math.sin(h)*1.1,z-Math.cos(h)*1.1,h,1.55+(this.current?1.25:.8)*fan,contact*Math.min(1,power+.28*load),fan,yawRate);
  }
  this.draw(surface,light);
 }
 endSub(){this.subDirection=0;this.break();}
 update(dt:number,sim:BoatController|undefined,running:boolean,waterTime=0,light=1,reduced=false){
  this.surface=getDisplayedWater(this.scene)??sim?.water??this.surface;
  const surface=this.surface,h=this.history;if(!surface)return;
  if(running){
   h.advance(dt);
   const direction=sim&&Math.abs(sim.pose.speed)>1.5&&!(this.current&&sim.waveState.airborne)?Math.sign(sim.pose.speed):0;
   if(direction!==this.boatDirection){this.break();this.boatDirection=direction;}
   if(sim&&direction){
    if(this.current)this.material.uniforms.subWake.value=false;
    const p=sim.pose,heading=p.heading+(p.speed<0?Math.PI:0),t=sim.telemetry;
    const load=Math.min(1,Math.abs(p.speed)/16),boost=this.current&&!reduced;
    const fan=boost?Math.min(1,.6*load+.4*t.planing+.28*sim.waveState.slamLevel):undefined;
    h.add(p.x-Math.sin(heading)*sim.profile.length*.46,p.z-Math.cos(heading)*sim.profile.length*.46,heading,
     sim.profile.beam+(fan??0)*1.5,load,fan,boost?t.yawRate*1.9:0);
   }
  }
  this.draw(surface,light,waterTime);
 }
 private draw(surface:DisplayedWaterSurface,light:number,waterTime=0){
  const h=this.history;
  if(h.count<2){this.mesh.visible=false;this.lastGeometryKey='';return;}
  const frame=surface.snapshot(),last=h.at(h.count-1),geometryKey=[h.time,h.head,h.count,last?.x,last?.z,frame.time,frame.centreX,frame.centreZ,frame.flat,frame.scale].join(',');this.material.uniforms.time.value=frame.time??waterTime;this.material.uniforms.light.value=light;
  if(geometryKey===this.lastGeometryKey)return;this.lastGeometryKey=geometryKey;
  this.strip.begin(surface);
  for(let i=1;i<h.count;i++){
   const a=h.at(i-1)!,b=h.at(i)!;if(a.chain!==b.chain)continue;
   for(let side=0;side<4;side++){
    for(let j=0;j<4;j++){
     const row=j<2?a:b,index=j<2?i-1:i,u=(side+j%2)/4,age=h.time-row.time,p=this.corners[j];
     const fan=row.fan??0,opening=row.fan!==undefined&&this.current&&!this.material.uniforms.subWake.value?age*2.45:age;
     const spread=age*1.1+fan*(this.current?7.8:4.2)*opening/(1+opening);
     const head=row.fan!==undefined&&h.at(index+1)?.chain!==row.chain;
     const tail=row.fan!==undefined&&h.at(index-1)?.chain!==row.chain;
     const offset=(u-.5)*(head?row.width*.48:row.width+spread)-(row.carve??0)*spread*.18,drift=row.fan===undefined?0:age;
     // Taper both ends of each disconnected run, including the first
     // contact after landing. Never bridge a stretch of open water.
     const nose=head?1.65:tail?-.75:0;
     p[0]=row.x+row.dz*offset+drift*(this.current?.x??0)+nose*row.dx;
     p[1]=row.z-row.dx*offset+drift*(this.current?.y??0)+nose*row.dz;
     p[2]=u;p[3]=row.distance+nose;p[4]=head||tail?0:row.power*Math.pow(Math.max(0,1-age/h.lifetime),2)*Math.min(1,index/3);
    }
    const [a0,a1,b0,b1]=this.corners;this.strip.triangle(a0,a1,b0);this.strip.triangle(a1,b1,b0);
   }
  }
  this.strip.finish();this.mesh.visible=this.strip.geometry.drawRange.count>0;
 }
 diagnostics(){return{...this.strip.diagnostics(),samples:this.history.count,capacitySamples:this.history.capacity,ageTime:this.history.time,visible:this.mesh.visible};}
 dispose(){this.mesh.removeFromParent();this.strip.dispose();this.material.dispose();}
}
