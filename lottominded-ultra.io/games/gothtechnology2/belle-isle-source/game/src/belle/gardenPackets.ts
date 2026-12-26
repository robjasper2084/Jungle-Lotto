import * as T from 'three';
import {isStaticAtmosphereProgram} from './atmosphereProgramIdentity.ts';
import {localViewFrustum} from './localViewFrustum.ts';
import {indexedSurfaceGeometry} from './indexedSurfaceGeometry.ts';
import {readInstanceRowCount} from './instanceRowCulling.ts';

// Only opaque, static instance tiles with known row selection are eligible.
// Three still selects the tiles and owns every shadow/reflection pass.
type Tile=T.InstancedMesh<T.BufferGeometry,T.MeshStandardMaterial>;
type Item=ReturnType<T.WebGLRenderer['renderLists']['get']>['opaque'][number];
type Member={tile:Tile;matrix:T.InstancedBufferAttribute;tint:T.InstancedBufferAttribute|null;mv:number;cv:number;count:number};
type Packet={mesh:Tile;members:Member[];frame:number;skip:Set<T.Object3D>;current?:()=>boolean};
// Only a dedicated covered desktop Metal camera can populate a packet
// before play. Never replace its draws or affect a shared gameplay camera.
const stagingViews=new WeakSet<T.Camera>();
export function stageGardenPackets(camera:T.Camera){stagingViews.add(camera);}

function uploadPrefix(attribute:T.InstancedBufferAttribute,count:number){
 // A rebuild rewrites every live row, including any still-pending prefix.
 attribute.clearUpdateRanges();
 attribute.addUpdateRange(0,count*attribute.itemSize);
 attribute.needsUpdate=true;
}

// The static canopy is filled one tree at a time. Keep the existing mesh,
// material and draw order. Only a trailing run of fully clipped trees may go.
// The bounds include both the original and folded leaf positions.
const mapleTails=new WeakMap<T.Object3D,(camera:T.Camera)=>number>();
function prepareMapleTails(grove:T.Group){
 for(const tile of grove.children){
  const block=2400;
  if(!(tile instanceof T.InstancedMesh)||!tile.name.startsWith('Sunset Point maple leaves ')||
     !(tile.material instanceof T.MeshStandardMaterial)||tile.material.name!=='Reference autumn leaves'||
     tile.count<=block||tile.count%block||tile.count!==tile.instanceMatrix.count)continue;
  const mesh:Tile=tile,geometry=mesh.geometry,material=mesh.material,matrices=mesh.instanceMatrix;
  const compile=material.onBeforeCompile;
  const pos=geometry.getAttribute('position'),count=mesh.count;
  if(!(pos instanceof T.BufferAttribute)||pos.itemSize!==3||!pos.count||geometry.morphAttributes.position||
     (compile!==T.Material.prototype.onBeforeCompile&&!isStaticAtmosphereProgram(compile))||material.displacementMap)continue;
  const mv=matrices.version,pv=pos.version,data=matrices.array,points=pos.array;
  const box=new T.Box3().setFromBufferAttribute(pos);
  const x=Math.max(Math.abs(box.min.x),Math.abs(box.max.x));
  const y=Math.max(Math.abs(box.min.y),Math.abs(box.max.y));
  const z=Math.max(Math.abs(box.min.z),Math.abs(box.max.z));
  const bounds:T.Box3[]=[];
  for(let first=0;first<count;first+=block){
   const b=new T.Box3();
   for(let i=first*16,end=(first+block)*16;i<end;i+=16){
    // Absolute linear transform of the origin-centred leaf box.
    for(let axis=0;axis<3;axis++){
     const j=i+axis,c=data[j+12],r=x*Math.abs(data[j])+y*Math.abs(data[j+4])+z*Math.abs(data[j+8]);
     if(c-r<b.min.getComponent(axis))b.min.setComponent(axis,c-r);
     if(c+r>b.max.getComponent(axis))b.max.setComponent(axis,c+r);
    }
   }
   bounds.push(b.expandByScalar(.05));
  }
  mapleTails.set(mesh,camera=>{
   if(mesh.count!==count||mesh.geometry!==geometry||mesh.material!==material||
      mesh.instanceMatrix!==matrices||matrices.version!==mv||matrices.array!==data||
      geometry.attributes.position!==pos||pos.version!==pv||pos.array!==points||geometry.morphAttributes.position||
      material.onBeforeCompile!==compile||material.displacementMap||material.wireframe)return mesh.count;
   const frustum=localViewFrustum(camera,mesh.matrixWorld);
   let end=bounds.length;
   while(end&&!frustum.intersectsBox(bounds[end-1]))end--;
   return end*block;
  });
 }
}

