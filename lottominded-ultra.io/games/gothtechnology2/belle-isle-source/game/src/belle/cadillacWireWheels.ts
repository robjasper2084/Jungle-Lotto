import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

// Profiles are [radius, axle position, sRGB color] in the authored wheel's
// local metres. Positive X faces out on the driver's side.
type Profile=readonly (readonly [number,number,number])[];
const corners=['FL','FR','RL','RR'] as const;
const gold=0xe6ab46,brightGold=0xffcd6a;
const chrome=0xc1ccd6,brightChrome=0xf1f5fa;
// 205/50 R13. Keep the hydraulic attachment points in the GLB's axle space.
const beadRadius=13*.0254/2,sectionWidth=.205;
export const lowriderRadius=beadRadius+sectionWidth*.50;
export const hydraulicAxleHeight=.365164;

function colorize(geometry:T.BufferGeometry,colorAt:(i:number)=>number){
  const count=geometry.getAttribute('position').count,values=new Float32Array(count*3);
  const color=new T.Color();
  for(let i=0;i<count;i++)color.setHex(colorAt(i)).toArray(values,i*3);
  geometry.setAttribute('color',new T.BufferAttribute(values,3));
  geometry.deleteAttribute('uv');
  return geometry;
}

function lathe(profile:Profile,segments=40){
  const geometry=new T.LatheGeometry(profile.map(([radius,axle])=>new T.Vector2(radius,axle)),segments);
  return colorize(geometry.rotateZ(-Math.PI/2),i=>profile[i%profile.length][2]);
}

// A small repeating rubber pattern keeps the circumferential channels and
// diagonal tread blocks visible when steering without adding more meshes.
function treadPattern(){
  const width=32,height=128,texels=new Uint8Array(width*height*4);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const offset=Math.abs(y-63.5);
    const groove=Math.min(Math.abs(offset-14),Math.abs(offset-41));
    const cut=(x+offset*.58)%width;
    const shade=offset>60?255:groove<2||cut<2.5?54:groove<3||cut<3.5?152:255;
    texels.set([shade,shade,shade,255],4*(y*width+x));
  }
  const map=new T.DataTexture(texels,width,height);
  map.wrapS=T.RepeatWrapping;
  map.magFilter=T.LinearFilter;
  map.minFilter=T.LinearMipmapLinearFilter;
  map.generateMipmaps=true;
  map.needsUpdate=true;
  return map;
}

function makeWhitewall(){
  const rubber=0x1e1e20,white=0xfffcf3,half=sectionWidth/2;
  // Trace the inboard bead across the tread to the outer bead. The white
  // rubber follows the sidewall crown, with no separate decal or coplanar faces.
  const profile:Profile=[
    [beadRadius,-.086,rubber],[.214,-half,rubber],[.248,-.097,rubber],
    [.264,-.084,rubber],[lowriderRadius,-.067,rubber],[lowriderRadius,.067,rubber],
    [.264,.084,rubber],[.251,.096,0x242426],[.239,.100,0x141416],
    [.233,.101,rubber],[.2325,.101,white],[.216,half,white],[.197,.101,0xf3efe6],
    [.1965,.101,0x111113],[.188,.099,0x29292b],[.182,.096,0x141416],[beadRadius,.089,rubber],
  ];
  return makeTire(profile,64,.174,'Cadillac 205/50 R13 whitewall');
}

function makeTire(profile:Profile,segments:number,shoulderWidth:number,name:string){
  const geometry=lathe(profile,segments);
  const uv=new T.BufferAttribute(new Float32Array(geometry.getAttribute('position').count*2),2);
  for(let i=0;i<uv.count;i++){
    const axle=profile[i%profile.length][1];
    uv.setXY(i,Math.floor(i/profile.length)*44/segments,T.MathUtils.clamp(.5+axle/shoulderWidth,0,1));
  }
  geometry.setAttribute('uv',uv);
  const material=new T.MeshStandardMaterial({name,map:treadPattern(),vertexColors:true,roughness:.79});
  return {geometry,material};
}

