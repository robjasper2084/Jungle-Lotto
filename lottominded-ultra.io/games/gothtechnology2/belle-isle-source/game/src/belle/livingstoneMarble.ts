import * as T from 'three';
import {livingstone,livingstoneWidthAt} from './livingstoneDimensions.ts';
import {siteSkin} from './siteSkin.ts';

// The entrance has a separate stone lintel in the delivered model. Draw the
// lettering and nautical carving once, in relief, in its own local coordinates.
function entranceRelief(){
  const canvas=document.createElement('canvas');
  canvas.width=384;canvas.height=640;
  const ctx=canvas.getContext('2d')!;
  ctx.scale(2,2);
  ctx.fillStyle='#929292';ctx.fillRect(0,0,192,320);
  function carve(draw:()=>void){
    for(const [offset,shade] of [[1.7,'#dfdfdf'],[-1.2,'#434343']] as const){
      ctx.save();ctx.translate(offset,offset);
      ctx.strokeStyle=shade;ctx.fillStyle=shade;draw();ctx.restore();
    }
  }
  function line(points:number[][],width=1.4){
    ctx.lineWidth=width;ctx.beginPath();
    points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));
    ctx.stroke();
  }
  carve(()=>{
    // A freighter in profile above wave bands and the incised entrance lintel.
    ctx.strokeRect(28,26,136,146);ctx.strokeRect(33,31,126,136);
    line([[43,114],[69,124],[146,119],[137,133],[72,136],[53,128],[43,114]],3);
    line([[57,117],[58,101],[72,101],[72,118]]);
    line([[87,121],[87,65],[118,111],[92,108]],2.4);
    line([[92,66],[102,67],[96,71],[92,69]]);
    for(let row=0;row<3;row++){
      const points:number[][]=[];
      for(let x=39;x<=152;x+=4)points.push([x,143+row*6+2*Math.sin(x*.18+row)]);
      line(points);
    }
    for(const y of [189,198,207])for(let x=1;x<190;x+=24)line([[x-12,y+5],[x,y-3],[x+12,y+5]],2);
    ctx.textAlign='center';ctx.font='bold 21px Georgia';ctx.fillText('WILLIAM',96,253,150);
    ctx.font='bold 23px Georgia';ctx.fillText('LIVINGSTONE',96,286,172);
  });
  const texture=new T.CanvasTexture(canvas);
  texture.wrapS=texture.wrapT=T.ClampToEdgeWrapping;
  return texture;
}

export function finishLivingstoneMarble(root:T.Object3D){
  // GLTFLoader sanitizes spaces in node names. Match the mapped structure
  // and material so adjacent monuments retain their own stone.
  let marble:T.Mesh|undefined;
  root.traverse(o=>{
    if(!(o instanceof T.Mesh)||!o.name.startsWith('107208288_'))return;
    o.updateWorldMatrix(true,false);
    const inverse=o.matrixWorld.clone().invert(),point=new T.Vector3();
    const geo=o.geometry.clone(),original=geo.getAttribute('position');
    const positions=new Float32Array(original.count*3),normals=new Float32Array(original.count*3);
    const sourceNormals=geo.getAttribute('normal'),normal=new T.Vector3();
    const worldNormal=new T.Matrix3().getNormalMatrix(o.matrixWorld),localNormal=worldNormal.clone().invert();
    for(let i=0;i<original.count;i++){
      point.fromBufferAttribute(original,i).applyMatrix4(o.matrixWorld);
      const scale=livingstoneWidthAt(point.y);
      const dx=point.x-livingstone.x,dz=point.z-livingstone.z;
      const slope=(livingstoneWidthAt(point.y+.01)-livingstoneWidthAt(point.y-.01))/.02;
      normal.fromBufferAttribute(sourceNormals,i).applyNormalMatrix(worldNormal);
      // Preserve the artist's fluted faces and hard bronze roof edges under the tapered stretch.
      normal.set(normal.x/scale,normal.y-slope*(normal.x*dx+normal.z*dz)/scale,normal.z/scale);
      normal.applyNormalMatrix(localNormal).toArray(normals,i*3);
      const doorClearance=o.material.name==='Patinated bronze'&&point.y<5.5?.035/Math.max(.1,Math.hypot(dx,dz)):0;
      point.x=livingstone.x+dx*(scale+doorClearance);
      point.z=livingstone.z+dz*(scale+doorClearance);
      point.applyMatrix4(inverse).toArray(positions,i*3);
    }
    if(o.material.name==='Livingstone pale Georgia marble'){
      marble=o;
      geo.setAttribute('carvingPosition',original);
    }
    geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
    geo.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
    geo.computeBoundingBox();geo.computeBoundingSphere();
    o.geometry=geo;
  });
  if(!marble)return;
  const mesh=marble;

  const material=(mesh.material as T.MeshStandardMaterial).clone();
  material.map=siteSkin('marble');
  mesh.material=material;
  const relief=entranceRelief();
  material.onBeforeCompile=shader=>{

    shader.uniforms.memorialRelief={value:relief};
    shader.vertexShader='attribute vec3 carvingPosition; varying vec3 memorialPos;\n'+shader.vertexShader.replace(
      '#include <worldpos_vertex>','#include <worldpos_vertex>\nmemorialPos=carvingPosition;');
    shader.fragmentShader='varying vec3 memorialPos;uniform sampler2D memorialRelief;\n'+shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
      vec3 stone=memorialPos;
      float cloud=sin(dot(stone,vec3(1.3,.77,1.1))+.55*sin(stone.y*1.7));
      diffuseColor.rgb*=vec3(1.06,1.045,1.025)*(.98+.035*cloud);
      float course=abs(fract((stone.y-.77)/1.48+.5)-.5)*1.48;
      float width=fwidth(stone.y);
      float seam=(1.-smoothstep(.005,.021+width,course))*(1.-smoothstep(.02,.1,width));
      diffuseColor.rgb*=1.-seam*.14*smoothstep(.72,1.,stone.y);
      vec2 panel=vec2(stone.x/1.29+.5,(stone.y-3.10)/2.14);
      if(stone.z>1.45&&all(greaterThanEqual(panel,vec2(0.)))&&all(lessThanEqual(panel,vec2(1.)))){
        float carving=texture2D(memorialRelief,panel).r;
        diffuseColor.rgb*=.39+1.07*carving;
      }
    `);
  };
  material.customProgramCacheKey=()=>'livingstone-marble-relief-v2';
  material.needsUpdate=true;
}