const owned=new WeakSet<T.Object3D>();
// Gardens are complete before installation. Rock, crown and flower tiles can
// share draws. Static maple tiles keep their own draws and independent bounds.
function collectGardenTiles(scene:T.Scene){
 for(const root of scene.children){
  if(!(root instanceof T.Group)||!root.name.endsWith(' reference garden'))continue;
  for(const tile of root.children){
   if(!(tile instanceof T.InstancedMesh)||!(tile.geometry instanceof T.IcosahedronGeometry)||
    !(tile.material instanceof T.MeshStandardMaterial)||!tile.instanceColor||!tile.receiveShadow)continue;
   const name=tile.material.name;
   if((name==='Reference shoreline limestone'&&!tile.castShadow)||
      (name==='Reference shaded inner canopy'&&tile.castShadow))owned.add(tile);
  }
  // Flower beds are nested under the detail group. The original whole-garden
  // meshes are direct children and retain their normal single draws.
  for(const group of root.children){
   if(!(group instanceof T.Group))continue;
   if(group.name==='Reference full autumn maple canopies')prepareMapleTails(group);
   for(const tile of group.children){
    if(!(tile instanceof T.InstancedMesh)||!(tile.material instanceof T.MeshStandardMaterial)||tile.castShadow||tile.receiveShadow)continue;
    const name=tile.material.name;
    if((name==='Reference flower stems'&&tile.geometry instanceof T.CylinderGeometry&&!tile.instanceColor)||
       (name==='Reference late-summer flower heads'&&tile.geometry instanceof T.SphereGeometry&&tile.instanceColor))owned.add(tile);
   }
  }
 }
}

// Only the temporary colour packet owns the indexed copy. Leave the original
// geometry in place for picking, shadows, reflection and all native fallbacks.
function crownDisplay(source:T.BufferGeometry,material:T.MeshStandardMaterial){
 if(material.name!=='Reference shaded inner canopy'||!(source instanceof T.IcosahedronGeometry)||
    source.index||source.groups.length||source.drawRange.start!==0||source.drawRange.count!==Infinity||
    Object.keys(source.morphAttributes).length||Object.keys(source.attributes).length!==3)return;
 const {position,normal,uv}=source.attributes;
 if(!(position instanceof T.BufferAttribute)||!(normal instanceof T.BufferAttribute)||!(uv instanceof T.BufferAttribute)||
    position.itemSize!==3||normal.itemSize!==3||uv.itemSize!==2||position.count!==normal.count||position.count!==uv.count||
    ![position,normal,uv].every(a=>a.array instanceof Float32Array&&!a.normalized))return;
 const display=indexedSurfaceGeometry(position.array,normal.array,uv.array);
 const pv=position.version,nv=normal.version,tv=uv.version;
 const current=()=>!source.index&&!source.groups.length&&source.drawRange.start===0&&source.drawRange.count===Infinity&&
  source.attributes.position===position&&source.attributes.normal===normal&&source.attributes.uv===uv&&
  position.version===pv&&normal.version===nv&&uv.version===tv&&
  Object.keys(source.attributes).length===3&&!Object.keys(source.morphAttributes).length;
 return {display,current};
}

function compatibleCount(item:Item,first:Tile,camera:T.Camera):number|undefined{
 const t=item.object as Tile;
 if(!owned.has(t)||item.group!==null||item.geometry!==first.geometry||item.material!==first.material||
    t.geometry!==first.geometry||t.material!==first.material||t.parent!==first.parent||!t.matrixWorld.equals(first.matrixWorld)||
    t.receiveShadow!==first.receiveShadow||!!t.instanceColor!==!!first.instanceColor||t.morphTexture)return;
 const count=t.onBeforeRender===T.Object3D.prototype.onBeforeRender&&t.onAfterRender===T.Object3D.prototype.onAfterRender
  ?t.count:readInstanceRowCount(t,camera);
 if(count===undefined||count<0||t.instanceMatrix.count<count||(t.instanceColor&&t.instanceColor.count<count))return;
 return count;
}

