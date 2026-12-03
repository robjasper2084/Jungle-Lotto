import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {greenhouseLocal,type ConservatoryLayout} from './conservatory.ts';
import {POND_GATE as p,POND_GATE_POSTS,POND_GATE_PANELS,POND_GATE_SITE} from './pondGatePlan.ts';

export const LEGACY_POND_IRON='107310050_Conservatory_garden_black_iron';
export const REPAIRED_POND_IRON='107310050_Koi_pond_closed_gate_and_rail';
const legacyName=(name:string)=>name.replace(/ /g,'_')===LEGACY_POND_IRON;
// Local repair envelope covers the three old mapped segments and their
// small return panels. Never remove iron outside this reviewed site window.
const window={minU:20.35,maxU:25.05,minV:18.85,maxV:34.15};
const limit={minU:19.65,maxU:25.65,minV:17.8,maxV:35.25,minY:1.55,maxY:3.85};
type Bounds={minU:number;maxU:number;minV:number;maxV:number;minY:number;maxY:number};
const touches=(b:Bounds)=>b.maxU>=window.minU&&b.minU<=window.maxU&&b.maxV>=window.minV&&b.minV<=window.maxV;
const contained=(b:Bounds)=>b.minU>=limit.minU&&b.maxU<=limit.maxU&&b.minV>=limit.minV&&b.maxV<=limit.maxV&&b.minY>=limit.minY&&b.maxY<=limit.maxY;

/** Select complete connected iron pieces, including hard-normal duplicates.
 * Do not cut triangles at a rectangle boundary or remove another landmark.
 * A source component extending out of the reviewed envelope is ambiguous;
 * fail before mutating the scene rather than silently erasing it.
 */
export function legacyPondFenceIndices(mesh:T.Mesh,cfg:ConservatoryLayout){
 const geometry=mesh.geometry,position=geometry.getAttribute('position'),index=geometry.index;
 if(!position||!index||index.count%3||Array.isArray(mesh.material)||mesh instanceof T.SkinnedMesh)throw Error('Unexpected Koi pond iron source geometry');
 mesh.updateWorldMatrix(true,false);
 const parent=Int32Array.from({length:position.count},(_,i)=>i);
 const find=(i:number):number=>{while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i];}return i;};
 const join=(a:number,b:number)=>{a=find(a);b=find(b);if(a!==b)parent[b]=a;};
 const points:{u:number;v:number;y:number}[]=[],welded=new Map<string,number>();
 const used=new Set<number>();
 const point=new T.Vector3();
 for(let k=0;k<index.count;k++)used.add(index.getX(k));
 for(const i of used){
  point.fromBufferAttribute(position,i).applyMatrix4(mesh.matrixWorld);
  const {u,v}=greenhouseLocal(cfg,point.x,point.z);
  if(![u,v,point.y].every(Number.isFinite))throw Error('Invalid Koi pond iron vertex');
  points[i]={u,v,y:point.y};
  const key=[u,v,point.y].map(n=>Math.round(n*10000)).join(':');
  const previous=welded.get(key);
  if(previous!==undefined)join(previous,i);else welded.set(key,i);
 }
 for(let i=0;i<index.count;i+=3){const a=index.getX(i);join(a,index.getX(i+1));join(a,index.getX(i+2));}
 const boxes=new Map<number,Bounds>();
 for(const i of used){
  const id=find(i),q=points[i];
  const b=boxes.get(id)??{minU:Infinity,maxU:-Infinity,minV:Infinity,maxV:-Infinity,minY:Infinity,maxY:-Infinity};
  b.minU=Math.min(b.minU,q.u);b.maxU=Math.max(b.maxU,q.u);
  b.minV=Math.min(b.minV,q.v);b.maxV=Math.max(b.maxV,q.v);
  b.minY=Math.min(b.minY,q.y);b.maxY=Math.max(b.maxY,q.y);boxes.set(id,b);
 }
 const selected=new Set<number>();
 for(const [id,b] of boxes)if(touches(b)){
  if(!contained(b))throw Error('Koi pond iron component crosses repair boundary: '+JSON.stringify(b));
  selected.add(id);
 }
 const keep:number[]=[],remove:number[]=[];
 for(let i=0;i<index.count;i+=3){
  const a=index.getX(i),target=selected.has(find(a))?remove:keep;
  target.push(a,index.getX(i+1),index.getX(i+2));
 }
 return {keep,remove};
}

/** One opaque, static geometry batch; shared iron material; no texture fetch
 * or animation tick. Posts embed slightly in the mapped two-metre grade.
 * The single gate has two hinges, a latch, matching rails and ring details.
 */
