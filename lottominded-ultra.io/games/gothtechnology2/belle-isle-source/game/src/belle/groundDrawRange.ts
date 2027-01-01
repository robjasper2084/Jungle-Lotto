import {localViewFrustum} from './localViewFrustum.ts';
import * as T from 'three';

// End index (exclusive) and the min/max corners in local coordinates.
export type GroundRange=[number,number,number,number,number,number,number];

/** Used by the offline asset builder. Joined road polygons do not overlap. */
export function orderPavementIndices(indices:number[],position:T.BufferAttribute|T.InterleavedBufferAttribute){
 const ranges:GroundRange[]=[];
 if(indices.length<3000)return ranges;
 const point=new T.Vector3(),cellSize=192;
 const cells=new Map<string,{x:number;z:number;indices:number[];box:T.Box3}>();
 for(let i=0;i<indices.length;i+=3){
  const a=indices[i],b=indices[i+1],c=indices[i+2];
  const x=Math.floor((position.getX(a)+position.getX(b)+position.getX(c))/(3*cellSize));
  const z=Math.floor((position.getZ(a)+position.getZ(b)+position.getZ(c))/(3*cellSize));
  const key=x+','+z;let cell=cells.get(key);
  if(!cell){cell={x,z,indices:[],box:new T.Box3()};cells.set(key,cell);}
  cell.indices.push(a,b,c);
  cell.box.expandByPoint(point.fromBufferAttribute(position,a));
  cell.box.expandByPoint(point.fromBufferAttribute(position,b));
  cell.box.expandByPoint(point.fromBufferAttribute(position,c));
 }
 let offset=0;
 for(const cell of [...cells.values()].sort((a,b)=>a.z-b.z||a.x-b.x)){
  for(const i of cell.indices)indices[offset++]=i;
  const {min,max}=cell.box;
  ranges.push([offset,Math.floor(min.x*100)/100,Math.floor(min.y*100)/100,Math.floor(min.z*100)/100,
   Math.ceil(max.x*100)/100,Math.ceil(max.y*100)/100,Math.ceil(max.z*100)/100]);
 }
 return ranges;
}

// Early depth may cover a subset of the colour draw, never any other surface.
// Only expose our own selector while both original hooks are still installed.
const pavementSelectors=new WeakMap<T.Mesh,(camera:T.Camera,joins:boolean)=>boolean>();
export function selectPavementDepth(mesh:T.Mesh,camera:T.Camera,joins=false){
 return pavementSelectors.get(mesh)?.(camera,joins)===true;
}

const registered=new WeakMap<T.Object3D,T.BufferGeometry>();
type Cut={index:T.BufferAttribute;count:number};
type Selector=(geometry:T.BufferGeometry,material:T.Material,camera:T.Camera)=>Cut|null|undefined;
const staticBounds=new WeakMap<T.Object3D,Selector>();

