import {jetsonBladeFadeDraw} from './vehicles/jetsonPropulsion.ts';
import {Group,Mesh,type Camera,type Object3D,type Scene,type WebGLRenderer} from 'three';
import {verifyWarmDrawPrograms} from './landmarkPrograms.ts';

// Visit only the selected live meshes without reparenting them or altering
// visibility. Three collects the light layout from the supplied scene.
class TrafficWarmupRoot extends Group {
 private draws:Object3D[];
 constructor(draws:Object3D[]){super();this.draws=draws;this.name='Bridge traffic shader preparation';}
 override traverse(callback:(object:Object3D)=>void){for(const draw of this.draws)callback(draw);}
}
export async function warmTrafficPrograms(renderer:WebGLRenderer,meshes:Object3D[],camera:Camera,scene:Scene){
 if(!meshes.length)return;
 renderer.compile(new TrafficWarmupRoot(meshes),camera,scene);
 await verifyWarmDrawPrograms(renderer);
}

/** Identify the authored drawables measured at the bridge, including ordinary and batched vehicle parts. */
export function bridgeTrafficDraws(jetson?:Object3D,cadillac?:Object3D,unicyclist?:Object3D):Mesh[]{
 const meshes:Mesh[]=[];
 function collect(root:Object3D|undefined,accept:(mesh:Mesh,materialName:string)=>boolean){
  root?.traverse(object=>{
   if(!(object instanceof Mesh))return;
   const materials=Array.isArray(object.material)?object.material:[object.material];
   if(materials.some(material=>accept(object,material.name)))meshes.push(object);
   if(root===jetson){const fade=jetsonBladeFadeDraw(object);if(fade)meshes.push(fade);}
  });
 }
 collect(jetson,(mesh,name)=>mesh.name==='Jetson_Rotor_Blur'||mesh.name==='JetsonCanopyGlass'||mesh.name==='Dash_Dynamic_Surface'||/Carbon fiber 2x2 twill|Master_Standard_Industrial_Paint|06 \| Ivory seat upholstery|Pilot_Armor/i.test(name));
 collect(cadillac,(_mesh,name)=>name==='Whitewall and tread');
 collect(unicyclist,(mesh)=>mesh.name==='DS_Hoodie_Woman_01_Hoodie_Surface_0');
 return meshes;
}

/** Road traffic owns the per-car paint uniforms. Compile only existing fleet exteriors. */
export function bridgeChryslerExteriors(scene:Scene):Mesh[]{
 if(!scene.userData.roadFleetEnabled)return [];
 const fleet:{model?:{exterior:Mesh}}[]=scene.userData.roadFleetVehicles??[];
 return fleet.flatMap(vehicle=>vehicle.model?[vehicle.model.exterior]:[]);
}