export function installGardenPackets(renderer:T.WebGLRenderer,scene:T.Scene,playing:()=>boolean){
 if(T.REVISION!=='185')return;
 collectGardenTiles(scene);
 const packets=new WeakMap<T.Material,WeakMap<T.BufferGeometry,Packet>>(),direct=renderer.renderBufferDirect;
 const hidden=new T.MeshStandardMaterial();hidden.visible=false;
 const wrapped:T.WebGLRenderer['renderBufferDirect']=function(this:T.WebGLRenderer,camera,world,geometry,material,object,group){
  const tail=mapleTails.get(object);
  if(tail&&this===renderer&&world===scene&&playing()&&!group&&!scene.overrideMaterial&&
     camera instanceof T.PerspectiveCamera&&!(camera instanceof T.ArrayCamera)&&
     !renderer.xr.isPresenting&&renderer.getRenderTarget()===null&&object instanceof T.InstancedMesh&&
     object.geometry===geometry&&object.material===material){
   const full=object.count,visible=tail(camera);
   if(visible===0)return;
   if(visible<full){
    object.count=visible;
    try{return direct.call(this,camera,world,geometry,material,object,group);}
    finally{object.count=full;}
   }
  }
  if(world===scene&&this===renderer&&owned.has(object)&&!group&&(playing()||stagingViews.has(camera))&&
   camera instanceof T.PerspectiveCamera&&!(camera instanceof T.ArrayCamera)&&renderer.getRenderTarget()===null&&
   !scene.overrideMaterial&&!renderer.xr.isPresenting&&material instanceof T.MeshStandardMaterial&&
   material.onBeforeRender===T.Material.prototype.onBeforeRender&&
   !material.transparent&&!material.wireframe&&material.side===T.FrontSide){
   const first=object as Tile,frame=renderer.info.render.frame;
   let geometries=packets.get(material);
   if(!geometries){geometries=new WeakMap();packets.set(material,geometries);}
   let p=geometries.get(geometry);
   if(p&&p.frame===frame){
    if(p.skip.delete(first))return;
   }else if(first.parent&&first.geometry===geometry&&first.material===material){
    const list=renderer.renderLists.get(scene,0).opaque;
    const start=list.findIndex(i=>i.object===first);
    if(p){p.frame=frame;p.skip.clear();}
    if(start>=0){
     let end=start,total=0;
     const counts:number[]=[];
     for(;end<list.length;end++){
      const count=compatibleCount(list[end],first,camera);
      if(count===undefined||total+count>1536||(end===start&&count!==first.count))break;
      counts.push(count);total+=count;
     }
     if(end-start>=3&&total>0){
      // A hidden material registers the scratch buffers through Three's
      // normal projection path. First use and every changed order draw native.
      if(!p){
       const crown=crownDisplay(geometry,material);
       const mesh=new T.InstancedMesh(crown?.display??geometry,hidden,1536);mesh.count=0;
       if(first.instanceColor)mesh.instanceColor=new T.InstancedBufferAttribute(new Float32Array(1536*3),3);
       mesh.frustumCulled=false;mesh.raycast=()=>{};mesh.layers.mask=first.layers.mask;
       mesh.name='Garden instance upload';mesh.boundingSphere=new T.Sphere(new T.Vector3(),0);
       first.parent.add(mesh);p={mesh,frame,skip:new Set(),members:[],current:crown?.current};geometries.set(geometry,p);
      }
      if(p.current&&!p.current())return direct.call(this,camera,world,geometry,material,object,group);
      const {mesh,members,skip}=p;
      let same=members.length===end-start&&mesh.parent===first.parent&&mesh.layers.test(camera.layers);
      for(let i=start;same&&i<end;i++){
       const t=list[i].object as Tile,m=members[i-start];
       same=m.tile===t&&m.matrix===t.instanceMatrix&&m.tint===t.instanceColor&&m.count===counts[i-start]&&m.mv===m.matrix.version&&m.cv===(m.tint?.version??0);
      }
      if(same&&stagingViews.has(camera))return direct.call(this,camera,world,geometry,material,object,group);
      if(same){
       for(let i=start+1;i<end;i++)skip.add(list[i].object);
       mesh.count=total;mesh.receiveShadow=first.receiveShadow;
       mesh.matrixWorld.copy(first.matrixWorld);mesh.modelViewMatrix.copy(first.modelViewMatrix);mesh.normalMatrix.copy(first.normalMatrix);
       try{return direct.call(this,camera,world,mesh.geometry,material,mesh,group);}
       finally{mesh.count=0;}
      }
      let offset=0;members.length=0;
      for(let i=start;i<end;i++){
       const tile=list[i].object as Tile,matrix=tile.instanceMatrix,tint=tile.instanceColor,count=counts[i-start];
       mesh.instanceMatrix.array.set(matrix.array.subarray(0,count*16),offset*16);
       if(tint&&mesh.instanceColor)mesh.instanceColor.array.set(tint.array.subarray(0,count*3),offset*3);
       members.push({tile,matrix,tint,count,mv:matrix.version,cv:tint?.version??0});offset+=count;
      }
      uploadPrefix(mesh.instanceMatrix,total);
      if(mesh.instanceColor)uploadPrefix(mesh.instanceColor,total);
     }
    }
   }
  }
  return direct.call(this,camera,world,geometry,material,object,group);
 };
 renderer.renderBufferDirect=wrapped;
}
