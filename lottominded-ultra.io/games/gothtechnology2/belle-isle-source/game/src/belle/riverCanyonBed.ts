import * as T from 'three';
import {sampleRiverBedHeight,type RiverBedField} from './riverExplorationPlan.ts';

type CanyonBed={field:RiverBedField;material:T.MeshStandardMaterial;clock:{value:number}};
const beds=new WeakMap<T.Scene,CanyonBed&{releases:Set<()=>void>}>();
export function registerRiverCanyonBed(scene:T.Scene,bed:CanyonBed){unregisterRiverCanyonBed(scene);beds.set(scene,{...bed,releases:new Set()});}
export function unregisterRiverCanyonBed(scene:T.Scene){for(const release of beds.get(scene)?.releases??[])release();beds.delete(scene);}

/** The original flat patch is replaced, never layered over the deeper bed.
 * Every vertex uses the same Blender-exported, world-aligned grid as physics.
 * A 16 m snapped origin avoids rebuilding a mesh for every camera movement. */
export function createRiverCanyonBottom(scene:T.Scene){
 const source=beds.get(scene);if(!source)return;
 const {field,material,clock}=source,step=field.step,size=192,segments=size/step;
 if(!Number.isInteger(segments)||segments>192)throw Error('Unsupported canyon grid spacing');
 const geometry=new T.PlaneGeometry(size,size,segments,segments).rotateX(-Math.PI/2);
 const position=geometry.getAttribute('position') as T.BufferAttribute;
 const uv=geometry.getAttribute('uv') as T.BufferAttribute;
 position.setUsage(T.DynamicDrawUsage);
 const mesh=new T.Mesh(geometry,material);mesh.name='Detroit River canyon and valley bed';
 mesh.visible=false;mesh.receiveShadow=true;mesh.frustumCulled=false;mesh.userData.warmIslandShaders=true;scene.add(mesh);
 let lastX=Infinity,lastZ=Infinity,rebuilds=0;
 const dispose=()=>{mesh.removeFromParent();geometry.dispose();source.releases.delete(dispose);};source.releases.add(dispose);
 const overlapping=(x:number,z:number)=>field.tiles.some(tile=>
  x+size/2>=tile.originX&&x-size/2<=tile.originX+(tile.cols-1)*step&&
  z+size/2>=tile.originZ&&z-size/2<=tile.originZ+(tile.rows-1)*step);
 return {mesh,stats:()=>({rebuilds,vertices:position.count,triangles:geometry.index!.count/3}),
  update(eye:T.Vector3,time:number){
   clock.value=time;
   const x=Math.round(eye.x/16)*16,z=Math.round(eye.z/16)*16;
   mesh.visible=eye.y<0&&overlapping(x,z);
   if(!mesh.visible)return false;
   if(lastX!==x||lastZ!==z){
    lastX=x;lastZ=z;mesh.position.set(x,0,z);
    for(let i=0;i<position.count;i++){
     const wx=x+position.getX(i),wz=z+position.getZ(i);
     position.setY(i,sampleRiverBedHeight(field,wx,wz));
     // World anchored texture coordinates do not slide when the patch moves.
     uv.setXY(i,wx/8,wz/8);
    }
    position.needsUpdate=true;uv.needsUpdate=true;geometry.computeVertexNormals();
    geometry.computeBoundingBox();geometry.computeBoundingSphere();rebuilds++;
   }
   return true;
  },
  dispose
 };
}
