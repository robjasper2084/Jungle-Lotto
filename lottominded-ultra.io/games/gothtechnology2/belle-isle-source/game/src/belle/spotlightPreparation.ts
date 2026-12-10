import type {Camera,Scene,SpotLight,Object3D} from 'three';

/** Match Three's light traversal: hidden ancestors prune a subtree, camera
 * layers select lights, and zero intensity does not remove a shader variant. */
export function capturePreparationSpotlights(scene:Scene,camera:Camera){
 const lights=[] as {
  id:number;uuid:string;name:string;type:string;visible:boolean;hierarchyVisible:boolean;cameraLayerMatch:boolean;active:boolean;
  layers:number;intensity:number;color:number;distance:number;angle:number;penumbra:number;decay:number;castShadow:boolean;targetId:number;targetUuid:string;
  parents:{id:number;uuid:string;name:string;type:string;visible:boolean;layers:number}[];
 }[];
 scene.traverse(object=>{
  const light=object as SpotLight;
  if(!light.isSpotLight)return;
  const parents:typeof lights[number]['parents']=[];
  for(let parent:Object3D|null=light.parent;parent;parent=parent.parent){
   parents.unshift({id:parent.id,uuid:parent.uuid,name:parent.name,type:parent.type,visible:parent.visible,layers:parent.layers.mask});
  }
  const hierarchyVisible=light.visible&&parents.every(parent=>parent.visible);
  const cameraLayerMatch=light.layers.test(camera.layers);
  lights.push({id:light.id,uuid:light.uuid,name:light.name,type:light.type,visible:light.visible,hierarchyVisible,cameraLayerMatch,
   active:hierarchyVisible&&cameraLayerMatch,layers:light.layers.mask,intensity:light.intensity,color:light.color.getHex(),distance:light.distance,
   angle:light.angle,penumbra:light.penumbra,decay:light.decay,castShadow:light.castShadow,targetId:light.target.id,targetUuid:light.target.uuid,parents});
 });
 return {cameraId:camera.id,cameraLayers:camera.layers.mask,registered:lights.length,active:lights.filter(light=>light.active).length,lights};
}

/** The spotlight terms used by Three r185's program cache key. Intensities,
 * names and transforms are uniforms, not additional shader variants. */
export function spotlightProgramTopology(scene:Scene,camera:Camera){
 let spots=0,maps=0,shadows=0,shadowsWithMaps=0;
 scene.traverseVisible(object=>{
  const light=object as SpotLight;
  if(!light.isSpotLight||!light.layers.test(camera.layers))return;
  spots++;
  if(light.map)maps++;
  if(light.castShadow){shadows++;if(light.map)shadowsWithMaps++;}
 });
 return [spots,maps,shadows,shadowsWithMaps].join('/');
}

/** Only synchronous program submission may borrow the actual berth visibility.
 * Never hold this state across a yield, a draw, or asynchronous readiness. */
export function withPreparationVisibility<T>(groups:readonly Object3D[],work:()=>T):T{
 const saved=[...new Set(groups)].map(group=>({group,visible:group.visible}));
 try{for(const {group} of saved)group.visible=true;return work();}
 finally{for(const {group,visible} of saved)group.visible=visible;}
}