function makeWireRim(){
  const parts=[
    lathe([
      [.237,.024,0x5f0617],[.245,.057,0x7b0a1f],[.249,.097,0x950e25],
      [.248,.116,0xd3233c],[.242,.125,0xeb3951],[.235,.125,0xab152f],
      [.227,.117,0x9b0c23],[.216,.101,0xc51532],[.209,.076,0x8b081e],[.207,.058,0x670318],
    ]),
    lathe([[.207,.059,brightGold],[.213,.048,gold],[.224,-.092,0x8c5624],[.227,-.112,gold]]),
    lathe([
      [.068,-.043,0x805225],[.071,.025,0x996928],[.067,.079,gold],[.062,.09,brightGold],
      [.045,.096,0xbe7d2d],[.043,.113,brightGold],[.032,.125,gold],[0,.129,brightGold],
    ],24),
  ];
  const axis=new T.Vector3(0,1,0),start=new T.Vector3(),end=new T.Vector3(),direction=new T.Vector3();
  const rotation=new T.Quaternion(),midpoint=new T.Vector3();
  for(let i=0;i<42;i++){
    const angle=i*Math.PI*2/42;
    for(const side of [-1,1]){
      const inner=angle+side*.34,outer=angle-side*.036;
      start.set(side>0?.076:.029,.061*Math.cos(inner),.061*Math.sin(inner));
      end.set(side>0?.056:.046,.214*Math.cos(outer),.214*Math.sin(outer));
      direction.subVectors(end,start);
      const spoke=new T.CylinderGeometry(.00165,.002,direction.length(),5,1,true);
      rotation.setFromUnitVectors(axis,direction.normalize());
      midpoint.copy(start).lerp(end,.5);
      spoke.applyQuaternion(rotation).translate(midpoint.x,midpoint.y,midpoint.z);
      parts.push(colorize(spoke,()=>side>0?brightChrome:chrome));
    }
  }
  const geometry=mergeGeometries(parts)!;
  parts.forEach(part=>part.dispose());
  // Resize the barrel and spokes together. The rolled lip sits 10 mm above the bead.
  const radialScale=(beadRadius+.010)/.249;
  geometry.scale(.096/.125,radialScale,radialScale);
  const material=new T.MeshStandardMaterial({name:'Candy red rims with chrome spokes',vertexColors:true,metalness:.77,roughness:.23});
  return new T.Mesh(geometry,material);
}

/** Fit the wine-red hydraulic car once, before the game clones the model. */
export function fitCadillacWireWheels(scene:T.Object3D){
  const chassis=scene.getObjectByName('Cadillac_Model');
  if(!chassis)throw Error('Hydraulic Cadillac root missing');
  const oldRims=corners.map(corner=>{
    const wheel=scene.getObjectByName('WheelGeometry_'+corner);
    const chrome=wheel?.children.find((part):part is T.Mesh=>
      part instanceof T.Mesh&&!Array.isArray(part.material)&&part.material.name==='Cadillac_Chrome');
    const tire=wheel?.children.find((part):part is T.Mesh=>
      part instanceof T.Mesh&&!Array.isArray(part.material)&&part.material.name==='Cadillac_Rubber');
    if(!wheel||!chrome||!tire)throw Error('Hydraulic Cadillac wheel fit missing for '+corner);
    return {corner,wheel,chrome,tire};
  });
  const rim=makeWireRim(),whitewall=makeWhitewall();
  chassis.position.y+=lowriderRadius-hydraulicAxleHeight;
  for(const {corner,wheel,chrome,tire} of oldRims){
    const replacement=rim.clone();
    replacement.name='Cadillac_Wire_Rim_'+corner;
    if(corner.endsWith('R'))replacement.rotation.y=Math.PI;
    tire.name='Cadillac_Whitewall_'+corner;
    tire.geometry=whitewall.geometry;
    tire.material=whitewall.material;
    tire.rotation.y=replacement.rotation.y;
    replacement.castShadow=chrome.castShadow;
    replacement.receiveShadow=chrome.receiveShadow;
    wheel.remove(chrome);
    wheel.add(replacement);
  }
}

// The gray Fleetwood has its own hubs and mirrors its outboard faces in
// the GLB. Keep its 195/65 R14 wheel independent of the red hydraulic fit.
const silverBead=14*.0254/2,silverWidth=.195;
export const silverTireRadius=silverBead+silverWidth*.65;

function silverWhitewall(){
  const rubber=0x1e1e20,white=0xfffcf3,half=silverWidth/2;
  return makeTire([
    [silverBead,-.080,rubber],[.246,-half,rubber],[.287,-.091,rubber],
    [silverTireRadius,-.065,rubber],[silverTireRadius,.065,rubber],[.287,.091,rubber],
    [.2545,.096,0x121215],[.254,.096,white],[.244,half,white],[.234,.096,white],
    [.2335,.096,0x111113],[silverBead,.084,rubber],
  ],48,.164,'Whitewall and tread');
}

