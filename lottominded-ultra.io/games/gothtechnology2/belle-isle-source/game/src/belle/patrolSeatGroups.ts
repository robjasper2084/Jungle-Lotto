import * as T from 'three';
import {isStaticAtmosphereProgram} from './atmosphereProgramIdentity.ts';

type Part=T.SkinnedMesh<T.BufferGeometry,T.MeshStandardMaterial>;
const panels=[
 ['13 | Carbon fiber 2x2 twill',['Carbon_Back','Carbon_Base','Headrest_Carbon','Shoulder_Wing_L','Shoulder_Wing_R','Side_Bolster_L','Side_Bolster_R']],
 ['06 | Ivory seat upholstery',['Back_Pad_0','Back_Pad_1','Back_Pad_2','Base_Cushion','Headrest_Pad']],
 ['07 | Upholstery seams',['Base_Stitch_-014','Base_Stitch_014']]
] as const;

/** The private industrial patrol's three seat materials. r185 sorts the rigid
 * owners of two materials before their skinned owners, then sorts by depth.
 * Reject the entire optional cohort if another skinned owner could interleave. */
export function patrolSeatGroups(rider:T.Object3D,aircraft:T.Object3D){
 if(T.REVISION!=='185'||rider===aircraft||aircraft.name!=='Autonomous Jetson ONE · Belle Isle coastline patrol'||
    rider.userData.jetson_pilot_instance!==true||rider.userData.PilotID!=='professional'||
    aircraft.getObjectById(rider.id)!==rider)return;
 const frame=aircraft.getObjectByName('JETSON_ONE_ROOT'),seat=frame?.getObjectByName('CTRL_SeatBase');
 if(!frame||!seat||seat.parent!==frame)return;
 const groups:Part[][]=[],checks:Array<()=>boolean>=[];
 const selected=new Set<Part>(),materials=new Set<T.Material>();
 for(const [name,parts] of panels){
  const group:Part[]=[];
  for(const suffix of parts){
   const mesh=seat.children.find(o=>o.name==='Seat_'+suffix);
   if(!(mesh instanceof T.SkinnedMesh)||!(mesh.material instanceof T.MeshStandardMaterial)||mesh.material.name!==name)return;
   const part=mesh as Part,skin=part.skeleton,geometry=part.geometry,bind=part.bindMatrix.clone();
   const index=geometry.index,attrs=Object.entries(geometry.attributes),stitch=parts.length===2;
   if(!index||index.count!==(stitch?48:564)||geometry.attributes.position?.count!==(stitch?18:384)||
      attrs.length!==5||!['position','normal','uv','skinIndex','skinWeight'].every(k=>geometry.attributes[k])||
      skin.bones.length!==2||skin.bones[0].name!=='Seat_Base'||skin.bones[1].name!=='Seat_Back'||
      !part.receiveShadow||part.castShadow||part.children.length||part.morphTargetInfluences||
      group.length&&(group[0].skeleton!==skin||group[0].material!==part.material))return;
   const watches=[['',index] as const,...attrs].map(([key,a])=>{
    if(!(a instanceof T.BufferAttribute))return ()=>false;
    const version=a.version,array=a.array;
    return ()=>(key?geometry.attributes[key]:geometry.index)===a&&a.version===version&&a.array===array;
   });
   checks.push(()=>part.skeleton===skin&&part.bindMatrix.equals(bind)&&!part.morphTargetInfluences&&
    part.onBeforeRender===T.Object3D.prototype.onBeforeRender&&part.onAfterRender===T.Object3D.prototype.onAfterRender&&
    !geometry.groups.length&&watches.every(check=>check()));
   group.push(part);selected.add(part);
  }
  const material=group[0].material;
  checks.push(()=>!material.transparent&&material.depthWrite&&material.depthTest&&!material.alphaHash&&
    !material.wireframe&&material.opacity===1&&material.onBeforeRender===T.Material.prototype.onBeforeRender&&
    (material.onBeforeCompile===T.Material.prototype.onBeforeCompile||isStaticAtmosphereProgram(material.onBeforeCompile)));
  groups.push(group);materials.add(material);
 }
 let foreign=false;
 aircraft.traverse(o=>{
  if(!(o instanceof T.SkinnedMesh)||selected.has(o as Part))return;
  if(o.parent===seat||(Array.isArray(o.material)?o.material:[o.material]).some(m=>materials.has(m)))foreign=true;
 });
 if(foreign||selected.size!==14||materials.size!==3)return;
 const count=seat.children.length;
 return {groups,valid:()=>seat.parent===frame&&seat.children.length===count+groups.length&&checks.every(check=>check())};
}
