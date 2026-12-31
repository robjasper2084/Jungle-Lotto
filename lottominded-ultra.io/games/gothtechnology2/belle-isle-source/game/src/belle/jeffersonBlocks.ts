import {prepareJeffersonShadow} from './jeffersonShadowRange.ts';
import * as T from 'three';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {gunzip} from 'fflate';
import index from './jeffersonDistrict.json' with {type:'json'};
import {JEFFERSON_CANOPY_ID} from './jeffersonBlockIds.ts';
import {districtCollisionBuildings} from './detroitGround.ts';
import {jeffersonBanners} from './jeffersonBanners.ts';
import {FixedSceneryGroup} from './fixedSceneryGroup.ts';
import type {ParkTerrain,Point} from './terrain.ts';


export const districtStops=[
 {name:'Meldrum storefronts',x:-514.16,z:239.75,lookX:-518.04,lookZ:232.75,pitch:-.1,description:'Walk the café frontage across from the Serengeti arts block.'},
 {name:'East Grand Boulevard shops',x:10.79,z:-72.6,lookX:4.49,lookZ:-83.97,pitch:-.07,description:'Explore the murals and shops at the Belle Isle approach.'},
 {name:'Detroit Naval Armory',x:307.16,z:-272.15,lookX:322.46,lookZ:-244.5,pitch:-.14,description:'See the roof pennants and riverside façade along East Jefferson.'},
 {name:'Jeffersonian Apartments',x:449.05,z:-395.55,lookX:470.65,lookZ:-356.54,pitch:-.48,description:'Look up across the tower balconies and the east end of the district.'}
] as const;

const C=612.26/Math.hypot(338.97,612.26),S=338.97/Math.hypot(338.97,612.26);
export function fromBridgeGrid(x:number,y:number):Point{
 return [94.62+C*x-S*(y+190),161.41-S*x-C*(y+190)];
}
export function districtCollisions(terrain:ParkTerrain){
 // Retain the original footprint and collision base, including building IDs
 // shared by driving, aircraft and the on-foot camera.
 const tops=new Map(index.records.map(b=>[b.id,b.top]));
 const boxes=new Map(terrain.boxes.map(box=>[box.points,box]));
 for(const site of [...terrain.map.buildings,...districtCollisionBuildings]){
  const height=tops.get(site.id.replace(/-collision-\d+$/,''));
  if(height!==undefined){
   const solid=boxes.get(site.points);
   if(solid)solid.height=Math.max(solid.height,height);
  }
 }
 // OSM maps the station roof as a building. Replace that one wall volume
 // with a raised slab. Vehicle and pedestrian ground probes can pass beneath
 // it, while aircraft and third-person cameras still hit the actual roof.
 const canopy=terrain.map.buildings.find(b=>b.id===JEFFERSON_CANOPY_ID);
 const original=canopy&&boxes.get(canopy.points);
 if(!original)return;
 function island(bx:number,w:number,d:number,base:number,height:number){
  const points=[[-w,-d],[w,-d],[w,d],[-w,d],[-w,-d]].map(([u,v])=>fromBridgeGrid(bx+u,70.978+v));
  const xs=points.map(p=>p[0]),zs=points.map(p=>p[1]);
  return {minX:Math.min(...xs),maxX:Math.max(...xs),minZ:Math.min(...zs),maxZ:Math.max(...zs),base,height,points};
 }
 // Preserve the box identity for existing vehicle probes. Only the four
 // supports obstruct ground travel. Use the established elevated-sign
 // collider for the fascia and roof, on the same 32 m flight spatial grid.
 Object.assign(original,island(104.438,.92,1.57,2,4.68));
 for(const bx of [111.438,119.438,126.438])terrain.boxes.push(island(bx,.92,1.57,2,4.68));
 // Circumscribed discs meet at each cell corner. No holes for vertical
 // rays, and the maximum edge overhang stays under 21 cm.
 const dx=29.492/32,dz=11.454/12,radius=Math.hypot(dx,dz)/2+1e-6;
 for(let i=0;i<32;i++)for(let j=0;j<12;j++){
  const [x,z]=fromBridgeGrid(115.438+(i-15.5)*dx,70.978+(j-5.5)*dz);
  terrain.flightSolids.add({kind:'sign',x,z,bottom:6.55,top:7.08,radius});
 }
}

