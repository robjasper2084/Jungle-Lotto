import * as T from 'three';
import {dressOrganicSoil} from './organicSoil.ts';

/** Observe only the two authored soil constructors during initial world assembly.
 * No world source edits, additional geometry, replacement terrain or collision authority.
 * The garden's original clone is distinct from the lawn, and is dressed before the
 * existing batching and realistic surface preparation. Never modify shared grass.
 */
export function installLivingSoilPreview(scene:T.Scene){
 const dressed=new WeakSet<T.MeshStandardMaterial>(),gardenTint=new T.Color(0x8d8062);
 const stats={gardenMaterials:0,woodlandMaterials:0};
 let released=false;
 const added=({child}:{child:T.Object3D})=>{
  if(released||child.parent!==scene||!(child instanceof T.Mesh)||child instanceof T.InstancedMesh||Array.isArray(child.material))return;
  const material=child.material;
  if(!(material instanceof T.MeshStandardMaterial)||dressed.has(material))return;
  const woodland=material.name==='Flatwoods forest floor'&&child.name.startsWith('Woodland leaf litter ');
  let garden=false;
  if(material.name==='Park lawn'&&material.color.equals(gardenTint)&&child.name===''&&child.receiveShadow){
   // createWorld's garden patches have baked vertices at exactly this height;
   // exclude unrelated meshes even if their pigment happens to match.
   const position=child.geometry.getAttribute('position');
   garden=!!position&&position.count>=3;
   for(let i=0;garden&&i<position.count;i++)if(Math.abs(position.getY(i)-2.012)>.0001)garden=false;
  }
  if(!woodland&&!garden)return;
  dressed.add(material);
  if(garden){material.name='Organic garden soil';stats.gardenMaterials++;}
  else stats.woodlandMaterials++;
  dressOrganicSoil(material,woodland);
 };
 scene.addEventListener('childadded',added);
 return {stats,release(){if(released)return;released=true;scene.removeEventListener('childadded',added);}};
}
