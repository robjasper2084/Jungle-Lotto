import {freezeStaticWorldTransforms} from './worldPerformancePolicy.ts';
import * as T from 'three';
import type {ArtStyleId} from './artDirection.ts';
import {ParkTerrain,type ParkMap} from './terrain.ts';
import {planStreetLights,type StreetLamp} from './streetLightPlan.ts';

/** Build the four rigid fixture parts in their original part/instance order,
 * using the same float32 instance transforms as BufferGeometry.applyMatrix4.
 * Write the final buffers once instead of cloning 4,000 temporary meshes. */
export function streetFixtureGeometry(parts:T.InstancedMesh[]){
 const vertices=parts.reduce((n,p)=>n+p.geometry.attributes.position.count*p.count,0);
 const elements=parts.reduce((n,p)=>n+p.geometry.index!.count*p.count,0);
 const positions=new Float32Array(vertices*3),normals=new Float32Array(vertices*3),uv=new Float32Array(vertices*2);
 const indices=vertices>65535?new Uint32Array(elements):new Uint16Array(elements);
 const transform=new T.Matrix4(),normalMatrix=new T.Matrix3(),v=new T.Vector3();
 let vertex=0,element=0;
 for(const part of parts){
  const {position,normal,uv:coords}=part.geometry.attributes,index=part.geometry.index!;
  for(let i=0;i<part.count;i++){
   part.getMatrixAt(i,transform);normalMatrix.getNormalMatrix(transform);
   for(let j=0;j<position.count;j++){
    v.fromBufferAttribute(position,j).applyMatrix4(transform).toArray(positions,(vertex+j)*3);
    v.fromBufferAttribute(normal,j).applyNormalMatrix(normalMatrix).toArray(normals,(vertex+j)*3);
   }
   uv.set(coords.array,vertex*2);
   for(let j=0;j<index.count;j++)indices[element++]=vertex+index.getX(j);
   vertex+=position.count;
  }
 }
 const result=new T.BufferGeometry();
 result.setIndex(new T.BufferAttribute(indices,1));
 result.setAttribute('position',new T.BufferAttribute(positions,3));
 result.setAttribute('normal',new T.BufferAttribute(normals,3));
 result.setAttribute('uv',new T.BufferAttribute(uv,2));
 return result;
}

