import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {applyRiverSkin} from './riverSkins.ts';
import type {VesselKind} from './riverTrafficPlan.ts';
import {buildDetailedRiverHull,RIVER_DETAIL_VERTEX_LIMIT,type RiverHullDetails} from './riverVesselGeometry.ts';
import {createMaritimeNavigation,installMaritimeMaterial,maritimeFlagGeometry,maritimeStayGeometry,observeMaritime,type MaritimeFrame,type MaritimeSample,type MaritimeOperatingState,type NavigationLamp} from './maritimePresentation.ts';
/** Each moving hull has one opaque palette mesh and separate navigation lamps. */
export function vesselModel(kind:VesselKind,length:number,width:number,weatherEnabled=false,realistic=true){
 const group=new T.Group(),parts:T.BufferGeometry[][]=Array.from({length:5},()=>[]);
 const palettes:Record<VesselKind,number[]>={freighter:[0x773b2b,0xdddaca,0x263b43,0x8d8c76,0x263232],tanker:[0x245666,0xe2e2d9,0x263941,0xa1aaa5,0x252b2c],excursion:[0xe7e1cf,0xf1eee1,0x25383b,0xba4032,0x393d38],fishing:[0xc4c5ba,0xe8e4d9,0x213b42,0x788174,0x282e2b]};
 function add(geo:T.BufferGeometry,color:number,x=0,y=0,z=0,rx=0,ry=0,rz=0,role=color){geo.applyMatrix4(new T.Matrix4().compose(new T.Vector3(x,y,z),new T.Quaternion().setFromEuler(new T.Euler(rx,ry,rz)),new T.Vector3(1,1,1)));if(weatherEnabled){const count=geo.getAttribute('position').count;geo.setAttribute('marineSurface',new T.Float32BufferAttribute(new Float32Array(count).fill(role),1));if(!geo.getAttribute('marineFlex'))geo.setAttribute('marineFlex',new T.Float32BufferAttribute(new Float32Array(count*3),3));}if(geo.index){const expanded=geo.toNonIndexed();geo.dispose();parts[color].push(expanded);}else parts[color].push(geo);}
 const box=(x:number,y:number,z:number,w:number,h:number,l:number,c:number)=>add(new T.BoxGeometry(w,h,l),c,x,y,z);
 const small=kind==='fishing',deck=small?.75:kind==='excursion'?2.2:4.2;
 const outline=[[-.42,-.5],[.42,-.5],[.5,-.36],[.5,.30],[.34,.44],[0,.5],[-.34,.44],[-.5,.30],[-.5,-.36]];
 const hull=new T.Shape(outline.map(([x,z])=>new T.Vector2(x*width,z*length)));const hullGeo=new T.ExtrudeGeometry(hull,{depth:deck+1,bevelEnabled:true,bevelSegments:1,steps:1,bevelSize:small?.15:1,bevelThickness:small?.3:1});hullGeo.rotateX(Math.PI/2);hullGeo.translate(0,deck,0);add(hullGeo,0);
 box(0,deck+.12,0,width*.81,.24,length*.84,3);
 function rail(y:number,z:number,l:number,w=width*.88){for(const side of[-1,1]){box(side*w/2,y,z,.10,.10,l,1);for(let zz=z-l/2;zz<z+l/2;zz+=small?.8:3)box(side*w/2,y-.45,zz,.09,.9,.09,1);}}
 if(kind==='freighter'||kind==='tanker'){
  const cabinZ=-length*.32;box(0,deck+4,cabinZ,width*.78,8,length*.13,1);box(0,deck+9,cabinZ+1,width*.94,2.7,length*.11,1);box(0,deck+9.3,cabinZ+length*.056,width*.83,1.3,.12,2);
  for(const side of[-1,1])box(side*width*.475,deck+9.3,cabinZ,.12,1.3,length*.075,2);
  box(0,deck+11,cabinZ,width,0.5,length*.14,3);box(0,deck+15,cabinZ-4,3,8,4,0);box(0,deck+19,cabinZ-4,3.1,1,4.1,4);
  if(kind==='freighter'){for(let z=-length*.17;z<length*.36;z+=13){box(0,deck+.4,z,width*.76,.7,10,3);box(0,deck+.85,z,width*.7,.12,9,4);}box(0,deck+1,length*.39,width*.64,2,length*.075,1);}
  else {for(const x of[-width*.22,width*.22])for(let z=-length*.15;z<length*.36;z+=12){add(new T.CylinderGeometry(3.2,3.2,9,12).rotateX(Math.PI/2),3,x,deck+2,z);}box(0,deck+4,length*.08,.8,.5,length*.55,0);}
  rail(deck+1.3,0,length*.78);
  box(0,deck+16,cabinZ+3,.25,10,.25,3);box(0,deck+20,cabinZ+3,7,.2,.2,1);
  box(0,deck+2.4,length*.31,.13,4.8,.13,4);
 }else if(kind==='excursion'){
  for(let level=0;level<3;level++){const y=deck+level*2.8;box(0,y+.1,-1,width,.25,length*.79,1);box(0,y+1.3,-3,width*.61,2.3,length*.68,1);for(let z=-length*.31;z<length*.30;z+=2.6){for(const side of[-1,1]){box(side*width*.31,y+1.4,z,.10,1.3,1.5,2);box(side*width*.47,y+1.4,z,.12,2.6,.12,1);}}rail(y+1.2,-1,length*.77);}
  box(0,deck+8.5,-1,width*1.06,.4,length*.82,1);box(0,deck+9.6,length*.24,5.5,2.1,6,1);box(0,deck+9.7,length*.29,4.6,1,.12,2);
  add(new T.CylinderGeometry(1.1,1.4,6,14),3,0,deck+11,-8);add(new T.CylinderGeometry(1.13,1.13,1,14),4,0,deck+14,-8);
  box(0,deck+11,length*.36,.15,8,.15,3);box(0,deck+12,length*.36,4,.12,.12,1);
  box(0,deck+13,-length*.29,.14,9,.14,4);
 }else{
  box(0,deck+.4,-length*.22,width*.7,.5,1,1);box(0,deck+.8,.2,width*.55,.8,1.2,1);box(0,deck+1.4,.5,width*.55,.6,.08,2);box(0,deck+2,.1,width*.86,.12,2.2,3);for(const x of[-width*.35,width*.35])box(x,deck+1,.1,.05,2,.05,4);box(0,.45,-length*.52,.5,1,.4,4);
  for(const x of[-.6,.6])add(new T.CylinderGeometry(.018,.028,2,5),4,x,1.4,-1.8,-.5,0,x*.5);
 }
 const industrial=kind==='freighter'||kind==='tanker',mastZ=industrial?-length*.32+3:kind==='excursion'?-length*.29:.1,mastY=industrial?deck+21:kind==='excursion'?deck+17.5:deck+2.7;
 if(small)box(0,deck+1.9,.1,.035,1.6,.035,4);
 if(weatherEnabled){add(maritimeFlagGeometry(small?.5:2.1,small?.24:.85),0,0,mastY-.3,mastZ,0,0,0,6);for(const side of [-1,1])add(maritimeStayGeometry(new T.Vector3(side*width*.28,deck+.7,mastZ-width*.23),new T.Vector3(0,mastY-.5,mastZ),small?.009:.022,small?.015:.035),4);}
 const fade={value:1},night={value:0};
 const paint=new T.Color();
 for(const [finish,pieces] of parts.entries()){
  // Material.color uses linear RGB in the shader. Use the same linear value
  // at every vertex of each original face, including the opaque glazing.
  paint.setHex(palettes[kind][finish]);
  for(const piece of pieces){
   const count=piece.getAttribute('position').count,colors=new Float32Array(count*3);
   for(let i=0;i<colors.length;i+=3)paint.toArray(colors,i);
   piece.setAttribute('color',new T.BufferAttribute(colors,3));
  }
 }
 const fallbackHullVertices=parts[0][0].getAttribute('position').count;
 let geometry=mergeGeometries(parts.flat())!;
 for(const pieces of parts)for(const piece of pieces)piece.dispose();
 geometry.computeBoundingSphere();
 const material=new T.MeshStandardMaterial({name:'River vessel role-based marine finish',vertexColors:true,roughness:.64,metalness:.17});
 material.onBeforeCompile=shader=>{
  shader.uniforms.vesselFade=fade;
  shader.fragmentShader='uniform float vesselFade;\n'+shader.fragmentShader;
  // Ordered screen coverage lets the bridge interior show through the
  // raked glazing without sorting transparent geometry or extra draws.
  shader.fragmentShader=shader.fragmentShader.replace('#include <alphatest_fragment>','#include <alphatest_fragment>\nif(diffuseColor.a < .99 && fract(dot(floor(gl_FragCoord.xy),vec2(.5,.25))) > diffuseColor.a) discard;\nif(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)>vesselFade)discard;');
 };
 material.customProgramCacheKey=()=>'river-vessel-fade-glazing';
 const surface=weatherEnabled?installMaritimeMaterial(material,{packed:true,flex:true,deckZ:-length*.24,deckWidth:Math.max(2,width*.5)}):undefined;
 const hullMesh=new T.Mesh(geometry,material);group.add(hullMesh);
 const cabinZ=industrial?-length*.32:small?.3:length*.24,lampY=small?deck+1.1:industrial?deck+10:deck+9.6,radius=small?.075:.25;
 const lampPlan:NavigationLamp[]=[{kind:'port',x:width*.43,y:lampY,z:cabinZ,radius},{kind:'starboard',x:-width*.43,y:lampY,z:cabinZ,radius},
  {kind:'masthead',x:0,y:small?mastY:industrial?deck+5:deck+15,z:small?.1:length*(industrial?.31:.36),radius},
  {kind:'stern',x:0,y:deck+.7,z:-length*.49,radius},{kind:'anchor',x:0,y:mastY,z:mastZ,radius},
  ...[-1,1].map(side=>({kind:'deck' as const,x:side*width*.28,y:deck+(small?1.4:1.8),z:cabinZ+length*.055,radius:small?.045:.12}))];
 if(length>=50)lampPlan.push({kind:'masthead',x:0,y:mastY,z:mastZ,radius});
 const navigation=createMaritimeNavigation(lampPlan,fade),lamps=navigation.mesh;group.add(lamps);
 // Preserve the original collider exactly, including the existing mast/nav
 // envelope. Never expand or shrink it to fit new visual art.
 const localBounds=new T.Box3().setFromObject(group).expandByScalar(.24);
 const originalVertices=geometry.getAttribute('position').count;
 let detail:RiverHullDetails|null=null,rejected:string|null=null;
 if(realistic){
  const candidate=buildDetailedRiverHull(kind,length,width,weatherEnabled);
  const bounds=candidate.geometry.boundingBox!;
  // Same .24 m allowance for animated flags and stays. Reject the art rather
  // than clamp vertices, change traffic collision, or silently raise budget.
  if(!localBounds.containsBox(bounds.clone().expandByScalar(.24)))rejected='original-collision-envelope';
  else if(candidate.details.vertices>RIVER_DETAIL_VERTEX_LIMIT[kind])rejected='vertex-budget';
  if(rejected)candidate.geometry.dispose();
  else{geometry.dispose();geometry=candidate.geometry;hullMesh.geometry=geometry;detail=candidate.details;}
 }
 if(!geometry.hasAttribute('riverPaint')){
  // Preserve the original low-detail extrusion and collision envelope.
  // Its first piece is the hull. Restrict the skin to its upright sides.
  const p=geometry.getAttribute('position'),uv=geometry.getAttribute('uv'),n=geometry.getAttribute('normal');
  const paintMask=new Float32Array(p.count);
  for(let i=0;i<fallbackHullVertices;i+=3){
   if(Math.abs(n.getX(i))<.1||Math.abs(n.getY(i))>.05)continue;
   for(let j=i;j<i+3;j++){
    paintMask[j]=1;
    uv.setXY(j,T.MathUtils.clamp(p.getZ(j)/length+.5,0,1),T.MathUtils.clamp((p.getY(j)+1)/(deck+1),0,1));
   }
  }
  geometry.setAttribute('riverPaint',new T.BufferAttribute(paintMask,1));
 }
 applyRiverSkin(material,kind);
 const realism={requested:realistic,enabled:detail!==null,rejected,originalVertices,vertices:geometry.getAttribute('position').count,details:detail};
 const unobserve=observeMaritime(group,'river-'+kind,()=>({surface:surface?.snapshot??null,weatherEnabled,realism,navigation:navigation.state,riggingMaxDisplacement:weatherEnabled?.24:0,localBounds:{min:localBounds.min.toArray(),max:localBounds.max.toArray()}}));
 return {group,fade,night,lamps,localBounds,realism,updatePresentation(frame:MaritimeFrame,sample?:Partial<MaritimeSample>,state?:MaritimeOperatingState){night.value=state?.night??sample?.night??frame.night;surface?.update(frame,sample,state);navigation.update(frame,sample,state);},presentationSnapshot:()=>({surface:surface?.snapshot??null,navigation:navigation.state}),dispose(){unobserve();surface?.dispose();navigation.dispose();geometry.dispose();material.dispose();group.removeFromParent();}};
}