export function buildPondGateGeometry(){
 const pieces:T.BufferGeometry[]=[];
 const box=(v:number,y:number,width:number,height:number,depth:number)=>{
  const g=new T.BoxGeometry(depth,height,width);g.translate(p.u,y,-v);pieces.push(g);
 };
 const ring=(v:number,y:number,r:number)=>{
  const g=new T.TorusGeometry(r,.008,5,12);g.rotateY(Math.PI/2);g.translate(p.u,y,-v);pieces.push(g);
 };
 for(const v of POND_GATE_POSTS){
  box(v,(p.postHeight-.035-.025)/2,p.postWidth,p.postHeight-.035+.025,p.postWidth);
  box(v,p.postHeight-.035/2,p.capWidth,.035,p.capWidth);
 }
 for(const panel of POND_GATE_PANELS){
  const {a,b,leaf}=panel,width=b-a,mid=(a+b)/2;
  for(const y of [p.bottomRail,p.topRail])box(mid,y,width,p.railHeight,p.railDepth);
  const trim=leaf?p.frameWidth:0,inside=width-2*trim;
  if(leaf){
   const height=p.picketTop-p.leafBottom;
   for(const v of [a+p.frameWidth/2,b-p.frameWidth/2])box(v,p.leafBottom+height/2,p.frameWidth,height,p.railDepth);
  }
  const count=Math.max(1,Math.round(inside/p.picketPitch)-1),step=inside/(count+1);
  for(let i=1;i<=count;i++)box(a+trim+i*step,(p.picketTop+p.leafBottom)/2,p.picketWidth,p.picketTop-p.leafBottom,p.picketWidth);
  if(leaf){
   // Decorative rings stay inside the gate frame and rail heights.
   for(let i=0;i<=count;i++)for(const y of [.25,1.01])ring(a+trim+(i+.5)*step,y,Math.min(.057,step*.38));
   const hingeEdge=p.hinge+p.postWidth/2,latchEdge=p.latch-p.postWidth/2;
   for(const y of [.35,.91])box((hingeEdge+a)/2,y,a-hingeEdge+.025,.085,p.hardwareDepth);
   box((b+latchEdge)/2,.91,latchEdge-b+.025,.045,p.hardwareDepth);
  }
 }
 const result=mergeGeometries(pieces);
 pieces.forEach(g=>g.dispose());
 if(!result)throw Error('Koi pond gate geometry merge failed');
 result.computeBoundingBox();result.computeBoundingSphere();
 return result;
}

export function repairPondGate(root:T.Object3D,cfg:ConservatoryLayout){
 if(cfg.id!==POND_GATE_SITE||root.getObjectByName(REPAIRED_POND_IRON))return null;
 const matches:T.Mesh[]=[];
 root.traverse(o=>{if(o instanceof T.Mesh&&legacyName(o.name))matches.push(o);});
 // Garden-only test scenes do not load the landmark asset.
 if(!matches.length){
  if(root.getObjectByName('107310050_Conservatory_concrete_paving'))throw Error('Koi pond iron batch missing from loaded landmark');
  return null;
 }
 if(matches.length!==1)throw Error('Ambiguous Koi pond iron batch');
 const source=matches[0],parent=source.parent;
 if(!parent)throw Error('Detached Koi pond iron batch');
 const {keep,remove}=legacyPondFenceIndices(source,cfg);
 if(remove.length<36)throw Error('No complete legacy Koi pond fence pieces found');
 const old=source.geometry,retained=old.clone();retained.setIndex(keep);retained.clearGroups();
 // Preserve all original vertex attributes and the exact triangle order of
 // every retained piece; changed indices reject old display-LOD substitution.
 const replacement=new T.Mesh(buildPondGateGeometry(),source.material);
 replacement.name=REPAIRED_POND_IRON;
 replacement.castShadow=source.castShadow;replacement.receiveShadow=source.receiveShadow;
 parent.updateWorldMatrix(true,false);
 const world=new T.Matrix4().makeRotationY(cfg.yaw);world.setPosition(cfg.center[0],p.base,cfg.center[1]);
 const local=parent.matrixWorld.clone().invert().multiply(world);
 local.decompose(replacement.position,replacement.quaternion,replacement.scale);
 replacement.updateMatrix();replacement.matrixAutoUpdate=false;
 source.geometry=retained;parent.add(replacement);
 replacement.updateWorldMatrix(true,false);
 return {replacement,source,removedTriangles:remove.length/3,retainedTriangles:keep.length/3};
}