// Each lamp part has a multiple of twelve triangles. Use the first vertex
// only to group them. Each box includes every referenced vertex. The private
// order is regenerated on cell crossings, never on a stable visibility mask.
function fixtureOrder(geometry:T.BufferGeometry,index:T.BufferAttribute,position:T.BufferAttribute|T.InterleavedBufferAttribute){
 const order=index.array,version=index.version,step=36;
 if(!(order instanceof Uint16Array)||index.itemSize!==1||index.normalized||order.length%step||
    geometry.dispose!==T.BufferGeometry.prototype.dispose||Object.hasOwn(geometry,'dispose')||
    !Object.isExtensible(geometry)||'fixtureOrder' in geometry.attributes)return;
 type Cell={box:T.Box3;visible:boolean};
 const groups=new Map<number,Cell>(),blocks:Cell[]=[],p=new T.Vector3();
 for(let start=0;start<order.length;start+=step){
  p.fromBufferAttribute(position,order[start]);
  const key=Math.floor(p.x/256)*65536+Math.floor(p.z/256);
  let group=groups.get(key);
  if(!group)groups.set(key,group={box:new T.Box3(),visible:false});
  for(let i=start;i<start+step;i++)group.box.expandByPoint(p.fromBufferAttribute(position,order[i]));
  blocks.push(group);
 }
 for(const {box} of groups.values())box.expandByScalar(.02);
 const cut:Cut={index:new T.BufferAttribute(new Uint16Array(order.length),1).setUsage(T.DynamicDrawUsage),count:0};
 // r185 only frees the current index and named attributes. Expose this
 // extra index to its disposal listener only, never as a vertex input.
 // No WebGL handles survive restoration: r185 uploads into its new cache.
 const dispose=geometry.dispose;
 geometry.dispose=function release(){
  if(this!==geometry)return dispose.call(this);
  if(this.dispose===release)Reflect.deleteProperty(this,'dispose');
  const attributes=this.attributes;
  this.attributes={...attributes,fixtureOrder:cut.index};
  try{dispose.call(this);}finally{this.attributes=attributes;}
 };
 return (view:T.Frustum,g:T.BufferGeometry)=>{
  if(g.index!==index||index.version!==version||index.array!==order||index.itemSize!==1||index.normalized||
     g.drawRange.start!==0||g.drawRange.count!==Infinity)return;
  let changed=false;
  for(const cell of groups.values()){
   const visible=view.intersectsBox(cell.box);
   if(cell.visible!==visible){changed=true;cell.visible=visible;}
  }
  if(changed){
   const dst=cut.index.array;
   let n=0;
   for(let j=0;j<blocks.length;j++)if(blocks[j].visible){
    const end=(j+1)*step;
    for(let i=end-step;i<end;i++)dst[n++]=order[i];
   }
   cut.count=n;
   if(n&&n<order.length){
    cut.index.clearUpdateRanges();cut.index.addUpdateRange(0,n);cut.index.needsUpdate=true;
   }
  }
  return cut.count===order.length?undefined:cut.count?cut:null;
 };
}

/** A long static strip can pass Three's sphere test well outside the view.
 * Use only for owned, rigid indexed meshes with no vertex displacement.
 * Keep the original sphere, draw order, picking data and material callbacks. */
export function limitStaticDrawToBounds(mesh:T.Mesh){
 registered.set(mesh,mesh.geometry);
}

// World construction replaces the original sand and metal finishes. Capture
// their final material and shader once, after setup and before playing.
export function prepareStaticDrawBounds(scene:T.Scene){
 scene.traverse(mesh=>{
  if(mesh instanceof T.Mesh&&registered.get(mesh)===mesh.geometry)bindStaticBounds(mesh);
 });
}

function bindStaticBounds(mesh:T.Mesh){
 const g=mesh.geometry,position=g.getAttribute('position'),material=mesh.material;
 if(!g.index||!position?.count||position.itemSize!==3||
    position.normalized||g.groups.length||g.morphAttributes.position||mesh.constructor!==T.Mesh||
    !(material instanceof T.MeshStandardMaterial))return;
 const data=position instanceof T.InterleavedBufferAttribute?position.data:position;
 const array=data.array,version=data.version,compile=material.onBeforeCompile;
 const offset=position instanceof T.InterleavedBufferAttribute?position.offset:0;
 const stride=position instanceof T.InterleavedBufferAttribute?position.data.stride:3;
 const point=new T.Vector3(),box=new T.Box3();
 for(let i=0;i<position.count;i++)box.expandByPoint(point.fromBufferAttribute(position,i));
 box.expandByScalar(.02);
 // Leave drawRange intact even when a material callback or submission throws
 // before Three can call onAfterRender. Picking always sees every triangle.
 const select=mesh.name.startsWith('Streetlight fixtures ')?fixtureOrder(g,g.index,position):undefined;
 staticBounds.set(mesh,(geometry,m,camera)=>{
  if(!(geometry===g&&mesh.geometry===g&&m===material&&
  mesh.material===material&&material.onBeforeCompile===compile&&!material.displacementMap&&g.attributes.position===position&&
  data.array===array&&data.version===version&&!position.normalized&&position.itemSize===3&&
  (!(position instanceof T.InterleavedBufferAttribute)||position.data===data&&position.offset===offset&&position.data.stride===stride)&&
  !g.groups.length&&!g.morphAttributes.position))return;
  const view=localViewFrustum(camera,mesh.matrixWorld);
  if(!view.intersectsBox(box))return null;
  if(!material.wireframe)return select?.(view,g);
 });
 g.addEventListener('dispose',function clear(){staticBounds.delete(mesh);g.removeEventListener('dispose',clear);});
}

export function staticDrawSelector(mesh:T.Object3D){return staticBounds.get(mesh);}

