import * as T from 'three';
import type {ParkTerrain} from './terrain.ts';
import {swimDepth} from './swimDepth.ts';
import {swimFish} from './swimFish.ts';
import {DETROIT_RIVER_REALISM_ENABLED} from './detroitRiverEnvironment.ts';
import {applyDetroitRiverShelfOptics,attachDetroitRiverBed} from './detroitRiverBedFoam.ts';
import {createRiverCanyonBottom} from './riverCanyonBed.ts';

/** The two water renderers share the authored open-river floor. */
export function createRiverBottom(scene:T.Scene,realism:boolean){
 const bed=new T.MeshLambertMaterial({color:0xb5a476});
 const clock={value:0};
 if(realism)attachDetroitRiverBed(scene,bed,clock);
 else bed.onBeforeCompile=s=>{
  s.uniforms.shelfClock=clock;
  s.vertexShader='varying vec3 bedP;\n'+s.vertexShader.replace('#include <begin_vertex>',
   '#include <begin_vertex>\nbedP=(modelMatrix*vec4(position,1.)).xyz;');
  s.fragmentShader='varying vec3 bedP;uniform float shelfClock;\n'+s.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
    vec2 p=bedP.xz;
    float ripple=sin(p.x*6.+2.*sin(p.y*3.+shelfClock))+cos(7.*p.y-shelfClock+sin(3.*p.x));
    float streak=pow(max(0.,1.-abs(ripple)),5.);
    float sand=.88+.07*cos(p.y*26.+3.*sin(p.x*4.))+.33*streak;
    diffuseColor.rgb*=mix(vec3(.26,.55,.57),vec3(1.),exp(bedP.y*.55))*sand;
  `);
 };
 const bottom=new T.Mesh(new T.PlaneGeometry(180,180).rotateX(-Math.PI/2),bed);
 bottom.name='Swimming riverbed';bottom.visible=false;scene.add(bottom);
 const canyon=createRiverCanyonBottom(scene);
 return {bed,update(eye:T.Vector3,t:number){
  clock.value=t;const carved=canyon?.update(eye,t)??false;bottom.visible=eye.y<0&&!carved;
  if(bottom.visible)bottom.position.set(eye.x,-5.52,eye.z);
 }};
}

// One low-resolution depth field per mapped beach. Bed geometry and water
// transmission sample the same shelf as the buoyancy controller.
export function swimShelf(scene:T.Scene,terrain:ParkTerrain,river:T.MeshPhysicalMaterial,level:(x:number,z:number)=>number,realism=DETROIT_RIVER_REALISM_ENABLED){
 if(!terrain.beaches?.length)return (_eye:T.Vector3,_time:number,_detail:boolean)=>{};
 const bottom=createRiverBottom(scene,realism),{bed}=bottom;
 const patches=(terrain.beaches??[]).filter(b=>b.waterside.length).map(b=>{
  const x=b.minX-27,z=b.minZ-27;
  const nx=Math.ceil((b.maxX+27-x)/2),nz=Math.ceil((b.maxZ+27-z)/2);
  const g=new T.PlaneGeometry(nx*2,nz*2,nx,nz).rotateX(-Math.PI/2);
  const a=g.getAttribute('position'),pixels=new Uint8Array((nx+1)*(nz+1));
  for(let j=0;j<=nz;j++)for(let i=0;i<=nx;i++){
   const k=j*(nx+1)+i,d=swimDepth(terrain,x+2*i,z+2*j);
   pixels[k]=Math.round(d*255/5.5);a.setY(k,-d);
  }
  g.computeVertexNormals();
  const shelf=new T.Mesh(g,bed);shelf.position.set(x+nx,0,z+nz);shelf.name='Beach sand shelf';scene.add(shelf);
  const tex=new T.DataTexture(pixels,nx+1,nz+1,T.RedFormat);
  tex.magFilter=tex.minFilter=T.LinearFilter;tex.needsUpdate=true;
  return {shelf,tex,nx,nz,bounds:new T.Vector4(x-1,z-1,2*nx+2,2*nz+2)};
 });
 const field={value:patches[0]?.tex},bounds={value:new T.Vector4()};
 const originalCompile=river.onBeforeCompile,originalKey=river.customProgramCacheKey;
 const compile=originalCompile.bind(river),cache=originalKey.bind(river);
 const beachKey=()=>cache()+(realism?'-detroitRiverShelf':'-swimShelf');
 const beachCompile:typeof river.onBeforeCompile=(s,r)=>{
  compile(s,r);s.uniforms.shelfMap=field;s.uniforms.shelfBounds=bounds;
  if(realism){
   s.fragmentShader='uniform sampler2D shelfMap;uniform vec4 shelfBounds;\n'+s.fragmentShader;
   applyDetroitRiverShelfOptics(scene,s);
   return;
  }
  s.fragmentShader='uniform sampler2D shelfMap;uniform vec4 shelfBounds;\n'+s.fragmentShader.replace('#include <opaque_fragment>',`#include <opaque_fragment>
   if(shelfBounds.z>0.){
    float d=texture2D(shelfMap,(riverWorld.xz-shelfBounds.xy)/shelfBounds.zw).r;
    float shallow=1.-smoothstep(.02,.83,d);
    float facing=abs(normalize(cameraPosition-riverWorld).y);
    gl_FragColor.rgb=mix(gl_FragColor.rgb,vec3(.085,.45,.40),shallow*.39);
    gl_FragColor.a=1.-shallow*(.34+.42*facing);
   }
  `);
 };
 let fish:ReturnType<typeof swimFish>|undefined,cell='';
 let schools:Parameters<ReturnType<typeof swimFish>>[1]=[];
 return (eye:T.Vector3,t:number,detail:boolean)=>{
  let beach=false;
  for(const p of patches){
   const v=p.shelf.position;
   p.shelf.visible=eye.y<65&&Math.abs(eye.x-v.x)<p.nx+48&&Math.abs(eye.z-v.z)<p.nz+48;
   if(p.shelf.visible){field.value=p.tex;bounds.value.copy(p.bounds);beach=true}
  }
  if(!beach)bounds.value.z=0;
  if(river.transparent!==beach){
   river.transparent=beach;
   river.onBeforeCompile=beach?beachCompile:originalCompile;
   river.customProgramCacheKey=beach?beachKey:originalKey;
   river.needsUpdate=true;
  }
  bottom.update(eye,t);
  if(eye.y>6||(!beach&&eye.y>1.1)||(!detail&&eye.y>0)){
   if(cell){cell='';schools=[];fish?.(t,schools)}
   return;
  }
  const cx=Math.round(eye.x/9),cz=Math.round(eye.z/9),key=cx+','+cz;
  if(cell!==key){
   cell=key;schools=[];
   for(let i=cx-1;i<=cx+1;i++)for(let j=cz-1;j<=cz+1;j++){
    const seed=(Math.imul(i,73856093)^Math.imul(j,19349663))>>>0;
    const x=i*9+Math.sin(seed)*1.3,z=j*9+Math.cos(seed)*1.3;
    if(terrain.land(x,z,0)||level(x,z)>0)continue;
    const d=swimDepth(terrain,x,z)-.59;
    if(d<.69)continue;
    let clear=true;
    for(let a=0;a<8&&clear;a++)clear=!terrain.land(x+2.7*Math.sin(a*Math.PI/4),z+2.7*Math.cos(a*Math.PI/4),0);
    if(clear)schools.push({x,z,y:-.39-(d-.65)*((seed%19)/20),kind:seed%4,seed:seed%99});
   }
  }
  if(schools.length)fish??=swimFish(scene);
  fish?.(t,schools);
 };
}