export async function unpack(bytes:Uint8Array<ArrayBuffer>){
 if(bytes[0]!==31||bytes[1]!==139)return bytes;
 if(typeof DecompressionStream!=='undefined'){
  const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
 }
 return new Promise<Uint8Array>((ok,fail)=>gunzip(bytes,(err,raw)=>err?fail(err):ok(raw)));
}
export async function decodeDistrict(bytes:Uint8Array<ArrayBuffer>){
 const raw=await unpack(bytes);
 if(raw.length!==index.bytes)throw Error('Incomplete Jefferson district package');
 await MeshoptDecoder.ready;
 let at=0;
 const take=(n:number)=>{if(n<=0||at+n>raw.length)throw Error('Invalid Jefferson mesh range');return raw.subarray(at,at+=n);};
 const blocks=[];
 for(const [x,y,z,scale,n,ni,vb,ib] of index.tiles){
  const vertices=new Uint8Array(n*12);
  const ix=n>65535?new Uint32Array(ni):new Uint16Array(ni);
  MeshoptDecoder.decodeVertexBuffer(vertices,n,12,take(vb));
  MeshoptDecoder.decodeIndexBuffer(new Uint8Array(ix.buffer),ni,ix.BYTES_PER_ELEMENT,take(ib));
  const xyz=new Int16Array(n*3),norm=new Int8Array(n*3),codes=new Uint8Array(n),visibility=new Uint8Array(n);
  const source=new Int16Array(vertices.buffer);
  for(let i=0;i<n;i++){
   const j=i*3,k=i*6,a=i*12;
   xyz[j]=source[k];xyz[j+1]=source[k+1];xyz[j+2]=source[k+2];
   visibility[i]=vertices[a+6];
   norm[j]=vertices[a+8];norm[j+1]=vertices[a+9];norm[j+2]=vertices[a+10];codes[i]=vertices[a+11];
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.BufferAttribute(xyz,3));
  g.setAttribute('normal',new T.BufferAttribute(norm,3,true));
  g.setAttribute('districtFinish',new T.BufferAttribute(codes,1));
  g.setAttribute('districtVisibility',new T.BufferAttribute(visibility,1,true));
  g.setIndex(new T.BufferAttribute(ix,1));g.computeBoundingSphere();
  // Allow for wind in the Armory pennants without disabling frustum culling.
  g.boundingSphere!.radius+=.7/scale;
  blocks.push({g,x,y,z,scale,glass:codes.some(c=>c>=6&&c<=10||c===16||c===13||c===32)});
 }
 if(at!==raw.length)throw Error('Unknown Jefferson package revision');
 return blocks;
}