/** Trim the two ends of a large static index buffer for each camera. Any
 * offscreen geometry between visible runs is left in the single draw. */
export function limitGroundDrawRange(mesh:T.Mesh,bounds?:GroundRange[]){
 const g=mesh.geometry;if(!bounds?.length||!g.index||g.groups.length||g.drawRange.start!==0||g.drawRange.count!==Infinity)return;
 const ranges=bounds.map(([end,x,y,z,hx,hy,hz],i)=>({
  start:i?bounds[i-1][0]:0,end,box:new T.Box3(new T.Vector3(x,y,z),new T.Vector3(hx,hy,hz)).expandByScalar(.02)
 }));
 function select(camera:T.Camera){
  const frustum=localViewFrustum(camera,mesh.matrixWorld);
  let first=0,last=ranges.length-1;
  while(first<=last&&!frustum.intersectsBox(ranges[first].box))first++;
  while(last>=first&&!frustum.intersectsBox(ranges[last].box))last--;
  const start=first<=last?ranges[first].start:0;
  g.setDrawRange(start,first<=last?ranges[last].end-start:0);
 }
 const before=mesh.onBeforeRender,after=mesh.onAfterRender;
 mesh.onBeforeRender=function(...args){before.apply(this,args);select(args[2]);};
 mesh.onAfterRender=function(...args){
  g.setDrawRange(0,Infinity);
  after.apply(this,args);
 };
 // The colour selector above retains everything between its first and last
 // intersecting cells. A single intersecting cell must be a subset of that
 // range. Validate the offsets once before using any interior boundary.
 if((mesh.name==='Joined island pavement · asphalt'||mesh.name==='Joined island pavement · concrete')&&
    before===T.Object3D.prototype.onBeforeRender&&
    after===T.Object3D.prototype.onAfterRender&&ranges[ranges.length-1].end===g.index.count&&
    ranges.every(r=>r.start>=0&&r.end>r.start&&Number.isInteger(r.end)&&r.end%3===0)){
  const setup=mesh.onBeforeRender,restore=mesh.onAfterRender,index=g.index,version=index.version;
  const ahead=new T.Vector3(),nearby=new T.Vector3(),inverse=new T.Matrix4();
  pavementSelectors.set(mesh,(camera,joins)=>{
   if(mesh.geometry!==g||mesh.onBeforeRender!==setup||mesh.onAfterRender!==restore||
      g.index!==index||index.version!==version||g.groups.length||g.drawRange.start!==0||g.drawRange.count!==Infinity)return false;
   // Only the near foreground is worth a second submission. Bias the
   // choice into the view so a cell behind the rider cannot win at a join.
   const frustum=localViewFrustum(camera,mesh.matrixWorld);
   ahead.set(0,0,-24).applyMatrix4(camera.matrixWorld).applyMatrix4(inverse.copy(mesh.matrixWorld).invert());
   let best:typeof ranges[number]|undefined,limit=48;
   for(const cell of ranges){
    const distance=cell.box.distanceToPoint(ahead);
    if(distance<limit&&frustum.intersectsBox(cell.box)){
     best=cell;limit=distance;if(!distance)break;
    }
   }
   if(!best)return false;
   let {start,end}=best;
   if(joins){
    // At a cell boundary another strip can cover the camera foreground.
    // Both endpoints must intersect the same frustum as the colour range,
    // which retains all intervening triangles. Keep this a single draw and
    // bound extra work when adjacent cells are far apart in index order.
    nearby.set(0,0,-6).applyMatrix4(camera.matrixWorld).applyMatrix4(inverse);
    const budget=end-start+4096*3;
    for(const cell of ranges){
     if(cell===best||cell.box.distanceToPoint(nearby)>2.5||!frustum.intersectsBox(cell.box))continue;
     const lo=Math.min(start,cell.start),hi=Math.max(end,cell.end);
     if(hi-lo<=budget){start=lo;end=hi;}
    }
   }
   g.setDrawRange(start,end-start);
   return true;
  });
 }
 if(mesh.castShadow){
  const beforeShadow=mesh.onBeforeShadow,afterShadow=mesh.onAfterShadow;
  mesh.onBeforeShadow=function(...args){beforeShadow.apply(this,args);select(args[3]);};
  mesh.onAfterShadow=function(...args){g.setDrawRange(0,Infinity);afterShadow.apply(this,args);};
 }
}
