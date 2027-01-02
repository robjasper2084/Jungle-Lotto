import {prepareCalmShoal} from './bridgeWaterPrograms.ts';
import {jetsonBladeFadeDraw} from './vehicles/jetsonPropulsion.ts';
import {Mesh,type Object3D,type Scene} from 'three';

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
 collect(jetson,(mesh,name)=>mesh.name==='Jetson_Rotor_Blur'||mesh.name==='Jetson_Motor_Haze'||mesh.name==='JetsonCanopyGlass'||mesh.name==='Dash_Dynamic_Surface'||/Carbon fiber 2x2 twill|Master_Standard_Industrial_Paint|06 \| Ivory seat upholstery|Pilot_Armor/i.test(name));
 // The fitted suspension uses a double-sided vertex-color program distinct
 // from the tires and clearcoat. Use the actual mesh even while parked offscreen.
 collect(cadillac,(mesh,name)=>name==='Whitewall and tread'||name==='Fleetwood silver'||
  (mesh.name==='PanelReveals'&&name==='Panel reveal'));
 collect(unicyclist,(mesh)=>mesh.name==='DS_Hoodie_Woman_01_Hoodie_Surface_0');
 return meshes;
}

/** The legacy Chrysler hook carries the existing road models through both
 * bridge light layouts, even after their roots leave the active draw pool. */
export function bridgeChryslerExteriors(scene:Scene):Mesh[]{
 if(!scene.userData.roadFleetEnabled)return [];
 const fleet:{model?:{exterior:Mesh}}[]=scene.userData.roadFleetVehicles??[];
 return fleet.flatMap(vehicle=>vehicle.model?[vehicle.model.exterior]:[]);
}

/** The boat club lights can reach the camera before the hulls enter the
 * preparation frustum. Include the live moored surfaces, never hidden pilots. */
export function bridgeMooredDraws(scene:Scene):Mesh[]{
 const meshes:Mesh[]=[];
 for(const root of scene.children){
  if(!root.userData.berth)continue;
  root.traverseVisible(object=>{if(object instanceof Mesh)meshes.push(object);});
 }
 return meshes;
}

/** Use the live bridge models in both the approach and club light layouts.
 * Some vehicles leave the camera's active pool between these two views. */
export function bridgeRoadDraws(scene:Scene):Mesh[]{
 const meshes=bridgeChryslerExteriors(scene);
 const shoals=scene.getObjectByName('Jefferson transparent water shoals');
 if(shoals instanceof Mesh){
  meshes.push(shoals);
  const calm=prepareCalmShoal.get(shoals)?.();
  if(calm)meshes.push(calm);
 }
 return meshes;
}

/** The patrol can be outside the staged camera even after its road model
 * exists. Use its real paint, one shared lamp layout and the contact shader.
 * Keep the existing distance selection, visibility and transforms intact. */
export function bridgePatrolPrograms(scene:Scene):Mesh[]{
 if(!scene.userData.roadFleetEnabled)return [];
 const fleet:{patrol?:boolean;model?:{root:Object3D;exterior:Mesh}}[]=scene.userData.roadFleetVehicles??[];
 const draws=new Set<Mesh>();
 for(const {patrol,model} of fleet){
  if(!patrol||!model)continue;
  draws.add(model.exterior);
  const lamp=model.root.children.find((child):child is Mesh=>child instanceof Mesh&&
   child.material?.isMeshBasicMaterial&&child.material.vertexColors&&!child.material.toneMapped);
  if(lamp)draws.add(lamp);
  const contact=model.root.getObjectByName('Road contact');
  if(contact instanceof Mesh)draws.add(contact);
 }
 return [...draws];
}

/** The title camera can see a different light layout. Retain the real
 * off-camera bindings for the covered gameplay view, once per object even
 * when a police exterior also belongs to the road fleet. */
export function bridgeGameplayDraws(scene:Scene,aircraft?:Object3D,cadillac?:Object3D){
 return [...new Set([...bridgeTrafficDraws(aircraft,cadillac),
  ...bridgeChryslerExteriors(scene),...bridgePatrolPrograms(scene)])];
}
