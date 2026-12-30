import * as T from 'three';

export interface StudioFinish {
  name:string;
  rgb:number[];
  rough:number;
  metal:number;
  emission:number[];
  alpha:number;
  map?:string;
  box?:number;
  pulse?:number[][];
  step?:boolean;
}

const foliage=new Set(['birch','maple','pine','willow']);

// Match the source's constant or linear emission-strength curves, holding
// endpoints outside their range. The scene clock owns looping and seeking.
function strength(keys:number[][],frame:number,step:boolean) {
  let lo=0, hi=keys.length;
  while(lo<hi){
    const mid=(lo+hi)>>>1;
    if(keys[mid][0]<=frame)lo=mid+1;
    else hi=mid;
  }
  if(!lo)return keys[0][1];
  const [a,x]=keys[lo-1];
  if(step||lo===keys.length)return x;
  const [b,y]=keys[lo];
  return x+(y-x)*((frame-a)/(b-a));
}

// The finish ID is the same on all three vertices. Fetch the linear PBR
// parameters once per vertex, so maps and shadows remain standard Three.js.
const varyings=`
  varying vec4 vFilmBase;
  varying vec4 vFilmEmission;
  varying float vFilmMetal;
`;
const vertex=`
  #include <uv_vertex>
  int filmId=int(finish+0.5);
  vFilmBase=texelFetch(filmPalette,ivec2(filmId,0),0);
  vFilmEmission=texelFetch(filmPalette,ivec2(filmId,1),0);
  vec4 filmSurface=texelFetch(filmPalette,ivec2(filmId,2),0);
  vFilmMetal=filmSurface.x;
  #ifdef USE_MAP
    if(filmSurface.y>0.0){
      vec3 axes=abs(normal);
      vec2 projected=axes.z>0.72?position.xy:(axes.x>axes.y?position.yz:position.xz);
      vMapUv=projected*filmSurface.y;
      #ifdef USE_NORMALMAP
        vNormalMapUv=vMapUv;
      #endif
    }
  #endif
`;

