import * as T from 'three';

// Only immutable, opaque instance tiles with no per-view callbacks are eligible.
// Three still selects the tiles and owns every shadow/reflection pass.
type Tile=T.InstancedMesh<T.BufferGeometry,T.MeshStandardMaterial>;
type Item=ReturnType<T.WebGLRenderer['renderLists']['get']>['opaque'][number];
type Member={tile:Tile;matrix:T.InstancedBufferAttribute;tint:T.InstancedBufferAttribute;mv:number;cv:number;count:number};
type Packet={mesh:Tile;members:Member[];frame:number;skip:Set<T.Object3D>};
const owned=new WeakSet<T.Object3D>();
// Gardens are complete before the renderer is installed. Only the original
// direct-child rock and crown tiles have this structure. Never register flowers,
// the moving leaf tiles, custom assets, or draws outside a reference garden.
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
 }
}

function compatible(item:Item,first:Tile){
 const t=item.object as Tile;
 return owned.has(t)&&item.group===null&&item.geometry===first.geometry&&item.material===first.material&&
  t.geometry===first.geometry&&t.material===first.material&&t.parent===first.parent&&t.matrixWorld.equals(first.matrixWorld)&&
  t.receiveShadow===first.receiveShadow&&t.count>0&&t.instanceColor&&t.instanceColor.count>=t.count&&t.instanceMatrix.count>=t.count&&
  !t.morphTexture&&t.onBeforeRender===T.Object3D.prototype.onBeforeRender&&t.onAfterRender===T.Object3D.prototype.onAfterRender;
}

export function installGardenPackets(renderer:T.WebGLRenderer,scene:T.Scene,playing:()=>boolean){
 if(T.REVISION!=='185')return;
 collectGardenTiles(scene);
 const packets=new WeakMap<T.Material,Packet>(),direct=renderer.renderBufferDirect;
 const hidden=new T.MeshStandardMaterial();hidden.visible=false;
 const wrapped:T.WebGLRenderer['renderBufferDirect']=function(this:T.WebGLRenderer,camera,world,geometry,material,object,group){
  if(world===scene&&this===renderer&&owned.has(object)&&!group&&playing()&&
   camera instanceof T.PerspectiveCamera&&!(camera instanceof T.ArrayCamera)&&renderer.getRenderTarget()===null&&
   !scene.overrideMaterial&&!renderer.xr.isPresenting&&material instanceof T.MeshStandardMaterial&&
   material.onBeforeRender===T.Material.prototype.onBeforeRender&&
   !material.transparent&&!material.wireframe&&material.side===T.FrontSide){
   const first=object as Tile,frame=renderer.info.render.frame;
   let p=packets.get(material);
   if(p&&p.frame===frame){
    if(p.skip.delete(first))return;
   }else if(first.parent&&first.geometry===geometry&&first.material===material){
    const list=renderer.renderLists.get(scene,0).opaque;
    const start=list.findIndex(i=>i.object===first);
    if(p){p.frame=frame;p.skip.clear();}
    if(start>=0){
     let end=start,total=0;
     while(end<list.length&&compatible(list[end],first)){
      total+=(list[end].object as Tile).count;end++;
     }
     if(end-start>=3&&total<=1536){
      // A hidden material registers the scratch buffers through Three's
      // normal projection path. First use and every changed order draw native.
      if(!p){
       const mesh=new T.InstancedMesh(geometry,hidden,1536);mesh.count=0;
       mesh.instanceColor=new T.InstancedBufferAttribute(new Float32Array(1536*3),3);
       mesh.frustumCulled=false;mesh.raycast=()=>{};mesh.layers.mask=first.layers.mask;
       mesh.name='Garden instance upload';mesh.boundingSphere=new T.Sphere(new T.Vector3(),0);
       first.parent.add(mesh);p={mesh,frame,skip:new Set(),members:[]};packets.set(material,p);
      }
      const {mesh,members,skip}=p;
      let same=members.length===end-start&&mesh.parent===first.parent&&mesh.layers.test(camera.layers);
      for(let i=start;same&&i<end;i++){
       const t=list[i].object as Tile,m=members[i-start];
       same=m.tile===t&&m.matrix===t.instanceMatrix&&m.tint===t.instanceColor&&m.count===t.count&&m.mv===m.matrix.version&&m.cv===m.tint.version;
      }
      if(same){
       for(let i=start+1;i<end;i++)skip.add(list[i].object);
       mesh.count=total;mesh.receiveShadow=first.receiveShadow;
       mesh.matrixWorld.copy(first.matrixWorld);mesh.modelViewMatrix.copy(first.modelViewMatrix);mesh.normalMatrix.copy(first.normalMatrix);
       try{return direct.call(this,camera,world,geometry,material,mesh,group);}
       finally{mesh.count=0;}
      }
      let offset=0;members.length=0;
      for(let i=start;i<end;i++){
       const tile=list[i].object as Tile,matrix=tile.instanceMatrix,tint=tile.instanceColor!,count=tile.count;
       mesh.instanceMatrix.array.set(matrix.array.subarray(0,count*16),offset*16);
       mesh.instanceColor!.array.set(tint.array.subarray(0,count*3),offset*3);
       members.push({tile,matrix,tint,count,mv:matrix.version,cv:tint.version});offset+=count;
      }
      mesh.instanceMatrix.needsUpdate=true;mesh.instanceColor!.needsUpdate=true;
     }
    }
   }
  }
  return direct.call(this,camera,world,geometry,material,object,group);
 };
 renderer.renderBufferDirect=wrapped;
}