function silverWireRim(){
  // Deep polished dish, inset twin rows of wires and a three-ear gold cap.
  // The rolled flange extends 10 mm above the bead, inside the tire width.
  const lip=silverBead+.010;
  const parts=[
    lathe([
      [silverBead,-.081,chrome],[silverBead,.079,chrome],[lip,.091,brightChrome],
      [lip-.003,.096,brightChrome],[.175,.096,chrome],[.166,.094,brightChrome],
      [.161,.084,chrome],[.154,.043,0x75808e],[.159,-.081,chrome],
    ],36),
    lathe([
      [.047,-.026,0x805225],[.050,.019,gold],[.047,.059,brightGold],[.030,.066,gold],
      [.030,.090,brightGold],[.024,.095,gold],[0,.094,0x233453],
    ],18),
  ];
  const axis=new T.Vector3(0,1,0),rotation=new T.Quaternion();
  // Build one wire per lacing direction and rotate copies around X.
  for(const side of [-1,1]){
    const inner=side*.48,outer=-side*Math.PI/72;
    const start=new T.Vector3(side>0?.052:.016,.045*Math.cos(inner),.045*Math.sin(inner));
    const end=new T.Vector3(side>0?.044:.030,.156*Math.cos(outer),.156*Math.sin(outer));
    const direction=end.clone().sub(start),mid=start.clone().lerp(end,.5);
    const wire=new T.CylinderGeometry(.00165,.002,direction.length(),4,1,true);
    wire.applyQuaternion(rotation.setFromUnitVectors(axis,direction.normalize())).translate(mid.x,mid.y,mid.z);
    colorize(wire,()=>side>0?brightChrome:chrome);
    for(let i=1;i<36;i++)parts.push(wire.clone().rotateX(i*Math.PI/18));
    parts.push(wire);
  }
  for(let i=0;i<3;i++){
    const ear=new T.CylinderGeometry(.008,.013,.049,6);
    ear.scale(.69,1,1).rotateX(.32).translate(.078,.047,.008).rotateX(i*Math.PI*2/3);
    parts.push(colorize(ear,()=>brightGold));
  }
  const geometry=mergeGeometries(parts)!;
  parts.forEach(part=>part.dispose());
  const material=new T.MeshStandardMaterial({name:'Wire wheel and crest',vertexColors:true,metalness:.74,roughness:.21});
  return {geometry,material};
}

/** Replace only the two existing wheel draws, once before cloning. The
 * body and all hub pivots move together so the tires meet the road. */
export function fitSilverCadillacWheels(scene:T.Object3D){
  const fleetwood=scene.getObjectByName('Fleetwood');
  if(!fleetwood)throw Error('Silver Cadillac root missing');
  const wheels=corners.map(corner=>{
    const wheel=fleetwood.getObjectByName('Tire'+corner);
    const find=(name:string)=>wheel?.children.find((part):part is T.Mesh=>
      part instanceof T.Mesh&&!Array.isArray(part.material)&&part.material.name===name);
    const tire=find('Whitewall and tread'),rim=find('Wire wheel and crest');
    if(!tire||!rim)throw Error('Silver Cadillac wheel fit missing for '+corner);
    return {tire,rim};
  });
  const whitewall=silverWhitewall(),wire=silverWireRim();
  fleetwood.position.y=silverTireRadius-fleetwood.getObjectByName('HubFL')!.position.y;
  for(const {tire,rim} of wheels){
    tire.geometry=whitewall.geometry;tire.material=whitewall.material;
    rim.geometry=wire.geometry;rim.material=wire.material;
  }
}