export function addStreetLighting(scene:T.Scene,map:ParkMap){
 const terrain=new ParkTerrain(map),plan=planStreetLights(map,terrain),night={value:0};
 let mood:ArtStyleId='authentic';
 const metal=new T.MeshStandardMaterial({color:0x303d3e,roughness:.42,metalness:.65});
 const globeMaterial=new T.MeshBasicMaterial({color:0xffddb0,toneMapped:false});
 const group=new T.Group();group.name='Roadside and visitor path lighting';scene.add(group);
 // Large static cells retain every lamp and its persistent light pool while
 // bounding draw submissions across four cameras. Small cells were CPU-heavy.
 const cells=new Map<string,StreetLamp[]>();
 for(const lamp of plan){const key=Math.floor(lamp.x/2048)+','+Math.floor(lamp.z/2048);let cell=cells.get(key);if(!cell){cell=[];cells.set(key,cell);}cell.push(lamp);}
 const shapes=[new T.CylinderGeometry(.075,.13,1,6),new T.CylinderGeometry(.22,.26,.22,6),new T.BoxGeometry(1,1,1),new T.BoxGeometry(.58,.18,.95),new T.SphereGeometry(1,6,4)];
 const poolMaterial=new T.ShaderMaterial({uniforms:{night},transparent:true,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending,vertexShader:'varying vec2 p;void main(){p=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:'varying vec2 p;uniform float night;void main(){float d=length((p-.5)*2.);float a=pow(max(0.,1.-d*d),3.)*.15*night;gl_FragColor=vec4(.95,.72,.43,a);}'});
 const nightMeshes:T.Object3D[]=[],heads:{p:number[];ground:number[]}[]=[];
 for(const [key,lamps] of cells){
 const cell=new T.Group();cell.name='Streetlight cell '+key;group.add(cell);
 const [posts,feet,arms,shades,bulbs]=shapes.map((shape,index)=>new T.InstancedMesh(shape,index===4?globeMaterial:metal,lamps.length));
 const m=new T.Matrix4(),q=new T.Quaternion(),yAxis=new T.Vector3(0,1,0),scale=new T.Vector3(),pos=new T.Vector3();
 const p:number[]=[],uv:number[]=[];
 lamps.forEach((l,i)=>{
  const reach=l.kind==='road'?1.5:0,hx=l.x+l.dx*reach,hz=l.z+l.dz*reach,hy=l.y+l.height;
  q.setFromAxisAngle(yAxis,Math.atan2(l.dx,l.dz));
  posts.setMatrixAt(i,m.compose(pos.set(l.x,l.y+l.height/2,l.z),q,scale.set(1,l.height,1)));
  feet.setMatrixAt(i,m.compose(pos.set(l.x,l.y+.11,l.z),q,scale.set(1,1,1)));
  arms.setMatrixAt(i,m.compose(pos.set(l.x+l.dx*reach/2,hy-.1,l.z+l.dz*reach/2),q,scale.set(.09,.11,Math.max(.08,reach))));
  shades.setMatrixAt(i,m.compose(pos.set(hx,hy+(l.kind==='path'?.26:0),hz),q,scale.set(l.kind==='path'?.7:1,1,l.kind==='path'?.5:1)));
  bulbs.setMatrixAt(i,m.compose(pos.set(hx,hy-.1,hz),q,scale.set(l.kind==='path'?.22:.20,l.kind==='path'?.27:.04,l.kind==='path'?.22:.35)));
  heads.push({p:[hx,hy-.1,hz],ground:[hx,l.y,hz]});
  // Adjacent quads share the same height and shoreline test. Sample the
  // 5x5 lattice once, retaining the original triangle order and UVs.
  const radius=l.kind==='road'?17:8,steps=4,stride=steps+1;
  const corners=[];
  for(let a=0;a<=steps;a++)for(let b=0;b<=steps;b++){
   const u=a/steps,v=b/steps,x=hx+(u*2-1)*radius,z=hz+(v*2-1)*radius;
   const land=terrain.land(x,z),y=land?terrain.height(x,z):0;
   corners.push({x,y:y+.115,z,u,v,valid:land&&Math.abs(y-l.y)<=1});
  }
  for(let u=0;u<steps;u++)for(let v=0;v<steps;v++){
   const a=u*stride+v,b=a+stride;
   if(!corners[a].valid||!corners[b].valid||!corners[b+1].valid||!corners[a+1].valid)continue;
   for(const i of [a,b,b+1,a,b+1,a+1]){const c=corners[i];p.push(c.x,c.y,c.z);uv.push(c.u,c.v);}
  }
 });
 // One rigid metal mesh per cell avoids five submissions per visible lamp cell.
 const metalGeometry=streetFixtureGeometry([posts,feet,arms,shades]);
 metalGeometry.computeBoundingSphere();const fixtures=new T.Mesh(metalGeometry,metal);fixtures.name='Streetlight fixtures '+key;cell.add(fixtures);
 bulbs.computeBoundingSphere();cell.add(bulbs);
 const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(p,3));geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
 geometry.computeBoundingSphere();
 const pools=new T.Mesh(geometry,poolMaterial);pools.name='Persistent streetlight illumination';cell.add(pools);nightMeshes.push(pools,bulbs);
 }

 freezeStaticWorldTransforms([group]);
 return{plan,lamps:heads,count:plan.length,setMood(next:ArtStyleId){mood=next;},setNight(value:number){night.value=value;for(const mesh of nightMeshes)mesh.visible=value>.01;if(mood==='detroit2084')globeMaterial.color.setRGB(.20+value*.30,.70+value*.40,.79+value*.45);else globeMaterial.color.setRGB(.7+value,.61+value*.8,.44+value*.6);}};
}