export function studioMaterials(finishes:StudioFinish[],textures:Map<string,T.Texture>){
  const count=finishes.length;
  if(!count||count>256)throw Error('Invalid studio material table');
  // 3 RGBA rows, <=12 KiB. The final component of emission holds roughness.
  const data=new Float32Array(count*12);
  const clock={value:0};
  const animated:number[]=[];
  const last=new Float64Array(count).fill(NaN);
  const keys=finishes.map((f,i)=>{
    data.set([f.rgb[0],f.rgb[1],f.rgb[2],f.alpha],4*i);
    data.set([f.emission[0],f.emission[1],f.emission[2],f.rough],4*(i+count));
    data.set([f.metal,f.box??0],4*(i+2*count));
    if(f.pulse?.length)animated.push(i);
    const map=f.map??'';
    if(f.name==='Detroit River • two wind scales')return 'river';
    return map+'|'+(foliage.has(map)?'leaf':f.alpha<1?'glass':'solid');
  });
  const palette=new T.DataTexture(data,count,3,T.RGBAFormat,T.FloatType);
  palette.name='Studio • linear finish parameters';
  palette.minFilter=palette.magFilter=T.NearestFilter;
  palette.generateMipmaps=false;
  palette.needsUpdate=true;

  function update(frame:number){
    clock.value=(frame-1)/24;
    let changed=false;
    for(const i of animated){
      const f=finishes[i];
      const power=strength(f.pulse!,frame,!!f.step);
      if(power===last[i])continue;
      last[i]=power;
      const off=4*(i+count);
      for(let j=0;j<3;j++)data[off+j]=f.emission[j]*power;
      changed=true;
    }
    if(changed)palette.needsUpdate=true;
  }
  update(1);

  const prepared=new Set<string>();
  function texture(name:string){
    const t=textures.get(name);
    if(!t)return null;
    if(!prepared.has(name)){
      prepared.add(name);
      t.colorSpace=name==='barkNormal'?T.NoColorSpace:T.SRGBColorSpace;
      if(!foliage.has(name)&&name!=='mural')t.wrapS=t.wrapT=T.RepeatWrapping;
      t.anisotropy=Math.max(t.anisotropy,4);
      t.needsUpdate=true;
    }
    return t;
  }

  const cache=new Map<string,T.MeshStandardMaterial>();
  function getMaterial(i:number,vertexColors:boolean){
    const key=keys[i]+(vertexColors?'|color':'');
    const found=cache.get(key);
    if(found)return found;
    const name=finishes[i].map;
    const leaf=!!name&&foliage.has(name);
    const transparent=!leaf&&finishes[i].alpha<1;
    // Real map + alphaTest also routes the leaf cutout into the automatic
    // depth and point-light distance passes, including instanced trees.
    const m=new T.MeshStandardMaterial({
      side:T.DoubleSide,vertexColors,transparent,depthWrite:!transparent,
      alphaTest:leaf ? .45 : 0,map:name?texture(name):null,
      normalMap:name==='bark'?texture('barkNormal'):null
    });
    m.name='Studio • '+key;
    m.forceSinglePass=transparent;
    const river=keys[i]==='river';
    m.customProgramCacheKey=()=> river?'studio-river-1':'studio-finishes-1';
    m.onBeforeCompile=s=>{
      s.uniforms.filmPalette={value:palette};
      s.vertexShader=varyings+`
        attribute float finish;
        uniform highp sampler2D filmPalette;
      `+s.vertexShader.replace('#include <uv_vertex>',vertex);
      s.fragmentShader=varyings+s.fragmentShader
        .replace('#include <color_fragment>',`
          #include <color_fragment>
          diffuseColor*=vFilmBase;
        `)
        .replace('#include <roughnessmap_fragment>',`
          #include <roughnessmap_fragment>
          roughnessFactor=vFilmEmission.a;
        `)
        .replace('#include <metalnessmap_fragment>',`
          #include <metalnessmap_fragment>
          metalnessFactor=vFilmMetal;
        `)
        .replace('#include <emissivemap_fragment>',`
          #include <emissivemap_fragment>
          #ifdef USE_MAP
            // Signage and prints wire the same image into base and emission.
            totalEmissiveRadiance+=vFilmEmission.rgb*sampledDiffuseColor.rgb;
          #else
            totalEmissiveRadiance+=vFilmEmission.rgb;
          #endif
        `);
      if(river){
        // Crosswind ripples on the source river plane, anchored in metres.
        s.uniforms.studioSeconds=clock;
        s.vertexShader='varying vec2 waveXY;\n'+s.vertexShader.replace('#include <begin_vertex>',
          '#include <begin_vertex>\n waveXY=position.xy;');
        s.fragmentShader='varying vec2 waveXY;uniform float studioSeconds;\n'+s.fragmentShader
         .replace('#include <normal_fragment_maps>', `
           #include <normal_fragment_maps>
           vec2 flow=vec2(.87,.49),crossFlow=vec2(-.38,.925);
           float t=studioSeconds;
           float phase=dot(waveXY,flow)*2.6-t*2.3;
           float chop=dot(waveXY,crossFlow)*9.8+t*3.7;
           vec2 slope=flow*.065*cos(phase+.3*sin(chop))*(1.-smoothstep(.6,3.2,fwidth(phase)));
           slope+=crossFlow*.038*cos(chop+.45*sin(phase))*(1.-smoothstep(.6,3.2,fwidth(chop)));
           vec3 gradient=vec3(.87487*slope.x-.48436*slope.y,0.,-.48436*slope.x-.87487*slope.y);
           normal=normalize(normal-mat3(viewMatrix)*gradient);
         `);
      }
    };
    cache.set(key,m);
    m.addEventListener('dispose',()=>{
      if(cache.get(key)===m)cache.delete(key);
      if(!cache.size)palette.dispose();
    });
    return m;
  }

  function bind(g:T.BufferGeometry):T.Material[]{
    const index=g.getIndex(),attr=g.getAttribute('finish');
    if(!index||index.count%3||!attr||attr.itemSize!==1||attr.normalized||attr.count!==g.getAttribute('position').count)
      throw Error('Invalid studio geometry');
    const ix=index.array;
    const colors=g.hasAttribute('color');
    const slots=new Int16Array(count).fill(-1);
    const groups=new Map<string,number>();
    const materials:T.Material[]=[];
    const sizes=new Uint32Array(count);
    // A stable counting sort keeps the within-material triangle order and
    // uses a single typed index scratch buffer, never arrays per triangle.
    for(let p=0;p<ix.length;p+=3){
      const i=attr.getX(ix[p]);
      if(!keys[i])throw Error('Studio finish index out of range');
      let slot=slots[i];
      if(slot<0){
        slot=groups.get(keys[i])??materials.length;
        if(slot===materials.length){
          groups.set(keys[i],slot);
          materials.push(getMaterial(i,colors));
        }
        slots[i]=slot;
      }
      sizes[slot]+=3;
    }
    g.clearGroups();
    let cursor=0;
    for(let i=0;i<materials.length;i++){
      g.addGroup(cursor,sizes[i],i);
      const n=sizes[i];
      sizes[i]=cursor;
      cursor+=n;
    }
    if(materials.length>1){
      const sorted=ix instanceof Uint32Array?new Uint32Array(ix.length):new Uint16Array(ix.length);
      for(let p=0;p<ix.length;p+=3){
        const slot=slots[attr.getX(ix[p])],q=sizes[slot];
        sorted[q]=ix[p];sorted[q+1]=ix[p+1];sorted[q+2]=ix[p+2];
        sizes[slot]+=3;
      }
      ix.set(sorted);
      index.needsUpdate=true;
    }
    return materials;
  }
  return {bind,update};
}
