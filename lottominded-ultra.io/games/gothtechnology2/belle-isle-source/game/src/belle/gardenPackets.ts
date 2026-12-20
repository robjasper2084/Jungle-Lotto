import * as T from 'three';
import {readInstanceRowCount} from './instanceRowCulling.ts';

// Only opaque, static instance tiles with known row selection are eligible.
// Three still selects the tiles and owns every shadow/reflection pass.
type Tile=T.InstancedMesh<T.BufferGeometry,T.MeshStandardMaterial>;
type Item=ReturnType<T.WebGLRenderer['renderLists']['get']>['opaque'][number];
type Member={tile:Tile;matrix:T.InstancedBufferAttribute;tint:T.InstancedBufferAttribute|null;mv:number;cv:number;count:number};
type Packet={mesh:Tile;members:Member[]};
type Stream={frame:number;used:number;packets:Packet[];handled:Map<T.Object3D,boolean>};
// Keep different contiguous runs separate. A second run is common where
// near/far shoreline geometry alternates in Three's depth-sorted list.
const packetLimit=2,capacity=1536;

// The first projection uploads the whole scratch buffer. Later projections
// only need the changed component range. Never discard an unconsumed update.
function upload(attribute:T.InstancedBufferAttribute,first:number,end:number){
 if(end<=first)return;
 for(const pending of attribute.updateRanges){
  first=Math.min(first,pending.start);end=Math.max(end,pending.start+pending.count);
 }
 attribute.clearUpdateRanges();
 attribute.addUpdateRange(first,end-first);
 attribute.needsUpdate=true;
}
const owned=new WeakSet<T.Object3D>();
// Gardens are complete before the renderer is installed. Only the original
// rock, crown and flower tiles are eligible. Moving leaves and custom assets stay native.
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
   for(const tile of group.children){
    if(!(tile instanceof T.InstancedMesh)||!(tile.material instanceof T.MeshStandardMaterial)||tile.castShadow||tile.receiveShadow)continue;
    const name=tile.material.name;
    if((name==='Reference flower stems'&&tile.geometry instanceof T.CylinderGeometry&&!tile.instanceColor)||
       (name==='Reference late-summer flower heads'&&tile.geometry instanceof T.SphereGeometry&&tile.instanceColor))owned.add(tile);
   }
  }
 }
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
 const packets=new WeakMap<T.Material,WeakMap<T.BufferGeometry,Stream>>(),direct=renderer.renderBufferDirect;
 const hidden=new T.MeshStandardMaterial();hidden.visible=false;
 const wrapped:T.WebGLRenderer['renderBufferDirect']=function(this:T.WebGLRenderer,camera,world,geometry,material,object,group){
  if(world===scene&&this===renderer&&owned.has(object)&&!group&&playing()&&
   camera instanceof T.PerspectiveCamera&&!(camera instanceof T.ArrayCamera)&&renderer.getRenderTarget()===null&&
   !scene.overrideMaterial&&!renderer.xr.isPresenting&&material instanceof T.MeshStandardMaterial&&
   material.onBeforeRender===T.Material.prototype.onBeforeRender&&
   !material.transparent&&!material.wireframe&&material.side===T.FrontSide){
   const first=object as Tile,frame=renderer.info.render.frame;
   let geometries=packets.get(material);
   if(!geometries){geometries=new WeakMap();packets.set(material,geometries);}
   let stream=geometries.get(geometry);
   if(!stream){
    stream={frame,used:0,packets:[],handled:new Map()};geometries.set(geometry,stream);
   }
   if(stream.frame!==frame){stream.frame=frame;stream.used=0;stream.handled.clear();}
   const handled=stream.handled.get(first);
   if(handled!==undefined){
    stream.handled.delete(first);
    if(handled)return;
   }else if(stream.used<packetLimit&&first.parent&&first.geometry===geometry&&first.material===material){
    const list=renderer.renderLists.get(scene,0).opaque;
    const start=list.findIndex(i=>i.object===first);
    if(start>=0){
     let end=start,total=0;
     const counts:number[]=[];
     for(;end<list.length;end++){
      const count=compatibleCount(list[end],first,camera);
      if(count===undefined||total+count>capacity||(end===start&&count!==first.count))break;
      counts.push(count);total+=count;
     }
     if(end-start>=3&&total>0){
      const slot=stream.used++;
      let p=stream.packets[slot];
      // A hidden material registers the scratch buffers through Three's
      // normal projection path. First use and every changed order draw native.
      if(!p){
       const mesh=new T.InstancedMesh(geometry,hidden,capacity);mesh.count=0;
       mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
       if(first.instanceColor)mesh.instanceColor=new T.InstancedBufferAttribute(new Float32Array(capacity*3),3).setUsage(T.DynamicDrawUsage);
       mesh.frustumCulled=false;mesh.raycast=()=>{};mesh.layers.mask=first.layers.mask;
       mesh.name='Garden instance upload';mesh.boundingSphere=new T.Sphere(new T.Vector3(),0);
       first.parent.add(mesh);p={mesh,members:[]};stream.packets[slot]=p;
      }
      const {mesh,members}=p;
      let same=members.length===end-start&&mesh.parent===first.parent&&mesh.layers.test(camera.layers);
      for(let i=start;same&&i<end;i++){
       const t=list[i].object as Tile,m=members[i-start];
       same=m.tile===t&&m.matrix===t.instanceMatrix&&m.tint===t.instanceColor&&m.count===counts[i-start]&&m.mv===m.matrix.version&&m.cv===(m.tint?.version??0);
      }
      // A changing run must render every original member in order this frame.
      // Do not mistake its tail for another packet candidate.
      for(let i=start+1;i<end;i++)stream.handled.set(list[i].object,same);
      if(same){
       mesh.count=total;mesh.receiveShadow=first.receiveShadow;
       mesh.matrixWorld.copy(first.matrixWorld);mesh.modelViewMatrix.copy(first.modelViewMatrix);mesh.normalMatrix.copy(first.normalMatrix);
       try{return direct.call(this,camera,world,geometry,material,mesh,group);}
       finally{mesh.count=0;}
      }
      let offset=0,oldOffset=0,mStart=Infinity,mEnd=0,cStart=Infinity,cEnd=0;
      for(let i=start;i<end;i++){
       const tile=list[i].object as Tile,matrix=tile.instanceMatrix,tint=tile.instanceColor,count=counts[i-start],old=members[i-start];
       const retained=old&&old.tile===tile&&oldOffset===offset&&count<=old.count;
       if(count&&(!retained||old.matrix!==matrix||old.mv!==matrix.version)){
        mesh.instanceMatrix.array.set(matrix.array.subarray(0,count*16),offset*16);
        mStart=Math.min(mStart,offset*16);mEnd=(offset+count)*16;
       }
       if(count&&tint&&mesh.instanceColor&&(!retained||old.tint!==tint||old.cv!==tint.version)){
        mesh.instanceColor.array.set(tint.array.subarray(0,count*3),offset*3);
        cStart=Math.min(cStart,offset*3);cEnd=(offset+count)*3;
       }
       oldOffset+=old?.count??0;
       members[i-start]={tile,matrix,tint,count,mv:matrix.version,cv:tint?.version??0};offset+=count;
      }
      members.length=end-start;
      upload(mesh.instanceMatrix,mStart,mEnd);
      if(mesh.instanceColor)upload(mesh.instanceColor,cStart,cEnd);
     }
    }
   }
  }
  return direct.call(this,camera,world,geometry,material,object,group);
 };
 renderer.renderBufferDirect=wrapped;
}
