import * as T from 'three';
import clips from './freshwater/swim.json' with {type:'json'};

// The first nearby habitat streams one Blender cache. Models keep their
// original geometry until all three immutable assets are ready. The two
// maps are shared at game lifetime, like the island's other surface maps.
export const lakeFish=['Yellow perch','Smallmouth bass','Bluegill','Largemouth bass'] as const;
type Clock={value:number};
export type FishArt={data:ArrayBuffer;maps:T.Texture[]};
let pending:Promise<FishArt>|undefined;
export async function loadFishArt(){
 if(!pending){
  pending=(async()=>{
   const loader=new T.TextureLoader();
   const results=await Promise.allSettled([
    fetch(new URL('./freshwater/swim.bin',import.meta.url)).then(response=>{
     if(!response.ok)throw Error('Fish cache '+response.status);
     return response.arrayBuffer();
    }),
    loader.loadAsync(new URL('./freshwater/lake.webp',import.meta.url).href),
    loader.loadAsync(new URL('./freshwater/river.webp',import.meta.url).href)
   ] as const);
   const [bytes,lake,river]=results;
   if(bytes.status==='rejected'||lake.status==='rejected'||river.status==='rejected'||bytes.value.byteLength!==cacheBytes){
    if(lake.status==='fulfilled')lake.value.dispose();
    if(river.status==='fulfilled')river.value.dispose();
    throw Error('Incomplete freshwater asset set');
   }
   const maps=[lake.value,river.value];
   for(const texture of maps){texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=4;}
   return {data:bytes.value,maps};
  })().catch(error=>{pending=undefined;throw error;});
 }
 return pending;
}
export function onFishApproach(install:(art:FishArt)=>void){
 let requested=false;
 return ()=>{
  if(requested||typeof window==='undefined')return;
  requested=true;
  void loadFishArt().then(install).catch(error=>console.warn('Keeping the original fish models.',error));
 };
}

// Per vertex, Blender stores mean position and normal, UV, then four
// alternating sine/cosine offsets. The last three floats hold a second UV
// and weight for clean flank scales under the moving pectoral fins.
const stride=32;
const cacheBytes=clips.reduce((n,c)=>n+c.vertices*stride*4+Math.ceil(c.indices/2)*4,0);
export function fishGeometry(art:FishArt,name:string,forward:'x'|'z'='x',length=1){
 const clip=clips.find(c=>c.name===name);
 if(!clip||art.data.byteLength!==cacheBytes)throw Error('Invalid swim clip for '+name);
 const {offset,vertices,indices,hz}=clip;
 const floats=new Float32Array(art.data,offset,vertices*stride);
 const geo=new T.BufferGeometry();
 const coords=new Float32Array(vertices*2);
 const buffer=new T.InterleavedBuffer(new Float32Array(vertices*stride),stride);
 // Give each geometry independent GPU buffers for disposal and restoration.
 for(let i=0;i<vertices;i++){
  const j=i*stride;
  coords[2*i]=floats[j+6];coords[2*i+1]=floats[j+7];
  for(let k=0;k<5;k++){
   const base=j+(k===0?0:2+k*6);
   for(let a=0;a<=3;a+=3){
    const o=base+a,s=a===0?length:1;
    buffer.array[o]=(forward==='z'?-floats[o+2]:floats[o])*s;
    buffer.array[o+1]=floats[o+1]*s;
    buffer.array[o+2]=(forward==='z'?floats[o]:floats[o+2])*s;
   }
  }
  buffer.array[j+6]=hz*2*Math.PI;
  buffer.array.set(floats.subarray(j+29,j+32),j+29);
 }
 const channel=(key:string,n:number,start:number)=>geo.setAttribute(key,new T.InterleavedBufferAttribute(buffer,n,start));
 channel('underFin',3,29);
 channel('position',3,0);channel('normal',3,3);channel('swimRate',1,6);
 geo.setAttribute('uv',new T.BufferAttribute(coords,2));
 for(let i=0;i<4;i++){
  channel('stroke'+i,3,8+6*i);
  // Keep the vertex layout below the WebGL 2 attribute limit with
  // instancing and phase offsets. The second normal harmonic is small.
  if(i<2)channel('turn'+i,3,11+6*i);
 }
 geo.setIndex(new T.BufferAttribute(new Uint16Array(art.data,offset+vertices*stride*4,indices).slice(),1));
 geo.name=clip.name;geo.computeBoundingSphere();geo.boundingSphere!.radius+=.18*length;
 return geo;
}

export function fishMaterial(art:FishArt,sheet:0|1,clock:Clock,phase:'fishPhase'|'faunaPhase'|'slot'='slot'){
 const m=new T.MeshStandardMaterial({name:'Freshwater • animated flank',map:art.maps[sheet],
  side:T.DoubleSide,roughness:.39,metalness:.09,alphaTest:sheet===0 ? .36 : 0});
 m.customProgramCacheKey=()=>'freshwater-swim-v2-'+phase;
 m.onBeforeCompile=shader=>{
  shader.uniforms.swimClock=clock;
  shader.vertexShader=`
   uniform float swimClock;
   attribute vec3 stroke0,stroke1,stroke2,stroke3,turn0,turn1;
   attribute float swimRate;
   attribute vec3 underFin;
   varying vec3 flankUV;
   ${phase==='slot'?'':'attribute float '+phase+';'}
  `+shader.vertexShader.replace('#include <beginnormal_vertex>',`
   #include <beginnormal_vertex>
   flankUV=underFin;
   // Alternate active strokes with a coast without dropping a frame
   // of the authored clip or putting the whole school in lockstep.
   float offset=0.;
   #ifdef USE_INSTANCING
    offset=${phase==='slot'?'float(gl_InstanceID)*2.399963':phase};
   #endif
   float pulse=swimClock*1.67+offset;
   float angle=swimClock*swimRate+offset+.48*sin(pulse);
   float power=.68+.32*smoothstep(-.9,.18,cos(pulse));
   float s=sin(angle),c=cos(angle);
   objectNormal=normalize(objectNormal+power*(turn0*s+turn1*c));
  `).replace('#include <begin_vertex>',`
   #include <begin_vertex>
   transformed+=power*(stroke0*s+stroke1*c+stroke2*(2.*s*c)+stroke3*(c*c-s*s));
  `);
  shader.fragmentShader='varying vec3 flankUV;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
   #include <map_fragment>
   if(flankUV.z>0.)diffuseColor.rgb=mix(diffuseColor.rgb,texture2D(map,flankUV.xy).rgb,flankUV.z);
  `);
 };
 return m;
}