// The Fleetwood's flat rear liners cross the tread at 210 mm above the
// hubs. Recess their inner edges on the playable silver clone only. The
// outer skirts and all indices (doors, trunk and column) stay untouched.
const liners=new WeakMap<T.BufferGeometry,T.BufferGeometry>();
export function fitSilverWheelWells(body:T.Object3D){
  const trim=body.getObjectByName('Coachwork_3');
  if(!(trim instanceof T.Mesh)||trim.geometry.attributes.position.count!==9451)return;
  const source:T.BufferGeometry=trim.geometry;
  let fitted=liners.get(source);
  if(!fitted){
    fitted=source.clone();
    const p=fitted.attributes.position;
    // Two inboard rows measured on the shared silver-cadillac.glb.
    const roof=.346+silverTireRadius+.045;
    for(const id of [512,605,992,1080,1113,1114])p.setY(id,roof);
    for(const id of [635,637,643,645,866,867,1077,1115]){
      p.setXY(id,Math.sign(p.getX(id))*(.824+silverWidth/2+.0175),roof);
    }
    liners.set(source,fitted);
  }
  trim.geometry=fitted;
}

// The transplanted silver cabin includes a small underside strip from
// the donor's wheel arches. It crosses the tire when the opposite front
// corner lifts. Keep the red liners and omit only the duplicate strip.
function omitDonorLiner(body:T.Object3D){
  const cabin=body.getObjectByName('MatchedCadillacCabin')?.getObjectByName('Coachwork_3');
  if(!(cabin instanceof T.Mesh)||cabin.geometry.attributes.position.count!==9451)return;
  const source:T.BufferGeometry=cabin.geometry,index=source.index;
  if(!index)return;
  let fitted=liners.get(source);
  if(!fitted){
    const kept:number[]=[];
    const shelf=(id:number)=>id===512||id===635||id===866||id===992||id===1080||id===1114;
    for(let i=0;i<index.count;i+=3){
      const a=index.getX(i),b=index.getX(i+1),c=index.getX(i+2);
      if(!shelf(a)&&!shelf(b)&&!shelf(c))kept.push(a,b,c);
    }
    fitted=new T.BufferGeometry();
    for(const [name,attribute] of Object.entries(source.attributes))fitted.setAttribute(name,attribute);
    fitted.setIndex(kept);
    fitted.boundingBox=source.boundingBox?.clone()??null;
    fitted.boundingSphere=source.boundingSphere?.clone()??null;
    liners.set(source,fitted);
  }
  cabin.geometry=fitted;
}

/** Recess the hydraulic car's inner wheel tubs, leaving the painted
 * fenders, skirt openings and chassis/ram pivot positions untouched. */
export function fitHydraulicWheelWells(body:T.Object3D){
  const trim=body.getObjectByName('Cadillac_Body_Mesh_6');
  if(!(trim instanceof T.Mesh)||trim.geometry.attributes.position.count!==3703)return;
  const source:T.BufferGeometry=trim.geometry;
  let fitted=liners.get(source);
  if(!fitted){
    fitted=source.clone();
    const p=fitted.attributes.position;
    const moved=new Set<number>();
    // The original front lip shares its edge with the chrome trim. Move
    // only the next strip inward from that lip, leaving a short return.
    const frontEdge=new Set([726,200,725,187,742,746,203,740,186,1052,406,1051,396,1066,1070,409,1064,395]);
    const arch=.43;
    // Leave clearance on the inboard sidewall as the chassis rolls
    // across the rear axle when switching three-wheel stances.
    for(const id of [142,243,221,350,325,424]){
      p.setX(id,Math.sign(p.getX(id))*.65);
      moved.add(id);
    }
    for(let id=0;id<p.count;id++){
      const x=p.getX(id),y=p.getY(id),z=p.getZ(id),front=z>0;
      const lateral=Math.abs(x),dz=Math.abs(z)-1.6064315;
      // These inboard strips on hydraulics-cadillac.glb include the
      // flat rear shelf, only 210 mm above the axle before fitting.
      if(front){
        if(lateral<.51||lateral>.56||y<.676||Math.abs(dz)>.29)continue;
        if(frontEdge.has(id))p.setX(id,Math.sign(x)*.955);
      }else{
        if(lateral<.663||lateral>.69||y<.55||Math.abs(dz)>.32)continue;
        if(lateral>.68)p.setX(id,Math.sign(x)*.95);
      }
      p.setY(id,Math.max(y,hydraulicAxleHeight+Math.sqrt(arch*arch-dz*dz)));
      moved.add(id);
    }
    fitted.computeVertexNormals();
    const normal=source.attributes.normal;
    if(normal)for(let i=0;i<p.count;i++)if(!moved.has(i))
      fitted.attributes.normal.setXYZ(i,normal.getX(i),normal.getY(i),normal.getZ(i));
    liners.set(source,fitted);
  }
  trim.geometry=fitted;
  omitDonorLiner(body);
}