export function frontageMaterial(maps:readonly T.Texture[]){
 const [brick,ashlar,mural,honey,concrete]=maps;
 for(const map of maps){
  map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
  if(map!==mural)map.wrapS=map.wrapT=T.RepeatWrapping;
  map.needsUpdate=true;
 }
 const seconds={value:0},night={value:0},motion={value:0};
 const palette=index.materials.map(([,r,g,b])=>new T.Color(+r,+g,+b));
 const finishes=index.finishes.map(([r,m,span,depth])=>new T.Vector4(r,m,span,depth));
 const surface=new T.MeshStandardMaterial({roughness:.82,side:T.DoubleSide});
 surface.name='Jefferson • kiln brick, limestone, glazed bays and brass';
 surface.customProgramCacheKey=()=> 'jefferson-blender-2';
 surface.onBeforeCompile=s=>{
  Object.assign(s.uniforms,{jfTime:seconds,jfNight:night,jfMotion:motion,jfPalette:{value:palette},jfFinishes:{value:finishes},
    jfBrick:{value:brick},jfStone:{value:ashlar},jfArt:{value:mural},jfBuff:{value:honey},jfCement:{value:concrete}});
  const common=`
   uniform float jfTime,jfNight,jfMotion;
   varying vec3 jfPoint;
   varying vec3 jfTint;
   varying vec3 jfPlane;
   varying float jfCode,jfAccess;
   varying vec4 jfPhysical;
  `;
  s.vertexShader=common+`
    attribute float districtFinish,districtVisibility;
    uniform vec4 jfFinishes[33];
    uniform vec3 jfPalette[33];
  `+s.vertexShader.replace('#include <begin_vertex>',`
    #include <begin_vertex>
    jfTint=jfPalette[int(districtFinish+.5)];
    jfPhysical=jfFinishes[int(districtFinish+.5)];
    jfAccess=districtVisibility;
    jfCode=districtFinish;
    jfPoint=(modelMatrix*vec4(position,1.)).xyz;
    jfPlane=normal;
    if(districtFinish>31.5){
      float east=dot(jfPoint.xz-vec2(94.62,161.41),vec2(.874868772,-.484360023));
      float tip=clamp((east-(east<400.?376.4:413.6))/3.36,0.,1.);
      // These meshes are on the same 1/256 m grid as the buildings.
      float gust=2.1*jfTime-5.8*tip+1.9*jfPoint.y;
      transformed.xz+=vec2(-.484360023,-.874868772)*256.*tip*(.27*sin(gust)+.12*sin(1.81*gust))*jfMotion;
      transformed.y+=256.*tip*tip*(.074*cos(gust)*jfMotion-.07);
    }
  `);
  s.fragmentShader=common+`
    uniform sampler2D jfBrick,jfStone,jfArt,jfBuff,jfCement;
  `+s.fragmentShader.replace('#include <color_fragment>',`
    #include <color_fragment>
    int j=int(jfCode+.5);
    vec3 nWall=normalize(jfPlane);
    // Recover Blender's Z-up Object coordinates before box projection.
    vec2 base=jfPoint.xz-vec2(94.62,161.41);
    vec2 e=vec2(.874868772,-.484360023),n=vec2(-.484360023,-.874868772);
    float east=dot(base,e),north=dot(base,n)-190.;
    vec3 bn=vec3(dot(nWall.xz,e),dot(nWall.xz,n),nWall.y);
    vec3 ab=abs(bn);
    vec2 faceUV=vec2(ab.x>ab.y?(bn.x<0.?-north:north):(bn.y>0.?-east:east),jfPoint.y-2.);
    if(ab.z>max(ab.x,ab.y))faceUV=vec2(bn.z<0.?-east:east,north);
    vec2 uvMeters=faceUV/jfPhysical.z;
    vec3 tint=jfTint,texel=vec3(1.);
    bool glazing=(j>=6&&j<=10)||j==13||j==16;
    vec3 spill=vec3(0.);
    if(j==0||j==2)texel=texture2D(jfStone,uvMeters).rgb;
    else if(j==20||j==22)texel=texture2D(jfBrick,uvMeters).rgb;
    else if(j==24)texel=texture2D(jfBuff,uvMeters).rgb;
    else if(j==1||j==15||j==17)texel=texture2D(jfCement,uvMeters).rgb;
    else if(j==31){
     vec2 art=vec2(.5-(north-(north>90.?103.9705:78.5074))/5.1632,(jfPoint.y-2.392)/2.908);
     tint=texture2D(jfArt,clamp(art,0.,1.)).rgb;
     spill=.19*tint;
    }else if(j==32){
     float h=(jfPoint.y-13.87)/1.68;
     tint=east<400.?vec3(.013,.055,.143):vec3(.021,.181,.148);
     if(abs(h-.5)<.081)tint=vec3(.89,.57,.19);
     else if(abs(h-.5)>.425)tint=vec3(.93,.85,.64);
    }else if(glazing){
     vec3 eye=normalize(cameraPosition-jfPoint);
     faceUV=vec2(dot(jfPoint.xz,vec2(nWall.z,-nWall.x)),jfPoint.y);
     vec2 windowID=floor(faceUV/vec2(3.2,3.1));
     float rand=fract(sin(dot(windowID,vec2(97.23,41.77)))*4171.);
     float occupied=(j==13?1.:smoothstep(.79,.96,rand))*(.93+.07*sin(jfTime*.28+rand*70.)*jfMotion);
     // A second, recessed plane behind the glass shifts with the viewer.
     // The ground-floor fixtures stay lit while individual upper units fade.
     vec2 back=faceUV-vec2(dot(eye.xz,vec2(nWall.z,-nWall.x)),eye.y)*1.35/max(.32,abs(dot(eye,nWall)));
     float ground=1.-smoothstep(5.05,5.6,jfPoint.y);
     float fixtures=.24+.4*pow(max(0.,cos(2.15*back.x)),12.)*smoothstep(3.35,4.6,back.y);
     float shade=1.-.38*step(.92,fract(.29*back.x));
     occupied=max(occupied,ground*fixtures*shade);
     float blinds=.94+.06*cos(jfPoint.y*30.)*(1.-smoothstep(.02,.15,fwidth(jfPoint.y)));
     // Reflections come from the game's sky. Keep the source daytime emission.
     spill=j==13?vec3(1.,.45908,.12753)*.16:tint*.07;
     spill+=vec3(1.,.53,.205)*occupied*blinds*jfNight;
    }else if(j==12||j==29||j==27){
     spill=tint*((j==27?1.8:(j==12?.58:.49))+jfNight*(j==27?.9:1.65));
    }
    diffuseColor.rgb*=tint*texel;
    float jfHeight=dot(texel,vec3(.2126,.7152,.0722))*jfPhysical.w;
  `).replace('#include <roughnessmap_fragment>',`
    #include <roughnessmap_fragment>
    roughnessFactor=jfPhysical.x;
  `).replace('#include <metalnessmap_fragment>',`
    #include <metalnessmap_fragment>
    metalnessFactor=jfPhysical.y;
  `).replace('#include <normal_fragment_maps>',`
    #include <normal_fragment_maps>
    // Surface gradient from the same height sample as the source bump node.
    vec3 jx=dFdx(-vViewPosition),jy=dFdy(-vViewPosition);
    vec3 ja=cross(jy,normal),jb=cross(normal,jx);
    float jd=dot(jx,ja);
    normal=normalize(normal-sign(jd)*(dFdx(jfHeight)*ja+dFdy(jfHeight)*jb)/max(abs(jd),1e-10));
  `).replace('#include <aomap_fragment>',`
    #include <aomap_fragment>
    reflectedLight.indirectDiffuse*=jfAccess;
    reflectedLight.indirectSpecular*=jfAccess;
  `).replace('#include <emissivemap_fragment>',`
    #include <emissivemap_fragment>
    totalEmissiveRadiance+=spill;
  `);
 };
 return {surface,seconds,night,motion};
}

