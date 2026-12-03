import assert from 'node:assert/strict';

const finitePoint=p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite);
function entry(origin,target,box){
 let first=0,last=1;
 for(let axis=0;axis<3;axis++){
  const delta=target[axis]-origin[axis];
  if(Math.abs(delta)<1e-14){if(origin[axis]<box.min[axis]||origin[axis]>box.max[axis])return null;continue;}
  const a=(box.min[axis]-origin[axis])/delta,b=(box.max[axis]-origin[axis])/delta;
  first=Math.max(first,Math.min(a,b));last=Math.min(last,Math.max(a,b));if(first>last)return null;
 }
 return first;
}

/** Sparse bound rays rank existing legal viewpoint candidates. They never
 * accept an image, mutate a scene, or replace the original terrain/body checks.
 * Sample base, middle, wings and roof; stop at the first target-bound surface
 * so geometry behind the target cannot masquerade as a foreground obstruction. */
export function createExteriorViewScorer(observation){
 const target=observation?.target;
 assert(target&&finitePoint(target.min)&&finitePoint(target.max)&&target.min.every((n,i)=>n<=target.max[i]),'Invalid view advice bounds');
 assert(Array.isArray(observation.boxes)&&observation.boxes.length<=40000,'Invalid bounded view advice');
 for(const box of observation.boxes)assert(finitePoint(box.min)&&finitePoint(box.max)&&box.min.every((n,i)=>n<=box.max[i]),'Invalid blocker bounds');
 const points=[];for(const x of[0,.5,1])for(const y of[0,.5,1])for(const z of[0,.5,1])points.push([x,y,z].map((f,i)=>target.min[i]+f*(target.max[i]-target.min[i])));
 return position=>{
 assert(finitePoint(position),'Invalid view advice origin');
 const candidates=observation.boxes.filter(box=>box.min.every((n,i)=>n<=Math.max(position[i],target.max[i]))&&box.max.every((n,i)=>n>=Math.min(position[i],target.min[i])));
 let blocked=0;const hits=new Map();
 for(const point of points){
  const stop=entry(position,point,target);assert(stop!==null,'Target bound sample cannot be missed');
  let nearest=null,distance=stop;
  for(const box of candidates){
   const at=entry(position,point,box);
   if(at!==null&&at<distance-1e-8){nearest=box;distance=at;}
  }
  if(nearest){blocked++;const key=nearest.uuid+':'+nearest.instanceId+':'+nearest.material;const row=hits.get(key)??{mesh:nearest.mesh,instanceId:nearest.instanceId,material:nearest.material,samples:0,conservativeAlpha:nearest.conservativeAlpha,deformationUnresolved:nearest.deformationUnresolved};row.samples++;hits.set(key,row);}
 }
 return{blockedSamples:blocked,totalSamples:points.length,obstructionBounds:[...hits.values()].sort((a,b)=>b.samples-a.samples),
  unsupported:observation.unsupported??[],scope:observation.scope,visualAcceptance:null};
 };
}

export const scoreExteriorViewpoint=(observation,position)=>createExteriorViewScorer(observation)(position);

/** Conservative perspective-frustum candidate proof, never a visibility or collision pass. */
export function fitsCompleteExteriorBounds(bounds,camera,position,margin=0.90){
 const finite=n=>typeof n==="number"&&Number.isFinite(n);
 if(!Array.isArray(position)||position.length!==3||!position.every(finite)||!Array.isArray(bounds?.min)||!Array.isArray(bounds?.max)||bounds.min.length!==3||bounds.max.length!==3||!bounds.min.every(finite)||!bounds.max.every(finite)||!bounds.min.every((n,i)=>n<=bounds.max[i])||!finite(camera?.fov)||camera.fov<=0||camera.fov>=179||!finite(camera?.aspect)||camera.aspect<=0||!finite(margin)||margin<=0||margin>1)return false;
 const center=Array.isArray(bounds.center)&&bounds.center.length===3&&bounds.center.every(finite)?bounds.center:bounds.min.map((n,i)=>(n+bounds.max[i])/2);
 const [dx,dy,dz]=center.map((n,i)=>n-position[i]),horizontal=Math.hypot(dx,dz),length=Math.hypot(horizontal,dy);
 if(horizontal<1e-6||length<1e-6)return false;
 const forward=[dx/length,dy/length,dz/length],right=[dz/horizontal,0,-dx/horizontal],up=[-dx*dy/(horizontal*length),horizontal/length,-dz*dy/(horizontal*length)];
 const tanV=Math.tan(camera.fov*Math.PI/360)*margin,tanH=tanV*camera.aspect;
 for(const x of[bounds.min[0],bounds.max[0]])for(const y of[bounds.min[1],bounds.max[1]])for(const z of[bounds.min[2],bounds.max[2]]){
   const v=[x-position[0],y-position[1],z-position[2]],depth=v[0]*forward[0]+v[1]*forward[1]+v[2]*forward[2];
   if(depth<=0||Math.abs(v[0]*right[0]+v[1]*right[1]+v[2]*right[2])>depth*tanH||Math.abs(v[0]*up[0]+v[1]*up[1]+v[2]*up[2])>depth*tanV)return false;
 }
 return true;
}