// Request the required bytes and surface images without creating any scene
// objects, uploading textures or changing the order of the shadow casters.
// Keep mesh decoding and all geometry allocation at the normal install point.
export function preloadJeffersonAssets(){
 const path='./belle/approach/';
 const loader=new T.TextureLoader();
 const bytes=fetch(T.DefaultLoadingManager.resolveURL(path+'district.bin')).then(async r=>{
  if(!r.ok)throw Error('Jefferson district unavailable ('+r.status+')');
  return new Uint8Array(await r.arrayBuffer());
 });
 const maps=Promise.all(index.maps.map(({name})=>loader.loadAsync(path+name+'.webp')));
 // This may reject before world construction settles. Observe early errors
 // here and propagate the original rejection at the required handoff.
 void bytes.catch(()=>{});void maps.catch(()=>{});
 return {bytes,maps};
}

export async function loadJeffersonArchitecture(mainCamera:T.Camera,probe=false,pending=preloadJeffersonAssets()){
 const [blocks,maps]=await Promise.all([pending.bytes.then(decodeDistrict),pending.maps]);
 const {surface,seconds,night,motion}=frontageMaterial(maps);
 const root=new FixedSceneryGroup();root.name='East Jefferson • Belle Isle approach';
 let frame=0,visible=0,animated=0,x=0,z=0,moving=false;
 for(const b of blocks){
  const tile=new T.Mesh(b.g,surface);
  tile.name='East Jefferson • '+Math.round(b.x)+' / '+Math.round(b.z);
  tile.position.set(b.x,b.y,b.z);tile.scale.setScalar(b.scale);
  tile.castShadow=true;tile.receiveShadow=true;tile.updateMatrix();tile.matrixAutoUpdate=false;
  if(probe){
   let seen=-1;
   tile.onAfterRender=(_renderer,_scene,camera)=>{
    if(camera!==mainCamera||seen===frame)return;
    seen=frame;visible++;if(b.glass&&moving)animated++;
   };
  }
  root.add(tile);
 }
 return {root,seconds,motion,update(dt:number,dark:number,reduced:boolean,px:number,pz:number){
   frame++;visible=0;animated=0;x=px;z=pz;night.value=dark;
   motion.value=reduced?0:1;
   moving=!reduced&&dt>0;
   if(moving)seconds.value+=dt;
  },proof:()=>({frame,loaded:index.records.length,visible,animated,x,z,seconds:seconds.value,reducedMotion:motion.value===0})};
}

export async function installJeffersonBlocks(scene:T.Scene,terrain:ParkTerrain,mainCamera:T.Camera,probe=false,pending?:ReturnType<typeof preloadJeffersonAssets>){
 const district=await loadJeffersonArchitecture(mainCamera,probe,pending);
 for(const tile of district.root.children)if(tile instanceof T.Mesh)prepareJeffersonShadow(tile);
 district.root.add(jeffersonBanners(district.seconds,district.motion));
 scene.add(district.root);
 districtCollisions(terrain);
 return district;
}
